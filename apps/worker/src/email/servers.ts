/**
 * Each business's own sending server at Postmark (Postmark Part O), so one business's bounces and spam complaints
 * never count against another's: Postmark pauses a server, not the account.
 *
 * A business gets its server the first time it sends an email. That email, and any until the server is ready, goes
 * through the shared server, as all mail did before; so does every email while Postmark has no room for another
 * server. HandsFreeOS's own mail (invitations, alerts, support) stays on the shared server.
 */
import { eq } from 'drizzle-orm';
import { scheduleJob } from '@hfos/core/server';
import { asWorker, type Db, type Tx } from '@hfos/db/client';
import { emailServers, workspaces } from '@hfos/db/schema';
import type { Logger } from 'pino';
import type { Sealer } from '../crypto';
import type { JobHandler } from '../jobs';
import { errorMessage } from '../outbox';
import { tenantOf, type TenantScope } from '../services';
import { EmailError, SERVER_REFUSALS, type EmailServers, type SendingServer } from './transport';

export const EMAIL_SERVER_OPEN_JOB = 'email.server_open';
const openKey = (workspaceId: string) => `email-server:${workspaceId}`;

/** A server that failed to open on every try is tried again an hour on, at the business's next email. */
export const RETRY_OPENING_MS = 60 * 60_000;
/** A business Postmark had no room for is tried again a day on. */
export const RETRY_FULL_MS = 24 * 60 * 60_000;

type ServerRow = typeof emailServers.$inferSelect;

/**
 * Whether the business's server wants (more of) its setting up: it has none yet; it's still opening, or was turned
 * away as full, and it's time to try again; or it's ready but was hooked up with an older events webhook (the
 * webhook password changed), or campaign email now has a Broadcasts stream it lacks.
 */
export function needsOpening(
  row: Pick<ServerRow, 'status' | 'checkedAt' | 'hookDigest' | 'broadcastStream'> | undefined,
  want: { hookDigest: string; broadcast: boolean },
  now: number,
): boolean {
  if (!row) return true;
  const since = now - row.checkedAt.getTime();
  if (row.status === 'full') return since >= RETRY_FULL_MS;
  if (row.status === 'opening') return since >= RETRY_OPENING_MS;
  return (
    since >= RETRY_OPENING_MS &&
    (row.hookDigest !== want.hookDigest || (want.broadcast && !row.broadcastStream))
  );
}

/** What the send path needs: the outbox's transaction, and the worker's services. */
interface SendDeps {
  readonly tx: Tx;
  readonly sealer: Sealer;
  readonly email: { readonly servers?: EmailServers | null; readonly bulkReady: boolean };
}

/**
 * The business's own server, when its email can go through it now; null sends it through the shared server. Queues
 * the server being made (or finished, or tried again) when it wants that. `bulk` is a campaign email.
 */
export async function sendingServerFor(
  deps: SendDeps,
  scope: TenantScope,
  bulk: boolean,
): Promise<SendingServer | null> {
  const servers = deps.email.servers;
  if (!servers) return null;
  const [row] = await deps.tx
    .select()
    .from(emailServers)
    .where(eq(emailServers.workspaceId, scope.workspaceId));
  const wants = { hookDigest: servers.hookDigest, broadcast: bulk && deps.email.bulkReady };
  if (needsOpening(row, wants, Date.now())) await queueOpening(deps.tx, scope);
  return row?.status === 'ready' && row.tokenEnc
    ? { token: deps.sealer.open(row.tokenEnc), broadcastStream: row.broadcastStream }
    : null;
}

/**
 * The business's server turned its own token away (removed in Postmark, or its token made again): it's found again,
 * or made again, while the email that found out goes through the shared server.
 */
export async function reopenSendingServer(tx: Tx, scope: TenantScope, why: string): Promise<void> {
  await tx
    .update(emailServers)
    .set({ status: 'opening', checkedAt: new Date(), lastError: why.slice(0, 500) })
    .where(eq(emailServers.workspaceId, scope.workspaceId));
  await queueOpening(tx, scope);
}

