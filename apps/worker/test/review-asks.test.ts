/**
 * Asking customers for a review on their own (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 2), on the real
 * database. What's worth holding:
 *
 *   - it's off to start, and saving it needs at least one moment;
 *   - a deal won arms one ask for its customer, which goes when it's due: a text when they've agreed to texts, with
 *     their own link to the review page;
 *   - the link greets them by first name, counts as opened only when the page says so, and ties their review to it;
 *   - once they've reviewed, they aren't asked again, after any moment;
 *   - an ask by hand goes now, by email when they can't get texts, and not again while one is fresh;
 *   - someone who hasn't opened theirs gets one reminder, the way it first went;
 *   - a link that doesn't check out still opens the page, tied to nobody.
 */
import {
  leadCreate,
  leadMoveStage,
  personCreate,
  reviewAskGet,
  reviewAskSaveSettings,
  reviewAskSend,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  BUSINESS,
  drain,
  emailsTo,
  errorOf,
  get,
  makeWorld,
  nextPhone,
  post,
  query,
  readyTexting,
  run,
  runDue,
  textsTo,
  type World,
} from './booking-world';

let w: World;

beforeAll(async () => {
  w = await makeWorld('revask');
  await readyTexting(w);
});
afterAll(async () => {
  await w?.app.close();
  await closeTestDbs();
});

/** A customer; `texts` when they've agreed to get texts. */
async function customer(
  first: string,
  opts: { phone?: boolean; email?: boolean; texts?: boolean } = {},
): Promise<{ id: string; phone: string | null; email: string | null }> {
  const phone = opts.phone === false ? null : nextPhone();
  const email = opts.email ? `${first.toLowerCase()}-${Date.now()}@example.com` : null;
  const { personId } = await run(w, personCreate, {
    workspaceId: w.workspaceId,
    firstName: first,
    lastName: 'Tester',
    phone,
    email,
    ignoreDuplicates: true,
  });
  if (opts.texts)
    await rows(
      admin(),
      sql`update app.people set sms_consent = 'opted_in' where id = ${personId}::uuid`,
    );
  return { id: personId, phone, email };
}

async function winDeal(personId: string): Promise<string> {
  const { leadId } = await run(w, leadCreate, {
    workspaceId: w.workspaceId,
    title: 'New AC',
    personId,
  });
  const [won] = await rows<{ id: string }>(
    admin(),
    sql`select s.id from app.pipeline_stages s join app.leads l on l.pipeline_id = s.pipeline_id
        where l.id = ${leadId}::uuid and s.kind = 'won' order by s.position limit 1`,
  );
  await run(w, leadMoveStage, { workspaceId: w.workspaceId, leadId, stageId: won!.id });
  await drain(w);
  return leadId;
}

async function asksFor(personId: string) {
  return rows<{
    id: string;
    moment: string;
    status: string;
    channel: string | null;
    skip_reason: string | null;
    opened_at: Date | null;
    reminded_at: Date | null;
    outcome: string | null;
  }>(
    admin(),
    sql`select id, moment, status, channel, skip_reason, opened_at, reminded_at, outcome
        from app.review_asks where person_id = ${personId}::uuid order by created_at`,
  );
}

/** The personal link in the text or email: its site and token. */
function linkIn(text: string): { site: string; token: string } {
  const m = /\/r\/([a-z0-9-]+)\/([0-9A-Za-z]{18})\b/.exec(text);
  expect(m, text).not.toBeNull();
  return { site: m![1]!, token: m![2]! };
}

const ON = {
  on: true,
  moments: ['lead_won', 'appointment_completed'] as ('lead_won' | 'appointment_completed')[],
  delayMinutes: 60,
  reminder: true,
};

describe('the settings', () => {
  it('are off to start, and need at least one moment', async () => {
    const first = await query(w, reviewAskGet, { workspaceId: w.workspaceId });
    expect(first.settings).toEqual({
      on: false,
      moments: ['appointment_completed'],
      delayMinutes: 120,
      reminder: true,
    });
    // The business has a web address, so asks can go once it's on.
    expect(first.blocked).toBeNull();

    await expect(
      run(w, reviewAskSaveSettings, {
        workspaceId: w.workspaceId,
        settings: { ...ON, moments: [] },
      }),
    ).rejects.toMatchObject({ rule: 'review_ask_no_moments' });

    await run(w, reviewAskSaveSettings, { workspaceId: w.workspaceId, settings: ON });
    expect((await query(w, reviewAskGet, { workspaceId: w.workspaceId })).settings).toEqual(ON);
  });
});

