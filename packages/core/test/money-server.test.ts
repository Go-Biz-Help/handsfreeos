/**
 * M9 step 3 on the local database: the money commands and queries end to end.
 *
 * What it holds to:
 * - **Sending allocates the next number and freezes the document**, and a second send is refused.
 * - **Converting copies the lines and carries the deposit.**
 * - **What the customer did is theirs:** accepting online records the name they typed, the moment from the
 *   database's clock and a hash of what they were shown; a second accept is refused.
 * - **Nobody writes what an invoice has been paid.** A cash payment and a provider payment both move the balance
 *   and the status through the roll-up, and a refund over what is left is refused.
 * - **A bank transfer settling is not a late invoice:** the overdue job skips it.
 * - **The member rule is in every query's own `where`:** a member sees the invoice for the job they worked and
 *   not the next one, and the whole business's receivables are refused to them outright.
 * - **A lead with an estimate still out raises neither "Gone quiet" nor "No next action".**
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { auditLogs, events } from '@hfos/db/schema';
import { as, closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { reconcile } from '../src/attention/load';
import { DETECTORS } from '../src/attention/registry';
import { defaultAttentionSettings } from '../src/attention/settings';
import { asWorker } from '@hfos/db/client';
import { HfosError } from '../src/errors';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type {
  CommandDef,
  HumanActor,
  QueryDef,
  RequestMeta,
  SystemActor,
} from '../src/kernel/types';
import {
  estimateAcceptOnline,
  estimateConvert,
  estimateCreate,
  estimateDeclineOnline,
  estimateGet,
  estimateList,
  estimateMarkAccepted,
  estimateRecordView,
  estimateSend,
  estimateUpdate,
  estimateVoid,
  invoiceCreate,
  invoiceGet,
  invoiceList,
  invoiceMarkOverdue,
  invoiceRecordCashPayment,
  invoiceRecordPayment,
  invoiceSend,
  invoiceUpdate,
  invoiceVoid,
  moneyForRecord,
  moneySaveSettings,
  moneySettingsGet,
  moneySummary,
  organizationCreate,
  paymentList,
  paymentRecordDashboardRefund,
  paymentRecordRefund,
  paymentRefund,
  planCreate,
  productCreate,
  productList,
  subscriptionBillCycle,
  subscriptionCancel,
  subscriptionGet,
  subscriptionList,
  subscriptionPause,
  subscriptionRecordCard,
  subscriptionRecordCycle,
  subscriptionRequestCard,
  subscriptionResume,
  subscriptionSetCollection,
  subscriptionSetConnection,
  subscriptionStart,
  subscriptionSwitchOver,
  subscriptionRecordOldBill,
  subscriptionMarkOldBillStopped,
} from '../src/server';
import { acceptanceWording, addPlanMonths, nextPlanBillOn } from '../src/money/index';
import { addDays, localDateOf } from '../src/calendar/engine/zoned';
import { business, lead as leadFacts } from './attention-fixtures';

/** The sentence the customer's page renders for this estimate; the command stores whatever it is given. */
const WORDING = acceptanceWording(180_000, 'Lone Star Test HVAC');

const api = () => testDbs().api.db;
const worker = () => testDbs().worker.db;
const admin = () => testDbs().admin.db;
const DAY = 86_400_000;

const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = (channel: RequestMeta['channel'] = 'test'): RequestMeta => ({
  correlationId: randomUUID(),
  channel,
});
const run = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeCommand(api(), cmd, input, human(u), meta()).then((r) => r.output);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(api(), q, input, human(u), meta());

async function expectHfos(fn: () => Promise<unknown>, code: HfosError['code'], rule?: string) {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HfosError);
    const err = e as HfosError;
    expect({ code: err.code, rule: err.rule }).toMatchObject({ code, ...(rule ? { rule } : {}) });
    return err;
  }
  throw new Error(`expected ${code}${rule ? ` (${rule})` : ''}, but the call succeeded`);
}

interface World {
  owner: TestUser;
  tech: TestUser;
  mate: TestUser;
  wsId: string;
  orgId: string;
  personId: string;
  /** The lead the tech owns, and one nobody owns. */
  techLeadId: string;
  looseLeadId: string;
  /** A seat on a visit the tech worked, and one the mate worked. */
  techAttendeeId: string;
  mateAttendeeId: string;
}
let w: World;

const system = (): SystemActor => ({
  type: 'system',
  workspaceId: w.wsId,
  organizationId: w.orgId,
});
const sys = <I extends z.ZodType, O extends z.ZodType>(cmd: CommandDef<I, O>, input: unknown) =>
  executeCommand(worker(), cmd, input, system(), meta('worker')).then((r) => r.output);

