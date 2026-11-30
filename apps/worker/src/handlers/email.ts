import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import {
  dnsHostFor,
  dnsHostOf,
  EMAIL_LOOKUP_NO_SUCH_NAME,
  emailDomainPlanOf,
  emailDomainRecords,
  emailMxRecordsOf,
  emailOldMailRecords,
  HANDSFREEOS_DOMAIN,
  INBOUND_MX_HOST,
  mailHostOf,
  ownershipHost,
  type EmailMxRecord,
} from '@hfos/core';
import {
  emailDomainRecord,
  emailDomainRecordInbound,
  emailReceive,
  emailSetupRecordLookup,
  emailSuppressionRecord,
  executeCommand,
  messageUpdateStatus,
  PLAN_REFUSALS,
  planNeeded,
  scheduleJob,
  type RequestMeta,
} from '@hfos/core/server';
import { rows, sql, type Tx } from '@hfos/db/client';
import {
  conversations,
  emailAddresses,
  emailDomains,
  emailInboundUnmatched,
  workspaces,
  type messages,
} from '@hfos/db/schema';
import { SealedMismatch, withSealedParts } from '../addons/sealed';
import { campaignBlocksFor } from '../email/campaign-blocks';
import { emailParts } from '../email/render';
import { emailBrandFor } from '../look/public';
import { oneClickUrl, unsubscribeToken } from '../email/unsubscribe';
import {
  emailDomainLapsedEmail,
  emailDomainStepsEmail,
  emailDomainVerifiedEmail,
} from '../emails/templates';
import { sendThroughMailbox } from '../mailbox/send';
import { reopenSendingServer, sendingServerFor } from '../email/servers';
import { errorMessage } from '../outbox';
import {
  EmailError,
  INBOUND_REFUSALS,
  isPermanentEmailError,
  mailbox,
  type DomainState,
  type EmailAttachment,
  type EmailDomains,
  type OutboundEmail,
  type SentEmail,
} from '../email/transport';
import {
  systemActor,
  tenantOf,
  workerMeta,
  type TenantScope,
  type WorkerServices,
} from '../services';
import { managers } from './telephony';
import type { EventHandler, HandlerContext } from './types';

const metaOf = (ctx: HandlerContext) => workerMeta(ctx.event.correlationId, ctx.event.id);

type Message = typeof messages.$inferSelect;

/**
 * Sends a queued email from a workspace address. Replies come back through the shared subdomain, whatever address
 * sent it: the Reply-To's +token names the conversation. An address on a domain whose mail arrives here (M19) has
 * no Reply-To: the reply comes straight back to it, and its In-Reply-To finds the conversation.
 */
