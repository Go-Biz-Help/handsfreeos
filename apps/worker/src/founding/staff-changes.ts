/**
 * Staff changed a business's plan from its page in Admin (20261027037800, the owner's ask of 2026-11-29). The worker's
 * half is two things:
 *
 * - **A trial moved** gets its reminder again, `TRIAL_ENDING_DAYS` before its new end (the job for the old end finds
 *   the trial no longer ends then, and sends nothing).
 * - **Email their owners**, when staff ticked it: what changed and the next payment, in core's words.
 *
 * The event is HandsFreeOS's own (staff act on HandsFreeOS, not inside the business), so the business is read from
 * its payload, in its own scope.
 */
import {
  scheduleJob,
  staffPlanEmailLines,
  TRIAL_ENDING_DAYS,
  type StaffPlanChangeKind,
  type StaffPlanValues,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { planChangedByStaffEmail } from '../emails/templates';
import { managers } from '../handlers/telephony';
import type { EventHandler } from '../handlers/types';
import { FOUNDING_JOBS, trialEndingJobKey } from './checkout';

const DAY_MS = 86_400_000;

type Payload = {
  workspaceId?: string;
  organizationId?: string;
  kind?: StaffPlanChangeKind;
  before?: StaffPlanValues;
  after?: StaffPlanValues;
  email?: boolean;
  grantId?: string | null;
};

export const onPlanChangedByStaff: EventHandler = async (ctx) => {
  const payload = (ctx.event.payload ?? {}) as Payload;
  if (!payload.workspaceId || !payload.organizationId || !payload.kind) return;
  const scope = { workspaceId: payload.workspaceId, organizationId: payload.organizationId };

  // A trial that ends on another day: its reminder, for that day. Ended now, there's nothing to remind them of.
  const endsAt = typeof payload.after?.endsAt === 'string' ? payload.after.endsAt : null;
  if (payload.kind === 'trial_end' && !payload.after?.ended && endsAt && payload.grantId) {
    const ends = new Date(endsAt).toISOString();
    const grantId = payload.grantId;
    await asWorker(ctx.db, scope, (tx) =>
      scheduleJob(tx, {
        kind: FOUNDING_JOBS.trialEnding,
        dedupeKey: trialEndingJobKey(grantId, ends),
        runAt: new Date(Math.max(Date.now(), Date.parse(ends) - TRIAL_ENDING_DAYS * DAY_MS)),
        payload: { grantId, endsAt: ends },
        workspaceId: scope.workspaceId,
        organizationId: scope.organizationId,
      }),
    );
  }

  if (!payload.email) return;
  const read = await asWorker(ctx.db, scope, async (tx) => {
    const [p] = await rows<{
      business: string;
      billing: string | null;
      regular_cents: number;
      charge_cents: number;
      current_period_end: Date | string | null;
      renewal_stopped_at: Date | string | null;
    }>(
      tx,
      sql`select w.name as business,
            case when o.paid_yearly then 'yearly' else o.billing end as billing,
            greatest(p.price_cents
                     - case when p.discount_cents > 0
                             and (p.discount_until is null or p.current_period_end < p.discount_until)
                            then p.discount_cents else 0 end, 0) as regular_cents,
            private.founding_charge_cents(p.workspace_id) as charge_cents,
            p.current_period_end, p.renewal_stopped_at
          from app.workspace_plans p
          join app.workspaces w on w.id = p.workspace_id
          left join platform.founding_grants g on g.id = p.grant_id
          left join platform.founding_offers o on o.id = g.offer_id
          where p.workspace_id = ${scope.workspaceId}::uuid`,
    );
    return { p, to: p ? await managers(tx, scope.workspaceId) : [] };
  });
  const p = read.p;
  if (!p) return;
  const lines = staffPlanEmailLines({
    kind: payload.kind,
    before: payload.before ?? {},
    after: payload.after ?? {},
    period: p.billing === 'monthly' ? 'month' : 'year',
    regularCents: Number(p.regular_cents),
    next: p.current_period_end
      ? { cents: Number(p.charge_cents), at: new Date(p.current_period_end).toISOString() }
      : null,
    renewing: !p.renewal_stopped_at,
  });
  const mail = planChangedByStaffEmail({
    business: p.business,
    lines,
    link: `${ctx.webUrl}/app/w/${scope.workspaceId}/settings/usage`,
  });
  for (const m of read.to) await ctx.mailer.send({ to: m.email, ...mail });
};
