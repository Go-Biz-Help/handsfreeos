/**
 * Live status (docs/outreach.md, decision 41; core's rules in packages/core/src/addons/outreach/live.ts):
 *
 * - **A warning** (`outreach.warning.seen`) pushes to the person's phone, naming the network that showed it:
 *   "Facebook showed a warning. The extension stopped on Facebook for today." Once per person, network and business
 *   day, to them alone, on their add-ons switch; it opens the Live tab. A warning on one network is its own: the
 *   others go on, and their warnings push too.
 * - **The feed is kept a week** (`outreach.live_prune`, one job a business, each day): older lines go, asks of
 *   the extension asked a week ago (decision 43), needs done, let go or no longer shown a while since, what people
 *   found by topic said once the find is 2 weeks old (decision 92), and computers not seen for a month but each
 *   person's working one. It's armed when the add-on comes on, and when a computer is
 *   new to HandsFreeOS (`outreach.live.changed` with `made`), so a business that had the add-on before it gets one
 *   too.
 */
import { ASK_KEEP_DAYS } from '@hfos/core/addons/outreach/asks';
import { FIND_FRESH_DAYS } from '@hfos/core/addons/outreach/finds';
import { PLATFORM_KEYS, type Platform } from '@hfos/core/addons/outreach/playbooks';
import { TALLY_KEEP_DAYS } from '@hfos/core/addons/outreach/tallies';
import {
  COMPUTER_KEEP_DAYS,
  LIVE_KEEP_DAYS,
  warningPushWords,
} from '@hfos/core/addons/outreach/live';
import {
  letGoLine,
  NEED_AUTO_RETRY_DAYS,
  NEED_GONE_DAYS,
  NEED_QUIET_DAYS,
  NEED_SHOWN_DAYS,
  type NeedStep,
} from '@hfos/core/addons/outreach/waiting-words';
import { todayHref } from '@hfos/core/addons/outreach/push-links';
import { localDateOf } from '@hfos/core/server';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import type { JobResult } from '../../jobs';
import { pushAddonNotice } from '../alerts';
import { scheduleAddonJob } from '../queue';
import type { AddonEventContext, AddonJobContext, AddonScopeContext } from '../types';
import { businessOf } from './alerts';

export const LIVE_PRUNE_JOB = 'outreach.live_prune';
const DAY = 86_400_000;

/** A network's part of a push's key: none for Facebook, whose keys were made before networks were named. */
const netKey = (platform: Platform, by: string) =>
  platform === 'facebook' ? '' : `${by}${platform}`;

/** `outreach.warning.seen`: the person's phone hears that a network warned them and the extension stopped there. */
export async function warningSeen(ctx: AddonEventContext): Promise<void> {
  const p = (ctx.event.payload ?? {}) as { userId?: unknown; platform?: unknown };
  // An event from before networks were named was Facebook's.
  const platform: Platform = (PLATFORM_KEYS as readonly unknown[]).includes(p.platform)
    ? (p.platform as Platform)
    : 'facebook';
  const userId =
    typeof p.userId === 'string'
      ? p.userId
      : ctx.event.actorType === 'human' && ctx.event.actorId
        ? ctx.event.actorId
        : null;
  if (!userId) return;
  const { tz } = await businessOf(ctx);
  const day = localDateOf(new Date(ctx.event.occurredAt ?? ctx.event.createdAt).getTime(), tz);
  await asWorker(ctx.db, ctx.scope, (tx) =>
    pushAddonNotice(ctx, tx, {
      // One a network and business day: a second warning there the same day is in the same stop. Facebook's keys are
      // as they were before networks were named, so a warning noted either side of the change pushes once.
      key: `warning:${userId}${netKey(platform, ':')}:${day}`,
      userIds: [userId],
      permission: 'outreach.use',
      ...warningPushWords(platform),
      // Today on the network that warned, where its Heads up says what happened (decision 202).
      href: todayHref({ net: platform }),
      collapseKey: `warning-${userId}${netKey(platform, '-')}`,
    }),
  );
}

