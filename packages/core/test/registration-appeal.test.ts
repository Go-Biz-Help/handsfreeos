/**
 * A texting brand turned down over its legal name or EIN (Twilio's 30795), and the IRS letter that answers it (the
 * owner, 30 Nov 2026, after Burroughs Digital LLC's new EIN failed the carriers' check).
 *
 * The worker keeps the letter with what the AI read off it (`registration.record_letter`). A letter that disagrees with
 * what was sent means a typo, fixed for free, so it can't be appealed. One that agrees can: a ticket for HandsFreeOS
 * staff, with its $10 as a texting fee they wait for before filing with Twilio. With a new EIN's letter sent alongside
 * the registration, the appeal opens on its own when the brand fails. The brand approved closes it. A new EIN pays the
 * $10 with the registration, so that appeal uses it, and the brand approved without one puts it on the balance.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { HfosError } from '../src/errors';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type {
  CommandDef,
  HumanActor,
  QueryDef,
  RequestMeta,
  SystemActor,
} from '../src/kernel/types';
import type { IrsLetterReading } from '../src/messaging/irs-letter';
import { allGreen } from './registration-green';
import {
  organizationCreate,
  phoneSetupStatus,
  registrationAppealForStaff,
  registrationAppealGet,
  registrationAppealMarkSent,
  registrationAppealRequest,
  registrationAppealTurnDown,
  registrationLetterGet,
  registrationRecordLetter,
  registrationSubmit,
  registrationUpdateStatus,
  textingFeeRecordOutcome,
} from '../src/server';

const db = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = (): RequestMeta => ({ correlationId: randomUUID(), channel: 'test' });
const run = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeCommand(db(), cmd, input, human(u), meta()).then((r) => r.output);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(db(), q, input, human(u), meta());

async function expectRule(fn: () => Promise<unknown>, rule: string) {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HfosError);
    expect((e as HfosError).rule ?? (e as HfosError).code).toBe(rule);
    return e as HfosError;
  }
  throw new Error(`expected ${rule}, but the call succeeded`);
}

const REASON =
  'Brand Registration Feedback: The submitted legal company name does not match with US EIN';
/** A day `n` days before today, as the letter would print it. */
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

let owner: TestUser;
let staff: TestUser;
let outsider: TestUser;

interface Biz {
  wsId: string;
  orgId: string;
}
const systemOf = (b: Biz): SystemActor => ({
  type: 'system',
  workspaceId: b.wsId,
  organizationId: b.orgId,
});
const asWorker = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
  b: Biz,
) => executeCommand(testDbs().worker.db, cmd, input, systemOf(b), meta()).then((r) => r.output);

async function freshBusiness(name: string): Promise<Biz> {
  const org = await run(organizationCreate, { businessName: name }, owner);
  return { wsId: org.workspaceId, orgId: org.organizationId };
}

