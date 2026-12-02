import { describe, expect, it } from 'vitest';
import {
  APPEAL_DESK_WORDS,
  appealFeeSettled,
  appealTicketText,
  checkDraft,
  compareLegalName,
  einIsNew,
  einReadyOn,
  formatEin,
  hasBlockers,
  issuesFor,
  letterIssues,
  letterNameToUse,
  newEinSince,
  readingFromAnswer,
  taxIdRejection,
  TWILIO_HELP_ASK,
  twilioTicketLink,
  type A2pDraft,
  type IrsLetterReading,
} from '../src';

/** 30 Nov 2026, the day Burroughs Digital LLC's brand came back with 30795. */
const NOW = new Date('2026-11-30T22:00:00Z');
const letter = (over: Partial<IrsLetterReading> = {}): IrsLetterReading => ({
  kind: 'cp575',
  legalName: 'LONE STAR HVAC LLC',
  ein: '12-3456789',
  issuedOn: '2026-10-20',
  ...over,
});
const llc = { legalName: 'Lone Star HVAC LLC', businessType: 'llc', ein: '12-3456789' };

describe('how old the EIN is', () => {
  it('counts 90 days back from today, as a date that moves with the calendar', () => {
    expect(newEinSince(NOW)).toBe('2026-09-01');
    expect(newEinSince(new Date('2027-01-15T03:00:00Z'))).toBe('2026-10-17');
    expect(einReadyOn('2026-10-20')).toBe('2027-01-18');
    expect(einReadyOn('not a day')).toBeNull();
  });

  it('takes the letter’s date over the one typed', () => {
    expect(einIsNew({ einIssuedOn: '2026-09-01' }, NOW)).toBe(true);
    expect(einIsNew({ einIssuedOn: '2026-08-31' }, NOW)).toBe(false);
    expect(einIsNew({ einIssuedOn: '2019-04-02', irsLetter: letter() }, NOW)).toBe(true);
    expect(einIsNew({}, NOW)).toBe(false);
  });

  it('writes an EIN the way the IRS does', () => {
    expect(formatEin('123456789')).toBe('12-3456789');
    expect(formatEin(' 12-3456789 ')).toBe('12-3456789');
    expect(formatEin('12345')).toBeNull();
    expect(formatEin(null)).toBeNull();
  });
});

describe('the date on the IRS letter, or the letter itself, is needed', () => {
  it('stops a business with neither, and a date that isn’t one or hasn’t happened', () => {
    const none = letterIssues(llc, NOW);
    expect(none).toMatchObject([{ field: 'irsLetter', severity: 'blocker' }]);
    expect(none[0]!.message).toContain('date on your IRS letter');
    expect(letterIssues({ ...llc, einIssuedOn: '2026-02-30' }, NOW)[0]!.severity).toBe('blocker');
    expect(letterIssues({ ...llc, einIssuedOn: '2027-01-01' }, NOW)[0]!.message).toContain(
      'hasn’t happened',
    );
  });

  it('lets an old EIN go on its date alone, and asks a new one for the letter', () => {
    expect(letterIssues({ ...llc, einIssuedOn: '2019-04-02' }, NOW)).toEqual([]);
    const fresh = letterIssues({ ...llc, einIssuedOn: '2026-10-20' }, NOW);
    expect(fresh).toMatchObject([{ field: 'irsLetter', severity: 'blocker' }]);
    expect(fresh[0]!.message).toContain('EIN is new');
  });

  it('takes a tick that the EIN is more than 90 days old instead of the date, but not over a letter that says new', () => {
    expect(letterIssues({ ...llc, einOld: true }, NOW)).toEqual([]);
    expect(einIsNew({ einOld: true }, NOW)).toBe(false);
    expect(einIsNew({ einOld: true, einIssuedOn: '2026-10-20' }, NOW)).toBe(false);
    expect(einIsNew({ einOld: true, irsLetter: letter() }, NOW)).toBe(true);
    expect(letterIssues(llc, NOW)[0]!.message).toContain('more than 90 days old');
  });

  it('asks a sole proprietor for nothing', () => {
    expect(
      letterIssues({ legalName: 'Dale Ramsey', businessType: 'sole_proprietor' }, NOW),
    ).toEqual([]);
  });
});

