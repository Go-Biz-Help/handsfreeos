/**
 * What registering a local number for texting costs a business (0105). Browser-safe: the registration wizard
 * shows these lines before anything is sent, the command writes them down, and the worker puts them on the
 * Stripe page and the card.
 *
 * **Passed on at cost.** Every line is what The Campaign Registry and the carriers charge HandsFreeOS for the
 * business's 10DLC registration, with nothing added:
 *
 *   brand registration    $4.50   once, when the brand is first registered
 *   secondary vetting     $41.50  once, with the brand, for the Standard plan only
 *   campaign vetting      $15     each time the campaign goes to the carriers, a resubmission included
 *   campaign              $1.50 (Low volume) or $10 (Standard) a month, from the month the carriers approve it
 *   hand check of the EIN $10     only when a brand turned down over a new EIN is appealed (irs-letter.ts)
 *
 * **The business picks its plan (owner, 30 Nov 2026).** Low volume is a Low-Volume Standard brand (no secondary
 * vetting) with Twilio's Low Volume Mixed campaign (`LOW_VOLUME`): about 6,000 texts a day, 2,000 of them to T-Mobile,
 * at 3.75 a second. Standard is a vetted brand with a Standard campaign: limits and speed set by the brand's Trust
 * Score. Prices and limits are Twilio's, checked on help.twilio.com on 30 Nov 2026 (fees since 1 Aug 2025).
 *
 * Toll-free verification costs nothing, so it has no lines.
 *
 * The first three are paid before the registration goes to the carriers; nothing is sent until they are. The
 * campaign's month is charged to the card that paid them, on the day each month starts.
 */

export type TextingFeeKey =
  'brand' | 'secondary_vetting' | 'campaign_vetting' | 'campaign_month' | 'brand_appeal';

export interface TextingFeeLine {
  readonly key: TextingFeeKey;
  readonly name: string;
  readonly detail: string;
  readonly cents: number;
}

export const TEXTING_FEES: Readonly<Record<TextingFeeKey, TextingFeeLine>> = {
  brand: {
    key: 'brand',
    name: 'Brand registration',
    detail: 'Once. The Campaign Registry records your business for texting.',
    cents: 450,
  },
  secondary_vetting: {
    key: 'secondary_vetting',
    name: 'Brand vetting',
    detail: 'Once. The carriers check businesses that text 1,000 or more a month.',
    cents: 4_150,
  },
  campaign_vetting: {
    key: 'campaign_vetting',
    name: 'Campaign review',
    detail: 'Each time your texting campaign goes to the carriers, a resubmission included.',
    cents: 1_500,
  },
  campaign_month: {
    key: 'campaign_month',
    name: 'Texting campaign',
    detail: 'Every month from approval, while your campaign is registered.',
    cents: 1_000,
  },
  // Twilio's hand check of a brand turned down over a new EIN (30 Nov 2026, core's irs-letter.ts). A new EIN pays it
  // with the registration, so the appeal can go the moment the brand fails; unused, it goes onto the balance.
  brand_appeal: {
    key: 'brand_appeal',
    name: 'Twilio’s hand check of your EIN',
    detail:
      'Once, because your EIN is new: if the carriers turn your brand down over it, Twilio checks your IRS letter by hand, and keeps this even if it says no. If they approve it without that, it goes onto your balance.',
    cents: 1_000,
  },
};

/** How much a business texts, as the carriers register it: what its brand and campaign are, and what they cost. */
export type TextingPlan = 'low_volume' | 'standard';

export interface TextingPlanInfo {
  readonly key: TextingPlan;
  readonly name: string;
  /** The campaign's month, from approval. */
  readonly monthCents: number;
  /** The carriers' check of the business, once, with the brand: only Standard has it. */
  readonly vetting: boolean;
  /** Texts a day, said plainly, and the T-Mobile cap behind it. */
  readonly perDay: string;
  readonly perDayDetail: string;
  /** How fast they go out. */
  readonly speed: string;
  readonly speedDetail: string;
  readonly goodFor: string;
}

/**
 * The two plans a local number is registered on, said the way the wizard's boxes and the Assistant say them. One
 * copy, so a price or a limit changes in one place. Limits are per business (per EIN), across all its numbers.
 */
export const TEXTING_PLANS: Readonly<Record<TextingPlan, TextingPlanInfo>> = {
  low_volume: {
    key: 'low_volume',
    name: 'Low volume',
    monthCents: 150,
    vetting: false,
    perDay: 'Up to about 6,000',
    perDayDetail: '2,000 of them to T-Mobile phones',
    speed: 'About 4 a second',
    speedDetail: '75 a minute to each carrier',
    goodFor: 'replies, reminders, follow-ups and the odd offer',
  },
  standard: {
    key: 'standard',
    name: 'Standard',
    monthCents: TEXTING_FEES.campaign_month.cents,
    vetting: true,
    perDay: '2,000 to 200,000 to T-Mobile',
    perDayDetail: 'Set by the score the carriers give you',
    speed: '12 to 225 a second',
    speedDetail: 'Also set by your score',
    goodFor: 'big lists, or blasts that must all go out within minutes',
  },
};

