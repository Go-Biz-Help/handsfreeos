/**
 * Stopping a switched-over repeat bill in the system a move brought it from (repeat bills, part 3; the owner,
 * 29 Nov 2026).
 *
 * A plan a move brought in starts billing here when a person switches it over (`subscription.switch_over`). From
 * that moment the old system's own schedule is the one that has to stop, or the customer gets every bill twice. So
 * this asks the old system to stop it, through the adapter's `stopRepeatBill`, on the sign-in the move was made with
 * (or the one that replaced it). It is the only thing HandsFreeOS ever asks a source to change.
 *
 * Whatever comes of it is written on the plan by `subscription.record_old_bill`: stopped there, or not, with the
 * source's own steps to stop it by hand. A sign-in that isn't allowed to, a kind of bill the source has no API for,
 * a source that's no longer connected, or one that never answers after a few tries: each ends in the steps, never in
 * a silent nothing, because the person is the only one left who can stop it then.
 */
import { executeCommand, scheduleJob, subscriptionRecordOldBill } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import type { EventHandler } from '../handlers/types';
import type { JobHandler, JobMap } from '../jobs';
import { errorMessage, MAX_ATTEMPTS } from '../outbox';
import { systemActor, workerMeta, type TenantScope } from '../services';
import { openConnection, scopeFor, SourceAuthError } from './engine/connection';

export const OLD_BILL_JOBS = { stop: 'subscription.stop_old_bill' } as const;

export const oldBillStopKey = (subscriptionId: string): string =>
  `money-plan-old-bill:${subscriptionId}`;

/** Tries at a source that doesn't answer before the person is given the steps instead: the job's last but one. */
const TRIES = MAX_ATTEMPTS - 1;

/** A plan was switched over: its old schedule is stopped in a job, since that is a call to somebody else's API. */
export const onSwitchedOver: EventHandler = async (ctx) => {
  const { workspaceId, organizationId } = ctx.scope;
  const subscriptionId = ctx.event.entityId;
  if (!workspaceId || !organizationId || !subscriptionId) return;
  await scheduleJob(
    ctx.tx,
    {
      kind: OLD_BILL_JOBS.stop,
      dedupeKey: oldBillStopKey(subscriptionId),
      runAt: new Date(),
      payload: { subscriptionId, correlationId: ctx.event.correlationId },
      workspaceId,
      organizationId,
    },
    { pullEarlier: true },
  );
};

interface OldBill extends Record<string, unknown> {
  plan_name: string;
  customer_name: string | null;
  switched_over: boolean;
  stopped: boolean;
  source_system: string | null;
  installation_id: string | null;
  location_id: string | null;
  object_type: string | null;
  object_id: string | null;
}

export const runStopOldBill: JobHandler = async (ctx) => {
  const { workspaceId, organizationId } = ctx.scope;
  if (!workspaceId || !organizationId) return;
  const scope: TenantScope = { workspaceId, organizationId };
  const subscriptionId = String(ctx.job.payload['subscriptionId'] ?? '');
  if (!subscriptionId) return;
  // The plan, and the move's own record of what it was over there: which sign-in, which sub-account, which record.
  const [bill] = await asWorker(ctx.db, scope, (tx) =>
    rows<OldBill>(
      tx,
      sql`select s.plan_name, nullif(btrim(concat_ws(' ', pe.first_name, pe.last_name)), '') as customer_name,
            (s.switched_over_at is not null) as switched_over,
            (s.old_bill_stopped_at is not null) as stopped,
            s.moved_from::text as source_system, m.installation_id::text as installation_id,
            m.source_location_id as location_id, m.source_object_type as object_type,
            m.source_object_id as object_id
          from app.subscriptions s
          left join app.people pe on pe.id = s.person_id
          left join lateral (
            select sm.installation_id, sm.source_location_id, sm.source_object_type, sm.source_object_id
            from app.migration_source_mappings sm
            where sm.workspace_id = s.workspace_id and sm.target_type = 'subscription'
              and sm.target_id = s.id
            order by sm.created_at
            limit 1
          ) m on true
          where s.workspace_id = ${workspaceId} and s.id = ${subscriptionId}::uuid`,
    ),
  );
  if (!bill?.switched_over || bill.stopped || !bill.source_system) return;

  const adapter = ctx.migrationAdapters?.get(bill.source_system);
  const named = {
    objectType: bill.object_type ?? '',
    objectId: bill.object_id ?? '',
    planName: bill.plan_name,
    customerName: bill.customer_name,
  };
  const steps = adapter?.repeatBillStopSteps?.(named) ?? null;
  const record = async (stopped: boolean) => {
    await executeCommand(
      ctx.db,
      subscriptionRecordOldBill,
      { workspaceId, subscriptionId, stopped, steps: stopped ? null : steps },
      systemActor(scope),
      workerMeta(null, ctx.job.id),
    );
  };

  // The sign-in the move was made with, or the one that replaced it when the business connected the same account
  // again (a reconnect leaves the old row disconnected).
  const [connection] =
    bill.installation_id && bill.object_id && adapter?.stopRepeatBill
      ? await asWorker(ctx.db, { workspaceId: null, organizationId }, (tx) =>
          rows<{ id: string }>(
            tx,
            sql`select c.id::text as id from app.migration_connections c
                where c.organization_id = ${organizationId} and c.status = 'active'
                  and c.source_system = ${bill.source_system}::app.migration_source
                  and (c.id = ${bill.installation_id}::uuid
                    or c.external_account_id = (select o.external_account_id
                      from app.migration_connections o where o.id = ${bill.installation_id}::uuid))
                order by (c.id = ${bill.installation_id}::uuid) desc
                limit 1`,
          ),
        )
      : [];
  if (!connection || !ctx.migrationAdapters) return record(false);

  try {
    const opened = await openConnection(ctx, ctx.migrationAdapters, connection.id, organizationId);
    const where = await scopeFor(opened, {
      externalScopeId: bill.location_id ?? '',
      name: bill.plan_name,
      timezone: null,
    });
    const out = await opened.adapter.stopRepeatBill!(opened.connection, where, named);
    return record(out.stopped);
  } catch (e) {
    // A sign-in that has to be done again won't stop anything today; the person can, by hand, straight away.
    if (e instanceof SourceAuthError) return record(false);
    if (ctx.attempt < TRIES) throw e;
    ctx.log.warn(
      { subscriptionId, err: errorMessage(e) },
      'the old system never answered about stopping a switched-over plan',
    );
    return record(false);
  }
};

export const oldBillJobs: JobMap = {
  [OLD_BILL_JOBS.stop]: runStopOldBill,
};
