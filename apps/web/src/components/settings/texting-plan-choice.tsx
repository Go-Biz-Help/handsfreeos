'use client';

import {
  campaignMonthLine,
  money,
  TEXTING_PLANS,
  textingFeeLines,
  textingFeeTotal,
  type TextingFeesPaidFor,
  type TextingPlan,
} from '@hfos/core';
import { cn } from '@/lib/utils';

/** What starting costs before anything has gone: the carriers' list prices, shown when the wizard has no fees. */
const NOTHING_SENT: TextingFeesPaidFor = {
  brandSent: false,
  brandPaid: false,
  vettingPaid: false,
  campaignCovered: false,
};

interface PlanFacts {
  readonly perDay: string;
  readonly perDayDetail: string;
  readonly speed: string;
  readonly speedDetail: string;
  readonly check: string;
  readonly checkDetail: string;
}

/**
 * What a box says. A Standard campaign on a brand that already went without the carriers' check keeps that brand's
 * limits (about 6,000 a day, 12 a second) until Twilio vets it, so the box says that rather than promise more.
 */
function factsOf(plan: TextingPlan, paidFor: TextingFeesPaidFor): PlanFacts {
  const info = TEXTING_PLANS[plan];
  if (plan === 'low_volume')
    return {
      perDay: info.perDay,
      perDayDetail: info.perDayDetail,
      speed: info.speed,
      speedDetail: info.speedDetail,
      check: 'Just the campaign review',
      checkDetail: paidFor.brandSent
        ? 'Your business is already registered'
        : 'Skips the $41.50 business check',
    };
  if (paidFor.brandLowVolume)
    return {
      perDay: TEXTING_PLANS.low_volume.perDay,
      perDayDetail: 'Your business was registered as low volume, so this stays until it’s checked',
      speed: 'About 12 a second',
      speedDetail: '4 a second to each carrier',
      check: 'Campaign review',
      checkDetail:
        'More texts a day needs the carriers’ business check. Ask HandsFreeOS to arrange it',
    };
  return {
    perDay: info.perDay,
    perDayDetail: info.perDayDetail,
    speed: info.speed,
    speedDetail: info.speedDetail,
    check: paidFor.brandSent ? 'Campaign review' : 'Campaign review + business check',
    checkDetail: paidFor.brandSent
      ? 'Your business is already registered'
      : '$41.50 once. Small businesses often score low',
  };
}

/**
 * "How much will you text?": Low volume or Standard, side by side (owner, 30 Nov 2026). Each box carries what it
 * costs to start (worked out from what is already sent or paid for, like the last step's price), its month, and
 * the limits that come with it, so the business picks knowing the difference. Toll-free numbers have no plan.
 */
export function TextingPlanChoice({
  value,
  onChange,
  paidFor,
  monthlyVolume,
}: {
  value: TextingPlan;
  onChange: (next: TextingPlan) => void;
  /** What is already sent or paid for; null shows the carriers' prices for a first registration. */
  paidFor: TextingFeesPaidFor | null;
  monthlyVolume: string;
}) {
  // HandsFreeOS's own business pays nothing, but the boxes still show what the plans cost.
  const base: TextingFeesPaidFor = paidFor ? { ...paidFor, ours: false } : NOTHING_SENT;
  return (
    <div className="@container space-y-3" data-testid="a2p-plan">
      <div>
        <p className="text-[14.5px] font-semibold">How much will you text?</p>
        <p className="text-[13px] text-text-2">
          Both send the same kinds of texts. The difference is how many a day, how fast, and the
          price.
        </p>
      </div>
      <div
        role="radiogroup"
        aria-label="How much you will text"
        className="grid gap-3 @lg:grid-cols-2"
      >
        {(['low_volume', 'standard'] as const).map((plan) => {
          const info = TEXTING_PLANS[plan];
          const facts = factsOf(plan, base);
          const start = textingFeeTotal(
            textingFeeLines({ ...base, monthlyVolume, textingPlan: plan }),
          );
          const month = campaignMonthLine(plan).cents;
          const selected = value === plan;
          return (
            <button
              key={plan}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(plan)}
              data-testid={`plan-${plan}`}
              className={cn(
                'flex flex-col rounded-card border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                selected
                  ? 'border-accent bg-accent-soft ring-1 ring-accent'
                  : 'border-border bg-card hover:bg-card-2',
              )}
            >
              <span className="flex flex-wrap items-center gap-2.5">
                <span
                  aria-hidden
                  className={cn(
                    'inline-flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full border-[1.5px]',
                    selected ? 'border-accent' : 'border-border-strong',
                  )}
                >
                  {selected ? <span className="h-2.5 w-2.5 rounded-full bg-accent" /> : null}
                </span>
                <span className="text-base font-bold">{info.name}</span>
                {plan === 'low_volume' ? (
                  <span className="ml-auto whitespace-nowrap rounded-full bg-success-soft px-2 py-0.5 text-[11.5px] font-semibold text-success-text">
                    Fits most businesses
                  </span>
                ) : null}
              </span>
              <span className="mt-3 text-[26px] font-bold leading-tight">
                {money(month)} <span className="text-sm font-medium text-text-2">a month</span>
              </span>
              <span className="mb-3 text-[12.5px] text-text-2">
                {start > 0 ? `${money(start)} to start, once` : 'Nothing more to start'}
              </span>
              <span className="flex flex-col divide-y divide-border border-t border-border">
                <Fact label="Texts a day" value={facts.perDay} detail={facts.perDayDetail} />
                <Fact label="Speed" value={facts.speed} detail={facts.speedDetail} />
                <Fact label="Carrier check" value={facts.check} detail={facts.checkDetail} />
                <Fact label="First year" value={money(start + 12 * month)} />
              </span>
              <span className="mt-2.5 rounded-control bg-card-2 px-3 py-2 text-[12.5px] text-text-2">
                <span className="font-semibold text-text">Good for</span> {info.goodFor}.
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-[12.5px] leading-relaxed text-text-3">
        A long text counts as 2 or 3. You can move up to Standard later; it means a new carrier
        review. Prices are what the carriers charge, passed on with nothing added.
      </p>
    </div>
  );
}

function Fact({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <span className="flex flex-col py-2">
      <span className="text-[11.5px] font-semibold uppercase tracking-wide text-text-3">
        {label}
      </span>
      <span className="text-[13.5px] font-semibold">{value}</span>
      {detail ? <span className="text-[12.5px] text-text-2">{detail}</span> : null}
    </span>
  );
}
