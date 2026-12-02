/**
 * The schedule's facts, read the same way by the server and the worker (decisions 21 to 27; docs/socialcontent.md,
 * "The schedule"): the posts it learns the hours from (the creators' and the business's own), the posts already on the
 * calendar, moving the AI's posts that haven't gone up to better hours, and Update the calendar, which lays the waiting
 * posts out again on the plan (the owner, 2 Dec). The math is ../schedule.ts. Server-only.
 */
import { rows, sql, type Db, type Tx } from '@hfos/db/client';
import { z } from 'zod';
import { requireHuman } from '../../../kernel/actor';
import { defineAddonCommand, defineAddonQuery } from '../../server';
import {
  isPostingNetwork,
  type ContentState,
  type PostedTo,
  type PostingNetwork,
} from '../calendar';
import {
  CalendarReshuffleInput,
  CalendarReshuffleOutput,
  CalendarReshufflePreviewOutput,
} from '../content-shapes';
import { socialcontentAddon } from '../manifest';
import type { OwnNumbers } from '../own';
import {
  learnTimes,
  mondayOf,
  ownSamples,
  reshuffleFor,
  type LearnedTimes,
  type MovablePost,
  type Reshuffle,
  type TimeSample,
} from '../schedule';
import { uuid } from '../shapes';
import { SOCIALCONTENT_WORDS as W } from '../words';
import { addDays, localDateOf, localInstant } from '../../../calendar/engine/zoned';
import { changeMoment } from '../../../kernel/moment';
import { inWorkspace, settingsOf, timeZoneOf, type Ctx } from './common';

/** How many of the creators' posts, and of its own, it learns the hours from: the latest. */
const CREATOR_POSTS_MOST = 3000;
const OWN_POSTS_MOST = 300;

/**
 * What the business's posts and the creators' say about each hour (decisions 23 and 25): the creators' posts of the
 * last 12 months that were weighed (views against their normal where shown, else likes plus comments), and its own
 * that went up with numbers.
 */
export async function learnedTimesOf(
  tx: Tx | Db,
  workspaceId: string,
  timeZone: string,
): Promise<LearnedTimes> {
  const theirs = await rows<{ network: string; posted_at: Date | string; times: number | string }>(
    tx,
    sql`select c.network, p.posted_at, coalesce(p.views_times, p.engagement_times) as times
        from addon_socialcontent.posts p
        join addon_socialcontent.creators c on c.id = p.creator_id and c.workspace_id = p.workspace_id
        where p.workspace_id = ${workspaceId}::uuid and p.waiting is null
          and coalesce(p.views_times, p.engagement_times) is not null
          and p.posted_at > now() - interval '365 days'
        order by p.posted_at desc
        limit ${CREATOR_POSTS_MOST}`,
  );
  const mine = await rows<{ network: string; posted_to: PostedTo[]; numbers: OwnNumbers }>(
    tx,
    sql`select c.network, c.posted_to, c.numbers from addon_socialcontent.content c
        where c.workspace_id = ${workspaceId}::uuid and jsonb_array_length(c.posted_to) > 0
          and c.numbers <> '{}'::jsonb
        order by coalesce(c.posted_at, c.post_at) desc nulls last
        limit ${OWN_POSTS_MOST}`,
  );
  const samples: TimeSample[] = [
    ...theirs.map((t) => ({
      network: t.network,
      at: new Date(t.posted_at).getTime(),
      times: Number(t.times),
      own: false,
    })),
    ...ownSamples(
      mine.map((m) => ({
        network: m.network,
        postedTo: Array.isArray(m.posted_to) ? m.posted_to : [],
        numbers: m.numbers ?? {},
      })),
    ),
  ];
  return learnTimes(samples, timeZone);
}

/**
 * The posts on the calendar from the Monday of this week on (AI picks counts a week's posts, decision 22), not
 * removed: each one's network, time, state and who set its time.
 */
