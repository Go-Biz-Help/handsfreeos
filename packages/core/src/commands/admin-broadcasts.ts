/**
 * Admin → Broadcasts (20261027039900): staff admins write a broadcast, send themselves a test, and send it now or at a
 * time. The worker does the sending (apps/worker/src/broadcasts/send.ts): it hears `platform.broadcast_scheduled`,
 * writes down who it's for as it starts, puts it under each person's bell (and buzzes their phones for an important
 * notice), and emails them. Nothing goes from here.
 *
 * - A draft can be changed and deleted. Once sending or sent it can't be changed, and it's never deleted: who it went
 *   to stays on record.
 * - Send checks it's ready to go (the words each part needs, a button with both its words and its link, somebody to
 *   send it to) and says what's missing.
 * - Don't send yet takes a scheduled one back to a draft before it starts. A paused one (the email couldn't go) is
 *   sent again with Send, and picks up where it stopped.
 */
import { rows, sql } from '@hfos/db/client';
import { audienceCount, loadBroadcast } from '../broadcasts/load';
import { BROADCAST_FROM_NAME, BROADCAST_WORDS, broadcastNotReady } from '../broadcasts/words';
import { HfosError } from '../errors';
import { uuidArray } from '../search/server/sql';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import type { CommandContext } from '../kernel/types';
import {
  BroadcastCancelOutput,
  BroadcastDeleteOutput,
  BroadcastIdInput,
  BroadcastSaveInput,
  BroadcastSaveOutput,
  BroadcastSendInput,
  BroadcastSendOutput,
  BroadcastTestOutput,
  type BroadcastView,
} from '../schemas/admin-broadcasts';

const onPlatform = () => ({ kind: 'platform' as const });
const DAY = 86_400_000;

const gone = () =>
  HfosError.notFound(
    'That broadcast isn’t there any more. Go back to Broadcasts and pick it again.',
  );

async function mustLoad(ctx: CommandContext, id: string): Promise<BroadcastView> {
  const b = await loadBroadcast(ctx.tx, id);
  if (!b) throw gone();
  return b;
}

/** Locks the broadcast's row for the rest of the command, so two presses of Send don't both go. */
async function lock(ctx: CommandContext, id: string): Promise<void> {
  const [row] = await rows<{ id: string }>(
    ctx.tx,
    sql`select id from platform.broadcasts where id = ${id} for update`,
  );
  if (!row) throw gone();
}

export const broadcastSave = defineCommand({
  name: 'platform.broadcast.save',
  description:
    'Admin → Broadcasts → Save draft: write or change a broadcast from HandsFreeOS to the people who use it, as an email, a notification under the bell, or both, and who it goes to. Nothing is sent: Send does that. A broadcast that is sending or sent can’t be changed.',
  risk: 1,
  input: BroadcastSaveInput,
  output: BroadcastSaveOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  emits: ['platform.broadcast_saved'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const fields = {
      kind: input.kind,
      sendEmail: input.sendEmail,
      sendApp: input.sendApp,
      subject: input.subject,
      fromName: input.fromName || BROADCAST_FROM_NAME,
      title: input.title,
      notificationText: input.notificationText,
      body: input.body,
      buttonLabel: input.buttonLabel,
      buttonUrl: input.buttonUrl,
      people: input.audience.people,
      businesses: input.audience.businesses,
      workspaceIds: input.audience.businesses === 'picked' ? input.audience.workspaceIds : [],
    };
    if (!fields.sendEmail && !fields.sendApp)
      throw HfosError.rule(
        'broadcast_goes_nowhere',
        400,
        'Tick Email, a notification under the bell, or both, under Send as.',
      );
    const idsOrEmpty = uuidArray(fields.workspaceIds);
    let id = input.broadcastId;
    let before: BroadcastView | null = null;
    if (id) {
      await lock(ctx, id);
      before = await mustLoad(ctx, id);
      if (before.status !== 'draft')
        throw HfosError.conflict(BROADCAST_WORDS.locked, 'broadcast_locked');
      await ctx.tx.execute(
        sql`update platform.broadcasts set kind = ${fields.kind}, send_email = ${fields.sendEmail},
              send_app = ${fields.sendApp}, subject = ${fields.subject}, from_name = ${fields.fromName},
              title = ${fields.title}, notification_text = ${fields.notificationText}, body = ${fields.body},
              button_label = ${fields.buttonLabel}, button_url = ${fields.buttonUrl}, audience_people = ${fields.people},
              audience_businesses = ${fields.businesses}, audience_workspace_ids = ${idsOrEmpty},
              updated_by = ${me}
            where id = ${id}`,
      );
    } else {
      const [made] = await rows<{ id: string }>(
        ctx.tx,
        sql`insert into platform.broadcasts (kind, send_email, send_app, subject, from_name, title,
              notification_text, body, button_label, button_url, audience_people, audience_businesses,
              audience_workspace_ids, created_by, updated_by)
            values (${fields.kind}, ${fields.sendEmail}, ${fields.sendApp}, ${fields.subject}, ${fields.fromName},
              ${fields.title}, ${fields.notificationText}, ${fields.body}, ${fields.buttonLabel},
              ${fields.buttonUrl}, ${fields.people}, ${fields.businesses}, ${idsOrEmpty}, ${me}, ${me})
            returning id`,
      );
      if (!made) throw HfosError.forbidden();
      id = made.id;
    }
    const broadcast = await mustLoad(ctx, id);
    await ctx.emit({
      type: 'platform.broadcast_saved',
      entityType: 'broadcast',
      entityId: id,
      organizationId: null,
      workspaceId: null,
      payload: { broadcastId: id, created: !before },
      before: before ?? undefined,
      after: broadcast,
    });
    return { broadcast };
  },
});