describe('the name and EIN against the letter', () => {
  it('lets a matching letter through, a new EIN included', () => {
    expect(letterIssues({ ...llc, irsLetter: letter() }, NOW)).toEqual([]);
  });

  it('stops a wrong EIN, offering the letter’s', () => {
    const issues = letterIssues({ ...llc, ein: '12-3456780', irsLetter: letter() }, NOW);
    expect(issues).toMatchObject([
      { field: 'ein', severity: 'blocker', fix: { field: 'ein', value: '12-3456789' } },
    ]);
  });

  it('stops a different name and warns about punctuation, offering the letter’s in ordinary capitals', () => {
    const other = letterIssues({ ...llc, legalName: 'Lone Star Heating LLC', irsLetter: letter() });
    expect(other).toMatchObject([
      { field: 'legalName', severity: 'blocker', fix: { value: 'Lone Star HVAC LLC' } },
    ]);
    const commas = letterIssues({ ...llc, legalName: 'Lone Star HVAC, LLC', irsLetter: letter() });
    expect(commas).toMatchObject([{ field: 'legalName', severity: 'warning' }]);
  });

  it('turns away state paperwork and a page with no EIN', () => {
    expect(
      letterIssues({ ...llc, irsLetter: letter({ kind: 'state' }) }, NOW)[0]!.message,
    ).toContain('state’s paperwork');
    expect(letterIssues({ ...llc, irsLetter: letter({ ein: null }) }, NOW)).toMatchObject([
      { field: 'irsLetter', severity: 'blocker' },
    ]);
  });

  it('warns when a new EIN’s letter isn’t one Twilio takes by hand', () => {
    expect(letterIssues({ ...llc, irsLetter: letter({ kind: 'other_irs' }) }, NOW)).toMatchObject([
      { field: 'irsLetter', severity: 'warning' },
    ]);
  });

  it('compares names the way the IRS does', () => {
    expect(compareLegalName('Burroughs Digital LLC', 'BURROUGHS DIGITAL LLC')).toBe('same');
    expect(compareLegalName('Burroughs Digital, L.L.C.', 'BURROUGHS DIGITAL LLC')).toBe(
      'different',
    );
    expect(compareLegalName('Burroughs Digital, LLC', 'BURROUGHS DIGITAL LLC')).toBe('punctuation');
    expect(compareLegalName('Smith & Sons Inc', 'SMITH AND SONS INC')).toBe('punctuation');
    expect(letterNameToUse('BURROUGHS DIGITAL LLC')).toBe('Burroughs Digital LLC');
    expect(letterNameToUse('LONE STAR HVAC LLC', 'Lone Star Heating LLC')).toBe(
      'Lone Star HVAC LLC',
    );
    expect(letterNameToUse('SMITH AND SONS OF TEXAS INC', 'Smith & Sons')).toBe(
      'Smith and Sons of Texas INC',
    );
    expect(letterNameToUse('Already Written Inc')).toBe('Already Written Inc');
  });
});

describe('what the AI read', () => {
  it('keeps an EIN only when it’s nine digits and a date only when it’s one', () => {
    expect(
      readingFromAnswer({
        kind: 'cp575',
        legalName: '  BURROUGHS   DIGITAL LLC ',
        ein: '43 3195750',
        issuedOn: '2026-10-02',
      }),
    ).toEqual({
      kind: 'cp575',
      legalName: 'BURROUGHS DIGITAL LLC',
      ein: '43-3195750',
      issuedOn: '2026-10-02',
    });
    expect(
      readingFromAnswer({ kind: 'other', legalName: '', ein: '4319', issuedOn: 'October' }),
    ).toEqual({ kind: 'other', legalName: null, ein: null, issuedOn: null });
  });
});

