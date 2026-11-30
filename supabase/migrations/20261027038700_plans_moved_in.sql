-- =============================================================================
-- A plan that came in with a move says so (repeat bills, part 2;
-- HANDSFREEOS_RECURRING_BILLING_IMPLEMENTATION_PLAN.md).
--
--        A move brings the old system's repeat bills in not started: its
--        card plans and, now, its recurring invoices. Each lands `unmanaged`
--        (nothing here bills it or sends anything) with `collection` saying
--        how they paid there. Until now the plan's page read an unmanaged
--        plan as one whose payment account was disconnected, which is not
--        what happened to a plan that was moved in.
--
--        `moved_from` names the system it came from, so the page can say
--        "Brought from GoHighLevel, not started here". Null for every plan
--        made here.
--
--        Plans moved in before this are found by the move's own record of
--        what it brought, so they read the same way.
--
--        The phone's copy of plans (sync-config.yaml) names its columns, so
--        it is unchanged and nothing is copied again.
-- =============================================================================

alter table app.subscriptions
  add column moved_from app.migration_source;

comment on column app.subscriptions.moved_from is
  'The system a move brought this plan from (it lands not started, billed nowhere here). Null for a plan made here.';

update app.subscriptions s
   set moved_from = m.source_system
  from app.migration_source_mappings m
 where m.workspace_id = s.workspace_id
   and m.target_type = 'subscription'
   and m.target_id = s.id
   and m.created_here
   and s.moved_from is null;
