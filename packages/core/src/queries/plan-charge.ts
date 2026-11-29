/**
 * What a plan's next payment is, as `private.founding_charge_cents` works it out (20261027037800), for reading from
 * the row the person may see: that function is the worker's alone. Every reader of `app.workspace_plans p` that shows
 * a charge uses these, so a special amount set by staff shows the same everywhere it's charged.
 */
import { sql } from '@hfos/db/client';

/** A payment before any payment-day credit: the special amount while it lasts, else the price less any code's. */
export const PLAN_PERIOD_CENTS = sql`greatest(
  case when p.special_payments_left > 0 then coalesce(p.special_cents, 0)
       else p.price_cents
            - case when p.discount_cents > 0
                    and (p.discount_until is null or p.current_period_end < p.discount_until)
                   then p.discount_cents else 0 end
  end, 0)`;

/** The next payment: as above, less what moving the payment day earlier took off it. */
export const PLAN_CHARGE_CENTS = sql`greatest(
  case when p.special_payments_left > 0 then coalesce(p.special_cents, 0)
       else p.price_cents
            - case when p.discount_cents > 0
                    and (p.discount_until is null or p.current_period_end < p.discount_until)
                   then p.discount_cents else 0 end
  end - p.pay_day_credit_cents, 0)`;