/**
 * The plan a new send registers: the one picked, or, for a caller that didn't say (an older client, a direct
 * call), the one its volume points to, as the brand's vetting was decided before the choice existed.
 */
export function textingPlanFor(b: {
  readonly textingPlan?: TextingPlan | null;
  readonly monthlyVolume?: string;
}): TextingPlan {
  return b.textingPlan ?? (b.monthlyVolume === 'under_1000' ? 'low_volume' : 'standard');
}

/**
 * What a campaign already sent is, from its stored details. Campaigns sent before the choice (30 Nov 2026) were all
 * Standard campaigns, whatever the volume, so a submission without a plan is Standard.
 */
export function registeredCampaignPlan(submission: unknown): TextingPlan {
  const plan = (submission as { textingPlan?: unknown } | null)?.textingPlan;
  return plan === 'low_volume' ? 'low_volume' : 'standard';
}

/**
 * Whether a brand already sent skipped the carriers' check (a Low-Volume Standard brand), from its stored details:
 * before the choice, the brand skipped it when the business texted under 1,000 a month.
 */
export function brandWentLowVolume(submission: unknown): boolean {
  const b = (submission ?? {}) as { textingPlan?: TextingPlan; monthlyVolume?: string };
  return textingPlanFor(b) === 'low_volume';
}

/** A month of the campaign on a plan: what the card is charged each month from approval. */
export function campaignMonthLine(plan: TextingPlan): TextingFeeLine {
  const line = TEXTING_FEES.campaign_month;
  return plan === 'low_volume'
    ? { ...line, name: 'Texting campaign, low volume', cents: TEXTING_PLANS.low_volume.monthCents }
    : line;
}

/** A month of a Standard campaign. Prefer `campaignMonthLine(plan).cents`, which knows the plan. */
export const TEXTING_CAMPAIGN_MONTH_CENTS = TEXTING_FEES.campaign_month.cents;

/**
 * What the business has already sent or paid for, which is what decides what a send costs now. Worked out from
 * the registration's steps and the fees paid (or let through) before: `phone.setup_status` returns it, so the
 * wizard shows the same price the command charges.
 */
export interface TextingFeesPaidFor {
  /** The brand reached The Campaign Registry: its fees are behind it, whatever they were. */
  readonly brandSent: boolean;
  /** A fee for the brand was paid, though the brand hasn't gone yet. */
  readonly brandPaid: boolean;
  /** The brand's vetting was paid. */
  readonly vettingPaid: boolean;
  /** The campaign's next send is paid for: a review paid since the campaign last went to the carriers. */
  readonly campaignCovered: boolean;
  /** HandsFreeOS's own business (`workspaces.is_platform`): the carriers' fees are ours, so it's never charged. */
  readonly ours?: boolean;
  /**
   * The brand already reached the carriers without their check (Low-Volume Standard). A Standard campaign on it
   * keeps the low-volume limits until Twilio vets the brand, which only its support can start.
   */
  readonly brandLowVolume?: boolean;
  /** The carriers approved the brand, so Twilio's hand check of its EIN can't be needed. */
  readonly brandApproved?: boolean;
  /** Twilio's hand check is paid for and not used yet (`unusedAppealFees`), so a new EIN isn't charged it again. */
  readonly appealPaid?: boolean;
}

/**
 * What sending a local registration now costs. The rule the command charges by and the wizard shows:
 *
 * - the brand, until it has gone or been paid for (a brand is registered once);
 * - its vetting, when it hasn't gone yet and the plan is Standard, unless paid already;
 * - the campaign's review, unless the send it is about is already paid for: a new campaign, or one the carriers
 *   turned down, goes again and is reviewed again;
 * - Twilio's hand check of the EIN, when the EIN is new (`einIsNew`, from the IRS letter) and the brand isn't
 *   approved, unless one is paid and unused (the owner, 30 Nov 2026): the carriers almost always turn a new EIN's
 *   brand down, and paid up front, its appeal goes to Twilio the moment they do. Unused, it goes onto the balance
 *   when the brand is approved (`creditUnusedAppeal`).
 *
 * An unpaid fee from an earlier send isn't added on: anything still unpaid is simply still owed here. HandsFreeOS's
 * own business owes nothing.
 */
export function textingFeeLines(
  input: TextingFeesPaidFor & {
    readonly monthlyVolume: string;
    readonly textingPlan?: TextingPlan | null;
    /** The EIN is under 90 days old (`einIsNew`), and the business isn't a sole proprietor. */
    readonly einNew?: boolean;
  },
): TextingFeeLine[] {
  if (input.ours) return [];
  const lines: TextingFeeLine[] = [];
  if (!input.brandSent && !input.brandPaid) lines.push(TEXTING_FEES.brand);
  if (!input.brandSent && !input.vettingPaid && TEXTING_PLANS[textingPlanFor(input)].vetting)
    lines.push(TEXTING_FEES.secondary_vetting);
  if (!input.campaignCovered) lines.push(TEXTING_FEES.campaign_vetting);
  if (input.einNew && !input.brandApproved && !input.appealPaid)
    lines.push(TEXTING_FEES.brand_appeal);
  return lines;
}

export const textingFeeTotal = (lines: readonly { readonly cents: number }[]): number =>
  lines.reduce((n, l) => n + l.cents, 0);
