/**
 * Staff's hold on each add-on's AI (the add-on teamwork plan, round 3): Admin → Add-on prices turns one on for every
 * business at once, or holds it, and says which on each row. Only an add-on with an AI of its own can be turned on,
 * and only by staff who manage add-ons.
 */
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddonBrain } from '../src/addons/manifest';
import { addonOfferCommands } from '../src/commands/addon-offer';
import { addonOfferQueries } from '../src/queries/addon-offer';
import { ADDON_CATALOG, addonOfferList, addonOfferSetAi } from '../src/server';
import { admin, ask, expectHfos, run } from './calendar-helpers';

const BRAIN: AddonBrain = {
  job: 'You help a small business win more of the calls it makes, and follow up on every one.',
  wakesOn: [],
  reads: [],
  doesAlone: [],
  suggests: [],
};
/** The real catalogue, with AI Sales Coach given an AI (no real add-on has one until round 6). */
const catalog = ADDON_CATALOG.map((m) => (m.id === 'salescoach' ? { ...m, brain: BRAIN } : m));
const { setAi } = addonOfferCommands(catalog);
const { list } = addonOfferQueries(catalog);

let staff: TestUser;
let owner: TestUser;

const rowOf = async (addonId: string, q = list) =>
  (await ask(q, {}, staff)).addons.find((a) => a.addonId === addonId)!;

beforeAll(async () => {
  staff = await createTestUser('ai-switch-staff');
  owner = await createTestUser('ai-switch-owner');
  await admin().execute(
    sql`insert into platform.staff (user_id, role) values (${staff.id}, 'admin')
        on conflict (user_id) do update set role = 'admin', status = 'active'`,
  );
  await admin().execute(sql`delete from platform.addon_ai_switches where addon_id = 'salescoach'`);
});
afterAll(async () => {
  await admin().execute(sql`delete from platform.addon_ai_switches where addon_id = 'salescoach'`);
  await closeTestDbs();
});

describe('an add-on’s AI', () => {
  it('starts held, and says so', async () => {
    expect(await rowOf('salescoach')).toMatchObject({ hasAi: true, aiOn: false });
    // Without an AI of its own there's nothing to hold.
    expect(await rowOf('realestate', addonOfferList)).toMatchObject({ hasAi: false, aiOn: false });
  });

  it('is turned on by staff for every business, and held again', async () => {
    expect(await run(setAi, { addonId: 'salescoach', on: true }, staff)).toEqual({
      addonId: 'salescoach',
      on: true,
      changed: true,
    });
    expect(await rowOf('salescoach')).toMatchObject({ aiOn: true });
    expect(await run(setAi, { addonId: 'salescoach', on: true }, staff)).toMatchObject({
      changed: false,
    });
    const [said] = await rows<{ payload: unknown }>(
      admin(),
      sql`select payload from app.events where event_type = 'platform.addon_ai_switched'
          and payload ->> 'addonId' = 'salescoach' order by created_at desc limit 1`,
    );
    expect(said).toBeDefined();
    await run(setAi, { addonId: 'salescoach', on: false }, staff);
    expect(await rowOf('salescoach')).toMatchObject({ aiOn: false });
  });

  it('can’t be turned on for an add-on with no AI, or by anyone but staff', async () => {
    await expectHfos(
      () => run(addonOfferSetAi, { addonId: 'realestate', on: true }, staff),
      'addon_no_ai',
    );
    const refused = await run(setAi, { addonId: 'salescoach', on: true }, owner).then(
      () => 'allowed',
      (e: { rule?: string; code?: string }) => e.rule ?? e.code,
    );
    expect(refused).toMatch(/^(forbidden|not_found)$/);
    expect(await rowOf('salescoach')).toMatchObject({ aiOn: false });
  });
});