export async function sendQueuedEmail(ctx: HandlerContext, queued: Message): Promise<void> {
  const scope = tenantOf(ctx.scope);
  let m = queued;
  const update = (input: Record<string, unknown>) =>
    executeCommand(
      ctx.db,
      messageUpdateStatus,
      {
        workspaceId: scope.workspaceId,
        messageId: m.id,
        // A retry's send takes the place of the provider id the failed attempt left (message.retry).
        ...(input.providerMessageId && m.providerMessageId
          ? { replacesProviderMessageId: m.providerMessageId }
          : {}),
        ...input,
      },
      systemActor(scope),
      metaOf(ctx),
    );
  // A business with no plan sends no email, whoever queued it and from whichever address (plan-gate.ts):
  // message.send refuses first, and this stops one queued before its plan ended.
  if (await planNeeded(ctx.tx, scope.workspaceId)) {
    await update({ status: 'failed', errorCode: 'needs_plan', errorMessage: PLAN_REFUSALS.email });
    return;
  }
  // A sealed part (a lockbox code) goes in only now, for the provider; the stored body keeps its marker.
  try {
    const filled = await withSealedParts(
      ctx.tx,
      ctx.sealer,
      scope.workspaceId,
      m.id,
      m.bodyText ?? '',
    );
    if (filled.labels.length) m = { ...m, bodyText: filled.body };
  } catch (e) {
    if (!(e instanceof SealedMismatch)) throw e;
    await update({
      status: 'failed',
      errorCode: 'sealed_unopened',
      errorMessage:
        'A locked part of this email couldn’t be opened, so it wasn’t sent. Type it again where it’s kept, then send it again.',
    });
    return;
  }
  if (m.mailboxConnectionId) return sendThroughMailbox(ctx, m, update);
  const [conv] = await ctx.tx
    .select({ token: conversations.emailReplyToken })
    .from(conversations)
    .where(eq(conversations.id, m.conversationId));
  const [from] = m.emailAddressId
    ? await ctx.tx
        .select({
          address: emailAddresses.address,
          displayName: emailAddresses.displayName,
          receiving: emailDomains.receiving,
        })
        .from(emailAddresses)
        .leftJoin(emailDomains, eq(emailDomains.id, emailAddresses.emailDomainId))
        .where(eq(emailAddresses.id, m.emailAddressId))
    : [];
  const [shared] = await ctx.tx
    .select({ localPart: emailAddresses.localPart })
    .from(emailAddresses)
    .where(
      and(eq(emailAddresses.workspaceId, scope.workspaceId), isNull(emailAddresses.emailDomainId)),
    )
    .orderBy(desc(emailAddresses.isDefault), asc(emailAddresses.createdAt))
    .limit(1);
  if (!conv || !from) {
    await update({
      status: 'failed',
      errorCode: 'no_address',
      errorMessage: 'The address this email was going from no longer exists.',
    });
    return;
  }
  const replyTo =
    conv.token && shared && from.receiving !== 'on'
      ? mailbox(from.displayName, `${shared.localPart}+${conv.token}@${ctx.email.mailDomain}`)
      : null;
  const attachments: EmailAttachment[] = [];
  for (const media of m.media)
    attachments.push({
      name: media.name,
      contentType: media.contentType,
      content: await ctx.store.download(media.bucket, media.objectPath),
    });
  // A campaign email: the mail app's own unsubscribe button (RFC 8058), on the broadcast stream.
  const unsubscribe = m.campaignRecipientId
    ? oneClickUrl(
        ctx.unsubscribeLinks,
        unsubscribeToken(ctx.unsubscribeLinks, m.campaignRecipientId),
      )
    : null;
  try {
    // Its words with the business's look, and the signature its person kept on it.
    const parts = emailParts(
      m,
      await emailBrandFor(ctx.tx, ctx.storageUrl, m),
      await campaignBlocksFor(ctx.tx, ctx.storageUrl, m),
    );
    const email: OutboundEmail = {
      from: { address: from.address, name: from.displayName },
      to: m.toAddresses,
      cc: m.ccAddresses,
      replyTo,
      subject: m.subject ?? '',
      text: parts.text,
      html: parts.html,
      messageIdHeader: m.messageIdHeader ?? `<${m.id}@${ctx.email.mailDomain}>`,
      inReplyTo: m.inReplyToHeader,
      references: m.referencesHeaders,
      attachments,
      metadata: {
        messageId: m.id,
        workspaceId: scope.workspaceId,
        organizationId: scope.organizationId,
      },
      ...(unsubscribe
        ? {
            bulk: true,
            headers: [
              { name: 'List-Unsubscribe', value: `<${unsubscribe}>` },
              { name: 'List-Unsubscribe-Post', value: 'List-Unsubscribe=One-Click' },
            ],
          }
        : {}),
    };
    // The business's own server (Postmark Part O), once it has one; the shared server until then.
    const own = await sendingServerFor(ctx, scope, !!unsubscribe);
    let sent: SentEmail;
    try {
      sent = await ctx.email.transport.send(own ? { ...email, server: own } : email);
    } catch (e) {
      // Its server turned its own token away (removed in Postmark, or the token made again): this email goes through
      // the shared server, and the business's server is found again, or made again.
      if (!own || !(e instanceof EmailError && e.httpStatus === 401)) throw e;
      ctx.log.warn({ err: errorMessage(e) }, 'a business’s own Postmark server refused its token');
      await reopenSendingServer(ctx.tx, scope, errorMessage(e));
      sent = await ctx.email.transport.send(email);
    }
    await update({
      providerMessageId: sent.providerMessageId,
      status: 'sent',
      ...(sent.messageIdHeader !== m.messageIdHeader
        ? { messageIdHeader: sent.messageIdHeader }
        : {}),
    });
  } catch (e) {
    if (!isPermanentEmailError(e)) {
      // Worth another try, until the outbox's last: then it's "Not delivered", not "Sending…" for good.
      if (ctx.attempt < ctx.maxAttempts) throw e;
      ctx.log.warn({ err: errorMessage(e) }, 'email gave up after the last try');
      await update({
        status: 'failed',
        errorCode: 'unreachable',
        errorMessage:
          'The mail service didn’t answer, so this email didn’t go out. Try again in a minute.',
      });
      return;
    }
    const inactive = e.code === '406';
    // Postmark stopped this address before (a bounce or a complaint): stop it here too.
    if (inactive && m.toAddresses[0])
      await executeCommand(
        ctx.db,
        emailSuppressionRecord,
        {
          workspaceId: scope.workspaceId,
          address: m.toAddresses[0],
          reason: 'hard_bounce',
          messageId: m.id,
          origin: 'postmark-inactive',
        },
        systemActor(scope),
        metaOf(ctx),
      );
    await update({
      status: 'failed',
      errorCode: e.code,
      errorMessage: inactive
        ? 'This address bounced or reported spam before, so the mail service won’t send to it.'
        : e.message.slice(0, 500),
    });
  }
}

