/**
 * Admin → Add-on prices, the worker's half (20261027040200): the website's prices (`GET /public/addons/prices`, through
 * the real HTTP server and the worker's real login), which add-ons the hourly sweep treats as paid once staff price
 * them, and the emails saying a yearly price as a year's.
 */
import { ADDON_CATALOG, addonPriceOf, type AddonOfferSettings } from '@hfos/core/server';
import { closeTestDbs, testDbs } from '@hfos/db/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addonChargeFailedEmail, addonEndingEmail } from '../src/emails/templates';
import { paidAddonIds } from '../src/founding/addon-billing';
import { buildHttpServer } from '../src/http/server';
import { testServices } from './helpers';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildHttpServer({
    ...testServices(),
    httpDb: testDbs().worker.db,
    verifyToken: null,
    webOrigins: ['http://localhost:3000'],
  });
});

afterAll(async () => {
  await app?.close();
  await closeTestDbs();
});

const offer = (o: Partial<AddonOfferSettings>): AddonOfferSettings => ({
  monthlyCents: 1900,
  yearlyCents: null,
  trialDays: 14,
  sale: null,
  promoted: false,
  position: 0,
  badge: null,
  ...o,
});

describe('the website’s prices', () => {
  it('lists every built add-on with its price, signed out, and never a planned one', async () => {
    const res = await app.inject({ method: 'GET', url: '/public/addons/prices' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('max-age=60');
    const body = res.json() as {
      addons: {
        addonId: string;
        selling: string;
        monthlyCents: number | null;
        yearlyCents: number | null;
        trialDays: number;
        promoted: boolean;
        badge: string | null;
      }[];
    };
    const built = ADDON_CATALOG.filter((m) => m.catalog.status !== 'planned').map((m) => m.id);
    expect(body.addons.map((a) => a.addonId).sort()).toEqual([...built].sort());
    const outreach = body.addons.find((a) => a.addonId === 'outreach')!;
    expect(['hidden', 'on_sale', 'stopped', 'off']).toContain(outreach.selling);
    expect(typeof outreach.trialDays).toBe('number');
    // Nothing about any business.
    expect(JSON.stringify(body)).not.toMatch(/workspace|business/i);
  });
});

describe('what the sweep treats as paid', () => {
  it('follows the prices staff set over the code’s', () => {
    const free = ADDON_CATALOG.find((m) => m.catalog.status !== 'planned' && !addonPriceOf(m));
    const paid = ADDON_CATALOG.find((m) => addonPriceOf(m));
    const before = paidAddonIds();
    if (paid) expect(before).toContain(paid.id);
    const offers = {
      ...(free ? { [free.id]: offer({ monthlyCents: 1900 }) } : {}),
      ...(paid ? { [paid.id]: offer({ monthlyCents: null }) } : {}),
    };
    const after = paidAddonIds(ADDON_CATALOG, offers);
    if (free) expect(after).toContain(free.id);
    if (paid) expect(after).not.toContain(paid.id);
  });
});

describe('the emails', () => {
  it('says a yearly price as a year’s, and a monthly one as before', () => {
    const base = {
      business: 'Pecan Street Bakery',
      addon: 'Social Outreach',
      kind: 'trial' as const,
      ends: 'December 10',
      price: '$970',
      keeps: false,
      link: 'https://app.example/add-ons',
    };
    expect(addonEndingEmail({ ...base, period: 'year' }).text).toContain('$970 a year');
    expect(addonEndingEmail({ ...base, price: '$97' }).text).toContain('$97 a month');
    expect(
      addonChargeFailedEmail({
        business: base.business,
        addon: base.addon,
        amount: '$970',
        period: 'year',
        reason: 'Your card was declined.',
        offOn: 'December 17',
        link: base.link,
      }).text,
    ).toContain('the yearly $970');
  });
});