/** The profile, trust product and brand as the carriers left them, with what was sent. */
async function chain(b: Biz, submission: Record<string, unknown>, brandStatus = 'rejected') {
  const ids: Record<string, string> = {};
  let previous: string | null = null;
  for (const [kind, sid, status] of [
    ['a2p_customer_profile', 'BUprofiletest', 'rejected'],
    ['a2p_trust_product', 'BUproducttest', 'rejected'],
    ['a2p_brand', 'BNbrandtest', brandStatus],
  ] as const) {
    const inserted: { id: string }[] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.telephony_registrations
            (workspace_id, kind, status, submission, provider_sid, rejection_reason, submitted_at, depends_on_id)
          values (${b.wsId}, ${kind}, ${status}, ${JSON.stringify(submission)}::jsonb, ${sid},
            ${status === 'rejected' && kind === 'a2p_brand' ? REASON : null}, now(), ${previous})
          returning id`,
    );
    const id = inserted[0]!.id;
    ids[kind] = id;
    previous = id;
  }
  return ids;
}

async function letter(b: Biz, reading: IrsLetterReading) {
  const letterId = randomUUID();
  return asWorker(
    registrationRecordLetter,
    {
      workspaceId: b.wsId,
      letterId,
      objectPath: `${b.wsId}/registration-letters/${letterId}/letter.pdf`,
      name: 'CP575.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 48_000,
      reading,
      uploadedBy: owner.id,
    },
    b,
  );
}

const statuses = async (b: Biz) =>
  Object.fromEntries(
    (
      await rows<{ kind: string; status: string }>(
        admin(),
        sql`select kind, status from app.telephony_registrations where workspace_id = ${b.wsId}`,
      )
    ).map((r) => [r.kind, r.status]),
  );

beforeAll(async () => {
  [owner, staff, outsider] = await Promise.all([
    createTestUser('appeal-owner'),
    createTestUser('appeal-staff'),
    createTestUser('appeal-outsider'),
  ]);
  await admin().execute(
    sql`insert into platform.staff (user_id, role) values (${staff.id}, 'agent')
        on conflict (user_id) do update set role = 'agent', status = 'active'`,
  );
});
afterAll(closeTestDbs);

describe('an appeal the business asks for', () => {
  it('is refused without a letter, or with one that disagrees, and opens a ticket with its $10 when it matches', async () => {
    const b = await freshBusiness('Appeal HVAC');
    const ids = await chain(b, {
      legalName: 'Appeal HVAC LLC',
      businessType: 'llc',
      ein: '12-3456789',
      einIssuedOn: daysAgo(40),
    });
    await expectRule(
      () => run(registrationAppealRequest, { workspaceId: b.wsId }, owner),
      'appeal_needs_letter',
    );
    await letter(b, {
      kind: 'state',
      legalName: 'APPEAL HVAC LLC',
      ein: null,
      issuedOn: daysAgo(45),
    });
    await expectRule(
      () => run(registrationAppealRequest, { workspaceId: b.wsId }, owner),
      'appeal_wrong_letter',
    );
    await letter(b, {
      kind: 'cp575',
      legalName: 'APPEAL HVAC LLC',
      ein: '12-3456780',
      issuedOn: daysAgo(40),
    });
    const typo = await expectRule(
      () => run(registrationAppealRequest, { workspaceId: b.wsId }, owner),
      'appeal_mismatch',
    );
    expect(typo.message).toContain('12-3456780');

    const right = await letter(b, {
      kind: 'cp575',
      legalName: 'APPEAL HVAC LLC',
      ein: '12-3456789',
      issuedOn: daysAgo(40),
    });
    expect((await ask(registrationLetterGet, { workspaceId: b.wsId }, owner)).letter).toMatchObject(
      { letterId: right.letterId, reading: { ein: '12-3456789' } },
    );
    const asked = await run(
      registrationAppealRequest,
      { workspaceId: b.wsId, letterId: right.letterId },
      owner,
    );
    expect(asked.fee).toMatchObject({ amountCents: 1000 });
    expect(asked.ticketNumber).toBeGreaterThan(0);
    expect((await ask(registrationAppealGet, { workspaceId: b.wsId }, owner)).appeal).toMatchObject(
      {
        status: 'waiting',
        automatic: false,
        feeDue: true,
        ticketNumber: asked.ticketNumber,
      },
    );
    await expectRule(
      () => run(registrationAppealRequest, { workspaceId: b.wsId }, owner),
      'appeal_open',
    );
    await expect(
      ask(registrationAppealGet, { workspaceId: b.wsId }, outsider),
    ).rejects.toBeInstanceOf(HfosError);

    // Staff see what to file, and file it once the $10 is in.
    const seen = (await ask(registrationAppealForStaff, { appealId: asked.appealId }, staff))
      .appeal!;
    expect(seen).toMatchObject({
      legalName: 'Appeal HVAC LLC',
      ein: '12-3456789',
      brandSid: 'BNbrandtest',
      letterId: right.letterId,
      feeStatus: 'pending',
    });
    expect(seen.forTwilio).toContain('Brand SID: BNbrandtest');
    await expect(
      ask(registrationAppealForStaff, { appealId: asked.appealId }, owner),
    ).rejects.toBeInstanceOf(HfosError);
    await expectRule(
      () => run(registrationAppealMarkSent, { appealId: asked.appealId, note: 'Case 0101' }, staff),
      'appeal_fee_unpaid',
    );
    await asWorker(
      textingFeeRecordOutcome,
      { workspaceId: b.wsId, textingFeeId: asked.fee!.id, status: 'paid', paidCents: 1000 },
      b,
    );
    expect(
      await run(registrationAppealMarkSent, { appealId: asked.appealId, note: 'Case 0101' }, staff),
    ).toMatchObject({ status: 'sent' });

    // With Twilio: the three-hourly check asks about the brand, and the business can't send over it.
    const due = await rows<{ workspace_id: string }>(
      admin(),
      sql`select workspace_id from private.registrations_to_check()`,
    );
    expect(due.map((r) => r.workspace_id)).toContain(b.wsId);
    await expectRule(
      () => run(registrationAppealRequest, { workspaceId: b.wsId }, owner),
      'appeal_open',
    );

    // Twilio approves the brand: the appeal closes, and the steps it stands on are approved too.
    await asWorker(
      registrationUpdateStatus,
      {
        workspaceId: b.wsId,
        registrationId: ids['a2p_brand'],
        status: 'approved',
        providerStatus: 'APPROVED',
      },
      b,
    );
    expect((await ask(registrationAppealGet, { workspaceId: b.wsId }, owner)).appeal).toMatchObject(
      {
        status: 'approved',
      },
    );
    expect(await statuses(b)).toMatchObject({
      a2p_customer_profile: 'approved',
      a2p_trust_product: 'approved',
      a2p_brand: 'approved',
    });
  });

  it('tells the business what Twilio said when it says no', async () => {
    const b = await freshBusiness('Appeal No HVAC');
    await chain(b, { legalName: 'Appeal No HVAC LLC', businessType: 'llc', ein: '98-7654321' });
    await letter(b, {
      kind: '147c',
      legalName: 'APPEAL NO HVAC LLC',
      ein: '98-7654321',
      issuedOn: daysAgo(20),
    });
    const asked = await run(registrationAppealRequest, { workspaceId: b.wsId }, owner);
    await expect(
      run(registrationAppealTurnDown, { appealId: asked.appealId, note: '' }, staff),
    ).rejects.toBeInstanceOf(HfosError);
    expect(
      await run(
        registrationAppealTurnDown,
        { appealId: asked.appealId, note: 'Twilio says the EIN is not listed yet.' },
        staff,
      ),
    ).toMatchObject({ status: 'turned_down' });
    expect((await ask(registrationAppealGet, { workspaceId: b.wsId }, owner)).appeal).toMatchObject(
      {
        status: 'turned_down',
        note: 'Twilio says the EIN is not listed yet.',
      },
    );
  });
});

describe('an appeal that opens on its own', () => {
  it('opens when a new EIN’s letter went with the registration and the brand fails, and not for an old EIN', async () => {
    const b = await freshBusiness('Auto Appeal HVAC');
    const right = await letter(b, {
      kind: 'cp575',
      legalName: 'AUTO APPEAL HVAC LLC',
      ein: '11-2223334',
      issuedOn: daysAgo(10),
    });
    const ids = await chain(
      b,
      {
        legalName: 'Auto Appeal HVAC LLC',
        businessType: 'llc',
        ein: '11-2223334',
        irsLetterId: right.letterId,
      },
      'in_review',
    );
    await asWorker(
      registrationUpdateStatus,
      {
        workspaceId: b.wsId,
        registrationId: ids['a2p_brand'],
        status: 'rejected',
        providerStatus: 'FAILED',
        rejectionReason: '30795: Tax ID data mismatch',
      },
      b,
    );
    const { appeal } = await ask(registrationAppealGet, { workspaceId: b.wsId }, owner);
    expect(appeal).toMatchObject({ status: 'waiting', automatic: true, feeDue: true });

    const old = await freshBusiness('Old EIN HVAC');
    const oldLetter = await letter(old, {
      kind: 'cp575',
      legalName: 'OLD EIN HVAC LLC',
      ein: '55-6667778',
      issuedOn: daysAgo(400),
    });
    const oldIds = await chain(
      old,
      {
        legalName: 'Old EIN HVAC LLC',
        businessType: 'llc',
        ein: '55-6667778',
        irsLetterId: oldLetter.letterId,
      },
      'in_review',
    );
    await asWorker(
      registrationUpdateStatus,
      {
        workspaceId: old.wsId,
        registrationId: oldIds['a2p_brand'],
        status: 'rejected',
        providerStatus: 'FAILED',
        rejectionReason: '30795: Tax ID data mismatch',
      },
      old,
    );
    expect((await ask(registrationAppealGet, { workspaceId: old.wsId }, owner)).appeal).toBeNull();
  });
});

/** A whole registration, as the wizard sends it, for a business with a new EIN and its letter. */
const profile = (legalName: string, ein: string, einIssuedOn: string, irsLetterId: string) => ({
  legalName,
  businessType: 'llc',
  ein,
  einIssuedOn,
  irsLetterId,
  website: 'https://example.com',
  address: { line1: '4410 Westpark Dr', city: 'Houston', state: 'tx', postalCode: '77027' },
  contact: {
    firstName: 'Dale',
    lastName: 'Ramsey',
    email: 'dale@example.com',
    phone: '(713) 555-0161',
  },
  useCase: 'customer_care',
  messageSamples: [
    'Hi Mike, this is Prepaid HVAC. Marco is on the way. Reply STOP to opt out.',
    'Hi Mike, your estimate is ready. Reply with questions or STOP to opt out.',
  ],
  optInDescription:
    'Customers give us their cell number when they book a visit and agree to texts about it.',
  monthlyVolume: 'under_1000',
});

/** Sends it now, pays its fees, and gives back the brand step and the fee. */
async function sendNewEin(b: Biz, legalName: string, ein: string) {
  const issuedOn = daysAgo(12);
  const right = await letter(b, {
    kind: 'cp575',
    legalName: legalName.toUpperCase(),
    ein,
    issuedOn,
  });
  const input = await allGreen({
    workspaceId: b.wsId,
    kind: 'a2p_10dlc',
    business: profile(legalName, ein, issuedOn, right.letterId),
  });
  const sent = (await executeCommand(db(), registrationSubmit, input, human(owner), meta())).output;
  await asWorker(
    textingFeeRecordOutcome,
    {
      workspaceId: b.wsId,
      textingFeeId: sent.fee!.id,
      status: 'paid',
      paidCents: sent.fee!.amountCents,
    },
    b,
  );
  const [brand] = await rows<{ id: string }>(
    admin(),
    sql`select id from app.telephony_registrations where workspace_id = ${b.wsId} and kind = 'a2p_brand'`,
  );
  await asWorker(
    registrationUpdateStatus,
    {
      workspaceId: b.wsId,
      registrationId: brand!.id,
      status: 'in_review',
      providerSid: 'BNprepaidtest',
      providerStatus: 'IN_REVIEW',
    },
    b,
  );
  return { brandId: brand!.id, fee: sent.fee! };
}

const feesOf = (b: Biz) =>
  rows<{ id: string; status: string; keys: string[] }>(
    admin(),
    sql`select id, status::text as status, array(select l ->> 'key' from jsonb_array_elements(lines) l) as keys
        from app.texting_fees where workspace_id = ${b.wsId} order by created_at`,
  );

describe('a new EIN’s $10, paid with the registration', () => {
  it('is charged when a new EIN sends now, and is what the appeal that opens on its own uses', async () => {
    const b = await freshBusiness('Prepaid Appeal HVAC');
    const { brandId, fee } = await sendNewEin(b, 'Prepaid Appeal HVAC LLC', '21-2223334');
    expect(fee.amountCents).toBe(450 + 1500 + 1000);
    expect((await feesOf(b))[0]!.keys).toEqual(['brand', 'campaign_vetting', 'brand_appeal']);
    expect(
      (await ask(phoneSetupStatus, { workspaceId: b.wsId }, owner)).textingFees?.paidFor,
    ).toMatchObject({ appealPaid: true, brandApproved: false });
    expect((await ask(registrationAppealGet, { workspaceId: b.wsId }, owner)).prepaid).toBe(true);

    await asWorker(
      registrationUpdateStatus,
      {
        workspaceId: b.wsId,
        registrationId: brandId,
        status: 'rejected',
        providerStatus: 'FAILED',
        rejectionReason: '30795: Tax ID data mismatch',
      },
      b,
    );
    const { appeal } = await ask(registrationAppealGet, { workspaceId: b.wsId }, owner);
    expect(appeal).toMatchObject({ status: 'waiting', automatic: true, feeDue: false });
    // Nothing more to pay, so staff file it straight away.
    expect(await feesOf(b)).toHaveLength(1);
    expect(
      await run(
        registrationAppealMarkSent,
        { appealId: appeal!.appealId, note: 'Case 0202' },
        staff,
      ),
    ).toMatchObject({ status: 'sent' });
    // Taken to Twilio, it's spent: the brand approved by the hand check puts nothing on the balance.
    await asWorker(
      registrationUpdateStatus,
      {
        workspaceId: b.wsId,
        registrationId: brandId,
        status: 'approved',
        providerStatus: 'APPROVED',
      },
      b,
    );
    const credits = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.usage_ledger where workspace_id = ${b.wsId} and idempotency_key like 'credit:unused-appeal:%'`,
    );
    expect(credits[0]!.n).toBe(0);
  });

  it('goes onto the balance, once, when the carriers approve the brand without it', async () => {
    const b = await freshBusiness('Prepaid Unused HVAC');
    const { brandId, fee } = await sendNewEin(b, 'Prepaid Unused HVAC LLC', '31-2223334');
    const balance = async () =>
      Number(
        (
          await rows<{ balance_cents: string }>(
            admin(),
            sql`select balance_cents::text from app.usage_wallets where workspace_id = ${b.wsId}`,
          )
        )[0]?.balance_cents ?? 0,
      );
    const before = await balance();
    const approve = () =>
      asWorker(
        registrationUpdateStatus,
        {
          workspaceId: b.wsId,
          registrationId: brandId,
          status: 'approved',
          providerStatus: 'APPROVED',
        },
        b,
      );
    await approve();
    // Asked about again after a hiccup, it's still the one credit.
    await asWorker(
      registrationUpdateStatus,
      {
        workspaceId: b.wsId,
        registrationId: brandId,
        status: 'in_review',
        providerStatus: 'IN_REVIEW',
      },
      b,
    );
    await approve();
    const credits = await rows<{ amount_cents: string; idempotency_key: string; subject: string }>(
      admin(),
      sql`select amount_cents::text, idempotency_key, subject from app.usage_ledger
          where workspace_id = ${b.wsId} and idempotency_key like 'credit:unused-appeal:%'`,
    );
    expect(credits).toEqual([
      expect.objectContaining({
        amount_cents: '1000',
        idempotency_key: `credit:unused-appeal:${fee.id}`,
      }),
    ]);
    expect(credits[0]!.subject).toContain('wasn’t needed');
    expect((await balance()) - before).toBe(1000);
    expect((await ask(registrationAppealGet, { workspaceId: b.wsId }, owner)).prepaid).toBe(false);
  });
});
