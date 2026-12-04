/**
 * Reviews on the business's own website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4), on the real database.
 * What's worth holding:
 *
 *   - a new layout shows everything, newest first, with a Leave a review button and the business's own look;
 *   - "at least N stars" filters what it shows, and the average and count beside it stay the true ones (the owner,
 *     2026-12-04): a rude review hidden from the website still counts its stars, spam never does;
 *   - the website never gets private feedback, a hidden review, or anybody's contact details;
 *   - reviews picked to go first come first, still only if they pass, and only this business's public ones are kept;
 *   - the sites it may show on are kept as exact addresses with their www twins, and a bad one is refused by name;
 *   - taking it down takes it off the website at once, and putting it back brings it back;
 *   - the extras: a floating badge or a pop-up says its corner; "that mention" shows only reviews naming a word or a
 *     team member, whole and in any case, and the average stays the true one; views and clicks on websites are
 *     counted a day at a time, nothing for a layout taken down, and the editor reads the last 30 days.
 */
import { randomUUID } from 'node:crypto';
import {
  reviewList,
  reviewWidgetArchive,
  reviewWidgetCreate,
  reviewWidgetGet,
  reviewWidgetList,
  reviewWidgetUpdate,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  BUSINESS,
  errorOf,
  get,
  makeWorld,
  post,
  query,
  run,
  type World,
} from './booking-world';

let w: World;
const ids: Record<string, string> = {};

interface PublicOut {
  business: { name: string };
  site: string;
  widget: {
    layout: string;
    minStars: number;
    leaveReview: boolean;
    design: unknown;
    corner: string;
    keywords: string[];
  };
  summary: {
    average: number | null;
    starred: number;
    recommended: number;
    notRecommended: number;
    total: number;
  };
  reviews: Record<string, unknown>[];
  embedOrigins: string[];
}

async function connection(provider: 'google' | 'facebook'): Promise<string> {
  const [c] = await rows<{ id: string }>(
    admin(),
    sql`insert into app.review_connections (workspace_id, provider, status, external_account_id, display_name)
        values (${w.workspaceId}::uuid, ${provider}::app.review_provider, 'connected', ${`place-${provider}`}, 'Lone Star')
        returning id`,
  );
  return c!.id;
}

/** One review, `daysAgo` old: a Google or Facebook one on its connection, or one on the business's own page. */
async function review(
  key: string,
  o: {
    provider: 'google' | 'facebook' | 'own';
    connection?: string;
    rating?: number | null;
    sentiment?: 'positive' | 'negative' | null;
    body?: string | null;
    daysAgo: number;
    shared?: boolean;
    hidden?: 'spam' | 'rude' | null;
    email?: string | null;
  },
): Promise<void> {
  const [r] = await rows<{ id: string }>(
    admin(),
    sql`insert into app.reviews (workspace_id, connection_id, provider, external_id, author_name, rating, sentiment,
          body, posted_at, shared, contact_email, hidden_at, hidden_reason)
        values (${w.workspaceId}::uuid, ${o.connection ?? null}::uuid, ${o.provider}::app.review_provider, ${randomUUID()},
          ${`${key} Reviewer`}, ${o.rating ?? null}, ${o.sentiment ?? null}::app.review_sentiment, ${o.body ?? null},
          now() - make_interval(days => ${o.daysAgo}::int), ${o.shared ?? true}, ${o.email ?? null},
          ${o.hidden ? new Date().toISOString() : null}::timestamptz, ${o.hidden ?? null})
        returning id`,
  );
  ids[key] = r!.id;
}

const publicUrl = (id: string) => `/public/review/${w.site}/w/${id}`;

beforeAll(async () => {
  w = await makeWorld('revwid');
  const google = await connection('google');
  const facebook = await connection('facebook');
  await review('great', {
    provider: 'google',
    connection: google,
    rating: 5,
    body: 'Great service.',
    daysAgo: 1,
  });
  await review('late', {
    provider: 'google',
    connection: google,
    rating: 2,
    body: 'Came late.',
    daysAgo: 2,
  });
  await review('quiet', { provider: 'google', connection: google, rating: 4, daysAgo: 3 });
  await review('fb', {
    provider: 'facebook',
    connection: facebook,
    sentiment: 'positive',
    body: 'Recommend!',
    daysAgo: 4,
  });
  await review('loved', {
    provider: 'own',
    rating: 5,
    body: 'Loved it.',
    daysAgo: 5,
    email: 'loved@example.com',
  });
  await review('spam', {
    provider: 'own',
    rating: 1,
    body: 'Buy cheap pills',
    daysAgo: 6,
    hidden: 'spam',
  });
  await review('rude', {
    provider: 'own',
    rating: 1,
    body: 'Rude words',
    daysAgo: 7,
    hidden: 'rude',
  });
  await review('told', {
    provider: 'own',
    rating: 2,
    body: 'Told privately',
    daysAgo: 0,
    shared: false,
    email: 'told@example.com',
  });
});
afterAll(async () => {
  await w?.app.close();
  await closeTestDbs();
});

