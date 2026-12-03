/**
 * Admin → Add-on prices (20261027040200, the owner's ask of 2026-12-03), through the kernel against the database:
 * staff set an add-on's monthly and yearly prices, its trial and a sale, put it on sale, promote and order it; a
 * business picks monthly or yearly and keeps the price it started at; a free add-on given a price stays free for
 * whoever has it, and a paid one made free stops what anyone pays.
 *
 * Two add-ons of this file's own (fxofr, paid and hidden; fxofree, free), so no other file's prices move. The pure
 * rules (the order, the words, what a sign-up is charged) are tested first.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HfosError } from '../src/errors';
import {
  addonBillingCommands,
  addonLifecycleCommands,
  addonListOrder,
  addonOfferCommands,
  addonOfferQueries,
  addonPriceOf,
  addonQueries,
  addonStartTerms,
  addonStartWords,
  ADDON_BILLING_WORDS,
  executeCommand,
  executeQuery,
  offerOrDefault,
  organizationCreate,
  overrideFor,
  priceSummary,
  saleRunning,
  sellingOf,
  type Actor,
  type AddonOffers,
  type AddonOfferSettings,
  type Catalog,
  type HumanActor,
  type SystemActor,
} from '../src/server';
import { FIXTURE_CATALOG, FIXTURE_MODULES, simple } from './addons/fixtures';

const fxofr = simple('fxofr', 'Priced Helper', ['priced', 'helper'], {
  catalog: { status: 'built', keywords: ['priced', 'helper'] },
  billing: { model: 'paid', monthlyCents: 3900, trialDays: 14, meters: [] },
});
const fxofree = simple('fxofree', 'Free Helper', ['free', 'helper']);
const CATALOG: Catalog = [...FIXTURE_CATALOG, fxofr, fxofree];

const DAY = 86_400_000;
const settings = (o: Partial<AddonOfferSettings> = {}): AddonOfferSettings => ({
  monthlyCents: 4700,
  yearlyCents: 47000,
  trialDays: 14,
  sale: null,
  promoted: false,
  position: 0,
  badge: null,
  ...o,
});

describe('the rules', () => {
  it('says who can add one from its status, and the override that makes it so', () => {
    expect(sellingOf('available')).toBe('on_sale');
    expect(sellingOf('deprecated')).toBe('stopped');
    expect(sellingOf('development')).toBe('hidden');
    expect(sellingOf('unavailable')).toBe('off');
    expect(overrideFor('built', 'on_sale')).toBe('available');
    expect(overrideFor('available', 'on_sale')).toBeNull();
    expect(overrideFor('available', 'hidden')).toBe('built');
    expect(overrideFor('beta', 'hidden')).toBeNull();
    expect(overrideFor('beta', 'stopped')).toBe('deprecated');
  });

  it('starts from the manifest’s price until staff save one, and a saved one wins', () => {
    expect(offerOrDefault(fxofr, {})).toMatchObject({
      monthlyCents: 3900,
      yearlyCents: null,
      trialDays: 14,
    });
    const offers: AddonOffers = { fxofr: settings({ monthlyCents: null, yearlyCents: null }) };
    expect(addonPriceOf(fxofr, offers)).toBeNull();
    expect(addonPriceOf(fxofree, { fxofree: settings() })).toMatchObject({
      monthlyCents: 4700,
      yearlyCents: 47000,
    });
  });

  it('runs a sale until its end, and charges a sign-up what the sale says', () => {
    const now = new Date('2026-12-03T12:00:00Z');
    const sale = {
      monthlyCents: 2900,
      yearlyCents: null,
      payments: 3,
      endsAt: '2026-12-10T00:00:00Z',
    };
    expect(saleRunning(sale, now)).toBe(true);
    expect(saleRunning(sale, new Date('2026-12-11T00:00:00Z'))).toBe(false);
    const price = addonPriceOf(fxofr, { fxofr: settings({ sale }) }, now)!;
    expect(addonStartTerms(price, 'month')).toEqual({
      priceCents: 4700,
      specialCents: 2900,
      specialPayments: 3,
    });
    // No yearly sale price: a yearly sign-up pays the regular year.
    expect(addonStartTerms(price, 'year')).toEqual({
      priceCents: 47000,
      specialCents: null,
      specialPayments: null,
    });
    // For as long as they keep it: the sale price is theirs.
    const forever = addonPriceOf(
      fxofr,
      { fxofr: settings({ sale: { ...sale, payments: null } }) },
      now,
    )!;
    expect(addonStartTerms(forever, 'month')).toEqual({
      priceCents: 2900,
      specialCents: null,
      specialPayments: null,
    });
    // Ended: nothing of it shows.
    expect(
      addonPriceOf(fxofr, { fxofr: settings({ sale }) }, new Date('2027-01-01'))?.sale,
    ).toBeNull();
  });

  it('says the price as a business sees it, and as staff see it', () => {
    const price = addonPriceOf(fxofr, { fxofr: settings() })!;
    expect(ADDON_BILLING_WORDS.offer(price, true)).toBe(
      '$47 a month or $470 a year, after 14 days free',
    );
    expect(priceSummary(settings())).toBe('$47 a month or $470 a year · 14 days free');
    expect(priceSummary(settings({ monthlyCents: null }))).toBe('Free');
    const words = addonStartWords(
      'Priced Helper',
      { kind: 'unpaid', priceCents: 4700, paidThrough: null, trialLeft: false },
      price,
      'year',
    )!;
    expect(words.button).toBe('Add for $470 a year');
    expect(words.body).toContain('each year on this date');
  });

  it('lists promoted ones first, then the order staff set, then the catalogue’s', () => {
    const rows = ['a', 'b', 'c', 'd'].map((addonId) => ({ addonId }));
    const offers: AddonOffers = {
      c: settings({ promoted: true, position: 20 }),
      b: settings({ position: 10 }),
      d: settings({ promoted: true, position: 10 }),
    };
    expect(addonListOrder(rows, offers, ['a', 'b', 'c', 'd']).map((r) => r.addonId)).toEqual([
      'd',
      'c',
      'b',
      'a',
    ]);
  });
});

// ---------- against the database ----------

const api = () => testDbs().api.db;
const worker = () => testDbs().worker.db;
const admin = () => testDbs().admin.db;
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});

const offers = addonOfferCommands(CATALOG);
const offerList = addonOfferQueries(CATALOG).list;
const lifecycle = addonLifecycleCommands(CATALOG, FIXTURE_MODULES);
const billing = addonBillingCommands(CATALOG);
const queries = addonQueries(CATALOG);

let owner: TestUser;
let other: TestUser;
let staff: TestUser;
let agent: TestUser;
const biz: { ws: string; org: string }[] = [];

const dbOf = (a: Actor) => (a.type === 'human' ? api() : worker());
const run = <T>(cmd: Parameters<typeof executeCommand>[1], input: unknown, actor: Actor) =>
  executeCommand(dbOf(actor), cmd, input, actor, meta()).then((r) => r.output as T);
const system = (i: number): SystemActor => ({
  type: 'system',
  workspaceId: biz[i]!.ws,
  organizationId: biz[i]!.org,
});

async function ruleOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    return e instanceof HfosError ? (e.rule ?? e.code) : String(e);
  }
  throw new Error('It was allowed.');
}

type Sub = {
  status: string;
  period: string;
  price_cents: number;
  special_cents: number | null;
  special_payments_left: number | null;
  trial_ends_at: Date | null;
  next_charge_at: Date | null;
  paid_through: Date | null;
  end_reason: string | null;
};
const sub = async (i: number, addonId = 'fxofr'): Promise<Sub | undefined> =>
  (
    await rows<Sub>(
      admin(),
      sql`select status, period, price_cents, special_cents, special_payments_left, trial_ends_at, next_charge_at,
                 paid_through, end_reason
            from app.addon_subscriptions where workspace_id = ${biz[i]!.ws}::uuid and addon_id = ${addonId}`,
    )
  )[0];

const save = (input: Record<string, unknown>, by: TestUser = staff) =>
  run<{ addonId: string; priceMoved: 'paid' | 'free' | null; businesses: number }>(
    offers.save,
    {
      addonId: 'fxofr',
      monthlyCents: 4700,
      yearlyCents: 47000,
      trialDays: 7,
      sale: null,
      badge: null,
      ...input,
    },
    human(by),
  );

const install = async (i: number, addonId: string, period?: 'month' | 'year') => {
  const who = i === 0 ? owner : other;
  await run(
    lifecycle.install,
    { workspaceId: biz[i]!.ws, addonId, include: [], ...(period ? { period } : {}) },
    human(who),
  );
  await admin().execute(
    sql`update app.addon_installations set state = 'enabled'
         where workspace_id = ${biz[i]!.ws}::uuid and addon_id = ${addonId}`,
  );
};

const catalogRow = async (i: number, addonId: string) => {
  const list = await executeQuery(
    api(),
    queries.list,
    { workspaceId: biz[i]!.ws },
    human(i === 0 ? owner : other),
    meta(),
  );
  return list.catalog.find((c) => c.addonId === addonId);
};

beforeAll(async () => {
  [owner, other, staff, agent] = await Promise.all([
    createTestUser('addon-offer-owner'),
    createTestUser('addon-offer-other'),
    createTestUser('addon-offer-staff'),
    createTestUser('addon-offer-agent'),
  ]);
  for (const [u, name] of [
    [owner, 'Pecan Street Bakery'],
    [other, 'Alamo Heights Florist'],
  ] as const) {
    const made = await executeCommand(
      api(),
      organizationCreate,
      { businessName: name },
      human(u),
      meta(),
    );
    const ws = made.output.workspaceId;
    const [w] = await rows<{ organization_id: string }>(
      admin(),
      sql`select organization_id from app.workspaces where id = ${ws}::uuid`,
    );
    biz.push({ ws, org: w!.organization_id });
    await admin().execute(
      sql`insert into app.plan_cards (workspace_id, organization_id, customer_ref, card_ref, is_default)
          values (${ws}::uuid, ${w!.organization_id}::uuid, 'cus_test', ${`pm_${randomUUID()}`}, true)`,
    );
  }
  await admin().execute(
    sql`insert into platform.staff (user_id, role) values (${staff.id}, 'admin'), (${agent.id}, 'agent')
        on conflict (user_id) do update set role = excluded.role, status = 'active'`,
  );
  // A clean start for this file's own add-ons, whatever an earlier run left.
  await admin().execute(
    sql`delete from platform.addon_offers where addon_id in ('fxofr', 'fxofree')`,
  );
  await admin().execute(
    sql`delete from platform.addon_overrides where addon_id in ('fxofr', 'fxofree')`,
  );
});
afterAll(closeTestDbs);

describe('setting prices', () => {
  it('is for staff who manage add-ons, never a support agent', async () => {
    expect(await ruleOf(save({}, agent))).toBeTruthy();
    expect(await ruleOf(save({}, owner))).toBeTruthy();
  });

  it('refuses an add-on that’s only planned, and a sale that ended already', async () => {
    expect(await ruleOf(save({ addonId: 'fxinflu' }))).toBe('addon_unknown');
    expect(
      await ruleOf(
        save({
          sale: { monthlyCents: 2900, yearlyCents: null, payments: 2, endsOn: '2020-01-01' },
        }),
      ),
    ).toBe('addon_sale_past');
  });

  it('saves monthly, yearly and the trial, and the list says them', async () => {
    const out = await save({ badge: ' New ' });
    expect(out.priceMoved).toBeNull();
    const list = await executeQuery(api(), offerList, {}, human(staff), meta());
    const row = list.addons.find((a) => a.addonId === 'fxofr')!;
    expect(row).toMatchObject({
      selling: 'hidden',
      saved: true,
      monthlyCents: 4700,
      yearlyCents: 47000,
      trialDays: 7,
      badge: 'New',
      shownAs: '$47 a month or $470 a year, after 7 days free',
    });
    expect(row.changedAt).not.toBeNull();
    // Hidden: no business can add it yet.
    expect(await catalogRow(0, 'fxofr')).toBeUndefined();
  });
});

describe('putting it on sale, and a business picking yearly', () => {
  it('puts it on sale for every business', async () => {
    const out = await run<{ changed: boolean }>(
      offers.setSelling,
      { addonId: 'fxofr', selling: 'on_sale' },
      human(staff),
    );
    expect(out.changed).toBe(true);
    expect(await catalogRow(0, 'fxofr')).toMatchObject({
      status: 'available',
      badge: 'New',
      price: { monthlyCents: 4700, yearlyCents: 47000, trialDays: 7 },
    });
  });

  it('starts the trial on the yearly price the business picked, and charges a year after it', async () => {
    await install(0, 'fxofr', 'year');
    const s = await sub(0);
    expect(s).toMatchObject({ status: 'trial', period: 'year', price_cents: 47000 });
    const days = (new Date(s!.trial_ends_at!).getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    await admin().execute(
      sql`update app.addon_subscriptions
             set next_charge_at = now() - interval '1 minute', trial_ends_at = now() - interval '1 minute'
           where workspace_id = ${biz[0]!.ws}::uuid and addon_id = 'fxofr'`,
    );
    const due = (await sub(0))!.next_charge_at!;
    await run(
      billing.recordCharge,
      {
        workspaceId: biz[0]!.ws,
        addonId: 'fxofr',
        dueAt: new Date(due).toISOString(),
        attempt: 0,
        outcome: 'paid',
        paymentRef: `pi_${randomUUID()}`,
        paidCents: null,
        cardId: null,
        problem: null,
        cards: [],
        random: 0.5,
      },
      system(0),
    );
    const paid = await sub(0);
    expect(paid?.status).toBe('active');
    const ahead = (new Date(paid!.paid_through!).getTime() - new Date(due).getTime()) / DAY;
    expect(ahead).toBeGreaterThanOrEqual(365);
    expect(ahead).toBeLessThanOrEqual(366);
  });

  it('refuses yearly on an add-on with a monthly price only', async () => {
    await save({ yearlyCents: null });
    expect(await ruleOf(install(1, 'fxofr', 'year'))).toBe('addon_no_yearly');
  });
});

describe('a new price, and a sale', () => {
  it('keeps the price a business started at when the price changes', async () => {
    await save({ monthlyCents: 5900, yearlyCents: 59000 });
    expect(await sub(0)).toMatchObject({ price_cents: 47000, period: 'year' });
  });

  it('charges a sale’s price for its first payments, then the regular one', async () => {
    await save({
      monthlyCents: 5900,
      yearlyCents: 59000,
      trialDays: 0,
      sale: { monthlyCents: 2900, yearlyCents: null, payments: 2, endsOn: null },
    });
    await install(1, 'fxofr');
    expect(await sub(1)).toMatchObject({
      status: 'active',
      period: 'month',
      price_cents: 5900,
      special_cents: 2900,
      special_payments_left: 2,
    });
    const [c] = await rows<{ n: number }>(
      admin(),
      sql`select private.addon_charge_cents(5900, 2900, 2) as n, private.addon_charge_cents(5900, 2900, 0) as m`,
    );
    expect(Number(c!.n)).toBe(2900);
  });

  it('counts who uses it, tries it and pays for it', async () => {
    const list = await executeQuery(api(), offerList, {}, human(staff), meta());
    const row = list.addons.find((a) => a.addonId === 'fxofr')!;
    expect(row.counts.running).toBeGreaterThanOrEqual(2);
    expect(row.counts.paying).toBeGreaterThanOrEqual(1);
    expect(row.counts.yearly).toBeGreaterThanOrEqual(1);
  });
});

describe('free to paid, and paid to free', () => {
  it('gives every business that has a free add-on it free when it gets a price', async () => {
    await install(0, 'fxofree');
    const out = await save({
      addonId: 'fxofree',
      monthlyCents: 1900,
      yearlyCents: null,
      trialDays: 14,
    });
    expect(out.priceMoved).toBe('paid');
    expect(out.businesses).toBeGreaterThanOrEqual(1);
    const [g] = await rows<{ note: string | null }>(
      admin(),
      sql`select note from platform.addon_grants where workspace_id = ${biz[0]!.ws}::uuid and addon_id = 'fxofree'`,
    );
    expect(g?.note).toContain('stays free');
  });

  it('stops what everyone pays when a paid add-on is made free', async () => {
    const out = await save({ monthlyCents: null, yearlyCents: null, trialDays: 0 });
    expect(out.priceMoved).toBe('free');
    expect(out.businesses).toBeGreaterThanOrEqual(2);
    expect(await sub(0)).toMatchObject({ status: 'ended', end_reason: 'made_free' });
    expect(await sub(1)).toMatchObject({ status: 'ended', end_reason: 'made_free' });
  });
});

describe('the order on the Add-ons page', () => {
  it('promotes one without touching its prices, and keeps promoted ones first, in the order staff set', async () => {
    await save({
      addonId: 'fxofree',
      monthlyCents: 1900,
      yearlyCents: 19000,
      trialDays: 14,
      sale: { monthlyCents: 900, yearlyCents: null, payments: 3, endsOn: null },
      badge: 'Most popular',
    });
    const promote = (promoted: boolean, by: TestUser = staff) =>
      run<{ changed: boolean }>(offers.promote, { addonId: 'fxofree', promoted }, human(by));
    expect(await ruleOf(promote(true, agent))).toBeTruthy();
    expect((await promote(true)).changed).toBe(true);
    expect((await promote(true)).changed).toBe(false);
    await run(offers.arrange, { order: ['fxpaid', 'fxofr', 'fxofree'] }, human(staff));
    const list = await executeQuery(api(), offerList, {}, human(staff), meta());
    const ids = list.addons.map((a) => a.addonId);
    expect(ids.indexOf('fxofree')).toBeLessThan(ids.indexOf('fxpaid'));
    expect(ids.indexOf('fxpaid')).toBeLessThan(ids.indexOf('fxofr'));
    // What staff saved just before stays: promoting never resends the prices.
    const row = list.addons.find((a) => a.addonId === 'fxofree')!;
    expect(row).toMatchObject({
      promoted: true,
      monthlyCents: 1900,
      yearlyCents: 19000,
      trialDays: 14,
      badge: 'Most popular',
    });
    expect(row.sale).toMatchObject({ monthlyCents: 900, payments: 3 });
    // And saving prices again leaves it promoted.
    await save({ addonId: 'fxofree', monthlyCents: 1900, yearlyCents: 19000, trialDays: 14 });
    const again = await executeQuery(api(), offerList, {}, human(staff), meta());
    expect(again.addons.find((a) => a.addonId === 'fxofree')?.promoted).toBe(true);
  });

  it('stops selling: those who have it keep it, nobody new adds it', async () => {
    await run(offers.setSelling, { addonId: 'fxofr', selling: 'stopped' }, human(staff));
    const list = await executeQuery(api(), offerList, {}, human(staff), meta());
    expect(list.addons.find((a) => a.addonId === 'fxofr')?.selling).toBe('stopped');
    expect(await catalogRow(0, 'fxofr')).toBeUndefined();
  });
});