export const broadcastSend = defineCommand({
  name: 'platform.broadcast.send',
  description:
    'Admin → Broadcasts → Send: send a broadcast to everyone it names, now or at a time (sendAt). Once it starts it can’t be taken back. A paused one (the email couldn’t go) is sent again from where it stopped.',
  risk: 3,
  input: BroadcastSendInput,
  output: BroadcastSendOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  emits: ['platform.broadcast_scheduled'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    await lock(ctx, input.broadcastId);
    const before = await mustLoad(ctx, input.broadcastId);
    if (before.status === 'scheduled' || before.status === 'sending')
      throw HfosError.conflict(
        before.status === 'scheduled'
          ? 'It’s already set to go. Press Don’t send yet first to change when.'
          : 'It’s sending now.',
        'broadcast_already_sending',
      );
    if (before.status === 'sent')
      throw HfosError.conflict(
        'It was sent already. Write a new broadcast to send it again.',
        'broadcast_sent',
      );
    const notReady = broadcastNotReady(before);
    if (notReady) throw HfosError.rule('broadcast_not_ready', 400, notReady);
    const now = Date.now();
    const at = input.sendAt ? new Date(input.sendAt).getTime() : now;
    if (at > now + 366 * DAY)
      throw HfosError.rule('broadcast_too_far', 400, 'Pick a time within the next year.');
    const sendAt = new Date(Math.max(at, now));
    let people: number;
    if (before.status === 'paused') {
      const [r] = await rows<{ n: string | number }>(
        ctx.tx,
        sql`select count(*) as n from platform.broadcast_recipients where broadcast_id = ${before.id}`,
      );
      people = Number(r?.n ?? 0);
    } else {
      if (before.audience.businesses === 'picked' && before.audience.workspaceIds.length === 0)
        throw HfosError.rule('broadcast_no_one', 400, BROADCAST_WORDS.whoNone);
      people = (await audienceCount(ctx.tx, before.audience)).people;
      if (people === 0)
        throw HfosError.rule(
          'broadcast_no_one',
          400,
          'Nobody fits Who gets it right now, so there’s no one to send it to. Pick other businesses or people.',
        );
    }
    await ctx.tx.execute(
      sql`update platform.broadcasts set status = 'scheduled', send_at = ${sendAt.toISOString()}::timestamptz,
            sent_by = ${me}, updated_by = ${me}
          where id = ${before.id}`,
    );
    const broadcast = await mustLoad(ctx, before.id);
    await ctx.emit({
      type: 'platform.broadcast_scheduled',
      entityType: 'broadcast',
      entityId: before.id,
      organizationId: null,
      workspaceId: null,
      payload: { broadcastId: before.id, sendAt: sendAt.toISOString(), people },
      before: { status: before.status, sendAt: before.sendAt },
      after: { status: broadcast.status, sendAt: broadcast.sendAt },
    });
    return { broadcast, people };
  },
});

