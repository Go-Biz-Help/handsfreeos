/**
 * How often a plan bills, in Square's words. Square names only a few rhythms; every Square plan that wasn't yearly
 * used to be made monthly, so a quarterly plan would have billed every month.
 */
import { describe, expect, it } from 'vitest';
import {
  addPlanMonths,
  nextPlanBillOn,
  planDayBefore,
  planMonths,
  planPeriodWords,
  squareCadenceOf,
} from '../src/money/plan-cadence';

describe('a plan’s rhythm at Square', () => {
  it('names monthly, quarterly and yearly plans as Square does', () => {
    expect(squareCadenceOf('month', 1)).toBe('MONTHLY');
    expect(squareCadenceOf('quarter', 1)).toBe('QUARTERLY');
    expect(squareCadenceOf('month', 3)).toBe('QUARTERLY');
    expect(squareCadenceOf('year', 1)).toBe('ANNUAL');
  });

  it('names the other whole-month rhythms Square has', () => {
    expect(squareCadenceOf('month', 2)).toBe('EVERY_TWO_MONTHS');
    expect(squareCadenceOf('month', 4)).toBe('EVERY_FOUR_MONTHS');
    expect(squareCadenceOf('quarter', 2)).toBe('EVERY_SIX_MONTHS');
    expect(squareCadenceOf('month', 12)).toBe('ANNUAL');
    expect(squareCadenceOf('year', 2)).toBe('EVERY_TWO_YEARS');
  });

  it('has no name for a rhythm Square can’t bill, rather than the nearest one', () => {
    expect(squareCadenceOf('month', 5)).toBeNull();
    expect(squareCadenceOf('quarter', 3)).toBeNull();
    expect(squareCadenceOf('year', 3)).toBeNull();
  });

  it('counts a cycle in months', () => {
    expect(planMonths('quarter', 2)).toBe(6);
    expect(planMonths('year', 1)).toBe(12);
    expect(planMonths('month', 0)).toBe(1);
  });
});

describe('the days a plan billed by invoice falls on', () => {
  it('counts whole months from its first bill, back on the 31st after a short month', () => {
    expect(addPlanMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addPlanMonths('2026-01-31', 2)).toBe('2026-03-31');
    expect(addPlanMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addPlanMonths('2026-11-05', 2)).toBe('2027-01-05');
    expect(addPlanMonths('2026-12-15', 12)).toBe('2027-12-15');
  });

  it('finds its next bill after a day, skipping the ones that passed', () => {
    const monthly = { interval: 'month', intervalCount: 1 } as const;
    expect(nextPlanBillOn('2026-01-31', monthly, '2026-01-31')).toBe('2026-02-28');
    expect(nextPlanBillOn('2026-01-31', monthly, '2026-02-28')).toBe('2026-03-31');
    expect(nextPlanBillOn('2026-01-31', monthly, '2026-03-31', { onOrAfter: true })).toBe(
      '2026-03-31',
    );
    // Months asleep: the next one from today, never one for each bill missed.
    expect(nextPlanBillOn('2026-01-10', monthly, '2026-06-20')).toBe('2026-07-10');
    expect(
      nextPlanBillOn('2026-01-10', { interval: 'quarter', intervalCount: 1 }, '2026-01-10'),
    ).toBe('2026-04-10');
    expect(nextPlanBillOn('2026-03-01', { interval: 'year', intervalCount: 1 }, '2027-02-01')).toBe(
      '2027-03-01',
    );
  });

  it('says what one invoice covers in plain words', () => {
    expect(planPeriodWords('2026-12-01', planDayBefore('2027-01-01'))).toBe(
      'Dec 1 to Dec 31, 2026',
    );
    expect(planPeriodWords('2026-12-15', planDayBefore('2027-01-15'))).toBe(
      'Dec 15, 2026 to Jan 14, 2027',
    );
    expect(planPeriodWords('2026-11-05', planDayBefore('2026-12-05'))).toBe('Nov 5 to Dec 4, 2026');
    expect(planDayBefore('2026-03-01')).toBe('2026-02-28');
  });
});
