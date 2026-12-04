/**
 * Pushes for urgent ideas (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, section 6, round 6). An add-on's AI may
 * mark an idea urgent only for something due within 24 hours, or a customer waiting.
 *
 * - **When.** Kept (`addon_idea.kept`, urgent), it's pushed while the business is open (its open hours): one kept at
 *   night waits for the morning. Its push is an add-on job (`addon_ai.push`), so turning the add-on off cancels it.
 * - **Still worth it.** Only while the idea is new: one answered, set aside or gone before then is never pushed.
 * - **Who.** People who hold its permission and see it as themselves (its sources, under their own row security), with
 *   their add-ons switch and a phone (or computer pop-ups) on, and fewer than two pushes from that add-on today where
 *   the business is. Who it went to is kept on the idea (`pushed_to`), which is what counts the day's two.
 * - **Once.** An idea pushed is never pushed again; the push commits with that mark.
 */
import {
  ADDON_AI,
  ADDON_AI_JOBS,
  addOpenTime,
  addonIdeaPushKey,
  clipLine,
  findAddon,
  localDateOf,
  localInstant,
  openHoursOf,
  workspaceMessaging,
  type Catalog,
} from '@hfos/core/server';
import { asUser, asWorker, rows, sql, type Db } from '@hfos/db/client';
import type { EventHandler } from '../handlers/types';
import type { JobHandler } from '../jobs';
import { pushAudience, queuePush } from '../push/queue';
import { tenantOf } from '../services';
import { scheduleAddonJob } from './queue';

/** What a push says of its idea, at most. */
const BODY_CHARS = 240;

/** Where it opens: the add-on's AI ideas page, core's, where the idea waits on top. */
export const ideasPath = (workspaceId: string, addonId: string): string =>
  `/app/w/${workspaceId}/addons/${addonId}/ideas`;

/** `addon_idea.kept`: an urgent one's push, queued for now (the job waits for the business to open). */
export const onIdeaKept: EventHandler = async (ctx) => {
  const { workspaceId, organizationId } = ctx.scope;
  const p = (ctx.event.payload ?? {}) as Record<string, unknown>;
  if (!workspaceId || !organizationId || p['urgent'] !== true) return;
  const ideaId = p['ideaId'];
  const addonId = p['addonId'];
  if (typeof ideaId !== 'string' || typeof addonId !== 'string') return;
  await scheduleAddonJob(
    ctx.tx,
    { id: addonId },
    {
      kind: ADDON_AI_JOBS.push,
      dedupeKey: addonIdeaPushKey(ideaId),
      runAt: new Date(),
      payload: { ideaId },
      workspaceId,
      organizationId,
    },
  );
};

/** Whether the person sees the idea: one look as them, under the idea's own row security. */
async function sees(db: Db, userId: string, ideaId: string): Promise<boolean> {
  try {
    const found = await asUser(db, { sub: userId }, (tx) =>
      rows<{ id: string }>(tx, sql`select id from app.addon_ideas where id = ${ideaId}::uuid`),
    );
    return found.length > 0;
  } catch {
    return false;
  }
}

type IdeaRow = {
  id: string;
  addon_id: string;
  permission: string;
  title: string;
  words: string;
  urgent: boolean;
  state: string;
  expires_at: Date | string;
  pushed_at: Date | string | null;
};

/** `addon_ai.push`: one urgent idea, to the phones of those who may see it, while the business is open. */
export function ideaPushJob(catalog: Catalog): JobHandler {
  return async (ctx) => {
    const scope = tenantOf(ctx.scope);
    const ideaId = String(ctx.job.payload['ideaId'] ?? '');
    const m = ctx.job.addonId ? findAddon(catalog, ctx.job.addonId) : undefined;
    if (!m) return;
    const live = (i: IdeaRow | undefined): i is IdeaRow =>
      !!i &&
      i.urgent &&
      i.state === 'new' &&
      !i.pushed_at &&
      new Date(i.expires_at).getTime() > ctx.now;
    const load = await asWorker(ctx.db, scope, async (tx) => {
      const [idea] = await rows<IdeaRow>(
        tx,
        sql`select id, addon_id, permission, title, words, urgent, state, expires_at, pushed_at
            from app.addon_ideas
            where id = ${ideaId}::uuid and workspace_id = ${scope.workspaceId}::uuid and addon_id = ${m.id}`,
      );
      if (!live(idea)) return null;
      const here = await workspaceMessaging(tx, scope.workspaceId);
      // Everyone holding its permission here; who of them sees it is theirs to say, below.
      const holders = await rows<{ id: string }>(
        tx,
        sql`select wa.user_id as id from app.workspace_access wa
            where wa.workspace_id = ${scope.workspaceId} and ${idea.permission} = any (wa.permissions)
            order by wa.user_id`,
      );
      return { idea, here, holders: holders.map((h) => h.id) };
    });
    if (!load) return;
    const tz = load.here.timezone || 'UTC';
    const opensAt = addOpenTime(openHoursOf(load.here.rawSettings), tz, ctx.now, 0);
    if (opensAt > ctx.now) return { rescheduleAt: new Date(opensAt) };

    const seeing: string[] = [];
    for (const id of load.holders) if (await sees(ctx.db, id, ideaId)) seeing.push(id);
    const dayStart = new Date(localInstant(localDateOf(ctx.now, tz), '00:00', tz));

    await asWorker(ctx.db, scope, async (tx) => {
      // Held until it's marked, so a retry, or a second run, finds it pushed.
      const [idea] = await rows<IdeaRow>(
        tx,
        sql`select id, addon_id, permission, title, words, urgent, state, expires_at, pushed_at
            from app.addon_ideas where id = ${ideaId}::uuid for update`,
      );
      if (!live(idea)) return;
      const today = await rows<{ user_id: string; n: number }>(
        tx,
        sql`select u.user_id, count(*)::int as n
            from app.addon_ideas i, unnest(i.pushed_to) as u (user_id)
            where i.workspace_id = ${scope.workspaceId}::uuid and i.addon_id = ${m.id}
              and i.pushed_at >= ${dayStart.toISOString()}::timestamptz
            group by u.user_id`,
      );
      const pushed = new Map(today.map((t) => [t.user_id, t.n]));
      const under = seeing.filter((id) => (pushed.get(id) ?? 0) < ADDON_AI.urgentPushesPerDay);
      const to = await pushAudience(tx, 'addon_alert', under);
      if (to.length)
        await queuePush(tx, scope, {
          key: `addon_idea:${m.id}:${idea.id}`,
          category: 'addon_alert',
          userIds: to,
          title: idea.title,
          about: `${m.name}’s AI`,
          body: clipLine(idea.words, BODY_CHARS),
          path: ideasPath(scope.workspaceId, m.id),
          refs: {},
          collapseId: `idea-${idea.id}`,
        });
      await rows(
        tx,
        sql`update app.addon_ideas set pushed_at = now(), pushed_to = ${`{${to.join(',')}}`}::uuid[]
            where id = ${idea.id}::uuid`,
      );
      ctx.log.info({ ideaId: idea.id, addon: m.id, pushed: to.length }, 'pushed an urgent idea');
    });
  };
}
