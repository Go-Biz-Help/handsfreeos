# Repeat bills: plans paid by card or by invoice, and moves that bring them in

Until now a plan billed one way only: the provider (Stripe or Square) charged the customer's saved card. A business
that moved in from another CRM brought its old invoices but none of its repeat bills: HighLevel's recurring invoices
and payment plans stayed there, and nothing in HandsFreeOS would carry them on.

This lets every plan be paid one of two ways, switchable, and lets a move bring the repeat bills in, ready to switch
over when the business says so.

## Decisions (the owner, 29 Nov 2026)

| Question                                     | Answer                                                                                                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Will a move's recurring invoices recur here? | Not on their own. "Give the user to send as auto card charges or sent invoices for each and able to switch if they want."                                             |
| How a plan is paid                           | **Per plan**: the card they save, charged each time, or an invoice sent each time with its pay link. Either way can be switched later, from the next bill.            |
| Built in                                     | **Three parts**, each its own pull request: plans paid either way (1), moves bring the repeat bills in not started (2), a Switch over list on the move's results (3). |

Kept from the CRM migration plan (lines 978–980), not re-asked: **a move never charges, sends or starts billing on its
own.** Live billing starts only when a person switches it over.

## Part 1: a plan paid by card or by invoice

- `app.subscriptions.collection` is `card` (the default, so every plan sold before this is unchanged) or `invoice`.
  `cycle_anchor_on` is the day an invoiced plan's bills count from: each is due on it plus whole cycles, so a plan
  billed on the 31st bills on the last day of a short month and goes back to the 31st.
- **Starting one.** `subscription.start` takes `collection` and its first bill date (`startedOn`, today or later; a
  day that has gone is refused). A card plan waits on its card as before. An invoiced plan is live at once: it is
  inserted as a draft (the database's own rule for a person's insert) and made active in the same transaction.
- **Each bill.** The worker's `subscription.invoice_cycle` job wakes at 9 AM on the bill date where the business is and
  runs `subscription.bill_cycle`, which raises the invoice for the plan as it was sold (price and tax rate), sends it
  the way every invoice goes (a text with the pay link unless they said STOP, otherwise an email) and moves the next
  bill date on, all in one transaction. The usual reminder ladder follows the invoice. A bill date that passed while
  nothing ran is billed once, never once for each missed cycle. The hourly money sweep re-arms the job.
- **Switching** (`subscription.set_collection`, "Switch how they pay" on the plan's page), from the next bill:
  - card to invoice: the first invoice is the day the card would next have been charged (today for a refused card),
    so a cycle already paid is never invoiced again. The worker cancels the plan at the provider and records
    `released`; a provider that only stops at the end of a paid period (Square) moves the first invoice to that day.
  - invoice to card: no more invoices; the plan waits on a card exactly as a new one does, and nothing is sent until
    someone asks them for it. The card is first charged on the next bill date.
  - Not while paused, ended, or unmanaged (an account that went away still charges the card, and nothing here can
    stop it).
- **What a provider says about an invoiced plan changes nothing** (`record_cycle` ignores it), except: `released`,
  and a plan the provider made in the moment the switch was pressed, whose id is kept so the worker stops it too.
- **Disconnecting an account** never leaves an invoiced plan unmanaged; its next invoice is paid into the default
  account.
- **Stripe fix.** A first bill date still to come is sent with `proration_behavior: 'none'`, so Stripe charges
  nothing until that day rather than a part of a cycle at once. The card's first charge is 9 AM on that day where
  the business is; Square gets the day itself. A plan made again after a switch has its own idempotency key.
- **The Assistant.** `manage_customer_plan` start takes `howTheyPay` and `firstBillOn`; switching is
  `do_subscription_set_collection`; `list_plans` says how each customer pays.

## Part 2: moves bring the repeat bills in, not started

- **A new category, Recurring invoices**, read from HighLevel's `/invoices/schedule` (the token needs
  `invoices/schedule.readonly`). A draft schedule never sent anything and a test-mode one never billed anybody, so
  neither is counted or brought.
- **Ticked along with Invoices.** Ticking Invoices on the move's What to bring ticks Payment plans and Recurring
  invoices too (catalog `comesWith`, core `pickCategory`), each free to untick. Not a requirement: invoices are
  whole without them.