export const broadcastCancel = defineCommand({
  name: 'platform.broadcast.cancel',
  description:
    'Admin → Broadcasts → Don’t send yet: take a scheduled broadcast back to a draft before it starts. Nothing has gone, and it can be changed and sent again.',
  risk: 1,
  input: BroadcastIdInput,
  output: BroadcastCancelOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  emits: ['platform.broadcast_cancelled'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    await lock(ctx, input.broadcastId);
    const before = await mustLoad(ctx, input.broadcastId);
    if (before.status !== 'scheduled')
      throw HfosError.conflict(
        before.status === 'draft'
          ? 'It isn’t set to go, so there’s nothing to stop.'
          : 'It has started already, so it can’t be stopped.',
        'broadcast_not_scheduled',
      );
    await ctx.tx.execute(
      sql`update platform.broadcasts set status = case when started_at is null then 'draft' else 'paused' end,
            send_at = null, updated_by = ${me}
          where id = ${before.id}`,
    );
    const broadcast = await mustLoad(ctx, before.id);
    await ctx.emit({
      type: 'platform.broadcast_cancelled',
      entityType: 'broadcast',
      entityId: before.id,
      organizationId: null,
      workspaceId: null,
      payload: { broadcastId: before.id },
      before: { status: before.status, sendAt: before.sendAt },
      after: { status: broadcast.status, sendAt: null },
    });
    return { broadcast };
  },
});

export const broadcastTest = defineCommand({
  name: 'platform.broadcast.test',
  description:
    'Admin → Broadcasts → Send me a test: the broadcast to you alone, as it will look: the email to your own address, and the notification under your bell and on your phones, news too. Nobody else gets anything.',
  risk: 1,
  input: BroadcastIdInput,
  output: BroadcastTestOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  emits: ['platform.broadcast_test_requested'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const b = await mustLoad(ctx, input.broadcastId);
    const notReady = broadcastNotReady(b);
    if (notReady) throw HfosError.rule('broadcast_not_ready', 400, notReady);
    const [mine] = await rows<{ email: string }>(
      ctx.tx,
      sql`select email from app.users where id = ${me}`,
    );
    await ctx.emit({
      type: 'platform.broadcast_test_requested',
      entityType: 'broadcast',
      entityId: b.id,
      organizationId: null,
      workspaceId: null,
      payload: { broadcastId: b.id, userId: me },
    });
    return { sentTo: mine?.email ?? '' };
  },
});

export const broadcastDelete = defineCommand({
  name: 'platform.broadcast.delete',
  description:
    'Admin → Broadcasts → Delete draft: delete a draft that was never sent, for good. One that has started stays on record.',
  risk: 2,
  input: BroadcastIdInput,
  output: BroadcastDeleteOutput,
  permission: 'platform.broadcasts.manage',
  scope: onPlatform,
  emits: ['platform.broadcast_deleted'],
  async handler(ctx, input) {
    await lock(ctx, input.broadcastId);
    const before = await mustLoad(ctx, input.broadcastId);
    if (before.status !== 'draft' || before.startedAt)
      throw HfosError.conflict(
        'Only a draft that was never sent can be deleted. Who a sent one went to stays on record.',
        'broadcast_not_draft',
      );
    await ctx.tx.execute(sql`delete from platform.broadcasts where id = ${before.id}`);
    await ctx.emit({
      type: 'platform.broadcast_deleted',
      entityType: 'broadcast',
      entityId: before.id,
      organizationId: null,
      workspaceId: null,
      payload: { broadcastId: before.id },
      before,
    });
    return { deleted: true };
  },
});

export const adminBroadcastCommands = [
  broadcastSave,
  broadcastSend,
  broadcastCancel,
  broadcastTest,
  broadcastDelete,
];