let widgetId: string;

describe('a new layout', () => {
  it('shows everything, newest first, with a Leave a review button', async () => {
    ({ widgetId } = await run(w, reviewWidgetCreate, {
      workspaceId: w.workspaceId,
      name: 'Home page reviews',
      layout: 'carousel',
    }));
    const { widgets } = await query(w, reviewWidgetList, { workspaceId: w.workspaceId });
    expect(widgets.find((x) => x.id === widgetId)).toMatchObject({
      name: 'Home page reviews',
      layout: 'carousel',
      sources: ['google', 'facebook', 'own'],
      minStars: 1,
      leaveReview: true,
      design: null,
      embedOrigins: [],
      archivedAt: null,
    });

    const page = await get(w, publicUrl(widgetId));
    expect(page.statusCode, page.body).toBe(200);
    const body = page.json() as PublicOut;
    expect(body.business.name).toBe(BUSINESS);
    expect(body.site).toBe(w.site);
    // Never private feedback, never a hidden one: the rest, newest first.
    expect(body.reviews.map((r) => r['id'])).toEqual(
      ['great', 'late', 'quiet', 'fb', 'loved'].map((k) => ids[k]),
    );
    // Nothing about whether it's hidden, and nobody's contact details, ever leaves.
    for (const r of body.reviews) {
      expect(r).not.toHaveProperty('hidden');
      expect(r).not.toHaveProperty('contactEmail');
    }
    expect(JSON.stringify(body)).not.toContain('loved@example.com');
  });

  it('counts the true average: a rude one still counts its stars, spam never does', async () => {
    const body = (await get(w, publicUrl(widgetId))).json() as PublicOut;
    // Google 5 + 2 + 4, own 5 + 1 (the rude one): 17 from 5. Plus one Facebook recommendation.
    expect(body.summary).toEqual({
      average: 3.4,
      starred: 5,
      recommended: 1,
      notRecommended: 0,
      total: 6,
    });
    // The Reviews page counts the same way.
    const listed = await query(w, reviewList, { workspaceId: w.workspaceId });
    expect(listed.summary).toMatchObject({ total: 6, averageRating: 3.4 });
  });
});