/** Queues the feed's pruning for the business, a day from now, unless one waits already. */
export async function armPrune(ctx: AddonScopeContext, now = Date.now()): Promise<void> {
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: LIVE_PRUNE_JOB,
        dedupeKey: `${LIVE_PRUNE_JOB}:${ctx.scope.workspaceId}`,
        runAt: new Date(now + DAY),
        payload: {},
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
    ),
  );
}

/**
 * `outreach.live.changed`: a computer new to HandsFreeOS has the feed's pruning armed, for a business that had the
 * add-on before it. Every other change (a step, a new state) leaves it be: the job comes back each day by itself.
 */
export async function liveChanged(ctx: AddonEventContext): Promise<void> {
  if (liveChangedWanted((ctx.event.payload ?? {}) as Record<string, unknown>)) await armPrune(ctx);
}

/**
 * Whether an `outreach.live.changed` is one of those: the module's `wants`, so the thousands a week that aren't
 * queue no job (3,167 in a week of November 2026, none of them a new computer).
 */
export const liveChangedWanted = (payload: Readonly<Record<string, unknown>>): boolean =>
  payload['made'] === true;

/**
 * `outreach.live_prune`: lines older than a week go, and so do asks of the extension asked a week ago (decision 43),
 * and codes from their email past their 10 minutes;
 * needs done or let go more than `NEED_QUIET_DAYS` ago (Let it go keeps a step quiet that long, no more), and open ones
 * not seen for `NEED_SHOWN_DAYS` and `NEED_GONE_DAYS` more (off the list a while; noted again, one is new anyway);
 * what someone found by topic said under a post, once the find is `FIND_FRESH_DAYS` old (decision 92: nothing a
 * stranger wrote is kept; their check empties it sooner); someone found by topic and never checked, once they haven't
 * been found again for `FIND_FRESH_DAYS` (decision 116: past then they're never checked or offered); and computers not
 * seen for `COMPUTER_KEEP_DAYS`, but the one that works for each person (ranked as core's
 * `workingOf`): their lines went with the week already, and an ask one took keeps no computer. Seen again, a computer
 * comes back as new. And counts of what the extension did, once `TALLY_KEEP_DAYS` old (decision 140). And steps that
 * go again on their own (decision 200) that no pass tried since they were due (their network wasn't run): due again
 * now, so they stay off Steps it needs you for; tried so for `NEED_AUTO_RETRY_DAYS`, they're let go, said in the feed.
 * It comes back tomorrow.
 */
/**
 * Steps Today's list takes back, that go again on their own (decision 200; core's `openNeed`), and that no pass has
 * tried since they were due: a day past it, they're due again now, as Today offers one put back for `NEED_RETRY_DAYS`
 * and Steps it needs you for shows it after; past `NEED_AUTO_RETRY_DAYS` from the first time it didn't go, it's let go
 * as core lets one go, with its line in the person's feed. Never handed to the person.
 */
async function keepRetrying(tx: Tx, ws: string, now: number): Promise<void> {
  const at = new Date(now).toISOString();
  const listStep = sql`n.state = 'open' and n.send_id is null and n.retry_at is not null
    and (n.step in ('confirm', 'friend_request', 'warm_up') or (n.step = 'comment' and n.post_id is not null))`;
  const old = await rows<{
    id: string;
    user_id: string;
    step: NeedStep;
    name: string;
    why: string;
    platform: Platform;
  }>(
    tx,
    sql`select n.id, n.user_id, n.step, n.name, n.why, p.platform
        from addon_outreach.needs n join addon_outreach.profiles p on p.id = n.profile_id
        where n.workspace_id = ${ws} and ${listStep}
          and n.created_at < ${new Date(now - NEED_AUTO_RETRY_DAYS * DAY).toISOString()}::timestamptz`,
  );
  for (const n of old) {
    await rows(
      tx,
      sql`update addon_outreach.needs set state = 'dismissed', cleared_at = ${at}::timestamptz,
            updated_at = ${at}::timestamptz where id = ${n.id}`,
    );
    await rows(
      tx,
      sql`insert into addon_outreach.live_steps (workspace_id, user_id, at, kind, line)
          values (${ws}, ${n.user_id}, ${at}::timestamptz, 'passed',
            ${letGoLine(n.step, n.name, n.platform, n.why)})`,
    );
  }
  await rows(
    tx,
    sql`update addon_outreach.needs n set retry_at = ${at}::timestamptz, updated_at = ${at}::timestamptz
        where n.workspace_id = ${ws} and ${listStep}
          and n.retry_at < ${new Date(now - DAY).toISOString()}::timestamptz`,
  );
}