beforeAll(async () => {
  const [owner, tech, mate] = await Promise.all([
    createTestUser('money-owner', { fullName: 'Dale Owner' }),
    createTestUser('money-tech', { fullName: 'Marco Tech' }),
    createTestUser('money-mate', { fullName: 'Rosa Mate' }),
  ]);
  const org = await run(
    organizationCreate,
    { businessName: 'Lone Star Money', timezone: 'America/Chicago' },
    owner,
  );
  for (const u of [tech, mate])
    await rows(
      admin(),
      sql`insert into app.workspace_memberships (workspace_id, user_id, role)
          values (${org.workspaceId}, ${u.id}, 'member')`,
    );
  const ws = org.workspaceId;
  const [p] = await rows<{ id: string }>(
    admin(),
    sql`insert into app.people (workspace_id, first_name, last_name, email)
        values (${ws}, 'Maria', 'Lopez', ${`maria-${randomUUID().slice(0, 8)}@example.test`}) returning id`,
  );
  const [c] = await rows<{ id: string }>(
    admin(),
    sql`insert into app.calendars (workspace_id, name, slug, status, public)
        values (${ws}, 'Tune-ups', ${`money-${randomUUID().slice(0, 8)}`}, 'active', true) returning id`,
  );
  const [stage] = await rows<{ id: string; pipeline_id: string }>(
    admin(),
    sql`select id, pipeline_id from app.pipeline_stages
        where workspace_id = ${ws} and kind = 'open' order by position limit 1`,
  );
  const makeLead = async (assignee: string | null) => {
    const [l] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.leads (workspace_id, pipeline_id, stage_id, person_id, title, value_cents,
            assignee_user_id, last_contact_at, first_response_at)
          values (${ws}, ${stage!.pipeline_id}, ${stage!.id}, ${p!.id}, 'AC replacement', 1850000,
            ${assignee}, now() - interval '60 days', now() - interval '60 days')
          returning id`,
    );
    return l!.id;
  };
  const makeJob = async (staffUserId: string, hoursOut: number) => {
    const [ap] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.appointments (workspace_id, calendar_id, calendar_revision, kind, capacity, title,
            starts_at, ends_at, source)
          values (${ws}, ${c!.id}, 1, 'booking', 1, 'AC tune-up',
            now() + make_interval(hours => ${hoursOut}), now() + make_interval(hours => ${hoursOut + 1}), 'staff')
          returning id`,
    );
    await rows(
      admin(),
      sql`insert into app.appointment_staff (workspace_id, appointment_id, user_id)
          values (${ws}, ${ap!.id}, ${staffUserId})`,
    );
    const [seat] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.appointment_attendees (workspace_id, appointment_id, person_id)
          values (${ws}, ${ap!.id}, ${p!.id}) returning id`,
    );
    return seat!.id;
  };
  w = {
    owner,
    tech,
    mate,
    wsId: ws,
    orgId: org.organizationId,
    personId: p!.id,
    techLeadId: await makeLead(tech.id),
    looseLeadId: await makeLead(null),
    techAttendeeId: await makeJob(tech.id, 24),
    mateAttendeeId: await makeJob(mate.id, 48),
  };
});
afterAll(closeTestDbs);

/** An estimate for the loose lead, with one taxable line and one that isn't. */
const draftLines = [
  { name: 'Condenser unit', quantity: 1, unitPriceCents: 480_000, taxable: true },
  { name: 'Labour', quantity: 4, unitPriceCents: 12_500, taxable: false },
];

async function newEstimate(over: Record<string, unknown> = {}) {
  return run(
    estimateCreate,
    {
      workspaceId: w.wsId,
      personId: w.personId,
      leadId: w.looseLeadId,
      title: 'AC replacement',
      lines: draftLines,
      ...over,
    },
    w.owner,
  );
}

// ---------- settings and numbering ----------

describe('money settings', () => {
  it('saves, mirrors the numbering into the counters and previews the next number', async () => {
    const saved = await run(
      moneySaveSettings,
      {
        workspaceId: w.wsId,
        settings: {
          tax: { rateBp: 825, name: 'Sales tax', newProductsTaxable: true },
          numbering: {
            estimate: { prefix: 'EST-', next: 1001, pad: 4 },
            invoice: { prefix: 'INV-', next: 1001, pad: 4 },
          },
          terms: 'net_14',
        },
        settingsCheck: undefined,
      },
      w.owner,
    );
    expect(saved.nextEstimateNumber).toBe('EST-1001');
    expect(saved.nextInvoiceNumber).toBe('INV-1001');
    const counters = await rows<{ kind: string; next_number: string; prefix: string }>(
      admin(),
      sql`select kind, next_number::text as next_number, prefix from app.document_counters
          where workspace_id = ${w.wsId} order by kind`,
    );
    expect(counters.map((c) => [c.kind, c.next_number, c.prefix])).toEqual([
      ['estimate', '1001', 'EST-'],
      ['invoice', '1001', 'INV-'],
    ]);
    const got = await ask(moneySettingsGet, { workspaceId: w.wsId }, w.owner);
    expect(got.settings.tax.rateBp).toBe(825);
    expect(got.nextInvoiceNumber).toBe('INV-1001');
  });

  it('refuses a next number that goes backwards, and a deposit set to nothing', async () => {
    const base = (await ask(moneySettingsGet, { workspaceId: w.wsId }, w.owner)).settings;
    await expectHfos(
      () =>
        run(
          moneySaveSettings,
          {
            workspaceId: w.wsId,
            settings: {
              ...base,
              numbering: { ...base.numbering, invoice: { prefix: 'INV-', next: 5, pad: 4 } },
            },
          },
          w.owner,
        ),
      'validation',
    );
    await expectHfos(
      () =>
        run(
          moneySaveSettings,
          {
            workspaceId: w.wsId,
            settings: { ...base, deposit: { kind: 'percent', percentBp: 0, amountCents: 0 } },
          },
          w.owner,
        ),
      'validation',
    );
  });

  it('is owners’ and admins’ business: a member can’t read it or save it', async () => {
    await expectHfos(() => ask(moneySettingsGet, { workspaceId: w.wsId }, w.tech), 'forbidden');
  });
});

// ---------- the catalogue ----------

describe('the catalogue', () => {
  it('adds a product with the business’s taxable default, and a member can read it', async () => {
    const made = await run(
      productCreate,
      { workspaceId: w.wsId, name: `Filter ${randomUUID().slice(0, 6)}`, unitPriceCents: 4_500 },
      w.owner,
    );
    expect(made.product.taxable).toBe(true);
    await run(
      planCreate,
      { workspaceId: w.wsId, name: `Comfort ${randomUUID().slice(0, 6)}`, priceCents: 2_900 },
      w.owner,
    );
    const list = await ask(productList, { workspaceId: w.wsId }, w.tech);
    expect(list.products.some((p) => p.id === made.productId)).toBe(true);
    await expectHfos(
      () => run(productCreate, { workspaceId: w.wsId, name: 'Nope' }, w.tech),
      'forbidden',
    );
  });
});

// ---------- estimates ----------

describe('an estimate', () => {
  it('adds up to the cent, saves against its revision and refuses a stale save', async () => {
    const made = await newEstimate();
    // 480,000 + 50,000 = 530,000, tax 8.25% on the taxable 480,000 = 39,600.
    expect(made.totalCents).toBe(569_600);
    const first = await run(
      estimateUpdate,
      {
        workspaceId: w.wsId,
        estimateId: made.estimateId,
        personId: w.personId,
        leadId: w.looseLeadId,
        lines: draftLines,
        discount: { kind: 'percent', percentBp: 1_000 },
        baseRevision: made.revision,
      },
      w.owner,
    );
    // 10% off the lines first, then tax on what is left of the taxable one.
    expect(first.totalCents).toBe(512_640);
    await expectHfos(
      () =>
        run(
          estimateUpdate,
          {
            workspaceId: w.wsId,
            estimateId: made.estimateId,
            personId: w.personId,
            lines: draftLines,
            baseRevision: made.revision,
          },
          w.owner,
        ),
      'conflict',
      'document_conflict',
    );
  });

  it('gives the deposit back as it was written, so 25% stays 25% across a reload', async () => {
    const made = await newEstimate({ deposit: { kind: 'percent', percentBp: 2_500 } });
    const read = async (id: string) =>
      (await ask(estimateGet, { workspaceId: w.wsId, estimateId: id }, w.owner)).estimate;

    let got = await read(made.estimateId);
    expect(got.deposit).toEqual({ kind: 'percent', percentBp: 2_500, amountCents: 0 });
    // And what that comes to, which is the figure on screen.
    expect(got.depositCents).toBe(Math.round(made.totalCents * 0.25));

    // Save it back exactly as it was read: a percentage must not land as the amount it happened to come to.
    const saved = await run(
      estimateUpdate,
      {
        workspaceId: w.wsId,
        estimateId: made.estimateId,
        personId: w.personId,
        lines: [
          ...draftLines,
          { name: 'Permit', quantity: 1, unitPriceCents: 20_000, taxable: false },
        ],
        deposit: got.deposit,
        baseRevision: got.revision,
      },
      w.owner,
    );
    got = await read(made.estimateId);
    expect(got.deposit).toEqual({ kind: 'percent', percentBp: 2_500, amountCents: 0 });
    // It is a share of the total, so it followed the total up rather than sticking at the old figure.
    expect(got.depositCents).toBe(Math.round(saved.totalCents * 0.25));

    // An amount comes back as an amount, and a save that doesn't mention the deposit leaves it alone.
    const flat = await newEstimate({ deposit: { kind: 'amount', amountCents: 50_000 } });
    const before = await read(flat.estimateId);
    expect(before.deposit).toEqual({ kind: 'amount', percentBp: 0, amountCents: 50_000 });
    await run(
      estimateUpdate,
      {
        workspaceId: w.wsId,
        estimateId: flat.estimateId,
        personId: w.personId,
        lines: draftLines,
        baseRevision: before.revision,
      },
      w.owner,
    );
    expect((await read(flat.estimateId)).deposit).toEqual({
      kind: 'amount',
      percentBp: 0,
      amountCents: 50_000,
    });
  });

  it('takes the next number on send, freezes, and refuses a second send', async () => {
    const made = await newEstimate();
    const sent = await run(
      estimateSend,
      { workspaceId: w.wsId, estimateId: made.estimateId, channels: ['email'] },
      w.owner,
    );
    expect(sent.number).toMatch(/^EST-\d{4}$/);
    expect(sent.status).toBe('sent');
    // Sending set its expiry from the business's "good for" setting.
    const got = await ask(
      estimateGet,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    expect(got.estimate.expiresOn).not.toBeNull();
    await expectHfos(
      () =>
        run(
          estimateUpdate,
          {
            workspaceId: w.wsId,
            estimateId: made.estimateId,
            personId: w.personId,
            lines: draftLines,
            baseRevision: sent.revision,
          },
          w.owner,
        ),
      'rule_violation',
      'money_document_issued',
    );
    await expectHfos(
      () => run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner),
      'rule_violation',
      'estimate_not_open',
    );
    const second = await newEstimate();
    const sentAgain = await run(
      estimateSend,
      { workspaceId: w.wsId, estimateId: second.estimateId },
      w.owner,
    );
    // The counter climbs, one per send, and never repeats.
    expect(Number(sentAgain.number!.slice(4))).toBe(Number(sent.number!.slice(4)) + 1);
  });

  it('records an approval online with the name, the moment and a hash, and refuses a second', async () => {
    const made = await newEstimate();
    await run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner);
    const viewed = await sys(estimateRecordView, {
      workspaceId: w.wsId,
      documentId: made.estimateId,
    });
    expect(viewed.changed).toBe(true);
    const accepted = await sys(estimateAcceptOnline, {
      workspaceId: w.wsId,
      estimateId: made.estimateId,
      name: 'Maria L.',
      wording: WORDING,
    });
    expect(accepted.acceptedName).toBe('Maria L.');
    expect(accepted.acceptedVia).toBe('link');
    expect(accepted.acceptedHash).toMatch(/^[0-9a-f]{64}$/);
    // The stamp is the database's clock, not the caller's.
    expect(Math.abs(Date.parse(accepted.acceptedAt) - Date.now())).toBeLessThan(60_000);
    await expectHfos(
      () =>
        sys(estimateAcceptOnline, {
          workspaceId: w.wsId,
          estimateId: made.estimateId,
          name: 'Maria L. again',
          wording: WORDING,
        }),
      'rule_violation',
      'estimate_not_open',
    );
    const got = await ask(
      estimateGet,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    expect(got.estimate.acceptedWording).toBe(WORDING);
    expect(got.estimate.state).toBe('accepted');
  });

  it('records a decline with the reason', async () => {
    const made = await newEstimate();
    await run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner);
    const declined = await sys(estimateDeclineOnline, {
      workspaceId: w.wsId,
      estimateId: made.estimateId,
      name: 'Maria L.',
      reason: 'Went with someone else',
    });
    expect(declined.status).toBe('declined');
    const got = await ask(
      estimateGet,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    expect(got.estimate.declinedReason).toBe('Went with someone else');
  });

  it('records a yes given on the phone as staff, in that person’s own name', async () => {
    const made = await newEstimate();
    await run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner);
    const marked = await run(
      estimateMarkAccepted,
      { workspaceId: w.wsId, estimateId: made.estimateId, name: 'Maria on the phone' },
      w.owner,
    );
    expect(marked.acceptedVia).toBe('staff');
    const [row] = await rows<{ accepted_by: string | null }>(
      admin(),
      sql`select accepted_by from app.estimates where id = ${made.estimateId}`,
    );
    expect(row?.accepted_by).toBe(w.owner.id);
  });

  it('is voided, never edited, and keeps its number', async () => {
    const made = await newEstimate();
    const sent = await run(
      estimateSend,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    const voided = await run(
      estimateVoid,
      { workspaceId: w.wsId, estimateId: made.estimateId, reason: 'Wrong price' },
      w.owner,
    );
    expect(voided.status).toBe('void');
    expect(voided.number).toBe(sent.number);
  });
});

// ---------- good, better, best ----------

describe('an estimate with options', () => {
  const good = [{ name: 'Repair the condenser', quantity: 1, unitPriceCents: 90_000 }];
  const better = [{ name: 'New 14 SEER unit', quantity: 1, unitPriceCents: 480_000 }];
  const best = [
    { name: 'New 18 SEER unit', quantity: 1, unitPriceCents: 720_000 },
    { name: 'Smart thermostat', quantity: 1, unitPriceCents: 25_000 },
  ];
  const three = [
    { name: 'Good', lines: good },
    { name: 'Better', lines: better },
    { name: 'Best', lines: best },
  ];
  const reading = (estimateId: string) =>
    ask(estimateGet, { workspaceId: w.wsId, estimateId }, w.owner).then((r) => r.estimate);
  const send = (estimateId: string) =>
    run(estimateSend, { workspaceId: w.wsId, estimateId }, w.owner);

  it('keeps each option’s lines and totals, and reads as its first until one is picked', async () => {
    const made = await newEstimate({ options: three, lines: [] });
    const est = await reading(made.estimateId);
    expect(est.optionCount).toBe(3);
    expect(est.optionName).toBe('Good');
    expect(est.options.map((o) => [o.position, o.name, o.picked])).toEqual([
      [1, 'Good', true],
      [2, 'Better', false],
      [3, 'Best', false],
    ]);
    // The estimate's own lines and total are the first option's, so every older reader sees a whole estimate.
    expect(est.lines.map((l) => l.name)).toEqual(['Repair the condenser']);
    expect(est.totals.totalCents).toBe(est.options[0]!.totals.totalCents);
    expect(est.options[2]!.lines.map((l) => l.name)).toEqual([
      'New 18 SEER unit',
      'Smart thermostat',
    ]);
    expect(est.options[2]!.totals.subtotalCents).toBe(745_000);
    expect(est.options[1]!.totals.totalCents).toBeGreaterThan(est.options[0]!.totals.totalCents);
    expect(est.builtBy).toBeNull();
  });

  it('refuses two options with one name, and fewer than two', async () => {
    await expectHfos(
      () =>
        newEstimate({
          options: [
            { name: 'Good', lines: good },
            { name: 'good ', lines: better },
          ],
        }),
      'rule_violation',
      'estimate_options',
    );
    await expectHfos(() => newEstimate({ options: [{ name: 'Good', lines: good }] }), 'validation');
  });

  it('keeps the options on a save that leaves them out, and takes them off on null', async () => {
    const made = await newEstimate({ options: three, lines: [] });
    const header = { workspaceId: w.wsId, estimateId: made.estimateId, personId: w.personId };
    // A screen that shows one set of lines (the phone) saves the first option's and drops nothing.
    const cheaper = [{ name: 'Repair the condenser', quantity: 1, unitPriceCents: 80_000 }];
    const saved = await run(
      estimateUpdate,
      { ...header, lines: cheaper, baseRevision: made.revision },
      w.owner,
    );
    let est = await reading(made.estimateId);
    expect(est.optionCount).toBe(3);
    expect(est.options[0]!.totals.subtotalCents).toBe(80_000);
    expect(est.options[1]!.lines.map((l) => l.name)).toEqual(['New 14 SEER unit']);

    const off = await run(
      estimateUpdate,
      { ...header, lines: better, options: null, baseRevision: saved.revision },
      w.owner,
    );
    est = await reading(made.estimateId);
    expect(est.optionCount).toBe(0);
    expect(est.options).toEqual([]);
    expect(est.optionName).toBeNull();
    expect(est.lines.map((l) => l.name)).toEqual(['New 14 SEER unit']);
    expect(off.revision).toBeGreaterThan(saved.revision);
  });

  it('won’t send while an option has nothing on it', async () => {
    const made = await newEstimate({
      options: [
        { name: 'Good', lines: good },
        { name: 'Better', lines: [] },
      ],
    });
    const err = await expectHfos(
      () => send(made.estimateId),
      'rule_violation',
      'money_document_empty',
    );
    expect(err.message).toContain('Better');
  });

  it('asks which option on approval, and makes the picked one the estimate', async () => {
    const made = await newEstimate({ options: three, lines: [] });
    await send(made.estimateId);
    const before = await reading(made.estimateId);
    const bestTotal = before.options[2]!.totals.totalCents;
    // No option named: refused, and nothing is approved.
    await expectHfos(
      () =>
        sys(estimateAcceptOnline, {
          workspaceId: w.wsId,
          estimateId: made.estimateId,
          name: 'Maria L.',
          wording: WORDING,
        }),
      'rule_violation',
      'estimate_pick_option',
    );
    // An invoice is for what they picked, so it waits for their pick.
    await expectHfos(
      () => run(estimateConvert, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner),
      'rule_violation',
      'estimate_pick_option',
    );
    const accepted = await sys(estimateAcceptOnline, {
      workspaceId: w.wsId,
      estimateId: made.estimateId,
      name: 'Maria L.',
      wording: acceptanceWording(bestTotal, 'Lone Star Money', 'Best'),
      option: 3,
    });
    expect(accepted.option).toEqual({ position: 3, name: 'Best' });
    const est = await reading(made.estimateId);
    expect(est.status).toBe('accepted');
    expect(est.optionName).toBe('Best');
    expect(est.options.map((o) => o.picked)).toEqual([false, false, true]);
    expect(est.lines.map((l) => l.name)).toEqual(['New 18 SEER unit', 'Smart thermostat']);
    expect(est.totals.totalCents).toBe(bestTotal);
    // The options it went out with are still there to read.
    expect(est.options[0]!.totals.totalCents).toBe(before.options[0]!.totals.totalCents);
    // And the invoice is the picked option's.
    const invoice = await run(
      estimateConvert,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    expect(invoice.totalCents).toBe(bestTotal);
  });

  it('takes a yes on the phone for a named option, and no other number', async () => {
    const made = await newEstimate({
      options: [
        { name: 'Good', lines: good },
        { name: 'Better', lines: better },
      ],
    });
    await send(made.estimateId);
    await expectHfos(
      () =>
        run(
          estimateMarkAccepted,
          { workspaceId: w.wsId, estimateId: made.estimateId, name: 'Maria', option: 3 },
          w.owner,
        ),
      'rule_violation',
      'estimate_pick_option',
    );
    const marked = await run(
      estimateMarkAccepted,
      { workspaceId: w.wsId, estimateId: made.estimateId, name: 'Maria', option: 2 },
      w.owner,
    );
    expect(marked.option).toEqual({ position: 2, name: 'Better' });
    const est = await reading(made.estimateId);
    expect(est.lines.map((l) => l.name)).toEqual(['New 14 SEER unit']);
    expect(est.acceptedWording).toContain('Better');
  });

  it('keeps a sent estimate’s options from anyone’s hands but the pick', async () => {
    const made = await newEstimate({ options: three, lines: [] });
    await send(made.estimateId);
    // A person's own session can't rewrite what went out, nor pick without the right to bill.
    await expect(
      as(w.owner)((tx) =>
        rows(tx, sql`update app.estimates set option_position = 2 where id = ${made.estimateId}`),
      ),
    ).rejects.toThrow();
    await expect(
      as(w.tech)((tx) =>
        rows(tx, sql`select private.estimate_pick_option(${made.estimateId}::uuid, 2)`),
      ),
    ).rejects.toThrow();
    const est = await reading(made.estimateId);
    expect(est.optionName).toBe('Good');
  });
});

// ---------- convert ----------

describe('converting an estimate', () => {
  it('copies the lines, keeps the totals and carries the deposit', async () => {
    const made = await newEstimate({ deposit: { kind: 'percent', percentBp: 2_500 } });
    await run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner);
    await sys(estimateAcceptOnline, {
      workspaceId: w.wsId,
      estimateId: made.estimateId,
      name: 'Maria L.',
      wording: WORDING,
    });
    const converted = await run(
      estimateConvert,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    expect(converted.totalCents).toBe(made.totalCents);
    expect(converted.depositCents).toBe(Math.round(made.totalCents * 0.25));
    const invoice = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: converted.invoiceId },
      w.owner,
    );
    expect(invoice.invoice.lines.map((l) => [l.name, l.unitPriceCents])).toEqual([
      ['Condenser unit', 480_000],
      ['Labour', 12_500],
    ]);
    expect(invoice.invoice.estimateId).toBe(made.estimateId);
    expect(invoice.invoice.origin).toBe('estimate');
    // The invoice is its own command's work, recorded under its own name.
    const audits = await admin()
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, converted.invoiceId));
    expect(audits.map((a) => a.action)).toContain('invoice.create');
  });

  it('raises the deposit on its own when asked, as a single untaxed line', async () => {
    const made = await newEstimate({ deposit: { kind: 'amount', amountCents: 100_000 } });
    await run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner);
    const converted = await run(
      estimateConvert,
      { workspaceId: w.wsId, estimateId: made.estimateId, purpose: 'deposit' },
      w.owner,
    );
    expect(converted.purpose).toBe('deposit');
    expect(converted.totalCents).toBe(100_000);
    const invoice = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: converted.invoiceId },
      w.owner,
    );
    expect(invoice.invoice.lines).toHaveLength(1);
    expect(invoice.invoice.totals.taxCents).toBe(0);
  });

  it('bills the rest after the deposit was invoiced on its own, and bills nothing twice', async () => {
    const made = await newEstimate({ deposit: { kind: 'amount', amountCents: 100_000 } });
    const ref = { workspaceId: w.wsId, estimateId: made.estimateId };
    await run(estimateSend, ref, w.owner);
    const deposit = await run(estimateConvert, { ...ref, purpose: 'deposit' }, w.owner);
    await run(invoiceSend, { workspaceId: w.wsId, invoiceId: deposit.invoiceId }, w.owner);
    const { invoice: asked } = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: deposit.invoiceId },
      w.owner,
    );
    // The deposit is asked for once.
    await expectHfos(
      () => run(estimateConvert, { ...ref, purpose: 'deposit' }, w.owner),
      'rule_violation',
      'estimate_deposit_invoiced',
    );
    // The whole job, after it, is what's left: not the whole total again.
    const rest = await run(estimateConvert, ref, w.owner);
    expect(rest.purpose).toBe('balance');
    expect(rest.totalCents).toBe(made.totalCents - 100_000);
    const { invoice } = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: rest.invoiceId },
      w.owner,
    );
    expect(invoice.purpose).toBe('balance');
    expect(invoice.lines).toHaveLength(1);
    expect(invoice.totals.taxCents).toBe(0);
    expect(invoice.lines[0]!.description).toContain(`deposit on ${asked.number}`);
    // And the job is invoiced once, till that invoice is voided.
    const twice = await expectHfos(
      () => run(estimateConvert, ref, w.owner),
      'rule_violation',
      'estimate_already_invoiced',
    );
    expect(twice.message).toContain('already invoiced on a draft invoice');
    await run(invoiceVoid, { workspaceId: w.wsId, invoiceId: rest.invoiceId }, w.owner);
    expect((await run(estimateConvert, ref, w.owner)).totalCents).toBe(made.totalCents - 100_000);
  });

  it('refuses to invoice a draft', async () => {
    const made = await newEstimate();
    const err = await expectHfos(
      () => run(estimateConvert, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner),
      'rule_violation',
      'estimate_not_answered',
    );
    expect(err.message).toBe('Send the estimate before invoicing it.');
  });

  it('says in plain words why a declined, expired or voided estimate can’t be invoiced', async () => {
    const said = {
      declined: 'A declined estimate can’t be invoiced. Make a new one instead.',
      expired: 'An expired estimate can’t be invoiced. Make a new one instead.',
      void: 'A voided estimate can’t be invoiced. Make a new one instead.',
    };
    for (const [status, words] of Object.entries(said)) {
      const made = await newEstimate();
      const ref = { workspaceId: w.wsId, estimateId: made.estimateId };
      await run(estimateSend, ref, w.owner);
      if (status === 'declined') await sys(estimateDeclineOnline, { ...ref, name: 'Maria L.' });
      else if (status === 'void') await run(estimateVoid, ref, w.owner);
      // What the worker's estimate.expire does once its date has passed.
      else
        await rows(
          admin(),
          sql`update app.estimates set status = 'expired' where id = ${made.estimateId}`,
        );
      const err = await expectHfos(
        () => run(estimateConvert, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner),
        'rule_violation',
        'estimate_not_answered',
      );
      expect(err.message).toBe(words);
    }
  });
});

// ---------- invoices and payments ----------

async function sentInvoice(over: Record<string, unknown> = {}) {
  const made = await run(
    invoiceCreate,
    {
      workspaceId: w.wsId,
      personId: w.personId,
      title: 'AC replacement',
      lines: [{ name: 'Job', quantity: 1, unitPriceCents: 100_000, taxable: false }],
      ...over,
    },
    w.owner,
  );
  return run(invoiceSend, { workspaceId: w.wsId, invoiceId: made.invoiceId }, w.owner);
}

describe('an invoice', () => {
  it('takes the next number on send and works out its due date from the terms', async () => {
    const sent = await sentInvoice();
    expect(sent.number).toMatch(/^INV-\d{4}$/);
    expect(sent.dueOn).not.toBeNull();
    expect(sent.balanceCents).toBe(100_000);
  });

  it('recounts itself when cash lands, and refuses more than is owed', async () => {
    const sent = await sentInvoice();
    const part = await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 40_000, method: 'check' },
      w.owner,
    );
    expect(part.invoiceStatus).toBe('partly_paid');
    expect(part.invoiceBalanceCents).toBe(60_000);
    await expectHfos(
      () =>
        run(
          invoiceRecordCashPayment,
          { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 60_001 },
          w.owner,
        ),
      'rule_violation',
      'payment_over_balance',
    );
    const rest = await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 60_000 },
      w.owner,
    );
    expect(rest.invoiceStatus).toBe('paid');
    expect(rest.invoiceBalanceCents).toBe(0);
    // paid_at is the roll-up's, never written by hand.
    const [row] = await rows<{ paid_at: Date | null }>(
      admin(),
      sql`select paid_at from app.invoices where id = ${sent.invoiceId}`,
    );
    expect(row?.paid_at).not.toBeNull();
    const paidEvents = await admin()
      .select({ type: events.eventType })
      .from(events)
      .where(eq(events.entityId, sent.invoiceId));
    expect(paidEvents.map((e) => e.type)).toContain('invoice.paid');
  });

  it('takes cash recorded on the phone when it was recorded, unless they said when', async () => {
    const receivedAt = async (paymentId: string) =>
      (
        await rows<{ received_at: string }>(
          admin(),
          sql`select received_at from app.payments where id = ${paymentId}`,
        )
      )[0]!.received_at;
    const sent = await sentInvoice();
    const input = { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 20_000 };
    // Taken two hours ago with no signal.
    const takenAt = new Date(Date.now() - 2 * 3_600_000);
    const onPhone = (extra: Record<string, unknown> = {}) =>
      executeCommand(api(), invoiceRecordCashPayment, { ...input, ...extra }, human(w.owner), {
        correlationId: randomUUID(),
        channel: 'mobile',
        commandId: randomUUID(),
        occurredAt: takenAt,
        sentAt: new Date(),
        confirmedAt: null,
        appVersion: '1.0.0',
      }).then((r) => r.output);
    const cash = await onPhone();
    expect(new Date(await receivedAt(cash.paymentId)).toISOString()).toBe(takenAt.toISOString());
    // A time they gave stays.
    const yesterday = new Date(Date.now() - DAY);
    const cheque = await onPhone({ method: 'check', receivedAt: yesterday.toISOString() });
    expect(new Date(await receivedAt(cheque.paymentId)).toISOString()).toBe(
      yesterday.toISOString(),
    );
    // From the web, now.
    const web = await run(invoiceRecordCashPayment, input, w.owner);
    expect(Math.abs(Date.now() - Date.parse(await receivedAt(web.paymentId)))).toBeLessThan(60_000);
  });

  /** A draft invoice for $1,000, never sent. */
  const draftInvoice = (over: Record<string, unknown> = {}) =>
    run(
      invoiceCreate,
      {
        workspaceId: w.wsId,
        personId: w.personId,
        title: 'Paid at the truck',
        lines: [{ name: 'Job', quantity: 1, unitPriceCents: 100_000, taxable: false }],
        ...over,
      },
      w.owner,
    );

  it('marks a draft paid: it takes its number and nobody is sent it', async () => {
    const draft = await draftInvoice();
    const paid = await run(
      invoiceRecordCashPayment,
      {
        workspaceId: w.wsId,
        invoiceId: draft.invoiceId,
        amountCents: 100_000,
        method: 'card_outside',
        paidThrough: '  Chase QuickAccept ',
        note: 'Paid at the truck',
      },
      w.owner,
    );
    expect(paid.invoiceStatus).toBe('paid');
    expect(paid.invoiceBalanceCents).toBe(0);
    const got = await ask(invoiceGet, { workspaceId: w.wsId, invoiceId: draft.invoiceId }, w.owner);
    expect(got.invoice.number).toMatch(/^INV-\d{4}$/);
    expect(got.invoice.markedPaid).toBe(true);
    expect(got.payments).toHaveLength(1);
    expect(got.payments[0]).toMatchObject({
      method: 'card_outside',
      paidThrough: 'Chase QuickAccept',
      note: 'Paid at the truck',
    });
    expect(got.paidThroughNames).toContain('Chase QuickAccept');
    // Sent to nobody, and the receipt still goes out by default.
    const evs = await rows<{ event_type: string; payload: Record<string, unknown> }>(
      admin(),
      sql`select event_type, payload from app.events where entity_id = ${draft.invoiceId}
          order by occurred_at, created_at`,
    );
    const sentEv = evs.find((e) => e.event_type === 'invoice.sent');
    expect(sentEv?.payload).toMatchObject({ channels: [], markedPaid: true });
    const recorded = await rows<{ payload: Record<string, unknown> }>(
      admin(),
      sql`select payload from app.events
          where event_type = 'payment.recorded' and entity_id = ${paid.paymentId}`,
    );
    expect(recorded[0]?.payload).toMatchObject({ paidThrough: 'Chase QuickAccept', receipt: true });
    // An invoice sent the usual way and paid later is not "marked paid".
    const sent = await sentInvoice();
    await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 100_000 },
      w.owner,
    );
    const later = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId },
      w.owner,
    );
    expect(later.invoice.markedPaid).toBe(false);
  });

  it('marks part of a draft paid, and refuses more than its total', async () => {
    const draft = await draftInvoice();
    await expectHfos(
      () =>
        run(
          invoiceRecordCashPayment,
          { workspaceId: w.wsId, invoiceId: draft.invoiceId, amountCents: 100_001 },
          w.owner,
        ),
      'rule_violation',
      'payment_over_balance',
    );
    // The refusal undid the numbering too: it is still a draft.
    const still = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: draft.invoiceId },
      w.owner,
    );
    expect(still.invoice.status).toBe('draft');
    const part = await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: draft.invoiceId, amountCents: 30_000, receipt: false },
      w.owner,
    );
    expect(part.invoiceStatus).toBe('partly_paid');
    expect(part.invoiceBalanceCents).toBe(70_000);
    const recorded = await rows<{ payload: Record<string, unknown> }>(
      admin(),
      sql`select payload from app.events
          where event_type = 'payment.recorded' and entity_id = ${part.paymentId}`,
    );
    expect(recorded[0]?.payload).toMatchObject({ receipt: false });
  });

  it('keeps the day it was paid, and refuses a day that hasn’t come yet', async () => {
    const sent = await sentInvoice();
    const input = { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 10_000 };
    const chicagoDay = (ms: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(ms));
    const twoDaysAgo = chicagoDay(Date.now() - 2 * DAY);
    const back = await run(invoiceRecordCashPayment, { ...input, paidOn: twoDaysAgo }, w.owner);
    const [row] = await rows<{ day: string; hour: number }>(
      admin(),
      sql`select to_char(received_at at time zone 'America/Chicago', 'YYYY-MM-DD') as day,
            extract(hour from received_at at time zone 'America/Chicago')::int as hour
          from app.payments where id = ${back.paymentId}`,
    );
    expect(row).toMatchObject({ day: twoDaysAgo, hour: 12 });
    await expectHfos(
      () =>
        run(
          invoiceRecordCashPayment,
          { ...input, paidOn: chicagoDay(Date.now() + 2 * DAY) },
          w.owner,
        ),
      'rule_violation',
      'payment_date_future',
    );
  });

  it('can be kept off Stripe and Square, and put back on them', async () => {
    const draft = await draftInvoice({ payOutside: true });
    const kept = await rows<{ pay_outside: boolean; connection_id: string | null }>(
      admin(),
      sql`select pay_outside, connection_id from app.invoices where id = ${draft.invoiceId}`,
    );
    expect(kept[0]).toEqual({ pay_outside: true, connection_id: null });
    const got = await ask(invoiceGet, { workspaceId: w.wsId, invoiceId: draft.invoiceId }, w.owner);
    expect(got.invoice.payOutside).toBe(true);
    await run(
      invoiceUpdate,
      {
        workspaceId: w.wsId,
        invoiceId: draft.invoiceId,
        personId: w.personId,
        lines: [{ name: 'Job', quantity: 1, unitPriceCents: 100_000, taxable: false }],
        payOutside: false,
        baseRevision: got.invoice.revision,
      },
      w.owner,
    );
    const back = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: draft.invoiceId },
      w.owner,
    );
    expect(back.invoice.payOutside).toBe(false);
    // The database holds the rule too: an invoice paid outside has no account. (A disconnected account, so it
    // can't become the business's default for the tests after this one.)
    const [gone] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.payment_connections (workspace_id, provider, environment, status,
            disconnected_at, disconnected_reason)
          values (${w.wsId}, 'square', 'live', 'disconnected', now(), 'person')
          returning id`,
    );
    await expect(
      rows(
        admin(),
        sql`update app.invoices set pay_outside = true, connection_id = ${gone!.id}
            where id = ${draft.invoiceId}`,
      ),
    ).rejects.toMatchObject({ cause: { constraint_name: 'invoices_pay_outside_no_account' } });
  });

  it('a provider payment moves it too, and its status only goes forward', async () => {
    const sent = await sentInvoice();
    const key = `idem-${randomUUID()}`;
    const started = await sys(invoiceRecordPayment, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
      amountCents: 100_000,
      method: 'ach',
      provider: 'stripe',
      status: 'processing',
      providerPaymentId: `pi_${randomUUID().slice(0, 12)}`,
      idempotencyKey: key,
    });
    expect(started.invoiceBalanceCents).toBe(100_000);
    expect(started.invoiceStatus).toBe('sent');
    // The same key again is the same row, not a second charge.
    const settled = await sys(invoiceRecordPayment, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
      amountCents: 100_000,
      method: 'ach',
      provider: 'stripe',
      status: 'succeeded',
      idempotencyKey: key,
    });
    expect(settled.paymentId).toBe(started.paymentId);
    expect(settled.invoiceStatus).toBe('paid');
    const backwards = await sys(invoiceRecordPayment, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
      amountCents: 100_000,
      method: 'ach',
      provider: 'stripe',
      status: 'processing',
      idempotencyKey: key,
    });
    expect(backwards.changed).toBe(false);
    expect(backwards.status).toBe('succeeded');
    const list = await ask(
      paymentList,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId },
      w.owner,
    );
    expect(list.payments).toHaveLength(1);
  });

  it('keeps how the provider says they paid, but only its first answer', async () => {
    const sent = await sentInvoice();
    const key = `idem-${randomUUID()}`;
    const providerPaymentId = `pi_${randomUUID().slice(0, 12)}`;
    const base = {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
      amountCents: 100_000,
      provider: 'stripe' as const,
      providerPaymentId,
      idempotencyKey: key,
    };
    // Written before Stripe was asked, with Card picked on our page.
    await sys(invoiceRecordPayment, { ...base, method: 'card', status: 'requires_payment' });
    // Stripe's box offered their bank too, and that is how they paid.
    const answered = await sys(invoiceRecordPayment, {
      ...base,
      method: 'ach',
      status: 'processing',
    });
    const way = async () =>
      (await ask(paymentList, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner))
        .payments[0]!.method;
    expect(answered.changed).toBe(true);
    expect(await way()).toBe('ach');
    // Once the provider has answered, nothing later changes the way it was paid.
    await sys(invoiceRecordPayment, { ...base, method: 'card', status: 'succeeded' });
    expect(await way()).toBe('ach');
  });

  it('is never overdue while a payment is on its way', async () => {
    const sent = await sentInvoice();
    await rows(
      admin(),
      sql`update app.invoices set due_on = current_date - 5 where id = ${sent.invoiceId}`,
    );
    await sys(invoiceRecordPayment, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
      amountCents: 100_000,
      method: 'ach',
      provider: 'stripe',
      status: 'processing',
      providerPaymentId: `pi_${randomUUID().slice(0, 12)}`,
    });
    const skipped = await sys(invoiceMarkOverdue, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
    });
    expect(skipped).toMatchObject({ changed: false, skipped: 'settling' });
    const got = await ask(invoiceGet, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner);
    expect(got.invoice.state).toBe('paying');
  });

  it('goes overdue when nothing is settling', async () => {
    const sent = await sentInvoice();
    await rows(
      admin(),
      sql`update app.invoices set due_on = current_date - 5 where id = ${sent.invoiceId}`,
    );
    const marked = await sys(invoiceMarkOverdue, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
    });
    expect(marked).toMatchObject({ changed: true, status: 'overdue' });
    const again = await sys(invoiceMarkOverdue, { workspaceId: w.wsId, invoiceId: sent.invoiceId });
    expect(again.skipped).toBe('already_overdue');
  });

  it('is voided while nothing has been paid, and refunded once something has', async () => {
    const clean = await sentInvoice();
    expect(
      (await run(invoiceVoid, { workspaceId: w.wsId, invoiceId: clean.invoiceId }, w.owner)).status,
    ).toBe('void');
    const paid = await sentInvoice();
    await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: paid.invoiceId, amountCents: 10_000 },
      w.owner,
    );
    const refused = await expectHfos(
      () => run(invoiceVoid, { workspaceId: w.wsId, invoiceId: paid.invoiceId }, w.owner),
      'rule_violation',
      'invoice_has_payments',
    );
    expect(refused.message).toBe('$100 has been paid against this invoice. Refund it instead.');
  });

  /**
   * Billing again (the wrong card was charged, say) is give it all back, void it, send a new one. So a paid
   * invoice is voided once everything paid on it has gone back — and not while any of it is still kept, still
   * arriving, or still on its way back.
   */
  it('is voided once everything paid on it has been given back, and not a moment before', async () => {
    const sent = await sentInvoice();
    const payment = await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 100_000 },
      w.owner,
    );
    expect(payment.invoiceStatus).toBe('paid');
    const some = await run(
      paymentRefund,
      { workspaceId: w.wsId, paymentId: payment.paymentId, amountCents: 40_000 },
      w.owner,
    );
    // A refund on its way back: nobody knows yet what the invoice holds.
    const moving = await expectHfos(
      () => run(invoiceVoid, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner),
      'rule_violation',
      'invoice_money_moving',
    );
    expect(moving.message).toBe(
      'A refund on this invoice is still on its way back. Void it once the refund has gone through.',
    );
    await sys(paymentRecordRefund, {
      workspaceId: w.wsId,
      refundId: some.refundId,
      status: 'succeeded',
    });
    const held = await expectHfos(
      () => run(invoiceVoid, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner),
      'rule_violation',
      'invoice_has_payments',
    );
    expect(held.message).toBe(
      '$600 paid against this invoice hasn’t been given back. Refund it instead.',
    );
    const rest = await run(
      paymentRefund,
      { workspaceId: w.wsId, paymentId: payment.paymentId },
      w.owner,
    );
    await sys(paymentRecordRefund, {
      workspaceId: w.wsId,
      refundId: rest.refundId,
      status: 'succeeded',
    });
    const refunded = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId },
      w.owner,
    );
    expect(refunded.invoice).toMatchObject({ status: 'paid', state: 'refunded', balanceCents: 0 });

    const voided = await run(
      invoiceVoid,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId, reason: 'Charged the wrong card' },
      w.owner,
    );
    expect(voided).toMatchObject({ status: 'void', balanceCents: 0, changed: true });
    const after = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId },
      w.owner,
    );
    expect(after.invoice).toMatchObject({
      state: 'void',
      amountPaidCents: 100_000,
      amountRefundedCents: 100_000,
    });
    // The payment and both refunds are still the record of what moved.
    expect(after.payments).toHaveLength(1);
    expect(after.refunds.map((r) => r.status)).toEqual(['succeeded', 'succeeded']);
  });

  it('is not voided while a payment is still arriving', async () => {
    const sent = await sentInvoice();
    await sys(invoiceRecordPayment, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
      amountCents: 100_000,
      method: 'ach',
      provider: 'stripe',
      status: 'processing',
      providerPaymentId: `pi_${randomUUID().slice(0, 12)}`,
    });
    const moving = await expectHfos(
      () => run(invoiceVoid, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner),
      'rule_violation',
      'invoice_money_moving',
    );
    expect(moving.message).toBe(
      'A payment on this invoice is still on its way. Once it lands, refund it, then void the invoice.',
    );
  });
});