describe('changing it', () => {
  it('shows only 4 stars and up, and the average and count stay the true ones', async () => {
    await run(w, reviewWidgetUpdate, {
      workspaceId: w.workspaceId,
      widgetId,
      settings: { minStars: 4 },
    });
    const body = (await get(w, publicUrl(widgetId))).json() as PublicOut;
    // A recommendation passes "4 stars and up"; the 2-star one doesn't.
    expect(body.reviews.map((r) => r['id'])).toEqual(
      ['great', 'quiet', 'fb', 'loved'].map((k) => ids[k]),
    );
    expect(body.summary.average).toBe(3.4);
    expect(body.summary.total).toBe(6);
    expect(body.widget.minStars).toBe(4);
  });

  it('puts picked ones first, keeps only this business’s public ones, and still filters them', async () => {
    await run(w, reviewWidgetUpdate, {
      workspaceId: w.workspaceId,
      widgetId,
      // The private one and one that doesn't exist drop out; the 2-star one is kept but doesn't pass.
      settings: { pinned: [ids['loved']!, ids['told']!, randomUUID(), ids['late']!] },
    });
    const got = await query(w, reviewWidgetGet, { workspaceId: w.workspaceId, widgetId });
    expect(got.widget.pinned).toEqual([ids['loved'], ids['late']]);
    const body = (await get(w, publicUrl(widgetId))).json() as PublicOut;
    expect(body.reviews.map((r) => r['id'])).toEqual(
      ['loved', 'great', 'quiet', 'fb'].map((k) => ids[k]),
    );
  });

  it('shows only ones with words, and only the sources it’s told, with their own average', async () => {
    await run(w, reviewWidgetUpdate, {
      workspaceId: w.workspaceId,
      widgetId,
      settings: { wordsOnly: true, sources: ['own'], minStars: 1, pinned: [] },
    });
    const body = (await get(w, publicUrl(widgetId))).json() as PublicOut;
    expect(body.reviews.map((r) => r['id'])).toEqual([ids['loved']]);
    // Own reviews only: 5 and the rude 1.
    expect(body.summary).toMatchObject({ average: 3, starred: 2, total: 2 });
  });

  it('gives the editor every public review it could show, hidden ones marked, and each source’s totals', async () => {
    const got = await query(w, reviewWidgetGet, { workspaceId: w.workspaceId, widgetId });
    expect(got.site).toBe(w.site);
    const byId = new Map(got.candidates.map((r) => [r.id, r]));
    expect(byId.get(ids['spam']!)?.hidden).toBe(true);
    expect(byId.get(ids['loved']!)?.hidden).toBe(false);
    expect(byId.has(ids['told']!)).toBe(false);
    expect(got.totals.google).toEqual({
      starSum: 11,
      starred: 3,
      recommended: 0,
      notRecommended: 0,
    });
    expect(got.totals.own).toEqual({ starSum: 6, starred: 2, recommended: 0, notRecommended: 0 });
    expect(got.totals.facebook.recommended).toBe(1);
  });

  it('keeps its sites as exact addresses with their www twins, and refuses a bad one by name', async () => {
    await run(w, reviewWidgetUpdate, {
      workspaceId: w.workspaceId,
      widgetId,
      settings: { embedOrigins: ['acme.com'] },
    });
    const body = (await get(w, publicUrl(widgetId))).json() as PublicOut;
    expect(body.embedOrigins).toEqual(['https://acme.com', 'https://www.acme.com']);

    await expect(
      run(w, reviewWidgetUpdate, {
        workspaceId: w.workspaceId,
        widgetId,
        settings: { embedOrigins: ['not a website'] },
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('the embedding extras', () => {
  it('a floating badge or a pop-up says which corner it sits in', async () => {
    await run(w, reviewWidgetUpdate, {
      workspaceId: w.workspaceId,
      widgetId,
      settings: { layout: 'popup', corner: 'left' },
    });
    const body = (await get(w, publicUrl(widgetId))).json() as PublicOut;
    expect(body.widget).toMatchObject({ layout: 'popup', corner: 'left' });
  });

  it('shows only reviews that mention a word, once each whatever its case, and keeps the true average', async () => {
    await run(w, reviewWidgetUpdate, {
      workspaceId: w.workspaceId,
      widgetId,
      settings: {
        sources: ['google', 'facebook', 'own'],
        wordsOnly: false,
        keywords: ['great', ' GREAT ', 'Loved'],
      },
    });
    const got = await query(w, reviewWidgetGet, { workspaceId: w.workspaceId, widgetId });
    expect(got.widget.keywords).toEqual(['great', 'Loved']);
    const body = (await get(w, publicUrl(widgetId))).json() as PublicOut;
    expect(body.widget.keywords).toEqual(['great', 'Loved']);
    expect(body.reviews.map((r) => r['id'])).toEqual(['great', 'loved'].map((k) => ids[k]));
    expect(body.summary).toMatchObject({ average: 3.4, total: 6 });
    await run(w, reviewWidgetUpdate, {
      workspaceId: w.workspaceId,
      widgetId,
      settings: { keywords: [] },
    });
  });

  it('counts views and clicks on websites a day at a time, and the editor reads them', async () => {
    const seenUrl = `${publicUrl(widgetId)}/seen`;
    for (const what of ['view', 'view', 'view', 'click']) {
      const res = await post(w, seenUrl, { what });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toEqual({ counted: true });
    }
    const got = await query(w, reviewWidgetGet, { workspaceId: w.workspaceId, widgetId });
    expect(got.widget.seen).toEqual({ views: 3, clicks: 1 });
    const { widgets } = await query(w, reviewWidgetList, { workspaceId: w.workspaceId });
    expect(widgets.find((x) => x.id === widgetId)?.seen).toEqual({ views: 3, clicks: 1 });
    const [day] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.review_widget_days where widget_id = ${widgetId}::uuid`,
    );
    expect(day!.n).toBe(1);

    // Anything else is the page sending wrong; a layout that isn't there counts nothing.
    const wrong = await post(w, seenUrl, { what: 'like' });
    expect(wrong.statusCode).toBe(400);
    const nobody = await post(w, `${publicUrl(randomUUID())}/seen`, { what: 'view' });
    expect(nobody.json()).toEqual({ counted: false });
  });
});

describe('taking it down', () => {
  it('takes it off the website at once, and putting it back brings it back', async () => {
    await run(w, reviewWidgetArchive, { workspaceId: w.workspaceId, widgetId, archived: true });
    const gone = await get(w, publicUrl(widgetId));
    expect(gone.statusCode).toBe(404);
    expect(errorOf(gone).message).toContain('aren’t here anymore');
    // Taken down, it counts nothing.
    expect((await post(w, `${publicUrl(widgetId)}/seen`, { what: 'view' })).json()).toEqual({
      counted: false,
    });

    await run(w, reviewWidgetArchive, { workspaceId: w.workspaceId, widgetId, archived: false });
    expect((await get(w, publicUrl(widgetId))).statusCode).toBe(200);
  });

  it('a layout that isn’t this business’s is nowhere', async () => {
    expect((await get(w, publicUrl(randomUUID()))).statusCode).toBe(404);
    expect((await get(w, publicUrl('not-an-id'))).statusCode).toBe(404);
  });
});
