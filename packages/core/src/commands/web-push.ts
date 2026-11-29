/**
 * Pop-ups on the computer (the owner, 29 Nov 2026; 20261027038100): a browser a person turned them on in, as
 * push_device.register is a phone. The web signs the browser up with its push service, then sends what it was given
 * here; turning pop-ups off, or signing out in that browser, turns it off. Both are for people only and can be sent
 * again safely. The worker then sends that person's pushes to it beside their phones, under the same switches.
 *
 * A browser is live for one person at a time. Turning pop-ups on first releases it from anyone else who used it
 * (`private.release_web_push_endpoint`, as the person), so a teammate's pop-ups never show on a computer someone else
 * is using. Rows are turned off, never deleted. Neither the address nor its keys go into the events, the audit log
 * or the stored answer.
 */
import { rows, sql } from '@hfos/db/client';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import {
  WebPushSubscribeInput,
  WebPushSubscribeOutput,
  WebPushUnsubscribeInput,
  WebPushUnsubscribeOutput,
} from '../schemas/push';

const account = () => ({ kind: 'account' as const });

export const webPushSubscribe = defineCommand({
  name: 'web_push.subscribe',
  description:
    'Get pop-ups on this computer: signs this browser up for your notifications, or refreshes it. Anyone else who turned them on in this browser stops getting theirs here.',
  risk: 1,
  input: WebPushSubscribeInput,
  output: WebPushSubscribeOutput,
  permission: null,
  scope: account,
  emits: ['web_push.subscribed'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    await ctx.tx.execute(sql`select private.release_web_push_endpoint(${input.endpoint})`);
    // Left out, the name stays as it was; null clears it.
    const keepName = input.deviceName === undefined;
    const [row] = await rows<{ id: string; created: boolean; was_off: boolean | null }>(
      ctx.tx,
      sql`with before as (
            select s.disabled_at from app.web_push_subscriptions s
            where s.user_id = ${me} and s.endpoint = ${input.endpoint})
          insert into app.web_push_subscriptions (user_id, endpoint, p256dh, auth, device_name, last_seen_at)
          values (${me}, ${input.endpoint}, ${input.keys.p256dh}, ${input.keys.auth}, ${input.deviceName ?? null}, now())
          on conflict on constraint web_push_subscriptions_user_endpoint_key do update set
            p256dh = excluded.p256dh,
            auth = excluded.auth,
            device_name = case when ${keepName} then app.web_push_subscriptions.device_name else excluded.device_name end,
            last_seen_at = now(),
            disabled_at = null,
            disabled_reason = null
          returning id, (xmax = 0) as created, (select b.disabled_at is not null from before b) as was_off`,
    );
    const created = row!.created;
    // A plain refresh (every page load in that browser) is no news; a new browser, or one turned back on, is.
    if (created || row!.was_off)
      await ctx.emit({
        type: 'web_push.subscribed',
        entityType: 'web_push_subscription',
        entityId: row!.id,
        organizationId: null,
        workspaceId: null,
        payload: { subscriptionId: row!.id, turnedBackOn: !created },
        after: { deviceName: input.deviceName ?? null },
      });
    return { subscriptionId: row!.id, created };
  },
});

export const webPushUnsubscribe = defineCommand({
  name: 'web_push.unsubscribe',
  description:
    'Stop pop-ups on this computer: when you turn them off here, or sign out in this browser. Already off, nothing changes.',
  risk: 1,
  input: WebPushUnsubscribeInput,
  output: WebPushUnsubscribeOutput,
  permission: null,
  scope: account,
  emits: ['web_push.unsubscribed'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const reason = input.reason === 'turned_off' ? 'person' : 'signed_out';
    // Only the person's own browser, and row-level security besides. The database stamps the time.
    const [row] = await rows<{ id: string }>(
      ctx.tx,
      sql`update app.web_push_subscriptions set disabled_at = now(), disabled_reason = ${reason}
          where user_id = ${me} and endpoint = ${input.endpoint} and disabled_at is null
          returning id`,
    );
    if (!row) return { subscriptionId: null, changed: false };
    await ctx.emit({
      type: 'web_push.unsubscribed',
      entityType: 'web_push_subscription',
      entityId: row.id,
      organizationId: null,
      workspaceId: null,
      payload: { subscriptionId: row.id, reason: input.reason },
      after: { reason: input.reason },
    });
    return { subscriptionId: row.id, changed: true };
  },
});
