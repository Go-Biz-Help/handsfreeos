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

- A new category on HighLevel moves: recurring invoices (`/invoices/schedule`, the token needs
  `invoices/schedule.readonly`), and payment plans ticked along with Invoices.
- Each arrives as a plan **not started**, with its price, how often, its next date and how they paid there (card or
  invoice). Nothing bills, nothing is sent.

## Part 3: Switch over on the move's results

- A list of the repeat bills the move brought, each with how it will be paid here (card or invoice, changeable) and
  its next date. Switch over one, or all.
- A switched-over bill starts on its next date. HighLevel's own schedule is stopped through its API where the token
  allows it; otherwise the list says exactly where to stop it there, so nobody is billed twice.
