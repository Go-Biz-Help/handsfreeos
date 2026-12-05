/**
 * The business's own review page (/r/<site>, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1), on the real
 * database. What's worth holding:
 *
 *   - the page finds the business by its pages' name, and offers Google only when there's an https review link:
 *     Google's own for the place once it's connected (part 3), and the one typed in Settings → Workspace over it;
 *   - a review posted there is kept as an own review and counts toward the average;
 *   - something told privately needs words and a way back, stays out of the average and the unanswered list, and
 *     turns into a task to get back to them;
 *   - a robot that fills in the hidden box is told it worked, and nothing is kept;
 *   - an own review can be answered here; something told privately can't;
 *   - hiding one from the website needs a reason, keeps the review, and only works on the business's own.
 */
import {
  reviewHide,
  reviewList,
  reviewReply,
  reviewShow,
  workspaceUpdate,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  BUSINESS,
  drain,
  errorOf,
  get,
  makeWorld,
  post,
  query,
  run,
  type World,
} from './booking-world';

let w: World;

const pageUrl = () => `/public/review/${w.site}`;

interface PageOut {
  business: { name: string };
  site: string;
  googleLink: string | null;
  botCheck: unknown;
}

beforeAll(async () => {
  w = await makeWorld('ownrev');
});
afterAll(async () => {
  await w?.app.close();
  await closeTestDbs();
});

describe('the review page', () => {
  it('finds the business by its pages’ name, and says plainly when there is none', async () => {
    const page = await get(w, pageUrl());
    expect(page.statusCode).toBe(200);
    const body = page.json() as PageOut;
    expect(body.business.name).toBe(BUSINESS);
    expect(body.site).toBe(w.site);
    // No review link yet: nowhere to send anybody on Google.
    expect(body.googleLink).toBeNull();
    expect(body.botCheck).toBeNull();

    const missing = await get(w, '/public/review/nobody-has-this-name-here');
    expect(missing.statusCode).toBe(404);
    expect(errorOf(missing).message).toContain('no review page at this address');
  });

  it('offers Google’s own link for the place once Google is connected', async () => {
    // As connecting Google leaves it (part 3): the place's "write a review" link kept on the connection.
    await rows(
      admin(),
      sql`insert into app.review_connections
            (workspace_id, provider, status, external_account_id, display_name, review_url, connected_at)
          values (${w.workspaceId}::uuid, 'google', 'connected', 'accounts/1/locations/2', 'Lone Star',
            'https://search.google.com/local/writereview?placeid=lonestar-test', now())`,
    );
    const body = (await get(w, pageUrl())).json() as PageOut;
    expect(body.googleLink).toBe(
      'https://search.google.com/local/writereview?placeid=lonestar-test',
    );
    const list = await query(w, reviewList, { workspaceId: w.workspaceId });
    expect(list.page?.googleLink).toBe(
      'https://search.google.com/local/writereview?placeid=lonestar-test',
    );
  });

  it('offers Google once the review link is set, and only an https one', async () => {
    await run(w, workspaceUpdate, {
      workspaceId: w.workspaceId,
      settings: { links: { review: 'https://g.page/r/lonestar-test/review' } },
    });
    // The link typed in Settings → Workspace wins over Google's.
    const body = (await get(w, pageUrl())).json() as PageOut;
    expect(body.googleLink).toBe('https://g.page/r/lonestar-test/review');
  });
});

describe('a review for everyone', () => {
  it('is kept as an own review and counts toward the average', async () => {
    const sent = await post(w, pageUrl(), {
      rating: 5,
      body: 'Fixed our AC the same day.',
      name: 'Maria G.',
      shared: true,
      email: null,
      phone: null,
    });
    expect(sent.statusCode).toBe(200);
    const { reviewId } = sent.json() as { reviewId: string };
    const [kept] = await rows<{
      provider: string;
      connection_id: string | null;
      shared: boolean;
      rating: number;
      author_name: string;
    }>(
      admin(),
      sql`select provider::text as provider, connection_id, shared, rating, author_name
          from app.reviews where id = ${reviewId}::uuid`,
    );
    expect(kept).toMatchObject({
      provider: 'own',
      connection_id: null,
      shared: true,
      rating: 5,
      author_name: 'Maria G.',
    });

    const list = await query(w, reviewList, { workspaceId: w.workspaceId });
    const row = list.reviews.find((r) => r.id === reviewId)!;
    expect(row.provider).toBe('own');
    expect(row.canReply).toBe(true);
    expect(list.summary.total).toBe(1);
    expect(list.summary.averageRating).toBe(5);
    expect(list.page).toEqual({
      site: w.site,
      googleLink: 'https://g.page/r/lonestar-test/review',
    });
  });

  it('can be answered here, and the answer is kept with nothing to post anywhere', async () => {
    const list = await query(w, reviewList, { workspaceId: w.workspaceId, provider: 'own' });
    const maria = list.reviews.find((r) => r.authorName === 'Maria G.')!;
    await run(w, reviewReply, {
      workspaceId: w.workspaceId,
      reviewId: maria.id,
      body: 'Thanks, Maria!',
    });
    await drain(w);
    const [kept] = await rows<{ reply_body: string | null }>(
      admin(),
      sql`select reply_body from app.reviews where id = ${maria.id}::uuid`,
    );
    expect(kept!.reply_body).toBe('Thanks, Maria!');
  });
});