/** What the mail service said about a domain, as email_domain.record takes it (what it left out stays as is). */
export const domainRecordInput = (state: DomainState): Record<string, unknown> =>
  Object.fromEntries(Object.entries(state).filter(([, v]) => v !== null && v !== undefined));

/** The records that don't verify: "DKIM record", "Return-Path record", or both. */
export function missingRecords(state: {
  dkimVerified: boolean;
  returnPathVerified: boolean;
}): string {
  if (!state.dkimVerified && !state.returnPathVerified) return 'DKIM and Return-Path records';
  return state.dkimVerified ? 'Return-Path record' : 'DKIM record';
}

/** What Settings → Email says about a verified domain whose records stopped verifying. */
export function lapsedMessage(
  state: { dkimVerified: boolean; returnPathVerified: boolean },
  shared: string | null,
): string {
  const records = missingRecords(state);
  const plural = records.endsWith('records');
  return `The ${records} stopped verifying, so email goes out from ${shared ?? 'the shared address'} until ${plural ? 'they’re' : 'it’s'} fixed. Put the ${plural ? 'records' : 'record'} back at your DNS provider, then press Check now.`;
}

/** The workspace's address on the shared subdomain (the default one first): where its mail goes when its own domain can't. */
export async function sharedAddress(tx: Tx, workspaceId: string): Promise<string | null> {
  const [a] = await tx
    .select({ address: emailAddresses.address })
    .from(emailAddresses)
    .where(and(eq(emailAddresses.workspaceId, workspaceId), isNull(emailAddresses.emailDomainId)))
    .orderBy(desc(emailAddresses.isDefault), asc(emailAddresses.createdAt))
    .limit(1);
  return a?.address ?? null;
}

/**
 * Whether the claim's token is published (M19), looked up until it has been found once. handsfreeos.com needs none:
 * only HandsFreeOS's own business can hold it. Undefined when nobody looked.
 */
export async function ownershipFound(
  domains: EmailDomains,
  d: { domain: string; ownershipToken: string; ownershipProvedAt: Date | null },
): Promise<boolean | null | undefined> {
  if (d.ownershipProvedAt || d.domain === HANDSFREEOS_DOMAIN) return undefined;
  return domains.owns(d.domain, d.ownershipToken);
}

/**
 * Where the domain's mail goes now and where its DNS is managed, for the business email step's steps and its "Get
 * email here too", and its MX records with their priorities, for the guided setup's old records to delete: each
 * left out when DNS didn't answer, so what was found before stays. `missing` when DNS knows no such name.
 */