export async function postsOnCalendar(
  tx: Tx | Db,
  workspaceId: string,
  timeZone: string,
  now: number,
): Promise<MovablePost[]> {
  const since = localInstant(addDays(mondayOf(localDateOf(now, timeZone)), -1), '00:00', timeZone);
  const found = await rows<{
    id: string;
    network: string;
    post_at: Date | string;
    state: ContentState;
    placed_by: 'ai' | 'person';
  }>(
    tx,
    sql`select c.record_id as id, c.network, c.post_at, c.state, c.placed_by
        from addon_socialcontent.content c
        join app.custom_records r on r.id = c.record_id and r.archived_at is null
        where c.workspace_id = ${workspaceId}::uuid and c.post_at >= ${new Date(since).toISOString()}::timestamptz`,
  );
  return found.flatMap((f) =>
    isPostingNetwork(f.network)
      ? [
          {
            id: f.id,
            network: f.network,
            postAt: new Date(f.post_at).getTime(),
            state: f.state,
            placedBy: f.placed_by === 'person' ? ('person' as const) : ('ai' as const),
          },
        ]
      : [],
  );
}

export const ContentRetimeInput = z.object({
  workspaceId: uuid,
  /** Each post moved: from the time it had (so one a person changed meanwhile stays), to the AI's new one. */
  moves: z.array(z.object({ postId: uuid, from: z.iso.datetime(), to: z.iso.datetime() })).max(500),
});

export const contentRetime = defineAddonCommand(socialcontentAddon, {
  name: 'socialcontent.content.retime',
  description:
    'Worker: the AI’s posts that haven’t gone up, moved to the hours AI picks now has for their days (decision 27), OK’d ones too, keeping their OK. A post a person set the time of, or changed since, stays where it is.',
  risk: 0,
  input: ContentRetimeInput,
  output: z.object({ moved: z.number().int() }),
  permission: 'socialcontent.use',
  actors: ['system'],
  scope: inWorkspace,
  emits: ['socialcontent.content.moved'],
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const at = changeMoment(ctx.meta);
    let moved = 0;
    for (const m of input.moves) {
      const done = await rows<{ id: string }>(
        ctx.tx,
        sql`update addon_socialcontent.content
            set post_at = ${m.to}::timestamptz, updated_at = ${at.toISOString()}::timestamptz
            where record_id = ${m.postId}::uuid and workspace_id = ${ws}::uuid
              and post_at = ${m.from}::timestamptz and placed_by = 'ai' and state in ('draft', 'ready')
            returning record_id as id`,
      );
      moved += done.length;
    }
    if (moved)
      await ctx.emit({
        type: 'socialcontent.content.moved',
        entityType: 'socialcontent_settings',
        entityId: ws,
        payload: { moved },
      });
    return { moved };
  },
});

/** Update the calendar's layout for the business now, from its plan, its hours and the posts on its calendar. */
export async function reshuffleOf(
  ctx: Ctx,
  networks?: readonly PostingNetwork[],
): Promise<Reshuffle> {
  const ws = ctx.scope.workspaceId!;
  const timeZone = await timeZoneOf(ctx);
  const now = Date.now();
  const s = await settingsOf(ctx);
  return reshuffleFor({
    plan: s.plan,
    times: await learnedTimesOf(ctx.tx, ws, timeZone),
    posts: await postsOnCalendar(ctx.tx, ws, timeZone, now),
    timeZone,
    now,
    networks,
  });
}

export const calendarReshufflePreview = defineAddonQuery(socialcontentAddon, {
  name: 'socialcontent.calendar.reshuffle_preview',
  description:
    'What Update the calendar would do (the owner, 2 Dec): for each posting network asked about (every one when none is named) that has posts waiting to go up that the AI placed, how many there are, how many would move to another day to fit its plan (and how many of those to a later day, because the plan has room for fewer), the last day one goes now and would go after, and its posts a week. Ask it after changing how many posts a week, before offering to update the calendar.',
  input: CalendarReshuffleInput,
  output: CalendarReshufflePreviewOutput,
  permission: 'socialcontent.use',
  scope: inWorkspace,
  ai: { tool: 'socialcontent_preview_calendar_update' },
  async handler(ctx, input) {
    const { networks } = await reshuffleOf(ctx, input.networks);
    return { networks: [...networks] };
  },
});

