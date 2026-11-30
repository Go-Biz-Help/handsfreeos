/**
 * Money: estimates, invoices, refunds, the plans a business sells and the customers on them, balance top-ups.
 *
 * Each tool maps to commands people already use on the screens, so the Assistant can only do what the signed-in
 * person can, with the same rules, events and audit. Anything that reaches a customer or changes a record waits
 * for the person's OK ("confirm").
 *
 * The permissions are the commands' own: writing, sending, voiding and turning an estimate into an invoice, and
 * starting, pausing or cancelling someone's plan, are `money.bill` (whoever the business lets bill); a refund, the
 * plans on sale, numbering and the balance's top-up are `money.manage`. The two look-ups are `money.read`, and a
 * member only ever sees the documents for the customers they are on — that rule is under the queries, not here.
 * The customer's own link is `money.bill`, as Copy link is (`POST /v1/money/link`): a link is a way to take money.
 */
import { z } from 'zod';
import { isLocalDate } from '../calendar/engine/zoned';
import { PAYMENT_TERMS } from '../money/settings';
import { MIN_TOPUP_CENTS } from '../money/wallet-words';
import { uuid } from '../schemas/common';
import { localDate } from '../schemas/money';
import { define, dollars, text, type AssistantTool } from './tool-kit';

/** A local day the business means (a due date, the day an estimate stops being good): kept as the date it is. */
const localDay = z
  .string()
  .refine(isLocalDate, { error: 'Use a date like 2026-10-15.' })
  .describe('A local date, like 2026-10-15');

/** One line as the model writes it: from the catalogue, or typed by hand with a price. */
const Line = z.object({
  productId: uuid
    .optional()
    .describe(
      'An item from the catalogue (get_settings with area products). Its name, price, unit and tax fill in unless given here',
    ),
  name: text(200).optional().describe('What the line is. Needed for a line not from the catalogue'),
  choices: z
    .array(text(60))
    .max(3)
    .optional()
    .describe(
      'For a catalogue item with sizes, colors or other choices: one choice of each, by name (["Adult 2XL", "Black"]). The line is named and priced with them',
    ),
  description: text(2000).optional(),
  quantity: z.number().gt(0).max(1_000_000).default(1),
  unitPrice: dollars
    .optional()
    .describe('The price of one. Needed for a line not from the catalogue'),
  unitLabel: text(40).optional().describe('each, hour, visit, ft'),
  taxable: z
    .boolean()
    .optional()
    .describe('Left out: as the catalogue item is, or as the business taxes new items'),
  discountDollars: dollars.optional().describe('Money off this line alone'),
});

/** One line changed where it is, by its number: only what is given changes, and every other line stays as it is. */
const LineChange = z.object({
  n: z.int().min(1).max(200).describe('The line’s number, as get_money_document numbers them'),
  name: text(200).optional(),
  description: text(2000).nullable().optional().describe('null takes the description off'),
  quantity: z.number().gt(0).max(1_000_000).optional(),
  unitPrice: dollars.optional().describe('The price of one'),
  unitLabel: text(40).optional(),
  taxable: z.boolean().optional(),
  discountDollars: dollars.optional().describe('Money off this line alone; 0 takes it off'),
});

/** What an estimate and an invoice share: who and what it is for, its lines, a discount and a note. */
const documentFields = {
  title: text(200)
    .optional()
    .describe('What it is for, as the customer reads it: "AC replacement"'),
  lines: z
    .array(Line)
    .min(1)
    .max(50)
    .optional()
    .describe('Every line, in order. On a change this replaces all the lines already there'),
  addLines: z
    .array(Line)
    .min(1)
    .max(50)
    .optional()
    .describe('On a change: lines to add after the ones already there'),
  removeLines: z
    .array(z.int().min(1).max(200))
    .max(50)
    .optional()
    .describe('On a change: line numbers to take off, as get_money_document numbers them'),
  changeLines: z
    .array(LineChange)
    .min(1)
    .max(50)
    .optional()
    .describe(
      'On a change: lines to change where they are (a price, a quantity, the description), keeping their place and every other line',
    ),
  discountPercent: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe('Off the whole thing, before tax, like 10. 0 takes a discount off'),
  discountDollars: dollars
    .optional()
    .describe('Off the whole thing, before tax, instead of a percent. 0 takes a discount off'),
  note: text(5000)
    .nullable()
    .optional()
    .describe('The note printed on it for the customer. null takes the note off'),
  leadId: uuid
    .nullable()
    .optional()
    .describe('The lead it is for (get_customer lists their open leads). null unlinks it'),
};

