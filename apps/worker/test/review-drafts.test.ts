/**
 * AI answer drafts for reviews on the business's own page, and Draft it for me (reviews/drafts.ts,
 * http/review-drafts.ts; HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, "AI answer drafts"), on the real database with
 * the scripted stand-in for the AI. What's worth holding:
 *
 *   - a review left for everyone on the business's own page gets an answer drafted, by the reviewer's first name;
 *     something told privately gets none, since there's nothing public to answer;
 *   - a draft with a blank left in it, like [Customer Name], is never kept;
 *   - Draft it for me hands back an answer and keeps nothing; it's only for people who may answer reviews, and says
 *     plainly why a review can't be answered.
 *
 * Google's own reviews, Dismiss and the switch are held in reviews.test.ts.
 */
import { reviewList } from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, signInTestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scriptedAi } from '../src/ai/scripted';
import { admin, drain, errorOf, makeWorld, post, query, type World } from './booking-world';

let w: World;
let token: string;

const pageUrl = () => `/public/review/${w.site}`;

async function leave(review: {
  rating: number;
  body: string;
  name?: string;
  shared?: boolean;
  phone?: string;
}): Promise<string> {
  const sent = await post(w, pageUrl(), {
    rating: review.rating,
    body: review.body,
    name: review.name ?? null,
    shared: review.shared ?? true,
    email: null,
    phone: review.phone ?? null,
  });
  expect(sent.statusCode, sent.body).toBe(200);
  await drain(w);
  return (sent.json() as { reviewId: string }).reviewId;
}

const draftOf = async (reviewId: string) =>
  (await query(w, reviewList, { workspaceId: w.workspaceId })).reviews.find(
    (r) => r.id === reviewId,
  )!.replyDraft;

const draftForMe = (reviewId: string, as = token) =>
  w.app.inject({
    method: 'POST',
    url: '/v1/reviews/draft-answer',
    headers: { authorization: `Bearer ${as}` },
    payload: { workspaceId: w.workspaceId, reviewId },
  });

beforeAll(async () => {
  w = await makeWorld('revdraft', { ai: { provider: scriptedAi() } as never });
  token = await signInTestUser(w.owner);
});
afterAll(async () => {
  await w?.app.close();
  await closeTestDbs();
});

describe('a review on the business’s own page', () => {
  it('gets an answer drafted by their first name, waiting for an OK', async () => {
    const id = await leave({ rating: 5, body: 'Fixed our AC the same day.', name: 'maria g.' });
    expect(await draftOf(id)).toBe('Thank you, Maria! We’re so glad you had a good experience.');
    const list = await query(w, reviewList, { workspaceId: w.workspaceId });
    expect(list.summary.drafted).toBe(1);
    // Nothing went up: it isn't an answer until a person posts it.
    expect(list.reviews.find((r) => r.id === id)!.replyBody).toBeNull();
  });

  it('gets none when it was told privately, since there’s nothing public to answer', async () => {
    const id = await leave({
      rating: 2,
      body: 'Nobody called back.',
      shared: false,
      phone: '(512) 555-0142',
    });
    expect(await draftOf(id)).toBeNull();
  });

  it('never keeps a draft with a blank left in it', async () => {
    const id = await leave({ rating: 4, body: 'Please leave a blank here.', name: 'Ty' });
    expect(await draftOf(id)).toBeNull();
  });
});

describe('Draft it for me', () => {
  it('hands back an answer and keeps nothing', async () => {
    const id = await leave({ rating: 3, body: 'Okay job, a bit slow.', name: 'Ray Diaz' });
    // Drafts turned off would leave it bare; here one was drafted, so clear it to see the route keeps nothing.
    await rows(admin(), sql`update app.reviews set reply_draft = null where id = ${id}::uuid`);
    const res = await draftForMe(id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({
      answer:
        'Ray, we’re sorry it wasn’t what you hoped for. Please call us so we can put it right.',
    });
    expect(await draftOf(id)).toBeNull();
  });

  it('says why when a review can’t be answered, and is only for people who answer reviews', async () => {
    const [told] = await rows<{ id: string }>(
      admin(),
      sql`select id::text as id from app.reviews
          where workspace_id = ${w.workspaceId}::uuid and not shared limit 1`,
    );
    const privately = await draftForMe(told!.id);
    expect(privately.statusCode).toBe(409);
    expect(errorOf(privately).rule).toBe('review_not_answerable');

    const stranger = await createTestUser('revdraft-stranger');
    const elsewhere = await draftForMe(told!.id, await signInTestUser(stranger));
    expect(elsewhere.statusCode).toBe(403);
  });
});