// ---------- refunds ----------

describe('a refund', () => {
  it('is asked for as pending, settles through the worker, and never puts the money back on the bill', async () => {
    const sent = await sentInvoice();
    const payment = await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 100_000 },
      w.owner,
    );
    const asked = await run(
      paymentRefund,
      { workspaceId: w.wsId, paymentId: payment.paymentId, amountCents: 30_000 },
      w.owner,
    );
    expect(asked).toMatchObject({ status: 'pending', manual: true, amountCents: 30_000 });
    // Pending changes nothing: the roll-up counts only what succeeded.
    let got = await ask(invoiceGet, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner);
    expect(got.invoice.balanceCents).toBe(0);
    await sys(paymentRecordRefund, {
      workspaceId: w.wsId,
      refundId: asked.refundId,
      status: 'succeeded',
    });
    got = await ask(invoiceGet, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner);
    expect(got.invoice.amountRefundedCents).toBe(30_000);
    // Money given back, not money owed again: still paid, nothing due, and it reads as partly refunded.
    expect(got.invoice).toMatchObject({
      status: 'paid',
      state: 'partly_refunded',
      balanceCents: 0,
    });
    expect(got.invoice.paidAt).not.toBeNull();
  });

  it('refuses more than is left on the payment', async () => {
    const sent = await sentInvoice();
    const payment = await run(
      invoiceRecordCashPayment,
      { workspaceId: w.wsId, invoiceId: sent.invoiceId, amountCents: 100_000 },
      w.owner,
    );
    await run(
      paymentRefund,
      { workspaceId: w.wsId, paymentId: payment.paymentId, amountCents: 90_000 },
      w.owner,
    );
    await expectHfos(
      () =>
        run(
          paymentRefund,
          { workspaceId: w.wsId, paymentId: payment.paymentId, amountCents: 20_000 },
          w.owner,
        ),
      'rule_violation',
      'refund_over_balance',
    );
  });

  it('refuses while the account it was taken through is no longer connected', async () => {
    const sent = await sentInvoice();
    const [conn] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.payment_connections (workspace_id, provider, environment, status,
            external_account_id, connected_at)
          values (${w.wsId}, 'stripe', 'live', 'active', ${`acct_${randomUUID().slice(0, 10)}`}, now())
          returning id`,
    );
    const paid = await sys(invoiceRecordPayment, {
      workspaceId: w.wsId,
      invoiceId: sent.invoiceId,
      amountCents: 100_000,
      method: 'card',
      provider: 'stripe',
      connectionId: conn!.id,
      status: 'succeeded',
      providerPaymentId: `pi_${randomUUID().slice(0, 12)}`,
    });
    await rows(
      admin(),
      sql`update app.payment_connections
          set status = 'disconnected', disconnected_at = now(), disconnected_reason = 'person',
              is_default = false, token_enc = null
          where id = ${conn!.id}`,
    );
    await expectHfos(
      () => run(paymentRefund, { workspaceId: w.wsId, paymentId: paid.paymentId }, w.owner),
      'rule_violation',
      'payment_connection_not_connected',
    );
    // The same account connected again finds its credentials, and the refund goes through.
    await rows(
      admin(),
      sql`insert into app.payment_connections (workspace_id, provider, environment, status,
            external_account_id, connected_at)
          select workspace_id, provider, environment, 'active', external_account_id, now()
          from app.payment_connections where id = ${conn!.id}`,
    );
    const asked = await run(
      paymentRefund,
      { workspaceId: w.wsId, paymentId: paid.paymentId, amountCents: 1_000 },
      w.owner,
    );
    expect(asked.status).toBe('pending');
  });

  /** A card payment taken through a Stripe account of the business's, as the worker records it. */
  async function stripePayment(invoiceId: string, amountCents: number) {
    const [conn] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.payment_connections (workspace_id, provider, environment, status,
            external_account_id, connected_at)
          values (${w.wsId}, 'stripe', 'live', 'active', ${`acct_${randomUUID().slice(0, 10)}`}, now())
          returning id`,
    );
    const providerPaymentId = `pi_${randomUUID().slice(0, 12)}`;
    const paid = await sys(invoiceRecordPayment, {
      workspaceId: w.wsId,
      invoiceId,
      amountCents,
      method: 'card',
      provider: 'stripe',
      connectionId: conn!.id,
      status: 'succeeded',
      providerPaymentId,
    });
    return { paymentId: paid.paymentId, providerPaymentId };
  }

  const refundRow = async (refundId: string) =>
    (
      await rows<{ status: string; provider_refund_id: string | null; refunded_at: Date | null }>(
        admin(),
        sql`select status::text as status, provider_refund_id, refunded_at from app.refunds
            where id = ${refundId}`,
      )
    )[0]!;

  it('keeps one made in the provider’s own dashboard, once, and moves it on as the provider says', async () => {
    const sent = await sentInvoice();
    const { providerPaymentId } = await stripePayment(sent.invoiceId, 100_000);
    // A provider's refund ids are unique everywhere, so each run makes its own.
    const re = (n: number) => `re_${n}_${randomUUID().slice(0, 8)}`;
    const [first, second, third] = [re(1), re(2), re(3)];
    const dashboard = (
      status: 'pending' | 'succeeded',
      providerRefundId = first,
      amountCents = 40_000,
      paymentRef = providerPaymentId,
    ) =>
      sys(paymentRecordDashboardRefund, {
        workspaceId: w.wsId,
        provider: 'stripe',
        providerPaymentId: paymentRef,
        providerRefundId,
        amountCents,
        status,
        providerStatus: status,
      });
    const waiting = await dashboard('pending');
    expect(waiting).toMatchObject({ status: 'pending', created: true });
    let got = await ask(invoiceGet, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner);
    expect(got.invoice.amountRefundedCents).toBe(0);

    // It goes through: the same refund, now counted on the invoice, which stays paid.
    expect(await dashboard('succeeded')).toEqual({
      refundId: waiting.refundId,
      status: 'succeeded',
      created: false,
    });
    got = await ask(invoiceGet, { workspaceId: w.wsId, invoiceId: sent.invoiceId }, w.owner);
    expect(got.invoice).toMatchObject({
      amountRefundedCents: 40_000,
      status: 'paid',
      state: 'partly_refunded',
    });
    const kept = await refundRow(waiting.refundId!);

    // Heard again, nothing changes, not even when it went through; and it was said once.
    await dashboard('succeeded');
    expect(await refundRow(waiting.refundId!)).toEqual(kept);
    const [said] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.events
          where entity_id = ${waiting.refundId} and event_type = 'refund.recorded'`,
    );
    expect(said!.n).toBe(1);

    // More than is left on the payment, or a payment never taken here, is passed over.
    const none = { refundId: null, status: null, created: false };
    expect(await dashboard('succeeded', second, 70_000)).toEqual(none);
    expect(await dashboard('succeeded', third, 1_000, 'pi_never_taken_here')).toEqual(none);
  });

  it('never loses the provider’s id for a refund, nor when it went through, on hearing it again', async () => {
    const sent = await sentInvoice();
    const { paymentId } = await stripePayment(sent.invoiceId, 100_000);
    const asked = await run(
      paymentRefund,
      { workspaceId: w.wsId, paymentId, amountCents: 10_000 },
      w.owner,
    );
    const record = (input: Record<string, unknown>) =>
      sys(paymentRecordRefund, { workspaceId: w.wsId, refundId: asked.refundId, ...input });
    // Still waiting, with the provider's id now known.
    const providerRefundId = `re_${randomUUID().slice(0, 12)}`;
    await record({ status: 'pending', providerRefundId });
    expect(await refundRow(asked.refundId)).toMatchObject({
      status: 'pending',
      provider_refund_id: providerRefundId,
    });
    // An answer without the refund's own id keeps the one known. The dates are a day or two back, so the
    // business's 30-day summary further down counts this refund whatever day the tests run.
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    await record({ status: 'succeeded', refundedAt: daysAgo(2) });
    const done = await refundRow(asked.refundId);
    expect(done).toMatchObject({ status: 'succeeded', provider_refund_id: providerRefundId });
    await record({ status: 'succeeded', refundedAt: daysAgo(1) });
    expect(await refundRow(asked.refundId)).toEqual(done);
  });

  /**
   * Stored, a refunded invoice is still paid; everywhere it is listed it has to read as refunded. The two lists
   * that are not `invoice.list` — the invoices an estimate raised, and a plan's cycles — carry that `state` too.
   */
  it('reads as refunded under the estimate it came from and on the plan that billed it', async () => {
    const giveItAllBack = async (invoiceId: string, amountCents: number) => {
      const payment = await run(
        invoiceRecordCashPayment,
        { workspaceId: w.wsId, invoiceId, amountCents },
        w.owner,
      );
      const asked = await run(
        paymentRefund,
        { workspaceId: w.wsId, paymentId: payment.paymentId },
        w.owner,
      );
      await sys(paymentRecordRefund, {
        workspaceId: w.wsId,
        refundId: asked.refundId,
        status: 'succeeded',
      });
    };

    const made = await newEstimate();
    await run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner);
    const converted = await run(
      estimateConvert,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    await run(invoiceSend, { workspaceId: w.wsId, invoiceId: converted.invoiceId }, w.owner);
    const beforeRefund = await ask(
      estimateGet,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    expect(beforeRefund.invoices).toEqual([
      expect.objectContaining({ id: converted.invoiceId, status: 'sent', state: 'sent' }),
    ]);
    await giveItAllBack(converted.invoiceId, converted.totalCents);
    const fromEstimate = await ask(
      estimateGet,
      { workspaceId: w.wsId, estimateId: made.estimateId },
      w.owner,
    );
    expect(fromEstimate.invoices).toEqual([
      expect.objectContaining({ id: converted.invoiceId, status: 'paid', state: 'refunded' }),
    ]);

    const started = await run(
      subscriptionStart,
      {
        workspaceId: w.wsId,
        personId: w.personId,
        planName: 'Comfort Club',
        priceCents: 2_900,
        interval: 'month',
      },
      w.owner,
    );
    const cycle = await run(
      invoiceCreate,
      {
        workspaceId: w.wsId,
        personId: w.personId,
        title: 'Comfort Club',
        purpose: 'subscription',
        subscriptionId: started.subscriptionId,
        lines: [{ name: 'Comfort Club', quantity: 1, unitPriceCents: 2_900, taxable: false }],
      },
      w.owner,
    );
    const sentCycle = await run(
      invoiceSend,
      { workspaceId: w.wsId, invoiceId: cycle.invoiceId },
      w.owner,
    );
    await giveItAllBack(cycle.invoiceId, sentCycle.totalCents);
    const onPlan = await ask(
      subscriptionGet,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
      w.owner,
    );
    expect(onPlan.invoices).toEqual([
      expect.objectContaining({ id: cycle.invoiceId, status: 'paid', state: 'refunded' }),
    ]);
  });
});

// ---------- plans ----------

describe('a maintenance plan', () => {
  /** A connected account to bill through, written the way the worker's activate does. */
  async function connectedAccount(label: string): Promise<string> {
    const [row] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.payment_connections (workspace_id, provider, environment, status,
            external_account_id, label, token_enc, token_key_id, connected_at)
          values (${w.wsId}, 'stripe', 'test', 'active', ${`acct_${randomUUID().slice(0, 8)}`},
            ${label}, 'sealed', 'test-key', now())
          returning id`,
    );
    return row!.id;
  }

  it('is copied as it is sold, and can be moved between accounts only before the provider holds it', async () => {
    const first = await connectedAccount('First account');
    const second = await connectedAccount('Second account');
    const plan = await run(
      planCreate,
      {
        workspaceId: w.wsId,
        name: 'Comfort Club',
        priceCents: 2_900,
        interval: 'month',
        includes: ['Two visits a year'],
      },
      w.owner,
    );
    const started = await run(
      subscriptionStart,
      {
        workspaceId: w.wsId,
        personId: w.personId,
        planId: plan.planId,
        connectionId: first,
      },
      w.owner,
    );
    expect(started.status).toBe('draft');

    // Nothing at the provider yet, so it can still be billed anywhere.
    const moved = await run(
      subscriptionSetConnection,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId, connectionId: second },
      w.owner,
    );
    expect(moved.changed).toBe(true);
    const got = await ask(
      subscriptionGet,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
      w.owner,
    );
    expect(got.subscription).toMatchObject({
      planName: 'Comfort Club',
      priceCents: 2_900,
      connectionId: second,
      includes: ['Two visits a year'],
    });

    // Once the provider holds it, a plan lives inside that one account: it is cancelled and started again.
    await sys(subscriptionRecordCycle, {
      workspaceId: w.wsId,
      subscriptionId: started.subscriptionId,
      outcome: 'activated',
      externalSubscriptionId: `sub_${randomUUID().slice(0, 8)}`,
      currentPeriodStart: '2026-09-22',
      currentPeriodEnd: '2026-10-22',
      nextBillingOn: '2026-10-22',
    });
    await expectHfos(
      () =>
        run(
          subscriptionSetConnection,
          { workspaceId: w.wsId, subscriptionId: started.subscriptionId, connectionId: first },
          w.owner,
        ),
      'rule_violation',
      'subscription_at_provider',
    );

    // Pausing and starting it again are the two ways to stop the money without ending the plan.
    expect(
      (
        await run(
          subscriptionPause,
          { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
          w.owner,
        )
      ).status,
    ).toBe('paused');
    expect(
      (
        await run(
          subscriptionResume,
          { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
          w.owner,
        )
      ).status,
    ).toBe('active');
    // A member may not see a plan at all: it is money owed every month.
    await expectHfos(() => ask(subscriptionList, { workspaceId: w.wsId }, w.tech), 'forbidden');
  });

  it('starts waiting on the customer, and only the provider may say what card it bills', async () => {
    const account = await connectedAccount('Card account');
    const plan = await run(
      planCreate,
      { workspaceId: w.wsId, name: 'Comfort Club Plus', priceCents: 29_000, interval: 'year' },
      w.owner,
    );
    const started = await run(
      subscriptionStart,
      {
        workspaceId: w.wsId,
        personId: w.personId,
        planId: plan.planId,
        connectionId: account,
      },
      w.owner,
    );
    // Neither provider will bill a customer they have no card for, so a new plan waits on them.
    const waiting = (
      await ask(
        subscriptionGet,
        { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
        w.owner,
      )
    ).subscription;
    expect(waiting).toMatchObject({ status: 'draft', hasCard: false, cardBrand: null });
    expect(waiting.cardRequestedAt).not.toBeNull();

    // Asking again keeps the same link working: it is the ask that is repeated, never the plan.
    const asked = await run(
      subscriptionRequestCard,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId, channels: ['email'] },
      w.owner,
    );
    expect(asked).toMatchObject({ hasCard: false, changed: true });

    // A person may not write a word of what the provider decides, whatever they send.
    const stillOne = await rows<{ pay_version: number }>(
      admin(),
      sql`select pay_version from app.subscriptions where id = ${started.subscriptionId}`,
    );
    expect(stillOne[0]!.pay_version).toBe(1);
    const refused = await rows(
      admin(),
      sql`update app.subscriptions set card_last4 = '4242'
          where id = ${started.subscriptionId}::uuid`,
    ).then(
      () => 'it was allowed',
      (e: unknown) => String((e as { cause?: { message?: string } })?.cause?.message ?? e),
    );
    expect(refused).toMatch(/provider decides/i);

    // The worker's own command is what writes it, and the wait ends there.
    const saved = await sys(subscriptionRecordCard, {
      workspaceId: w.wsId,
      subscriptionId: started.subscriptionId,
      provider: 'stripe',
      connectionId: account,
      customerRef: 'cus_test_1',
      methodToken: 'pm_test_1',
      cardBrand: 'Visa',
      cardLast4: '4242',
      cardExpiryMonth: 4,
      cardExpiryYear: 2029,
    });
    expect(saved).toMatchObject({ hasCard: true, cardRequestedAt: null });
    const withCard = (
      await ask(
        subscriptionGet,
        { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
        w.owner,
      )
    ).subscription;
    expect(withCard).toMatchObject({
      hasCard: true,
      cardBrand: 'Visa',
      cardLast4: '4242',
      cardExpiryMonth: 4,
      cardExpiryYear: 2029,
      cardRequestedAt: null,
    });
    // And what may never be read back out of a query, however the card got there.
    expect(Object.keys(withCard)).not.toContain('methodToken');
    expect(Object.keys(withCard)).not.toContain('customerRef');
  });

  it('left unmanaged by a disconnect is handed back by pointing it at a connected account', async () => {
    const account = await connectedAccount('Back again');
    const plan = await run(
      planCreate,
      { workspaceId: w.wsId, name: 'Commercial Care', priceCents: 14_900, interval: 'month' },
      w.owner,
    );
    const started = await run(
      subscriptionStart,
      { workspaceId: w.wsId, personId: w.personId, planId: plan.planId },
      w.owner,
    );
    await sys(subscriptionRecordCycle, {
      workspaceId: w.wsId,
      subscriptionId: started.subscriptionId,
      outcome: 'unmanaged',
      externalSubscriptionId: `sub_${randomUUID().slice(0, 8)}`,
      message: 'The account this plan bills through isn’t connected any more.',
    });
    const stranded = await ask(
      subscriptionGet,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
      w.owner,
    );
    expect(stranded.subscription.status).toBe('unmanaged');
    expect(stranded.subscription.lastError).toMatch(/isn’t connected/);
    // While it is unmanaged nothing here may drive it — the tokens are gone on purpose.
    await expectHfos(
      () =>
        run(
          subscriptionPause,
          { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
          w.owner,
        ),
      'rule_violation',
      'subscription_unmanaged',
    );
    const back = await run(
      subscriptionSetConnection,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId, connectionId: account },
      w.owner,
    );
    expect(back.status).toBe('active');
  });
});