export async function domainHosts(
  domains: EmailDomains,
  domain: string,
): Promise<{
  mailHost?: string;
  dnsHost?: string;
  mxRecords?: EmailMxRecord[];
  missing?: boolean;
}> {
  try {
    const { mx, ns, mxRecords, missing } = await domains.hosts(domain);
    return {
      ...(mx ? { mailHost: mailHostOf(mx, INBOUND_MX_HOST) } : {}),
      ...(ns ? { dnsHost: dnsHostOf(ns) } : {}),
      ...(mxRecords ? { mxRecords: emailMxRecordsOf(mxRecords) } : {}),
      ...(missing ? { missing: true } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * The guided email setup's first question (email_setup.look_up): someone typed a website name, and nothing is added
 * yet. Looks up where its mail goes and where its records are looked after, and keeps the answer for the screen. A
 * name DNS has never heard of is kept as that, so the screen can say to check the spelling.
 */
export const onEmailDomainLookupRequested: EventHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const domain = (ctx.event.payload as { domain?: unknown }).domain;
  if (typeof domain !== 'string' || !domain) return;
  const { missing, ...found } = await domainHosts(ctx.email.domains, domain);
  await executeCommand(
    ctx.db,
    emailSetupRecordLookup,
    {
      workspaceId: scope.workspaceId,
      domain,
      ...found,
      ...(missing ? { dnsHost: EMAIL_LOOKUP_NO_SUCH_NAME } : {}),
    },
    systemActor(scope),
    metaOf(ctx),
  );
};

async function recordDomain(
  ctx: HandlerContext,
  scope: TenantScope,
  d: { id: string; domain: string; ownershipToken: string; ownershipProvedAt: Date | null },
  state: DomainState | null,
  error?: string,
) {
  const found = state ? await ownershipFound(ctx.email.domains, d) : undefined;
  const { missing: _, ...hosts } = await domainHosts(ctx.email.domains, d.domain);
  await executeCommand(
    ctx.db,
    emailDomainRecord,
    {
      workspaceId: scope.workspaceId,
      emailDomainId: d.id,
      ...(state ? domainRecordInput(state) : {}),
      ...(found === undefined ? {} : { ownershipFound: found }),
      ...(error ? { error } : {}),
      ...hosts,
    },
    systemActor(scope),
    metaOf(ctx),
  );
}

const loadDomain = async (ctx: HandlerContext) =>
  (await ctx.tx.select().from(emailDomains).where(eq(emailDomains.id, ctx.event.entityId!)))[0];

/** A workspace added its own domain: create it at the mail service and store the DNS records to show. */
export const onEmailDomainAdded: EventHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const d = await loadDomain(ctx);
  if (!d || d.providerDomainId) return;
  try {
    await recordDomain(ctx, scope, d, await ctx.email.domains.create(d.domain));
  } catch (e) {
    if (!isPermanentEmailError(e)) throw e;
    await recordDomain(ctx, scope, d, null, e.message);
  }
};

/** Someone pressed Verify: ask the mail service to look for the records now. */
export const onEmailDomainVerifyRequested: EventHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const d = await loadDomain(ctx);
  if (!d) return;
  try {
    const id = d.providerDomainId ?? (await ctx.email.domains.create(d.domain)).providerDomainId;
    await recordDomain(ctx, scope, d, await ctx.email.domains.verify(id));
  } catch (e) {
    if (!isPermanentEmailError(e)) throw e;
    await recordDomain(ctx, scope, d, null, e.message);
  }
};

/**
 * Owners and admins hear when their domain verifies (after Check now or the daily check), and when a verified one
 * stops verifying: its mail then goes out from the shared address until the records are back.
 */
export const onEmailDomainChecked: EventHandler = async (ctx) => {
  const p = ctx.event.payload as { status?: string; changed?: boolean; from?: string };
  if (!p.changed) return;
  const lapsed = p.status === 'failed' && p.from === 'verified';
  if (p.status !== 'verified' && !lapsed) return;
  const scope = tenantOf(ctx.scope);
  const d = await loadDomain(ctx);
  // Removed since, or changed again by a later check: the email would no longer be true.
  if (!d || d.status !== p.status) return;
  const recipients = await managers(ctx.tx, scope.workspaceId);
  if (recipients.length === 0) return;
  const [ws] = await ctx.tx
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, scope.workspaceId));
  const business = ws?.name ?? 'your business';
  const link = `${ctx.webUrl}/app/w/${scope.workspaceId}/settings/email`;
  const mail = lapsed
    ? emailDomainLapsedEmail({
        business,
        domain: d.domain,
        records: missingRecords({
          dkimVerified: !!d.dkimVerifiedAt,
          returnPathVerified: !!d.returnPathVerifiedAt,
        }),
        sharedAddress:
          (await sharedAddress(ctx.tx, scope.workspaceId)) ??
          `your ${ctx.email.mailDomain} address`,
        link,
      })
    : emailDomainVerifiedEmail({
        business,
        domain: d.domain,
        link,
        sender: await defaultOn(ctx.tx, scope.workspaceId, d.id),
      });
  for (const r of recipients) await ctx.mailer.send({ to: r.email, ...mail });
};

