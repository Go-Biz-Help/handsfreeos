/**
 * Low volume or Standard (owner, 30 Nov 2026): what each plan costs to start and each month, which plan a send
 * registers when the caller doesn't say, and what a registration sent before the choice already is.
 */
import { describe, expect, it } from 'vitest';
import {
  brandWentLowVolume,
  campaignMonthLine,
  registeredCampaignPlan,
  TEXTING_PLANS,
  textingFeeLines,
  textingFeeTotal,
  textingPlanFor,
} from '../src/money/texting-fees';

const nothing = { brandSent: false, brandPaid: false, vettingPaid: false, campaignCovered: false };
const keys = (lines: { key: string }[]) => lines.map((l) => l.key);

describe('the two texting plans', () => {
  it('prices Low volume at $1.50 a month and Standard at $10, with the vetting only on Standard', () => {
    expect(campaignMonthLine('low_volume').cents).toBe(150);
    expect(campaignMonthLine('standard').cents).toBe(1_000);
    expect(campaignMonthLine('low_volume').key).toBe('campaign_month');
    expect(TEXTING_PLANS.low_volume.vetting).toBe(false);
    expect(TEXTING_PLANS.standard.vetting).toBe(true);

    // Whatever the volume says, the plan picked decides the vetting.
    const low = textingFeeLines({
      ...nothing,
      monthlyVolume: '10000_100000',
      textingPlan: 'low_volume',
    });
    expect(keys(low)).toEqual(['brand', 'campaign_vetting']);
    expect(textingFeeTotal(low)).toBe(1_950);
    const standard = textingFeeLines({
      ...nothing,
      monthlyVolume: 'under_1000',
      textingPlan: 'standard',
    });
    expect(keys(standard)).toEqual(['brand', 'secondary_vetting', 'campaign_vetting']);
    expect(textingFeeTotal(standard)).toBe(6_100);
    // A brand already sent has its fees behind it, on either plan.
    expect(
      keys(
        textingFeeLines({
          ...nothing,
          brandSent: true,
          monthlyVolume: 'under_1000',
          textingPlan: 'standard',
        }),
      ),
    ).toEqual(['campaign_vetting']);
  });

  it('gives a caller that doesn’t say the plan its volume points to', () => {
    expect(textingPlanFor({ monthlyVolume: 'under_1000' })).toBe('low_volume');
    expect(textingPlanFor({ monthlyVolume: '1000_10000' })).toBe('standard');
    expect(textingPlanFor({ monthlyVolume: '1000_10000', textingPlan: 'low_volume' })).toBe(
      'low_volume',
    );
    expect(textingPlanFor({ monthlyVolume: 'under_1000', textingPlan: 'standard' })).toBe(
      'standard',
    );
  });

  it('reads a registration sent before the choice as a Standard campaign, its brand by its volume', () => {
    expect(registeredCampaignPlan({ monthlyVolume: 'under_1000' })).toBe('standard');
    expect(registeredCampaignPlan({ textingPlan: 'low_volume' })).toBe('low_volume');
    expect(registeredCampaignPlan(null)).toBe('standard');
    expect(brandWentLowVolume({ monthlyVolume: 'under_1000' })).toBe(true);
    expect(brandWentLowVolume({ monthlyVolume: 'over_100000' })).toBe(false);
    expect(brandWentLowVolume({ monthlyVolume: 'under_1000', textingPlan: 'standard' })).toBe(
      false,
    );
  });
});