describe('a plan billed by invoice', () => {
  const CHICAGO = 'America/Chicago';
  const today = () => localDateOf(Date.now(), CHICAGO);
  const planOf = async (subscriptionId: string) =>
    (await ask(subscriptionGet, { workspaceId: w.wsId, subscriptionId }, w.owner)).subscription;
  /** A bill date that has come: written the way a day passing would leave it. */
  const dueYesterday = async (subscriptionId: string) => {
    const day = addDays(today(), -1);
    await rows(
      admin(),
      sql`update app.subscriptions set next_billing_on = ${day}::date, cycle_anchor_on = ${day}::date
          where id = ${subscriptionId}::uuid`,
    );
    return day;
  };
  async function account(): Promise<string> {
    const [row] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.payment_connections (workspace_id, provider, environment, status,
            external_account_id, label, token_enc, token_key_id, connected_at)
          values (${w.wsId}, 'stripe', 'test', 'active', ${`acct_${randomUUID().slice(0, 8)}`},
            'Invoices account', 'sealed', 'test-key', now())
          returning id`,
    );
    return row!.id;
  }
  const startOne = async (over: Record<string, unknown> = {}) =>
    run(
      subscriptionStart,
      {
        workspaceId: w.wsId,
        personId: w.personId,
        planName: 'Lawn Care Monthly',
        priceCents: 12_000,
        interval: 'month',
        taxable: false,
        connectionId: await account(),
        collection: 'invoice',
        ...over,
      },
      w.owner,
    );

  it('is live at once, with nothing to wait for and no card to ask for', async () => {
    const started = await startOne();
    expect(started).toMatchObject({ status: 'active', nextBillingOn: today() });
    const plan = await planOf(started.subscriptionId);
    expect(plan).toMatchObject({
      collection: 'invoice',
      cardRequestedAt: null,
      startedOn: today(),
    });
    await expectHfos(
      () =>
        run(
          subscriptionRequestCard,
          { workspaceId: w.wsId, subscriptionId: started.subscriptionId, channels: ['email'] },
          w.owner,
        ),
      'rule_violation',
      'subscription_billed_by_invoice',
    );
    // A card plan still starts the way it always has.
    const byCard = await startOne({ collection: undefined });
    expect((await planOf(byCard.subscriptionId)).collection).toBe('card');
    expect(byCard.status).toBe('draft');
  });

  it('starts on a later day, and never on one that has gone', async () => {
    const later = addDays(today(), 10);
    const started = await startOne({ startedOn: later });
    expect(started.nextBillingOn).toBe(later);
    await expectHfos(() => startOne({ startedOn: addDays(today(), -1) }), 'validation');
    // Nothing is billed before its day.
    const early = await sys(subscriptionBillCycle, {
      workspaceId: w.wsId,
      subscriptionId: started.subscriptionId,
      dueOn: later,
    });
    expect(early).toMatchObject({ invoiceId: null, changed: false });
  });

  it('raises and sends its invoice on the day, once, and moves on a cycle', async () => {
    const started = await startOne();
    const due = await dueYesterday(started.subscriptionId);
    const billed = await sys(subscriptionBillCycle, {
      workspaceId: w.wsId,
      subscriptionId: started.subscriptionId,
      dueOn: due,
    });
    expect(billed.changed).toBe(true);
    expect(billed.nextBillingOn).toBe(addPlanMonths(due, 1));
    const invoice = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: billed.invoiceId },
      w.owner,
    );
    expect(invoice.invoice).toMatchObject({
      status: 'sent',
      balanceCents: 12_000,
      purpose: 'subscription',
    });
    expect(invoice.invoice.lines[0]!.description).toMatch(/^For /);
    // The invoice goes out the way every invoice does: its `invoice.sent` asks for it to be sent.
    const [sent] = await rows<{ payload: { channels: string[] } }>(
      admin(),
      sql`select payload from app.events where entity_id = ${billed.invoiceId}::uuid
          and event_type = 'invoice.sent'`,
    );
    expect(sent!.payload.channels).toEqual(['email']);
    // The same bill again (a retried job) finds nothing left to do.
    const again = await sys(subscriptionBillCycle, {
      workspaceId: w.wsId,
      subscriptionId: started.subscriptionId,
      dueOn: due,
    });
    expect(again).toMatchObject({ invoiceId: null, changed: false });
    const [count] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.invoices where subscription_id = ${started.subscriptionId}::uuid`,
    );
    expect(count!.n).toBe(1);
  });

  it('ignores what a provider says about it, and bills nothing while paused', async () => {
    const started = await startOne();
    await sys(subscriptionRecordCycle, {
      workspaceId: w.wsId,
      subscriptionId: started.subscriptionId,
      outcome: 'ended',
      message: 'Ended at the provider.',
    });
    expect((await planOf(started.subscriptionId)).status).toBe('active');
    await run(
      subscriptionPause,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
      w.owner,
    );
    const due = await dueYesterday(started.subscriptionId);
    expect(
      (
        await sys(subscriptionBillCycle, {
          workspaceId: w.wsId,
          subscriptionId: started.subscriptionId,
          dueOn: due,
        })
      ).changed,
    ).toBe(false);
    // Paused, it can't be switched; started again, it picks up from today, not from the bill it missed.
    await expectHfos(
      () =>
        run(
          subscriptionSetCollection,
          { workspaceId: w.wsId, subscriptionId: started.subscriptionId, collection: 'card' },
          w.owner,
        ),
      'rule_violation',
      'subscription_paused',
    );
    const resumed = await run(
      subscriptionResume,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId },
      w.owner,
    );
    expect(resumed.nextBillingOn! >= today()).toBe(true);
  });

  it('switches to a card from its next bill and waits for one, then back with a day of its own', async () => {
    const started = await startOne({ startedOn: addDays(today(), 5) });
    const toCard = await run(
      subscriptionSetCollection,
      { workspaceId: w.wsId, subscriptionId: started.subscriptionId, collection: 'card' },
      w.owner,
    );
    expect(toCard).toMatchObject({ status: 'draft', nextBillingOn: addDays(today(), 5) });
    const waiting = await planOf(started.subscriptionId);
    expect(waiting).toMatchObject({ collection: 'card', hasCard: false });
    expect(waiting.cardRequestedAt).not.toBeNull();
    // Nothing was sent: asking them for the card is its own button.
    const asked = await rows(
      admin(),
      sql`select 1 from app.events where entity_id = ${started.subscriptionId}::uuid
          and event_type = 'subscription.card_requested'`,
    );
    expect(asked).toHaveLength(0);

    const back = await run(
      subscriptionSetCollection,
      {
        workspaceId: w.wsId,
        subscriptionId: started.subscriptionId,
        collection: 'invoice',
        firstBillOn: addDays(today(), 20),
      },
      w.owner,
    );
    expect(back).toMatchObject({ status: 'active', nextBillingOn: addDays(today(), 20) });
    expect((await planOf(started.subscriptionId)).cardRequestedAt).toBeNull();
    await expectHfos(
      () =>
        run(
          subscriptionSetCollection,
          {
            workspaceId: w.wsId,
            subscriptionId: started.subscriptionId,
            collection: 'invoice',
            firstBillOn: addDays(today(), -2),
          },
          w.owner,
        ),
      'validation',
    );
  });

  it('switched from a card that was charging, waits for the provider to let go before its first invoice', async () => {
    const byCard = await startOne({ collection: 'card' });
    const providerPlan = `sub_${randomUUID().slice(0, 8)}`;
    const nextCharge = addDays(today(), 12);
    await sys(subscriptionRecordCycle, {
      workspaceId: w.wsId,
      subscriptionId: byCard.subscriptionId,
      outcome: 'activated',
      externalSubscriptionId: providerPlan,
      currentPeriodStart: addDays(today(), -18),
      currentPeriodEnd: nextCharge,
      nextBillingOn: nextCharge,
    });
    const switched = await run(
      subscriptionSetCollection,
      { workspaceId: w.wsId, subscriptionId: byCard.subscriptionId, collection: 'invoice' },
      w.owner,
    );
    // The cycle the card already paid for is never invoiced: the first invoice is the day it would next charge.
    expect(switched).toMatchObject({ status: 'active', nextBillingOn: nextCharge });
    const [stops] = await rows<{ payload: { stopsAtProvider: boolean } }>(
      admin(),
      sql`select payload from app.events where entity_id = ${byCard.subscriptionId}::uuid
          and event_type = 'subscription.collection_changed'`,
    );
    expect(stops!.payload.stopsAtProvider).toBe(true);
    // A provider that only stops at the end of a later period moves the first invoice to that day.
    const stopsOn = addDays(today(), 15);
    await sys(subscriptionRecordCycle, {
      workspaceId: w.wsId,
      subscriptionId: byCard.subscriptionId,
      outcome: 'released',
      externalSubscriptionId: providerPlan,
      nextBillingOn: stopsOn,
    });
    const released = await planOf(byCard.subscriptionId);
    expect(released).toMatchObject({ externalSubscriptionId: null, nextBillingOn: stopsOn });
    // Cancelling one is cancelling it: nothing more goes out.
    await run(
      subscriptionCancel,
      { workspaceId: w.wsId, subscriptionId: byCard.subscriptionId },
      w.owner,
    );
    expect((await planOf(byCard.subscriptionId)).nextBillingOn).toBeNull();
  });

  it('one a move brought in stays not started, whichever account it is pointed at', async () => {
    const started = await startOne();
    // What a move leaves: billed by invoice over there, unmanaged here, with where it came from.
    await rows(
      admin(),
      sql`update app.subscriptions set status = 'unmanaged', moved_from = 'gohighlevel', connection_id = null
          where id = ${started.subscriptionId}::uuid`,
    );
    expect(await planOf(started.subscriptionId)).toMatchObject({
      status: 'unmanaged',
      collection: 'invoice',
      movedFrom: 'gohighlevel',
    });
    const moved = await run(
      subscriptionSetConnection,
      {
        workspaceId: w.wsId,
        subscriptionId: started.subscriptionId,
        connectionId: await account(),
      },
      w.owner,
    );
    expect(moved.status).toBe('unmanaged');
    // And switching how it is paid is not how it starts either.
    await expectHfos(
      () =>
        run(
          subscriptionSetCollection,
          { workspaceId: w.wsId, subscriptionId: started.subscriptionId, collection: 'card' },
          w.owner,
        ),
      'rule_violation',
      'subscription_unmanaged',
    );
  });

  /** What a move leaves: a plan not started here, with where it came from and how they paid there. */
  const movedIn = async (over: { collection: 'card' | 'invoice'; next: string | null }) => {
    const started = await startOne();
    await rows(
      admin(),
      sql`update app.subscriptions set status = 'unmanaged', moved_from = 'gohighlevel', connection_id = null,
            collection = ${over.collection}::app.plan_collection, next_billing_on = ${over.next}::date,
            cycle_anchor_on = ${over.next}::date,
            external_subscription_id = ${over.collection === 'card' ? `sub_${randomUUID().slice(0, 8)}` : null}
          where id = ${started.subscriptionId}::uuid`,
    );
    return started.subscriptionId;
  };

  it('switched over, a move’s recurring invoice bills here from the next date it hasn’t billed there', async () => {
    // Its date there has gone, so that bill may already have gone out from there: the next one is the first here.
    const gone = addDays(today(), -3);
    const id = await movedIn({ collection: 'invoice', next: gone });
    const listed = await ask(
      subscriptionList,
      { workspaceId: w.wsId, movedIn: true, limit: 100 },
      w.owner,
    );
    expect(listed.subscriptions.map((s) => s.id)).toContain(id);
    const out = await run(
      subscriptionSwitchOver,
      { workspaceId: w.wsId, subscriptionId: id, collection: 'invoice' },
      w.owner,
    );
    const first = nextPlanBillOn(gone, { interval: 'month', intervalCount: 1 }, today());
    expect(out).toMatchObject({ status: 'active', nextBillingOn: first, changed: true });
    const plan = await planOf(id);
    expect(plan).toMatchObject({
      collection: 'invoice',
      movedFrom: 'gohighlevel',
      oldBillStoppedAt: null,
    });
    expect(plan.switchedOverAt).not.toBeNull();
    // Pressed twice, it is still one plan switched over once.
    const again = await run(
      subscriptionSwitchOver,
      { workspaceId: w.wsId, subscriptionId: id, collection: 'invoice' },
      w.owner,
    );
    expect(again.changed).toBe(false);

    // The old system couldn't be asked to stop it: the plan carries where to stop it by hand…
    await sys(subscriptionRecordOldBill, {
      workspaceId: w.wsId,
      subscriptionId: id,
      stopped: false,
      steps: 'In GoHighLevel, open Payments, find the recurring invoice and cancel it.',
    });
    expect((await planOf(id)).oldBillSteps).toContain('In GoHighLevel');
    // …until the person says they did.
    const marked = await run(
      subscriptionMarkOldBillStopped,
      { workspaceId: w.wsId, subscriptionId: id },
      w.owner,
    );
    expect(marked.changed).toBe(true);
    const done = await planOf(id);
    expect(done.oldBillStoppedAt).not.toBeNull();
    expect(done.oldBillSteps).toBeNull();
    // A late answer from the old system changes nothing now.
    const late = await sys(subscriptionRecordOldBill, {
      workspaceId: w.wsId,
      subscriptionId: id,
      stopped: false,
    });
    expect(late.changed).toBe(false);
  });

  it('switched over to a card, a move’s card plan waits for a new card and lets go of the old processor', async () => {
    const later = addDays(today(), 10);
    const id = await movedIn({ collection: 'card', next: later });
    const out = await run(
      subscriptionSwitchOver,
      { workspaceId: w.wsId, subscriptionId: id, collection: 'card' },
      w.owner,
    );
    expect(out).toMatchObject({ status: 'draft', nextBillingOn: later });
    const plan = await planOf(id);
    expect(plan).toMatchObject({
      collection: 'card',
      externalSubscriptionId: null,
      provider: null,
    });
    expect(plan.cardRequestedAt).not.toBeNull();
  });

  it('won’t switch over a plan made here, one that ended there, or onto a day that has gone', async () => {
    const mine = await startOne();
    await expectHfos(
      () =>
        run(
          subscriptionSwitchOver,
          { workspaceId: w.wsId, subscriptionId: mine.subscriptionId, collection: 'invoice' },
          w.owner,
        ),
      'rule_violation',
      'subscription_not_moved_in',
    );
    const ended = await movedIn({ collection: 'invoice', next: null });
    await rows(
      admin(),
      sql`update app.subscriptions set status = 'cancelled', cancelled_at = now() where id = ${ended}::uuid`,
    );
    await expectHfos(
      () =>
        run(
          subscriptionSwitchOver,
          { workspaceId: w.wsId, subscriptionId: ended, collection: 'invoice' },
          w.owner,
        ),
      'rule_violation',
      'subscription_cancelled',
    );
    const waiting = await movedIn({ collection: 'invoice', next: addDays(today(), 5) });
    await expectHfos(
      () =>
        run(
          subscriptionSwitchOver,
          {
            workspaceId: w.wsId,
            subscriptionId: waiting,
            collection: 'invoice',
            firstBillOn: addDays(today(), -1),
          },
          w.owner,
        ),
      'validation',
    );
    // Nothing to stop in the old system on a plan not switched over yet.
    await expectHfos(
      () =>
        run(
          subscriptionMarkOldBillStopped,
          { workspaceId: w.wsId, subscriptionId: waiting },
          w.owner,
        ),
      'rule_violation',
      'subscription_not_switched_over',
    );
  });
});