/** The default address, when it's on this domain: booking emails switched to it as the domain verified. */
async function defaultOn(
  tx: Tx,
  workspaceId: string,
  emailDomainId: string,
): Promise<string | null> {
  const [a] = await tx
    .select({ address: emailAddresses.address })
    .from(emailAddresses)
    .where(
      and(
        eq(emailAddresses.workspaceId, workspaceId),
        eq(emailAddresses.emailDomainId, emailDomainId),
        eq(emailAddresses.isDefault, true),
      ),
    );
  return a?.address ?? null;
}

/**
 * The business email step's "Send the steps" (email_domain.send_steps): the domain's records, with the steps for
 * where it's managed, to the person who asked or to whoever looks after the domain. The MX record goes too while the
 * domain is set to get its mail here.
 */
export const onEmailDomainStepsRequested: EventHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const p = ctx.event.payload as { to?: string; by?: string };
  const d = await loadDomain(ctx);
  if (!d || !p.to) return;
  const [who] = await rows<{ business: string; by: string | null }>(
    ctx.tx,
    sql`select w.name as business,
          (select coalesce(nullif(btrim(u.full_name), ''), u.email::text) from app.users u where u.id = ${p.by ?? null}::uuid) as by
        from app.workspaces w where w.id = ${scope.workspaceId}`,
  );
  const plan = emailDomainPlanOf(d.plan);
  const receive =
    d.receiving !== 'off' ||
    (plan.receive ?? (!!plan.team && (d.mailHost === 'none' || d.mailHost === 'handsfreeos')));
  const records = emailDomainRecords(
    {
      domain: d.domain,
      dkimHost: d.dkimHost,
      dkimValue: d.dkimValue,
      returnPathHost: d.returnPathHost,
      returnPathValue: d.returnPathValue,
      dkimVerifiedAt: null,
      returnPathVerifiedAt: null,
      ownershipHost: d.domain === HANDSFREEOS_DOMAIN ? null : ownershipHost(d.domain),
      ownershipToken: d.ownershipToken,
      ownershipProvedAt: null,
      // The MX record goes with them while the domain is set to get its mail here.
      receiving: receive ? 'pending' : 'off',
      mxVerifiedAt: null,
    },
    INBOUND_MX_HOST,
  );
  if (!records.length) return;
  const host = dnsHostFor(d.dnsHost);
  const mail = emailDomainStepsEmail({
    business: who?.business ?? 'your business',
    by: who?.by ?? 'Someone',
    domain: d.domain,
    host: host
      ? {
          label: host.label,
          url: host.url,
          where: host.where,
          add: host.add,
          ...(host.note ? { note: host.note } : {}),
        }
      : null,
    records: records.map((r) => ({
      type: r.type,
      host: r.host,
      value: r.value,
      ...(r.priority != null ? { priority: r.priority } : {}),
    })),
    // Its mail is moving here: the old mail records to delete go with the steps.
    ...(receive
      ? { oldMail: emailOldMailRecords({ mxRecords: d.mxRecords ?? null }, INBOUND_MX_HOST) }
      : {}),
  });
  await ctx.mailer.send({ to: p.to, ...mail });
};

/** A receiving domain's MX check (scheduled.ts): now, every 15 minutes while it waits, and daily after. */
export const EMAIL_RECEIVING_CHECK_JOB = 'email_domain.receiving_check';
export const receivingCheckKey = (emailDomainId: string) =>
  `email-receiving-check:${emailDomainId}`;