const channels = z
  .array(z.enum(['email', 'sms']))
  .min(1)
  .max(2)
  .describe('email, sms (a text), or both');

export const billingTools: readonly AssistantTool[] = [
  // ---------- looking things up (auto) ----------
  define({
    name: 'get_money_document',
    description:
      'One estimate or invoice in full, as its page shows it: its lines (numbered, with their descriptions), discount, tax, total, deposit, due or good-until date and where it stands; for an estimate that offers good, better and best, each option with its own lines and total, and which one they picked; what has happened to it (written, sent, opened, approved, declined, paid, voided, with when) and who started it; for an invoice, whether it is a deposit, the account it is paid into, the estimate or plan it came from, the payments against it (with ids, for refund_payment) and any refunds; for an estimate, the invoices made from it. Pass one id, from customer_money, money_owed, estimates_waiting, read_invoice_list or read_estimate_list. Call it before changing a draft or refunding.',
    input: z.object({
      estimateId: uuid.optional(),
      invoiceId: uuid.optional(),
    }),
    autonomy: 'auto',
    permission: 'money.read',
  }),
  define({
    name: 'list_plans',
    description:
      'The maintenance plans the business sells (with ids: the price, how often each bills, its description and what it includes, the visits it covers and its members — the ones billing or with a failed payment, as the Plans table counts them), what the plans bring in a month and a year, and the customers on them (with the ids manage_customer_plan takes: where each stands, in a sentence and as the badge the screen’s status filter uses — Draft, Billing, Payment failed, Paused, Cancelled or Not managed here — how they pay (the card they saved, or an invoice sent each time), since when, when it next bills, its card and when that expires, the account it is paid into and whether that needs reconnecting, who charges it, their own copy of what it includes, why its last charge failed, and when it was paused or ended and why). Pass a planId or a personId to see only those customers; for up to three, what each has billed comes too (read_subscription_get has all of it). Someone who only bills sees only their own customers’ plans.',
    input: z.object({
      planId: uuid.optional().describe('Only the customers on this plan'),
      personId: uuid.optional().describe('Only this customer’s plans'),
      includeStopped: z
        .boolean()
        .default(false)
        .describe('Also list plans the business has stopped selling'),
    }),
    autonomy: 'auto',
    permission: 'money.read',
  }),

  define({
    name: 'get_customer_link',
    description:
      'The customer’s own link, as Copy link gives it: to a sent invoice (where they pay it, or print or save a PDF), a sent estimate (where they approve it) or their plan (where they put a card on it). It is the whole address, on the business’s own domain when one is serving, the same link their text or email had. Anyone who has it can open that page, so give it only to the person asking, for them to paste where they talk to the customer. A draft has no link until it is sent, and a voided one or a plan that has ended has none. Ids from money_owed, customer_money, list_plans or get_money_document.',
    input: z.object({
      kind: z.enum(['invoice', 'estimate', 'plan']),
      id: uuid.describe('The invoiceId, the estimateId, or for a plan the subscriptionId'),
    }),
    autonomy: 'auto',
    permission: 'money.bill',
  }),
  // A signer's link is signed with the same link key, so it lives beside the customer's.
  define({
    name: 'get_signing_link',
    description:
      'A signer’s own link to a document out for signing, as Copy their link gives it on the document’s page in Documents: the whole address, on the business’s own domain when one is serving, the same link their email or text had. It opens the document as that signer (after a code sent to them, when the document asks for one), so give it only to the person asking, for them to pass to that one signer. To send it to the signer again instead, use do_document_remind. Once everyone has signed, it opens the signed copy. A voided, declined or expired document has no link. Each signer’s id is in read_document_get, under its signers.',
    input: z.object({
      signerId: uuid.describe('The signer’s id, from read_document_get'),
    }),
    autonomy: 'auto',
    permission: 'documents.send',
  }),

  // ---------- estimates and invoices (confirm) ----------
  define({
    name: 'write_estimate',
    description:
      'Write a new estimate for a customer (personId from search_customers), or change one that is still a draft (estimateId; read it with get_money_document first). Lines come from the catalogue or are typed as one-offs with a quantity and a price, and on a change can be taken off, added, or changed where they are; add a discount, the deposit to ask for when they say yes, a note and the lead it is for (a new one opened from a lead is with that lead’s owner, as the screen starts it). It can offer good, better and best: two or three options, each with a name and its own lines, and the customer picks one when they approve. On a change pass only what changes. It stays a draft: nothing goes to the customer until it is sent with send_estimate. An estimate an add-on built (get_money_document says builtIn) is changed with that add-on’s tools instead. Nothing is saved until the person says yes on the card.',
    input: z.object({
      estimateId: uuid.optional().describe('Leave out to write a new one'),
      personId: uuid.optional().describe('Who it is for. Needed for a new one'),
      ...documentFields,
      options: z
        .array(
          z.object({
            name: text(60).describe('What the customer reads: Good, Better, Best, or your own'),
            lines: z.array(Line).min(1).max(50).describe('Every line of this option, in order'),
          }),
        )
        .min(2)
        .max(3)
        .nullable()
        .optional()
        .describe(
          'Good, better, best: two or three options the customer picks one of, in the order they read. Pass them whole, and leave lines out. On a change this replaces every option; null goes back to one price (its first option’s lines, unless lines is given). Left out on a change, the options stay and lines, addLines, removeLines and changeLines change the first one. The discount and the deposit apply to whichever they pick',
        ),
      depositPercent: z
        .number()
        .min(0)
        .max(100)
        .optional()
        .describe('Asked for up front when they say yes, like 25. 0 asks for none'),
      depositDollars: dollars
        .optional()
        .describe('Asked for up front, as an amount instead of a percent. 0 asks for none'),
      goodUntil: localDay
        .nullable()
        .optional()
        .describe(
          'When it stops being good. Left out, it is worked out from the settings when sent',
        ),
    }),
    autonomy: 'confirm',
    permission: 'money.bill',
  }),
  define({
    name: 'manage_estimate',
    description:
      'Act on an estimate (id from customer_money, estimates_waiting or get_money_document). void: withdraw it — it keeps its number, the customer’s link says it was withdrawn, and it can’t be undone. record_yes: the customer said yes on the phone or in person; it is recorded in the person’s name, never as the customer’s own approval; when the estimate offers options, say which one they chose. make_invoice: turn a sent or approved estimate into a draft invoice, for the whole job or only its deposit, paid into the account named or the person’s usual one (send it afterwards with manage_invoice); one with options is invoiced once an option is picked. Sending an estimate is send_estimate. Nothing happens until the person says yes on the card.',
    input: z.object({
      estimateId: uuid,
      action: z.enum(['void', 'record_yes', 'make_invoice']),
      reason: text(500).optional().describe('void: why, kept with it'),
      name: text(120)
        .optional()
        .describe('record_yes: who said yes, as they gave it. Left out, the customer’s name'),
      note: text(500).optional().describe('record_yes: anything worth noting'),
      option: z
        .int()
        .min(1)
        .max(3)
        .optional()
        .describe(
          'record_yes: which option they chose, by its number in get_money_document, when the estimate offers options',
        ),
      bill: z
        .enum(['whole_job', 'deposit_only'])
        .default('whole_job')
        .describe(
          'make_invoice: every line (its deposit is asked for first), or only the deposit on its own',
        ),
      dueOn: localDay.optional().describe('make_invoice: when it is due. Left out, from the terms'),
      connectionId: uuid
        .optional()
        .describe(
          'make_invoice: the payment account it is paid into (get_settings with area payments). Left out, the person’s usual one',
        ),
    }),
    autonomy: 'confirm',
    permission: 'money.bill',
  }),
  define({
    name: 'write_invoice',
    description:
      'Write a new invoice for a customer (personId from search_customers), or change one that is still a draft (invoiceId; read it with get_money_document first). Lines come from the catalogue or are typed as one-offs with a quantity and a price, and on a change can be taken off, added, or changed where they are; add a discount, a note, the lead it is for (a new one opened from a lead is with that lead’s owner, as the screen starts it), when it is due (a date, or its own terms) and the payment account it is paid into, or that it is paid outside HandsFreeOS (payOutside: no Pay button). Invoice this visit, as a visit’s sheet does, with appointmentId: it is for the visit’s customer and deal, tied to the visit so it isn’t billed twice, and with a paid deposit it bills the balance, the visit’s price less the deposit. On a change pass only what changes. It stays a draft: nothing goes to the customer until it is sent with manage_invoice. Nothing is saved until the person says yes on the card.',
    input: z.object({
      invoiceId: uuid.optional().describe('Leave out to write a new one'),
      personId: uuid.optional().describe('Who it is for. Needed for a new one'),
      appointmentId: uuid
        .optional()
        .describe(
          'A new invoice for this visit (get_appointment), one customer’s: its customer, deal and price fill in unless given',
        ),
      ...documentFields,
      dueOn: localDay
        .nullable()
        .optional()
        .describe('When it is due. Left out, it is worked out from the terms when sent'),
      terms: z
        .enum(PAYMENT_TERMS)
        .nullable()
        .optional()
        .describe(
          'The invoice’s own terms, printed on it, as When it is due offers them, in place of a date. null goes back to the business’s terms',
        ),
      connectionId: uuid
        .optional()
        .describe(
          'The payment account it is paid into (get_settings with area payments). Left out, the person’s usual one',
        ),
      payOutside: z
        .boolean()
        .optional()
        .describe(
          'true: paid outside HandsFreeOS (Chase QuickAccept, cash at the counter), so no account and no Pay button on the customer’s page; record the payment with record_payment. false puts it back on an account',
        ),
    }),
    autonomy: 'confirm',
    permission: 'money.bill',
  }),
  define({
    name: 'manage_invoice',
    description:
      'send: send a draft invoice to the customer by email, text or both, with a line to go with it. It takes its number and its due date and is frozen — a mistake afterwards means voiding it and writing a new one. void: withdraw an invoice that should not be paid; it keeps its number, its reminders stop and the customer’s link says it was withdrawn; one with money paid on it is refunded first (refund_payment). A draft’s id is in customer_money or read_invoice_list with status draft, or came back from write_invoice; sent ones are also in money_owed, and get_money_document shows either. One already out is sent again by giving them its link (get_customer_link) in a text or email. Nothing happens until the person says yes on the card.',
    input: z.object({
      invoiceId: uuid,
      action: z.enum(['send', 'void']),
      channels: channels.default(['email']).describe('send: how the customer gets the link'),
      message: text(2000).optional().describe('send: a line to go out with the link'),
      reason: text(500).optional().describe('void: why, kept with it'),
    }),
    autonomy: 'confirm',
    permission: 'money.bill',
  }),

  // ---------- money going back (confirm, money.manage) ----------
  define({
    name: 'refund_payment',
    description:
      'Give money back on a payment the business took: everything still refundable on it, or part. Money leaves the business — a card payment goes back to the customer’s card through Stripe or Square, and cash or a cheque is written down as handed back. The invoice stays paid: a refund never puts it back on the bill. Pass the invoice (money_owed, customer_money or get_money_document) and, when it has more than one payment, which one (get_money_document lists them). Nothing is refunded until the person says yes on the card.',
    input: z.object({
      invoiceId: uuid,
      paymentId: uuid.optional().describe('Needed when the invoice has more than one payment'),
      amount: dollars.optional().describe('Leave out to refund everything still refundable'),
      reason: text(500).optional().describe('Why, kept with the refund'),
    }),
    autonomy: 'confirm',
    permission: 'money.manage',
  }),

  // ---------- plans the business sells, and the customers on them (confirm) ----------
  define({
    name: 'manage_plan',
    description:
      'The maintenance plans the business sells. create: a new plan (a name and a price). change: its name, price, how often it bills, what it includes, whether it is taxed, and the service its members are due and how often. stop_selling: take it off sale — anyone on it stays on it. sell_again: put it back on sale. Customers already on a plan keep the price and what they signed up for. Plan ids come from list_plans; service ids from get_settings with area services. Pass only what changes. Nothing is saved until the person says yes on the card.',
    input: z.object({
      action: z.enum(['create', 'change', 'stop_selling', 'sell_again']),
      planId: uuid.optional().describe('Every action but create'),
      name: text(160).optional(),
      description: text(2000).optional(),
      priceDollars: dollars.optional().describe('What it costs each time it bills'),
      interval: z
        .enum(['month', 'quarter', 'year'])
        .optional()
        .describe('How often it bills, with intervalCount'),
      intervalCount: z
        .int()
        .min(1)
        .max(36)
        .optional()
        .describe('Every how many: month with 6 bills every 6 months'),
      includes: z
        .array(text(200))
        .max(30)
        .optional()
        .describe('What the customer gets, a line each. Replaces the list there'),
      taxable: z.boolean().optional(),
      serviceId: uuid
        .nullable()
        .optional()
        .describe('The service members are due (get_settings with area services). null for none'),
      visitEveryMonths: z
        .int()
        .min(1)
        .max(60)
        .nullable()
        .optional()
        .describe('How often members are due that service, in months'),
    }),
    autonomy: 'confirm',
    permission: 'money.manage',
  }),
  define({
    name: 'manage_customer_plan',
    description:
      'A customer on a maintenance plan. start: put a customer (search_customers) on a plan the business sells (list_plans), paid one of two ways (howTheyPay): card, the default, waits until they put a card on it on their own page, and sendBy emails or texts them that link straight away; invoice sends them an invoice with its pay link on each bill date instead, from firstBillOn (today when left out), with the business’s usual reminders. Switching an existing plan between the two is do_subscription_set_collection. pause: nothing is charged until it is started again. resume: it bills again from the next cycle. cancel: nothing more is billed and it can’t be restarted (a new plan would be started instead). ask_for_card: email or text them the link to put a new card on it. The customer-plan id (subscriptionId) comes from list_plans or customer_money. Nothing happens until the person says yes on the card.',
    input: z.object({
      action: z.enum(['start', 'pause', 'resume', 'cancel', 'ask_for_card']),
      subscriptionId: uuid.optional().describe('Every action but start'),
      personId: uuid.optional().describe('start: the customer'),
      planId: uuid.optional().describe('start: the plan, from list_plans'),
      connectionId: uuid
        .optional()
        .describe(
          'start: the payment account it bills through (get_settings with area payments). Left out, the person’s usual one',
        ),
      howTheyPay: z
        .enum(['card', 'invoice'])
        .optional()
        .describe(
          'start: card (the default) charges the card they save each cycle; invoice sends them an invoice each cycle',
        ),
      firstBillOn: localDate
        .optional()
        .describe(
          'start: the first bill date, today or later (YYYY-MM-DD). Card: first charged then. Invoice: the first invoice goes then; left out, today',
        ),
      sendBy: channels
        .optional()
        .describe(
          'start (card only) and ask_for_card: how the card link goes to them. ask_for_card left out: email, else a text',
        ),
      message: text(2000).optional().describe('A line to go out with the card link'),
      reason: text(500).optional().describe('cancel: why, kept with it'),
    }),
    autonomy: 'confirm',
    permission: 'money.bill',
  }),

  // ---------- numbering, ways to pay and the balance (confirm, money.manage) ----------
  define({
    name: 'update_numbering_and_ways_to_pay',
    description:
      'How estimates and invoices are numbered — the letters in front (like INV-) and the next number, which only ever goes up — and which ways to pay the customer is offered on their page: bank transfer on or off. Card is always offered and can’t be turned off; cash and cheques are never offered on the customer’s page (they are written down by hand with record_payment). Read it first with get_settings (area payments) and pass only what changes. Nothing is saved until the person says yes on the card.',
    input: z.object({
      invoicePrefix: z
        .string()
        .trim()
        .max(12)
        .regex(/^[A-Za-z0-9-]*$/, 'Letters, numbers and hyphens.')
        .optional()
        .describe('Like INV-. An empty string numbers them bare'),
      invoiceNextNumber: z.int().min(1).max(1_000_000_000).optional(),
      estimatePrefix: z
        .string()
        .trim()
        .max(12)
        .regex(/^[A-Za-z0-9-]*$/, 'Letters, numbers and hyphens.')
        .optional()
        .describe('Like EST-. An empty string numbers them bare'),
      estimateNextNumber: z.int().min(1).max(1_000_000_000).optional(),
      offerBankTransfer: z.boolean().optional(),
    }),
    autonomy: 'confirm',
    permission: 'money.manage',
  }),
  define({
    name: 'update_auto_topup',
    description:
      'Automatic top-up of the business’s own HandsFreeOS balance (what texts, calls and AI replies come out of — not money customers pay): turn it on or off, the balance it tops up at (at or below it), and how much it adds each time. While it is on it charges the card on file by itself. Topping up now is do_wallet_top_up; adding or changing the card is the person’s own to do (settings_help with area usage). Read it first with get_settings (area usage). Nothing is saved until the person says yes on the card.',
    input: z.object({
      on: z.boolean().optional(),
      belowDollars: z
        .number()
        .min(0)
        .max(1_000_000)
        .optional()
        .describe('Top up when the balance gets down to this ($0 unless the person changed it)'),
      addDollars: z
        .number()
        .min(MIN_TOPUP_CENTS / 100)
        .max(1_000_000)
        .optional()
        .describe('How much each top-up adds; at least $10'),
    }),
    autonomy: 'confirm',
    permission: 'money.manage',
  }),
];