describe('after a deal is won', () => {
  let maria: Awaited<ReturnType<typeof customer>>;
  let link: { site: string; token: string };

  it('arms one ask, which goes by text when it’s due, with their own link', async () => {
    maria = await customer('Maria', { texts: true });
    await winDeal(maria.id);
    const [ask] = await asksFor(maria.id);
    expect(ask).toMatchObject({ moment: 'lead_won', status: 'waiting' });
    // Not yet: it waits the hour the business picked.
    expect(textsTo(w, maria.phone!)).toHaveLength(0);

    await runDue(w, [`review_ask:${ask!.id}`]);
    const [text] = textsTo(w, maria.phone!);
    expect(text!.body).toContain(`Hi Maria, thanks for choosing ${BUSINESS}!`);
    link = linkIn(text!.body);
    expect(link.site).toBe(w.site);
    expect((await asksFor(maria.id))[0]).toMatchObject({ status: 'sent', channel: 'sms' });

    const got = await query(w, reviewAskGet, { workspaceId: w.workspaceId });
    expect(got.last30.sent).toBe(1);
    expect(got.recent.find((r) => r.id === ask!.id)).toMatchObject({
      personName: 'Maria Tester',
      moment: 'lead_won',
      status: 'sent',
      channel: 'sms',
    });
  });

  it('greets them on the page, and counts it opened only when the page says so', async () => {
    const page = await get(w, `/public/review/${link.site}?ask=${link.token}`);
    expect(page.statusCode).toBe(200);
    expect((page.json() as { ask: unknown }).ask).toEqual({ firstName: 'Maria' });
    // Reading the page (a phone's link preview does) isn't opening it.
    expect((await asksFor(maria.id))[0]!.opened_at).toBeNull();

    const noted = await post(w, `/public/review/${link.site}/ask`, {
      ask: link.token,
      what: 'opened',
    });
    expect(noted.json()).toEqual({ noted: true });
    expect((await asksFor(maria.id))[0]!.opened_at).not.toBeNull();
  });

  it('ties their review to the ask, and they aren’t asked again', async () => {
    const sent = await post(w, `/public/review/${link.site}`, {
      rating: 5,
      body: 'Great install.',
      name: 'Maria T.',
      shared: true,
      ask: link.token,
    });
    expect(sent.statusCode, sent.body).toBe(200);
    const { reviewId } = sent.json() as { reviewId: string };
    const [kept] = await rows<{ ask_id: string | null; person_id: string | null }>(
      admin(),
      sql`select ask_id, person_id from app.reviews where id = ${reviewId}::uuid`,
    );
    const [ask] = await asksFor(maria.id);
    expect(kept).toEqual({ ask_id: ask!.id, person_id: maria.id });
    expect(ask!.outcome).toBe('posted');
    expect((await query(w, reviewAskGet, { workspaceId: w.workspaceId })).last30.reviewed).toBe(1);

    // Another deal won: she's already reviewed, so nobody is asked.
    await winDeal(maria.id);
    expect(await asksFor(maria.id)).toHaveLength(1);
  });

  it('no reminder for someone who opened theirs', async () => {
    const [ask] = await asksFor(maria.id);
    await runDue(w, [`review_ask_reminder:${ask!.id}`]);
    expect(textsTo(w, maria.phone!)).toHaveLength(1);
  });
});

describe('asking by hand', () => {
  it('goes now, by email when they can’t get texts, and not again while it’s fresh', async () => {
    // A phone, but no agreement to texts: the email it is.
    const sam = await customer('Sam', { email: true });
    const { askId } = await run(w, reviewAskSend, {
      workspaceId: w.workspaceId,
      personId: sam.id,
    });
    await drain(w);
    expect(await emailsTo(w, sam.email!)).toEqual([`How did ${BUSINESS} do?`]);
    expect(textsTo(w, sam.phone!)).toHaveLength(0);
    expect((await asksFor(sam.id))[0]).toMatchObject({
      id: askId,
      moment: 'by_hand',
      status: 'sent',
      channel: 'email',
    });

    await expect(
      run(w, reviewAskSend, { workspaceId: w.workspaceId, personId: sam.id }),
    ).rejects.toMatchObject({ rule: 'review_ask_recent' });

    // Three days on, not opened: one reminder, by email again.
    await runDue(w, [`review_ask_reminder:${askId}`]);
    expect(await emailsTo(w, sam.email!)).toHaveLength(2);
    expect((await asksFor(sam.id))[0]!.reminded_at).not.toBeNull();
  });

  it('says plainly when there’s no way to reach them', async () => {
    const lee = await customer('Lee', { phone: false });
    await expect(
      run(w, reviewAskSend, { workspaceId: w.workspaceId, personId: lee.id }),
    ).rejects.toMatchObject({ rule: 'review_ask_no_contact' });
  });

  it('skips one that can’t go, and says why', async () => {
    // A phone, no agreement to texts and no email: nothing it may send.
    const pat = await customer('Pat');
    await run(w, reviewAskSend, { workspaceId: w.workspaceId, personId: pat.id });
    await drain(w);
    expect((await asksFor(pat.id))[0]).toMatchObject({
      status: 'skipped',
      skip_reason: 'no_consent',
    });
    expect(textsTo(w, pat.phone!)).toHaveLength(0);
  });
});

describe('a link that doesn’t check out', () => {
  it('still opens the page, tied to nobody', async () => {
    const bad = 'AAAAAAAAAAAAAAAAAA';
    const page = await get(w, `/public/review/${w.site}?ask=${bad}`);
    expect(page.statusCode).toBe(200);
    expect((page.json() as { ask: unknown }).ask).toBeNull();
    const noted = await post(w, `/public/review/${w.site}/ask`, { ask: bad, what: 'google' });
    expect(noted.json()).toEqual({ noted: false });
    const wrongShape = await post(w, `/public/review/${w.site}/ask`, { what: 'opened' });
    expect(wrongShape.statusCode).toBe(400);
    expect(errorOf(wrongShape).message).toContain('didn’t send right');
  });
});