/** What a business is told when Postmark won't receive its domain's mail (M19). */
export function inboundRefusal(domain: string, e: EmailError): string {
  if (e.code === INBOUND_REFUSALS.elsewhere)
    return `${domain} is already set up to receive mail in another Postmark account, so it can’t receive here too. If you use Postmark yourself, remove ${domain} from your server’s inbound settings there, then click Receive mail here again. Otherwise, ask HandsFreeOS support through Get help.`;
  if (e.code === INBOUND_REFUSALS.full)
    return `HandsFreeOS can’t take on another domain’s mail right now. Ask HandsFreeOS support through Get help, and click Receive mail here again once they say it’s ready.`;
  return `Postmark, which HandsFreeOS uses for email, wouldn’t set up ${domain} to receive mail. Try again in a minute, or ask HandsFreeOS support through Get help.`;
}

async function recordInbound(
  ctx: WorkerServices,
  scope: TenantScope,
  emailDomainId: string,
  serverId: string | null,
  meta: RequestMeta,
  error?: string,
) {
  await executeCommand(
    ctx.db,
    emailDomainRecordInbound,
    { workspaceId: scope.workspaceId, emailDomainId, serverId, ...(error ? { error } : {}) },
    systemActor(scope),
    meta,
  );
}

/**
 * Asks Postmark for a receiving domain's own server (M19) and records what came of it: `opened` (made, or found
 * again), `waiting` when Postmark won't take the domain until its MX already points there (its code 610: the
 * business hasn't changed the MX yet, or Postmark hasn't seen the change), or `refused`, which turns receiving back
 * off and says why in Settings → Email. Anything else throws, so the work is tried again.
 */
export async function openInboundServer(
  ctx: WorkerServices,
  scope: TenantScope,
  d: { id: string; domain: string; receivingError: string | null },
  meta: RequestMeta,
): Promise<'opened' | 'waiting' | 'refused'> {
  let serverId: string;
  try {
    serverId = await ctx.email.domains.openInbound(d.domain);
  } catch (e) {
    if (!isPermanentEmailError(e)) throw e;
    if (e.code === INBOUND_REFUSALS.noMx) {
      // An earlier refusal no longer applies while the domain waits for its MX.
      if (d.receivingError) await recordInbound(ctx, scope, d.id, null, meta);
      return 'waiting';
    }
    // No room left is ours to fix (the Postmark plan): loud, so somebody sees it.
    if (e.code === INBOUND_REFUSALS.full)
      ctx.log.error(
        { workspaceId: scope.workspaceId, domain: d.domain },
        'Postmark has no room for another receiving domain: move the account to the Platform plan',
      );
    else
      ctx.log.warn(
        { workspaceId: scope.workspaceId, domain: d.domain, code: e.code, err: e.message },
        'Postmark would not receive a business’s domain',
      );
    await recordInbound(ctx, scope, d.id, null, meta, inboundRefusal(d.domain, e));
    return 'refused';
  }
  await recordInbound(ctx, scope, d.id, serverId, meta);
  return 'opened';
}

/** Whether another business receives this name's mail now (M19), whose server that would be. Never says which. */
async function receivedElsewhere(tx: Tx, domain: string): Promise<boolean> {
  const [r] = await rows<{ receiving: boolean }>(
    tx,
    sql`select receiving from private.email_domain_held_elsewhere(${domain}, '00000000-0000-0000-0000-000000000000'::uuid)`,
  );
  return !!r?.receiving;
}

/**
 * A business asked to receive its mail at one of its domains (M19), or to look again while it waits: give the domain
 * a Postmark server of its own, posting to our webhook, then look for its MX. Postmark takes a domain only once its
 * MX points there, so until then the domain waits and the MX check makes the server when it finds the MX.
 * handsfreeos.com has the support desk's. A refusal turns receiving back off, and Settings → Email says why.
 */