// ---------- who sees what ----------

describe('the member rule', () => {
  it('shows a member the invoice for the job they worked, and not the next one', async () => {
    const theirs = await sentInvoice({ attendeeId: w.techAttendeeId });
    const someone = await sentInvoice({ attendeeId: w.mateAttendeeId });
    const ownerSees = await ask(invoiceList, { workspaceId: w.wsId, limit: 100 }, w.owner);
    expect(ownerSees.invoices.map((i) => i.id)).toEqual(
      expect.arrayContaining([theirs.invoiceId, someone.invoiceId]),
    );
    const techSees = await ask(invoiceList, { workspaceId: w.wsId, limit: 100 }, w.tech);
    const ids = techSees.invoices.map((i) => i.id);
    expect(ids).toContain(theirs.invoiceId);
    expect(ids).not.toContain(someone.invoiceId);
    // And the one they can't see doesn't exist for them, rather than being refused.
    await expectHfos(
      () => ask(invoiceGet, { workspaceId: w.wsId, invoiceId: someone.invoiceId }, w.tech),
      'not_found',
    );
    const mine = await ask(
      invoiceGet,
      { workspaceId: w.wsId, invoiceId: theirs.invoiceId },
      w.tech,
    );
    expect(mine.invoice.id).toBe(theirs.invoiceId);
  });

  it('shows a member the payments on their own job’s invoice only', async () => {
    const theirs = await sentInvoice({ attendeeId: w.techAttendeeId });
    const someone = await sentInvoice({ attendeeId: w.mateAttendeeId });
    for (const inv of [theirs, someone])
      await run(
        invoiceRecordCashPayment,
        { workspaceId: w.wsId, invoiceId: inv.invoiceId, amountCents: 5_000 },
        w.owner,
      );
    const seen = await ask(paymentList, { workspaceId: w.wsId, limit: 100 }, w.tech);
    const invoiceIds = new Set(seen.payments.map((p) => p.invoiceId));
    expect(invoiceIds.has(theirs.invoiceId)).toBe(true);
    expect(invoiceIds.has(someone.invoiceId)).toBe(false);
  });

  it('shows a member the estimates on the leads they own, and not the loose ones', async () => {
    const theirs = await newEstimate({ leadId: w.techLeadId });
    const loose = await newEstimate({ leadId: w.looseLeadId });
    const seen = await ask(estimateList, { workspaceId: w.wsId, limit: 100 }, w.tech);
    const ids = seen.estimates.map((e) => e.id);
    expect(ids).toContain(theirs.estimateId);
    expect(ids).not.toContain(loose.estimateId);
  });

  it('withholds the whole business’s receivables, and every button that spends money', async () => {
    await expectHfos(() => ask(moneySummary, { workspaceId: w.wsId }, w.tech), 'forbidden');
    const made = await newEstimate();
    await expectHfos(
      () => run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.tech),
      'forbidden',
    );
    const someInvoice = await sentInvoice();
    await expectHfos(
      () =>
        run(
          invoiceRecordCashPayment,
          { workspaceId: w.wsId, invoiceId: someInvoice.invoiceId, amountCents: 100 },
          w.tech,
        ),
      'forbidden',
    );
  });

  it('answers money.summary for an owner with what is owed, late and collected', async () => {
    const summary = await ask(moneySummary, { workspaceId: w.wsId, days: 30 }, w.owner);
    expect(summary.outstandingCents).toBeGreaterThan(0);
    expect(summary.collectedCents).toBeGreaterThan(0);
    expect(summary.overdueCents).toBeGreaterThanOrEqual(0);
    // Collected is what came in less what went back — the headline says "after $X refunded" — and what is
    // outstanding counts only what is still owed, which a refund never adds to.
    const [ledger] = await rows<{ paid: number; refunded: number; owed: number }>(
      admin(),
      sql`select
            (select coalesce(sum(amount_cents), 0) from app.payments
              where workspace_id = ${w.wsId} and status = 'succeeded')::float8 as paid,
            (select coalesce(sum(amount_cents), 0) from app.refunds
              where workspace_id = ${w.wsId} and status = 'succeeded')::float8 as refunded,
            (select coalesce(sum(balance_cents), 0) from app.invoices
              where workspace_id = ${w.wsId} and status in ('sent', 'partly_paid', 'overdue')
                and balance_cents > 0)::float8 as owed`,
    );
    expect(summary.refundedCents).toBeGreaterThan(0);
    expect(summary.refundedCents).toBe(ledger!.refunded);
    expect(summary.collectedCents).toBe(ledger!.paid - ledger!.refunded);
    expect(summary.outstandingCents).toBe(ledger!.owed);
  });

  it('answers money.for_record for the visit a member worked', async () => {
    const theirs = await sentInvoice({ attendeeId: w.techAttendeeId });
    const [appt] = await rows<{ appointment_id: string }>(
      admin(),
      sql`select appointment_id from app.appointment_attendees where id = ${w.techAttendeeId}`,
    );
    const panel = await ask(
      moneyForRecord,
      { workspaceId: w.wsId, recordType: 'appointment', recordId: appt!.appointment_id },
      w.tech,
    );
    expect(panel.invoices.map((i) => i.id)).toContain(theirs.invoiceId);
    // Plans are owners' business: a member's panel never carries them.
    expect(panel.subscriptions).toEqual([]);
  });
});