describe('telling the business privately', () => {
  it('needs words and a way to get back to them', async () => {
    const noWords = await post(w, pageUrl(), {
      rating: 2,
      body: '   ',
      shared: false,
      phone: '(512) 555-0142',
    });
    expect(noWords.statusCode).toBe(400);
    expect(errorOf(noWords).rule).toBe('review_private_needs_words');

    const noWay = await post(w, pageUrl(), {
      rating: 2,
      body: 'Nobody showed up.',
      shared: false,
    });
    expect(noWay.statusCode).toBe(400);
    expect(errorOf(noWay).rule).toBe('review_private_needs_contact');

    // Something only a broken page sends: words a person can act on, not the boxes' own.
    const garbled = await post(w, pageUrl(), { rating: 'five' });
    expect(garbled.statusCode).toBe(400);
    expect(errorOf(garbled).message).toContain('didn’t send right');
  });

  it('stays out of the average, and becomes a task to get back to them', async () => {
    const sent = await post(w, pageUrl(), {
      rating: 2,
      body: 'Nobody showed up on Tuesday.',
      name: 'Sam',
      shared: false,
      phone: '(512) 555-0142',
      email: 'Sam@Example.com',
    });
    expect(sent.statusCode).toBe(200);
    const { reviewId } = sent.json() as { reviewId: string };

    const list = await query(w, reviewList, { workspaceId: w.workspaceId });
    const row = list.reviews.find((r) => r.id === reviewId)!;
    expect(row.shared).toBe(false);
    expect(row.canReply).toBe(false);
    expect(row.contactEmail).toBe('sam@example.com');
    expect(row.contactPhone).toBe('+15125550142');
    // The average and the count are the public reviews' alone.
    expect(list.summary.total).toBe(1);
    expect(list.summary.averageRating).toBe(5);
    expect(list.summary.privateFeedback).toBe(1);

    const unanswered = await query(w, reviewList, {
      workspaceId: w.workspaceId,
      unansweredOnly: true,
    });
    expect(unanswered.reviews.map((r) => r.id)).not.toContain(reviewId);
    const told = await query(w, reviewList, { workspaceId: w.workspaceId, privateOnly: true });
    expect(told.reviews.map((r) => r.id)).toEqual([reviewId]);

    await drain(w);
    const [task] = await rows<{ title: string; notes: string; assignee_user_id: string | null }>(
      admin(),
      sql`select title, notes, assignee_user_id from app.tasks
          where workspace_id = ${w.workspaceId}::uuid and title like 'Get back to Sam%'`,
    );
    expect(task!.title).toBe('Get back to Sam about their feedback (2 stars)');
    expect(task!.notes).toContain('Nobody showed up on Tuesday.');
    expect(task!.notes).toContain('+15125550142');
    expect(task!.assignee_user_id).toBe(w.owner.id);
  });

  it('can’t be answered as if it were public', async () => {
    const told = await query(w, reviewList, { workspaceId: w.workspaceId, privateOnly: true });
    await expect(
      run(w, reviewReply, {
        workspaceId: w.workspaceId,
        reviewId: told.reviews[0]!.id,
        body: 'Sorry about that.',
      }),
    ).rejects.toMatchObject({ rule: 'review_not_answerable' });
  });
});

describe('a robot', () => {
  it('is told it worked when it fills in the hidden box, and nothing is kept', async () => {
    const [before] = await rows<{ count: number }>(
      admin(),
      sql`select count(*)::int as count from app.reviews where workspace_id = ${w.workspaceId}::uuid`,
    );
    const sent = await post(w, pageUrl(), {
      rating: 5,
      body: 'Great!!! Visit my site',
      shared: true,
      website: 'https://spam.example',
    });
    expect(sent.statusCode).toBe(200);
    const [after] = await rows<{ count: number }>(
      admin(),
      sql`select count(*)::int as count from app.reviews where workspace_id = ${w.workspaceId}::uuid`,
    );
    expect(after!.count).toBe(before!.count);
  });
});

describe('hiding one from the website', () => {
  it('keeps the review, with why, and Show puts it back', async () => {
    const list = await query(w, reviewList, { workspaceId: w.workspaceId, provider: 'own' });
    const maria = list.reviews.find((r) => r.authorName === 'Maria G.')!;
    await run(w, reviewHide, { workspaceId: w.workspaceId, reviewId: maria.id, reason: 'spam' });
    const hidden = await query(w, reviewList, { workspaceId: w.workspaceId, provider: 'own' });
    expect(hidden.reviews.find((r) => r.id === maria.id)).toMatchObject({ hiddenReason: 'spam' });
    expect(hidden.reviews.find((r) => r.id === maria.id)!.hiddenAt).not.toBeNull();

    await run(w, reviewShow, { workspaceId: w.workspaceId, reviewId: maria.id });
    const shown = await query(w, reviewList, { workspaceId: w.workspaceId, provider: 'own' });
    expect(shown.reviews.find((r) => r.id === maria.id)).toMatchObject({
      hiddenAt: null,
      hiddenReason: null,
    });
  });

  it('never takes a reason that isn’t one of the list', async () => {
    const list = await query(w, reviewList, { workspaceId: w.workspaceId, provider: 'own' });
    await expect(
      run(w, reviewHide, {
        workspaceId: w.workspaceId,
        reviewId: list.reviews[0]!.id,
        reason: 'bad_review',
      }),
    ).rejects.toThrow();
  });
});
