-- =============================================================================
-- A plan bills one of two ways (the owner, 29 Nov 2026: "give the user to
-- send as auto card charges or sent invoices for each and able to switch if
-- they want").
--
--        'card'     the provider charges the customer's card each cycle, as
--                   every plan has until now. The default, so every plan
--                   sold before this keeps billing exactly as it did.
--        'invoice'  HandsFreeOS raises an invoice on each bill date and
--                   emails it with its pay link, and the usual reminders
--                   follow it. Nothing is held at a provider.
--
--        A plan can be switched either way; the switch takes effect from its
--        next bill. `cycle_anchor_on` is the day an emailed plan's bills count
--        from: each one is due on that day plus whole cycles, so a plan billed
--        on the 31st bills on the last day of a shorter month and goes back to
--        the 31st after it.
--
--        The phone's copy of plans (sync-config.yaml) names its columns, so
--        it is unchanged and nothing is copied again.
-- =============================================================================

create type app.plan_collection as enum ('card', 'invoice');

alter table app.subscriptions
  add column collection app.plan_collection not null default 'card',
  add column cycle_anchor_on date;

comment on column app.subscriptions.collection is
  'How the plan bills: card (the provider charges the saved card each cycle) or invoice (HandsFreeOS emails an invoice on each bill date).';
comment on column app.subscriptions.cycle_anchor_on is
  'For a plan billed by emailed invoice: the day its bills count from. Each is due on this day plus whole cycles.';
