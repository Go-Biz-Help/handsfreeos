/**
 * Admin → Broadcasts (20261027039900), staff admins only (`platform.broadcasts.manage`):
 *
 * - `platform.broadcasts`: every broadcast, newest first, with how each went.
 * - `platform.broadcast`: one, with who it went to and how each email went.
 * - `platform.broadcast_audience`: how many people a Who gets it names right now, and how many unsubscribed.
 * - `platform.broadcast_businesses`: real businesses by name, to pick from.
 *
 * And for anyone signed in, `announcement.get`: a broadcast they were sent, its words alone, for the page its
 * notification opens (`/app/announcements/<id>`).
 */
import { rows, sql } from '@hfos/db/client';
import { audienceCount, broadcastCounts, loadBroadcast, loadBroadcasts } from '../broadcasts/load';
import {
  BROADCAST_FROM_ADDRESS,
  BROADCAST_REPLY_TO,
  broadcastNotificationTitle,
} from '../broadcasts/words';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineQuery } from '../kernel/define';
import {
  AnnouncementGetOutput,
  BroadcastAudience,
  BroadcastAudienceCountOutput,
  BroadcastBusinessesInput,
  BroadcastBusinessesOutput,
  BroadcastGetOutput,
  BroadcastIdInput,
  BroadcastListInput,
  BroadcastListOutput,
  type BroadcastCounts,
} from '../schemas/admin-broadcasts';
import type { BroadcastEmailStatus } from '../broadcasts/words';

const onPlatform = () => ({ kind: 'platform' as const });

export const broadcastList = defineQuery({
  name: 'platform.broadcasts',
  description:
    'Admin → Broadcasts: every broadcast HandsFreeOS wrote to the people who use it, newest first: drafts, scheduled, sending, sent and paused, each with who it’s for and how its emails went.',
  input: BroadcastListInput,
  output: BroadcastListOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    const list = await loadBroadcasts(ctx.tx, input.limit);
    const counts = await broadcastCounts(
      ctx.tx,
      list.map((b) => b.id),
    );
    return {
      broadcasts: list.map((b) => ({ ...b, counts: counts.get(b.id) as BroadcastCounts })),
    };
  },
});

export const broadcastGet = defineQuery({
  name: 'platform.broadcast',
  description:
    'Admin → Broadcasts → one broadcast: its words, who it’s for, when it goes or went, and, once it starts, each person it went to and how their email went (sent, didn’t go and why, unsubscribed).',
  input: BroadcastIdInput,
  output: BroadcastGetOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    const broadcast = await loadBroadcast(ctx.tx, input.broadcastId);
    if (!broadcast)
      throw HfosError.notFound(
        'That broadcast isn’t there any more. Go back to Broadcasts and pick it again.',
      );
    const counts = (await broadcastCounts(ctx.tx, [broadcast.id])).get(broadcast.id)!;
    const found = await rows<{
      user_id: string;
      name: string;
      email: string;
      email_status: BroadcastEmailStatus;
      email_error: string | null;
      emailed_at: Date | string | null;
      notified_at: Date | string | null;
    }>(
      ctx.tx,
      sql`select r.user_id, coalesce(u.full_name, '') as name,
            case when u.deleted_at is null then coalesce(u.email::text, '') else '' end as email,
            r.email_status, r.email_error, r.emailed_at, r.notified_at
          from platform.broadcast_recipients r
          left join app.users u on u.id = r.user_id
          where r.broadcast_id = ${broadcast.id}
          order by r.email_status = 'failed' desc, lower(coalesce(u.full_name, '')), r.user_id
          limit 500`,
    );
    const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());
    return {
      broadcast,
      counts,
      recipients: found.map((r) => ({
        userId: r.user_id,
        name: r.name,
        email: r.email,
        emailStatus: r.email_status,
        emailError: r.email_error,
        emailedAt: iso(r.emailed_at),
        notifiedAt: iso(r.notified_at),
      })),
      fromAddress: BROADCAST_FROM_ADDRESS,
      replyTo: BROADCAST_REPLY_TO,
    };
  },
});

export const broadcastAudienceCount = defineQuery({
  name: 'platform.broadcast_audience',
  description:
    'Admin → Broadcasts → Who gets it: how many people a choice of people (owners, or everyone on the team) and businesses (every one, in a free trial, on a paid plan, no plan, or picked by id) names right now, and how many of them unsubscribed from news emails. Practice businesses and businesses being deleted are never counted.',
  input: BroadcastAudience,
  output: BroadcastAudienceCountOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    return audienceCount(ctx.tx, input);
  },
});

export const broadcastBusinesses = defineQuery({
  name: 'platform.broadcast_businesses',
  description:
    'Admin → Broadcasts → Businesses I pick: real businesses whose name has the words searched (all of them, first 20 by name, with nothing typed), each with its owners’ names.',
  input: BroadcastBusinessesInput,
  output: BroadcastBusinessesOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    const found = await rows<{ id: string; name: string; owners: string }>(
      ctx.tx,
      sql`select id, name, owners from private.broadcast_businesses(${input.search}, 20)`,
    );
    return { businesses: found };
  },
});

export const announcementGet = defineQuery({
  name: 'announcement.get',
  description:
    'A message HandsFreeOS sent you (a broadcast, under your bell): its title, its words and its button, for the page its notification opens.',
  input: BroadcastIdInput,
  output: AnnouncementGetOutput,
  permission: null,
  scope: () => ({ kind: 'account' as const }),
  async handler(ctx, input) {
    requireHuman(ctx);
    const [a] = await rows<{
      id: string;
      kind: 'news' | 'notice';
      subject: string;
      title: string;
      body: string;
      button_label: string;
      button_url: string;
      sent_at: Date | string;
    }>(ctx.tx, sql`select * from private.announcement_for_me(${input.broadcastId})`);
    if (!a)
      throw HfosError.notFound(
        'This message isn’t here any more. It may only have been for someone else.',
      );
    return {
      announcement: {
        id: a.id,
        kind: a.kind,
        title: broadcastNotificationTitle({ title: a.title, subject: a.subject }),
        body: a.body,
        buttonLabel: a.button_label,
        buttonUrl: a.button_url,
        sentAt: new Date(a.sent_at).toISOString(),
      },
    };
  },
});

export const adminBroadcastQueries = [
  broadcastList,
  broadcastGet,
  broadcastAudienceCount,
  broadcastBusinesses,
  announcementGet,
];