export async function livePruneJob(ctx: AddonJobContext): Promise<JobResult> {
  const before = new Date(ctx.now - LIVE_KEEP_DAYS * DAY).toISOString();
  const asked = new Date(ctx.now - ASK_KEEP_DAYS * DAY).toISOString();
  const unseen = new Date(ctx.now - COMPUTER_KEEP_DAYS * DAY).toISOString();
  const cleared = new Date(ctx.now - NEED_QUIET_DAYS * DAY).toISOString();
  const offList = new Date(ctx.now - (NEED_SHOWN_DAYS + NEED_GONE_DAYS) * DAY).toISOString();
  const stale = new Date(ctx.now - FIND_FRESH_DAYS * DAY).toISOString();
  const tallyBefore = new Date(ctx.now - TALLY_KEEP_DAYS * DAY).toISOString().slice(0, 10);
  await asWorker(ctx.db, ctx.scope, async (tx) => {
    await rows(
      tx,
      sql`delete from addon_outreach.live_steps
          where workspace_id = ${ctx.scope.workspaceId} and at < ${before}::timestamptz`,
    );
    await rows(
      tx,
      sql`delete from addon_outreach.asks
          where workspace_id = ${ctx.scope.workspaceId} and asked_at < ${asked}::timestamptz`,
    );
    // Counts over 400 days old (decision 140): this month and the same month last year stay.
    await rows(
      tx,
      sql`delete from addon_outreach.tallies
          where workspace_id = ${ctx.scope.workspaceId} and day < ${tallyBefore}::date`,
    );
    // A code from their email that wasn't taken in its 10 minutes is no use to anyone.
    await rows(
      tx,
      sql`delete from addon_outreach.ask_codes
          where workspace_id = ${ctx.scope.workspaceId} and expires_at < ${new Date(ctx.now).toISOString()}::timestamptz`,
    );
    await rows(
      tx,
      sql`delete from addon_outreach.needs
          where workspace_id = ${ctx.scope.workspaceId}
            and ((state <> 'open' and cleared_at < ${cleared}::timestamptz)
              or (state = 'open' and seen_at < ${offList}::timestamptz))`,
    );
    await keepRetrying(tx, ctx.scope.workspaceId!, ctx.now);
    // Someone found and never checked goes once they haven't been found again for 2 weeks (decision 116): the checks
    // and Today pass them by from then. A check of theirs keeps the find, for how they were found.
    await rows(
      tx,
      sql`delete from addon_outreach.finds f
          where f.workspace_id = ${ctx.scope.workspaceId} and f.found_at < ${stale}::timestamptz
            and not exists (select 1 from addon_outreach.checks ch
              where ch.workspace_id = f.workspace_id and ch.user_id = f.user_id and ch.profile_id = f.profile_id)`,
    );
    // What a stranger wrote under a post goes once their check reads it, and 2 weeks after it was kept if none did
    // (decision 92): by when it was kept, so being found again never keeps it longer.
    await rows(
      tx,
      sql`update addon_outreach.finds
          set said = null, said_at = null, updated_at = ${new Date(ctx.now).toISOString()}::timestamptz
          where workspace_id = ${ctx.scope.workspaceId} and said is not null
            and coalesce(said_at, found_at) < ${stale}::timestamptz`,
    );
    await rows(
      tx,
      sql`delete from addon_outreach.computers c
          where c.workspace_id = ${ctx.scope.workspaceId} and c.last_seen_at < ${unseen}::timestamptz
            and c.id <> (select w.id from addon_outreach.computers w
              where w.workspace_id = c.workspace_id and w.user_id = c.user_id
              order by w.state = 'signed_out', w.active_at desc nulls last, w.last_seen_at desc, w.id
              limit 1)`,
    );
  });
  return { rescheduleAt: new Date(ctx.now + DAY) };
}