- **Each arrives as a plan not started**: `unmanaged`, so nothing bills it and nothing is sent, with its price, how
  often, its next date and how they paid there in `collection`. `subscriptions.moved_from` names the system it came
  from (migration `20261027038700`, which also fills it in for plans moved in before), and the plan's page says
  "Brought from GoHighLevel, not started here" instead of the disconnected-account story.
- **How a recurring invoice maps.** Its lines are summed into one price, less its discount; tax rides on top at the
  highest rate on its lines, as it did there. The next date is HighLevel's own next run when it names one, otherwise
  the next day of its rhythm from its start date (its day of the month, -1 for the last). A schedule run to its end
  date or its number of invoices, or called completed or cancelled, comes in as an ended plan. Weekly and daily ones
  show monthly and say so. It has no processor's id, so `external_subscription_id` stays empty.
- **How they paid there.** HighLevel's published list answer doesn't say whether a schedule charged a card, so
  `autoPayment.enable` is read where its own endpoint names it, and a schedule that doesn't say counts as sent
  invoices. Unverified against a live account, like the rest of the adapter.
- **Its history.** The invoices a schedule already made carry its `scheduleId`. Each sits on the plan
  (`subscription_id`) whichever of the two arrives first: the invoice looks the plan up through the move's own record
  of what it brought.
- **Nothing starts one by accident.** Pointing an invoiced plan a move brought in at an account leaves it not started
  (a card plan pointed back at the account it bills through is still adopted, as before), and Pause, Start it again
  and Switch how they pay say it isn't started here yet.

## Part 3: Switch over on the move's results

- **The list.** The move's finished card shows **Repeat bills from GoHighLevel**: every plan a move brought into that
  business (`subscription.list` with `movedIn`), with its customer, price, how they paid and its next date. One not
  started has **Switch over**; more than one, **Switch over all N**, each the way it was paid there. On the agency's
  page it shows one list for each business the move landed in. The plan's own page has **Switch it over** too.
- **Switching over** (`subscription.switch_over`, risk 3, as starting a plan is):
  - Paid by invoice: live at once. The first invoice goes out on its next date there while that is still to come;
    one that is today or gone may already have gone out from there, so the first bill here is the next one in its
    rhythm. `firstBillOn` picks another day. Its bills count from the schedule's own day of the month
    (`cycle_anchor_on`, which the import now keeps, so a schedule on the 31st stays on the last day of each month).
  - Paid by card: a draft waiting on their card, as a new plan is; nothing is sent until someone asks them for it,
    and the card is first charged on that same first date.
  - Either way the old system's processor id is let go of, since nothing here can charge through it, and
    `switched_over_at` is set. A plan made here, one that ended there, and one already billing here are refused
    with their reasons. Pressing it twice changes nothing the second time.
- **Stopping it there** (worker job `subscription.stop_old_bill`, from the `subscription.switched_over` event): the
  adapter's new `stopRepeatBill` is asked on the sign-in the move was made with, or the one that replaced it.
  - GoHighLevel: a recurring invoice is cancelled with `POST /invoices/schedule/{id}/cancel`, which needs
    `invoices/schedule.write`. It is the only write the adapter makes. A token that may only read (the usual kind)
    is refused, and HighLevel's API has no way to cancel a payment plan at all.
  - What came of it is written by `subscription.record_old_bill`: `old_bill_stopped_at`, or `old_bill_steps`, where
    to stop it by hand ("In GoHighLevel, open Payments, find the recurring invoice … and cancel it"; a payment plan
    is Payments → Subscriptions). A source that is no longer connected, or never answers after four tries, ends in
    the steps too. The steps' menu names are unverified against a live account.
  - The steps stay on the list and the plan's page, with **Done, it’s stopped in GoHighLevel**
    (`subscription.mark_old_bill_stopped`), until the person says they did. The list looks again every few
    seconds while one is still being stopped.
- **Taking the move back** keeps a plan that was switched over: it bills from here now and is the business's own.
- **The Assistant**: `do_subscription_switch_over` and `do_subscription_mark_old_bill_stopped`; `list_plans` gives
  `stopItInOldSystem` while the old schedule still has to stop.
- Migration `20261027038800_plans_switched_over.sql` adds the three columns.