const queueOpening = (tx: Tx, scope: TenantScope) =>
  scheduleJob(tx, {
    kind: EMAIL_SERVER_OPEN_JOB,
    dedupeKey: openKey(scope.workspaceId),
    runAt: new Date(),
    payload: {},
    workspaceId: scope.workspaceId,
    organizationId: scope.organizationId,
  });

export interface OpenDeps {
  readonly db: Db;
  readonly servers: EmailServers;
  readonly sealer: Sealer;
  readonly log: Logger;
  /** Campaign email has a Broadcasts stream on the shared server, so the business's server gets one too. */
  readonly broadcast: boolean;
}

/**
 * Makes the business's server, or finishes it: found again or made, its token kept sealed, its Broadcasts stream,
 * and our events webhook on each stream. Each step commits on its own, so a server Postmark made is never forgotten
 * because a later step failed, and the next try carries on from there. Turned away as full, the business stays on
 * the shared server and is tried again a day later.
 */
export async function ensureSendingServer(
  deps: OpenDeps,
  scope: TenantScope,
): Promise<ServerRow | null> {
  const run = <T>(fn: (tx: Tx) => Promise<T>) => asWorker(deps.db, scope, fn);
  const [ws] = await run((tx) =>
    tx
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, scope.workspaceId)),
  );
  // Deleted while this waited.
  if (!ws) return null;
  // The row first, with the time of this try, whatever comes of it.
  const [first] = await run((tx) =>
    tx
      .insert(emailServers)
      .values({ workspaceId: scope.workspaceId })
      .onConflictDoUpdate({ target: emailServers.workspaceId, set: { checkedAt: new Date() } })
      .returning(),
  );
  if (!first) throw new Error('email server row not visible in its own workspace');
  let row: ServerRow = first;
  const save = async (set: Partial<typeof emailServers.$inferInsert>) => {
    const [saved] = await run((tx) =>
      tx.update(emailServers).set(set).where(eq(emailServers.id, row.id)).returning(),
    );
    if (saved) row = saved;
  };
  let token = row.status === 'ready' && row.tokenEnc ? deps.sealer.open(row.tokenEnc) : null;
  try {
    if (!token) {
      const opened = await deps.servers.open(scope.workspaceId, ws.name);
      token = opened.token;
      await save({
        providerServerId: opened.id,
        tokenEnc: deps.sealer.seal(opened.token),
        keyId: deps.sealer.keyId,
        status: 'opening',
      });
    }
    const broadcastStream = deps.broadcast ? await deps.servers.openBroadcast(token) : null;
    await deps.servers.hookEvents(token, broadcastStream);
    await save({
      broadcastStream,
      hookDigest: deps.servers.hookDigest,
      status: 'ready',
      lastError: null,
    });
    return row;
  } catch (e) {
    if (e instanceof EmailError && e.code === SERVER_REFUSALS.full) {
      deps.log.error(
        { workspaceId: scope.workspaceId, reason: e.message },
        'Postmark has no room for another business’s own server: it sends through the shared one. Move the account to the Platform plan and set POSTMARK_SERVER_LIMIT=none',
      );
      await save({ status: 'full', lastError: e.message.slice(0, 500) });
      return row;
    }
    await save({ lastError: errorMessage(e).slice(0, 500) });
    throw e;
  }
}

/** `email.server_open`: the business's own server, made or finished (it sends through the shared one meanwhile). */
export const openEmailServerJob: JobHandler = async (ctx) => {
  const servers = ctx.email.servers;
  if (!servers) return;
  await ensureSendingServer(
    {
      db: ctx.db,
      servers,
      sealer: ctx.sealer,
      log: ctx.log,
      broadcast: ctx.email.bulkReady,
    },
    tenantOf(ctx.scope),
  );
};

export const emailServerJobs = { [EMAIL_SERVER_OPEN_JOB]: openEmailServerJob };