export const onEmailDomainReceivingRequested: EventHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const emailDomainId = ctx.event.entityId;
  if (!emailDomainId) return;
  const d = await loadDomain(ctx);
  // Removed, or turned off, while this waited.
  if (!d || d.receiving === 'off') return;
  if (
    d.domain !== HANDSFREEOS_DOMAIN &&
    !d.inboundServerId &&
    (await openInboundServer(ctx, scope, d, metaOf(ctx))) === 'refused'
  )
    return;
  await scheduleJob(
    ctx.tx,
    {
      kind: EMAIL_RECEIVING_CHECK_JOB,
      dedupeKey: receivingCheckKey(emailDomainId),
      runAt: new Date(),
      payload: { emailDomainId },
      workspaceId: scope.workspaceId,
      organizationId: scope.organizationId,
    },
    // A daily check already waiting for this domain comes forward instead.
    { pullEarlier: true },
  );
};

/**
 * A business stopped receiving at one of its domains (M19): its Postmark server stops too. Not when the business
 * turned it on again meanwhile (the same server serves it), nor when another business has started receiving the
 * name since (the server, found by its name, is theirs now).
 */
export const onEmailDomainReceivingStopped: EventHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const p = ctx.event.payload as { domain?: string; inboundServerId?: string | null };
  if (!p.inboundServerId || !p.domain) return;
  const d = await loadDomain(ctx);
  if (d && d.receiving !== 'off') return;
  if (!(await receivedElsewhere(ctx.tx, p.domain)))
    await ctx.email.domains.closeInbound(p.inboundServerId);
  if (d?.inboundServerId === p.inboundServerId)
    await recordInbound(ctx, scope, d.id, null, metaOf(ctx));
};

/**
 * The workspace removed its domain: remove it at the mail service too, and stop its server receiving (M19). Never
 * handsfreeos.com: HandsFreeOS's own mail (no-reply@, alerts@, the support desk) sends as it, whichever business had
 * it in its settings. Nor a name another business still has a claim on: Postmark keeps one domain per name, and a
 * claim given up must not take another business's working domain down.
 */
export const onEmailDomainRemoved: EventHandler = async (ctx) => {
  const p = ctx.event.payload as {
    domain?: string;
    providerDomainId?: string | null;
    inboundServerId?: string | null;
  };
  if (p.inboundServerId && p.domain && !(await receivedElsewhere(ctx.tx, p.domain)))
    await ctx.email.domains.closeInbound(p.inboundServerId);
  if (p.domain === HANDSFREEOS_DOMAIN) return;
  if (p.domain) {
    const [c] = await rows<{ claimed: boolean }>(
      ctx.tx,
      sql`select private.email_domain_claimed(${p.domain}) as claimed`,
    );
    if (c?.claimed) return;
  }
  if (p.providerDomainId) await ctx.email.domains.remove(p.providerDomainId);
};

/** Mail from someone we didn't know was claimed for a customer: file it in their conversation. */
export const onUnmatchedClaimed: EventHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const id =
    (ctx.event.payload as { unmatchedId?: string }).unmatchedId ?? ctx.event.entityId ?? '';
  const [u] = await ctx.tx
    .select()
    .from(emailInboundUnmatched)
    .where(eq(emailInboundUnmatched.id, id));
  if (!u?.resolvedPersonId || u.resolvedMessageId) return;
  const { output } = await executeCommand(
    ctx.db,
    emailReceive,
    {
      workspaceId: scope.workspaceId,
      provider: 'postmark',
      providerMessageId: `unmatched:${u.id}`,
      messageIdHeader: u.messageIdHeader,
      inReplyTo: u.inReplyToHeader,
      references: u.referencesHeaders,
      from: { address: u.fromAddress, name: u.fromName },
      to: u.toAddresses.map((address) => ({ address })),
      cc: u.ccAddresses.map((address) => ({ address })),
      subject: u.subject,
      bodyText: u.bodyText,
      bodyHtml: u.bodyHtml,
      media: u.media,
      emailAddressId: u.emailAddressId,
      occurredAt: u.receivedAt.toISOString(),
      personId: u.resolvedPersonId,
    },
    systemActor(scope),
    metaOf(ctx),
  );
  if (output.messageId)
    await ctx.tx
      .update(emailInboundUnmatched)
      .set({ resolvedMessageId: output.messageId })
      .where(eq(emailInboundUnmatched.id, u.id));
};