// ---------- the Action Center ----------

describe('a lead with an estimate still out', () => {
  it('raises neither “Gone quiet” nor “No next action” (the detectors stand down)', () => {
    const settings = defaultAttentionSettings();
    const now = new Date();
    const quiet = leadFacts({ lastContactAt: new Date(Date.now() - 60 * DAY).toISOString() });
    // Without one, both hold.
    expect(
      DETECTORS.stale_opportunity.detect({ business, lead: quiet }, settings, now),
    ).not.toBeNull();
    expect(
      DETECTORS.missing_next_action.detect({ business, lead: quiet }, settings, now),
    ).not.toBeNull();
    const withEstimate = { ...quiet, estimateOutAt: new Date(Date.now() - 2 * DAY).toISOString() };
    expect(
      DETECTORS.stale_opportunity.detect({ business, lead: withEstimate }, settings, now),
    ).toBeNull();
    expect(
      DETECTORS.missing_next_action.detect({ business, lead: withEstimate }, settings, now),
    ).toBeNull();
  });

  it('and the sweep agrees: no card for the lead while its estimate is out, one once it is answered', async () => {
    // An old, quiet, low-value lead, so nothing hotter than "gone quiet" can hold for it (one card per lead).
    const [stage] = await rows<{ id: string; pipeline_id: string }>(
      admin(),
      sql`select id, pipeline_id from app.pipeline_stages
          where workspace_id = ${w.wsId} and kind = 'open' order by position limit 1`,
    );
    const [quietLead] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.leads (workspace_id, pipeline_id, stage_id, person_id, title, value_cents,
            assignee_user_id, created_at, stage_entered_at, last_contact_at, first_response_at)
          values (${w.wsId}, ${stage!.pipeline_id}, ${stage!.id}, ${w.personId}, 'Quiet job', 1000,
            ${w.tech.id}, now() - interval '60 days', now() - interval '60 days',
            now() - interval '60 days', now() - interval '60 days')
          returning id`,
    );
    const leadId = quietLead!.id;
    const sweep = () =>
      asWorker(worker(), { workspaceId: w.wsId, organizationId: w.orgId }, (tx) =>
        reconcile(tx, w.wsId, [{ type: 'lead', id: leadId }], new Date()),
      );
    const openKinds = async () =>
      (
        await rows<{ kind: string }>(
          admin(),
          sql`select kind from app.attention_items
              where workspace_id = ${w.wsId} and subject_id = ${leadId} and state = 'open'`,
        )
      ).map((r) => r.kind);
    // Left alone, it goes quiet and asks to be chased.
    await sweep();
    expect(await openKinds()).toContain('stale_opportunity');

    const made = await newEstimate({ leadId });
    await run(estimateSend, { workspaceId: w.wsId, estimateId: made.estimateId }, w.owner);
    await sweep();
    expect(await openKinds()).not.toContain('stale_opportunity');
    expect(await openKinds()).not.toContain('missing_next_action');

    await sys(estimateDeclineOnline, {
      workspaceId: w.wsId,
      estimateId: made.estimateId,
      reason: 'Too much',
    });
    await sweep();
    expect(await openKinds()).toContain('stale_opportunity');
  });
});