export const calendarReshuffle = defineAddonCommand(socialcontentAddon, {
  name: 'socialcontent.calendar.reshuffle',
  description:
    'Update the calendar to fit the plan (the owner, 2 Dec): the posts waiting to go up that the AI placed, drafts and OK’d ones, laid out again on each network’s plan in the order they were in, from today on, as if the plan had always been this one: earlier days’ posts don’t count, today’s posts that went up take today’s place, and today’s place goes at the best hour still ahead. Fewer posts a week spreads them out into the weeks ahead; more packs them closer, and the open days after them fill as usual. Nothing is deleted, OK’d posts keep their OK, what went up or didn’t stays where it is, and posts a person set the time of and ones going up within half an hour stay where they are and count toward their week.',
  risk: 1,
  input: CalendarReshuffleInput,
  output: CalendarReshuffleOutput,
  permission: 'socialcontent.use',
  scope: inWorkspace,
  ai: {
    tool: 'socialcontent_update_calendar',
    autonomy: 'confirm',
    what: (input) => {
      const i = input as Partial<z.infer<typeof CalendarReshuffleInput>>;
      return W.reshuffle.what(i.networks ?? []);
    },
    description:
      'Update the calendar to fit the plan: the waiting posts the AI placed on each network named in `networks` (every network when left out) are laid out again on its plan, in the order they were in, from today on: fewer posts a week spreads them into the weeks ahead, more packs them closer. Nothing is deleted, OK’d posts keep their OK, and posts a person set the time of stay where they are. Offer it after the plan’s posts a week change, saying what socialcontent_preview_calendar_update says would move.',
    outcome: (out) => ({
      words: W.reshuffle.done((out as z.infer<typeof CalendarReshuffleOutput>).moved),
      path: 'a/socialcontent/calendar',
    }),
  },
  emits: ['socialcontent.content.moved'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const at = changeMoment(ctx.meta);
    const { moves, networks } = await reshuffleOf(ctx, input.networks);
    let moved = 0;
    // A post a person changed, OK'd away or that started going up meanwhile keeps its time: the move names the time it
    // had, and only the AI's waiting posts move.
    for (let i = 0; i < moves.length; i += 500) {
      const part = moves.slice(i, i + 500);
      const done = await rows<{ id: string }>(
        ctx.tx,
        sql`update addon_socialcontent.content c
            set post_at = m.to_at, updated_at = ${at.toISOString()}::timestamptz
            from unnest(
              ${`{${part.map((m) => m.id).join(',')}}`}::uuid[],
              ${`{${part.map((m) => new Date(m.from).toISOString()).join(',')}}`}::timestamptz[],
              ${`{${part.map((m) => new Date(m.to).toISOString()).join(',')}}`}::timestamptz[]
            ) as m(id, from_at, to_at)
            where c.record_id = m.id and c.workspace_id = ${ws}::uuid and c.post_at = m.from_at
              and c.placed_by = 'ai' and c.state in ('draft', 'ready') and c.hidden_at is null
            returning c.record_id as id`,
      );
      moved += done.length;
    }
    if (moved)
      await ctx.emit({
        type: 'socialcontent.content.moved',
        entityType: 'socialcontent_settings',
        entityId: ws,
        payload: { moved, reshuffled: true, networks: networks.map((n) => n.network) },
      });
    return { moved, networks: [...networks] };
  },
});

export const scheduleCommands = [contentRetime, calendarReshuffle] as const;
export const scheduleQueries = [calendarReshufflePreview] as const;
