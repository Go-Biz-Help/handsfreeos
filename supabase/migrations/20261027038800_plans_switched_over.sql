-- =============================================================================
-- A repeat bill a move brought in, switched over to HandsFreeOS (repeat
-- bills, part 3; HANDSFREEOS_RECURRING_BILLING_IMPLEMENTATION_PLAN.md).
--
--        A plan a move brought in lands not started. Switching it over starts
--        it here, by card or by invoice, from its next date. The old system's
--        own schedule has to stop that day, or the customer is billed twice:
--        the worker stops it through the old system's API where its sign-in
--        allows that, and otherwise the plan keeps the steps to stop it
--        there by hand until a person says they have.
--
--        `switched_over_at` is when it was started here. `old_bill_stopped_at`
--        is when the old schedule stopped, and `old_bill_steps` is where to
--        stop it by hand while it hasn't. All three are null for a plan made
--        here and for one not switched over yet.
--
--        The phone's copy of plans (sync-config.yaml) names its columns, so
--        it is unchanged and nothing is copied again.
-- =============================================================================

alter table app.subscriptions
  add column switched_over_at timestamptz,
  add column old_bill_stopped_at timestamptz,
  add column old_bill_steps text check (char_length(old_bill_steps) <= 600);

comment on column app.subscriptions.switched_over_at is
  'When a plan a move brought in was started here. Null for one not started yet, and for one made here.';
comment on column app.subscriptions.old_bill_stopped_at is
  'When the old system''s schedule for a switched-over plan stopped: through its API, or a person saying they stopped it there.';
comment on column app.subscriptions.old_bill_steps is
  'Where to stop the old system''s schedule by hand, when the worker could not stop it from here. Cleared once it is stopped.';