describe('a brand turned down over its EIN', () => {
  it('knows Twilio’s reasons for it', () => {
    expect(taxIdRejection('30795: Tax ID data mismatch')).toBe(true);
    expect(
      taxIdRejection(
        'Brand Registration Feedback: The submitted legal company name does not match with US EIN',
      ),
    ).toBe(true);
    expect(taxIdRejection('The website could not be reached')).toBe(false);
    expect(taxIdRejection(null)).toBe(false);
  });

  it('writes Twilio the request with everything its support needs', () => {
    const t = appealTicketText({
      businessName: 'Lone Star HVAC',
      legalName: 'Lone Star HVAC LLC',
      ein: '12-3456789',
      brandSid: 'BNbrandtest',
      accountSid: 'ACsubtest',
      letterKind: 'cp575',
      issuedOn: '2026-10-20',
      automatic: true,
    });
    expect(t.forTwilio).toContain('identity status appeal');
    expect(t.forTwilio).toContain('Brand SID: BNbrandtest');
    expect(t.forTwilio).toContain('Subaccount SID: ACsubtest');
    expect(t.forTwilio).toContain('EIN: 12-3456789');
    expect(t.forTwilio).toContain('October 20, 2026');
    expect(t.body).toContain('opened on its own');
  });
});

describe('the whole check', () => {
  const good: A2pDraft = { ...llc, einIssuedOn: '2019-04-02' };
  it('holds the letter, a Social Security number and a suffix that says another kind', () => {
    const mismatch = checkDraft({ ...good, ein: '12-3456780', irsLetter: letter() }, 'Lone Star');
    expect(issuesFor(mismatch, 'ein').some((i) => i.fix?.value === '12-3456789')).toBe(true);
    expect(hasBlockers(issuesFor(checkDraft({ ...good, ein: '123-45-6789' }, 'X'), 'ein'))).toBe(
      true,
    );
    expect(
      issuesFor(checkDraft({ ...good, legalName: 'Lone Star HVAC Inc' }, 'X'), 'businessType'),
    ).toMatchObject([{ severity: 'warning' }]);
  });
});

describe('filing an appeal with Twilio (staff)', () => {
  it('opens Twilio’s ticket form with the subject and the words already in it', () => {
    const words =
      'Hello, please manually verify this brand.\n\nLegal name: Lone Star HVAC LLC\nWe understand the $10 fee.';
    const link = new URL(twilioTicketLink('Lone Star HVAC LLC', words));
    expect(link.origin + link.pathname).toBe('https://help.twilio.com/submit');
    expect(link.searchParams.get('subject')).toBe(
      'Manual identity status appeal for A2P 10DLC brand (30795): Lone Star HVAC LLC',
    );
    // Line breaks, the dollar sign and the apostrophes come through as written.
    expect(link.searchParams.get('description')).toBe(words);
  });

  it('names the subaccount and what to ask Twilio’s Assistant in the steps', () => {
    const steps = APPEAL_DESK_WORDS.steps('AC123');
    expect(steps.join(' ')).toContain('pick subaccount AC123');
    expect(steps.join(' ')).toContain(TWILIO_HELP_ASK);
    expect(APPEAL_DESK_WORDS.steps(null).join(' ')).toContain('(not set up)');
  });

  it('lets staff file it once the $10 is paid, waived, or there was none', () => {
    expect(appealFeeSettled('paid')).toBe(true);
    expect(appealFeeSettled('waived')).toBe(true);
    expect(appealFeeSettled(null)).toBe(true);
    expect(appealFeeSettled('pending')).toBe(false);
    expect(appealFeeSettled('failed')).toBe(false);
  });
});
