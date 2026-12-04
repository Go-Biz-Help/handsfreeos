/**
 * Content Creator's brief (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): what other add-ons read first about it.
 * The business's own posts on the calendar (drafts, ready and when the next one goes, posted this week, any that
 * failed), then the post ideas waiting for a person, newest first.
 */
import { rows, sql } from '@hfos/db/client';
import { fmtDateShort, localDayOf } from '../../../calendar/when';
import { defineAddonQuery } from '../../server';
import { AddonBriefInput, AddonBriefOutput, briefLines, countOf } from '../../together';
import { socialcontentAddon } from '../manifest';
import { inWorkspace, timeZoneOf } from './common';

export const socialcontentBrief = defineAddonQuery(socialcontentAddon, {
  name: 'socialcontent.brief',
  description:
    'What’s going on in Content Creator now, for other add-ons: drafts, posts ready and when the next goes, what posted, new ideas.',
  input: AddonBriefInput,
  output: AddonBriefOutput,
  permission: 'socialcontent.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  async handler(ctx, input) {
    const ws = input.workspaceId;
    const [posts] = await rows<{
      drafts: number;
      ready: number;
      posted: number;
      failed: number;
      next_at: string | null;
    }>(
      ctx.tx,
      sql`select count(*) filter (where c.state = 'draft')::int as drafts,
                 count(*) filter (where c.state = 'ready')::int as ready,
                 count(*) filter (where c.state = 'posted' and c.posted_at > now() - interval '7 days')::int as posted,
                 count(*) filter (where c.state = 'failed')::int as failed,
                 min(c.post_at) filter (where c.state = 'ready' and c.post_at > now())::text as next_at
          from addon_socialcontent.content c
          join app.custom_records r on r.id = c.record_id
          where c.workspace_id = ${ws} and r.archived_at is null`,
    );
    const ideas = await rows<{ title: string; total: number }>(
      ctx.tx,
      sql`select i.title, count(*) over ()::int as total from addon_socialcontent.ideas i
          where i.workspace_id = ${ws} and i.state = 'new'
          order by i.created_at desc
          limit 1`,
    );
    const drafts = posts?.drafts ?? 0;
    const ready = posts?.ready ?? 0;
    const posted = posts?.posted ?? 0;
    const failed = posts?.failed ?? 0;
    const newIdeas = ideas[0]?.total ?? 0;
    if (drafts + ready + posted + failed + newIdeas === 0)
      return briefLines(['No posts on the calendar and no new post ideas.']);
    // "Thu, Dec 6", the business's own day, worked out the way the calendar does.
    const next = posts?.next_at
      ? fmtDateShort(localDayOf(new Date(posts.next_at).getTime(), await timeZoneOf(ctx)))
      : null;
    return briefLines([
      ready > 0 &&
        `${countOf(ready, 'post is', 'posts are')} ready to go${next ? `, the next on ${next}` : ''}.`,
      drafts > 0 && `${countOf(drafts, 'draft waits', 'drafts wait')} for a person.`,
      posted > 0 && `${countOf(posted, 'post', 'posts')} went out this week.`,
      failed > 0 && `${countOf(failed, 'post', 'posts')} couldn’t go out and need a look.`,
      newIdeas > 0 &&
        `${countOf(newIdeas, 'new post idea waits', 'new post ideas wait')}, like “${ideas[0]!.title}”.`,
    ]);
  },
});

export const briefQueries = [socialcontentBrief] as const;
