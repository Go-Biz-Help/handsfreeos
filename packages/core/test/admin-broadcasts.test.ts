/**
 * Admin → Broadcasts (20261027039900): the words and the email core builds (the same for the worker and the admin
 * page's preview), and the commands and reads through the kernel, against the local database: who may, what a draft
 * needs before it goes, who gets it, and the page a notification opens.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import {
  bootstrapOrganization,
  closeTestDbs,
  createTestUser,
  testDbs,
  type TestUser,
} from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  BROADCAST_FOOTER,
  BROADCAST_LIMITS,
  broadcastEmail,
  broadcastLinkParts,
  broadcastNotificationBody,
  broadcastNotificationTitle,
  broadcastNotReady,
  broadcastParagraphs,
  HANDSFREEOS_POSTAL_ADDRESS,
  HANDSFREEOS_POSTAL_LINE,
} from '../src/broadcasts/index';
import { HfosError } from '../src/errors';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { CommandDef, HumanActor, QueryDef, RequestMeta } from '../src/kernel/types';
import { PushData } from '../src/push';
import { BroadcastSaveInput } from '../src/schemas/admin-broadcasts';
import {
  announcementGet,
  broadcastAudienceCount,
  broadcastBusinesses,
  broadcastCancel,
  broadcastDelete,
  broadcastGet,
  broadcastList,
  broadcastSave,
  broadcastSend,
  broadcastTest,
} from '../src/server';

const ready = {
  kind: 'news' as const,
  sendEmail: true,
  sendApp: true,
  subject: 'What’s new',
  body: 'Hello',
  buttonLabel: '',
  buttonUrl: '',
};

describe('what a broadcast needs before it goes', () => {
  it('says the first thing missing, in the page’s words', () => {
    expect(broadcastNotReady(ready)).toBeNull();
    expect(broadcastNotReady({ ...ready, sendEmail: false, sendApp: false })).toMatch(
      /under Send as/,
    );
    expect(broadcastNotReady({ ...ready, subject: ' ' })).toBe('Give the email a subject.');
    // A notification alone needs no subject.
    expect(broadcastNotReady({ ...ready, sendEmail: false, subject: '' })).toBeNull();
    expect(broadcastNotReady({ ...ready, body: '\n' })).toBe('Write the message first.');
    expect(broadcastNotReady({ ...ready, buttonLabel: 'See it' })).toMatch(/link/);
    expect(broadcastNotReady({ ...ready, buttonUrl: 'https://handsfreeos.com' })).toMatch(
      /some words/,
    );
  });

  it('takes only a full https link for the button', () => {
    const base = {
      ...ready,
      fromName: 'HandsFreeOS',
      title: '',
      audience: { people: 'owners', businesses: 'all' },
    };
    expect(BroadcastSaveInput.safeParse({ ...base, buttonUrl: 'https://x.com/a' }).success).toBe(
      true,
    );
    expect(BroadcastSaveInput.safeParse({ ...base, buttonUrl: 'http://x.com' }).success).toBe(
      false,
    );
    expect(
      BroadcastSaveInput.safeParse({ ...base, buttonUrl: 'javascript:alert(1)' }).success,
    ).toBe(false);
  });
});

describe('the words', () => {
  it('splits the message at empty lines and finds its links', () => {
    expect(broadcastParagraphs('One\r\n\r\n  Two\nstill two \n\n\n')).toEqual([
      'One',
      'Two\nstill two',
    ]);
    expect(broadcastLinkParts('See https://handsfreeos.com/new. Then reply.')).toEqual([
      { text: 'See ' },
      { text: 'https://handsfreeos.com/new', url: 'https://handsfreeos.com/new' },
      { text: '. Then reply.' },
    ]);
  });

  it('gives the bell a title and its own short words, else the start of the message cut to fit', () => {
    expect(broadcastNotificationTitle({ title: ' ', subject: 'Big news' })).toBe('Big news');
    expect(broadcastNotificationTitle({ title: '', subject: '' })).toBe('From HandsFreeOS');
    // The owner, 4 Dec 2026: the notification gets its own words, shorter than the email.
    expect(
      broadcastNotificationBody({
        notificationText: '  Design Studio is here,\n and it’s free.  ',
        body: 'The whole email…',
      }),
    ).toBe('Design Studio is here, and it’s free.');
    const long = broadcastNotificationBody({
      notificationText: ' ',
      body: `${'word '.repeat(60)}\n\nend`,
    });
    expect(long.length).toBeLessThanOrEqual(BROADCAST_LIMITS.notificationText);
    expect(long).toMatch(/word…$/);
    expect(long).not.toMatch(/\n/);
    expect(broadcastNotificationBody({ notificationText: '', body: 'Short.' })).toBe('Short.');
  });
});

describe('the email', () => {
  const words = {
    subject: 'New: <b>Reports</b>',
    body: 'We made reports.\n\nSee https://handsfreeos.com/reports <script>alert(1)</script>',
    buttonLabel: 'Open reports',
    buttonUrl: 'https://handsfreeos.com/app',
    firstName: 'Dana',
  };

  it('has the unsubscribe link and the postal address on news', () => {
    const e = broadcastEmail({
      ...words,
      kind: 'news',
      unsubscribeUrl: 'https://app.handsfreeos.com/u/tok',
    });
    expect(e.subject).toBe('New: <b>Reports</b>');
    expect(e.html).toContain('Hi Dana,');
    expect(e.html).toContain('href="https://app.handsfreeos.com/u/tok"');
    // Anyone who found it in spam is asked to mark it Not spam, first in the footer.
    expect(e.html).toContain('please mark it “Not spam” and move it to your inbox');
    expect(e.html.indexOf('Not spam')).toBeLessThan(e.html.indexOf(BROADCAST_FOOTER.news));
    expect(e.text).toContain(`--\n${BROADCAST_FOOTER.spam}\n\n${BROADCAST_FOOTER.news}`);
    // The postal address, as one small line at the very bottom, after Unsubscribe.
    expect(HANDSFREEOS_POSTAL_LINE).toBe(HANDSFREEOS_POSTAL_ADDRESS.join(', '));
    // Under the name people know (the DBA), not the legal company's.
    expect(HANDSFREEOS_POSTAL_LINE).toMatch(/^HandsFreeOS, /);
    expect(e.html).not.toContain('Go Biz Help');
    expect(e.text).not.toContain('Go Biz Help');
    expect(e.html).toContain(
      `font-size: 11px; color: #8a9099; line-height: 1.5; margin: 10px 0 0;">${HANDSFREEOS_POSTAL_LINE}</p></div></div>`,
    );
    expect(e.html.indexOf(HANDSFREEOS_POSTAL_LINE)).toBeGreaterThan(e.html.indexOf('Unsubscribe'));
    expect(e.text.trimEnd().endsWith(HANDSFREEOS_POSTAL_LINE)).toBe(true);
    expect(e.text).toContain('https://app.handsfreeos.com/u/tok');
    expect(e.html).toContain('href="https://handsfreeos.com/reports"');
    expect(e.html).toContain('href="https://handsfreeos.com/app"');
    // What staff type is words, never markup.
    expect(e.html).not.toContain('<script>');
    expect(e.html).toContain('&lt;script&gt;');
  });

  it('has no unsubscribe link or postal address on an important notice, and says why it came', () => {
    const e = broadcastEmail({ ...words, kind: 'notice', unsubscribeUrl: null });
    expect(e.html).not.toMatch(/unsubscribe/i);
    expect(e.html).toContain(BROADCAST_FOOTER.notice);
    expect(e.html).toContain(BROADCAST_FOOTER.spam);
    // The street lines: the name, HandsFreeOS, is all through the email.
    for (const line of HANDSFREEOS_POSTAL_ADDRESS.slice(1)) {
      expect(e.html).not.toContain(line);
      expect(e.text).not.toContain(line);
    }
  });

  it('marks a test', () => {
    const e = broadcastEmail({ ...words, kind: 'news', unsubscribeUrl: null, test: true });
    expect(e.subject.startsWith('[Test] ')).toBe(true);
  });
});

describe('the push', () => {
  it('lets an important notice open its page, for no business', () => {
    const id = randomUUID();
    const push = {
      v: 1,
      notificationId: id,
      category: 'announcement',
      workspaceId: null,
      business: '',
      path: `/app/announcements/${id}`,
      sentAt: new Date().toISOString(),
      refs: {},
      commandIds: {},
    };
    expect(PushData.safeParse(push).success).toBe(true);
    // Only to its own page.
    expect(PushData.safeParse({ ...push, path: '/app/w/x/inbox' }).success).toBe(false);
  });
});

// ---------- through the kernel, against the database ----------

const api = () => testDbs().api.db;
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
) => executeCommand(api(), cmd, input, human(u), meta()).then((r) => r.output);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(api(), q, input, human(u), meta());

async function refusal(fn: () => Promise<unknown>): Promise<HfosError> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HfosError);
    return e as HfosError;
  }
  throw new Error('expected a refusal, but the call succeeded');
}

describe('Admin → Broadcasts, through the kernel', () => {
  let owner: TestUser;
  let outsider: TestUser;
  let staffAdmin: TestUser;
  let agent: TestUser;
  let wsId: string;
  const made: string[] = [];

  const draft = (over: Record<string, unknown> = {}) => ({
    kind: 'news',
    sendEmail: true,
    sendApp: true,
    subject: 'Reports are here',
    fromName: '',
    title: '',
    body: 'We made reports.\n\nHave a look.',
    buttonLabel: '',
    buttonUrl: '',
    audience: { people: 'owners', businesses: 'picked', workspaceIds: [wsId] },
    ...over,
  });

  const save = async (over: Record<string, unknown> = {}) => {
    const { broadcast } = await run(broadcastSave, draft(over), staffAdmin);
    made.push(broadcast.id);
    return broadcast;
  };

  beforeAll(async () => {
    [owner, outsider, staffAdmin, agent] = await Promise.all([
      createTestUser('broadcast-owner', { fullName: 'Dana Owner' }),
      createTestUser('broadcast-outsider'),
      createTestUser('broadcast-staff', { fullName: 'Sam Staff' }),
      createTestUser('broadcast-agent'),
    ]);
    await admin().execute(
      sql`insert into platform.staff (user_id, role) values (${staffAdmin.id}, 'admin'), (${agent.id}, 'agent')
          on conflict (user_id) do update set role = excluded.role, status = 'active'`,
    );
    ({ wsId } = await bootstrapOrganization(owner, 'Broadcast Test Co', 'Broadcast Test'));
    await bootstrapOrganization(outsider, 'Other Co', 'Other');
  });

  afterAll(async () => {
    if (made.length)
      await admin().execute(
        sql`delete from platform.broadcasts where id in (${sql.join(
          made.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`,
      );
    await admin().execute(
      sql`delete from platform.broadcast_unsubscribes where user_id = ${owner.id}`,
    );
    await closeTestDbs();
  });

  it('is for staff admins only', async () => {
    expect((await refusal(() => run(broadcastSave, draft(), agent))).status).toBe(403);
    expect((await refusal(() => ask(broadcastList, {}, agent))).status).toBe(403);
    // Somebody who isn't staff at all is told there's nothing there.
    expect((await refusal(() => run(broadcastSave, draft(), owner))).status).toBe(404);
  });

  it('saves a draft, with HandsFreeOS as the From name when it’s left empty', async () => {
    const b = await save();
    expect(b.status).toBe('draft');
    expect(b.fromName).toBe('HandsFreeOS');
    expect(b.notificationText).toBe('');
    expect(b.createdBy).toBe('Sam Staff');
    expect(b.audience.workspaces).toEqual([{ id: wsId, name: 'Broadcast Test' }]);
    const changed = await run(
      broadcastSave,
      draft({
        broadcastId: b.id,
        subject: 'Reports, at last',
        fromName: 'Chris at HandsFreeOS',
        notificationText: ' Reports are here. ',
      }),
      staffAdmin,
    );
    expect(changed.broadcast.subject).toBe('Reports, at last');
    // The notification's own short words, apart from the email's message (the owner, 4 Dec 2026).
    expect(changed.broadcast.notificationText).toBe('Reports are here.');
    expect(changed.broadcast.fromName).toBe('Chris at HandsFreeOS');
    const { broadcasts } = await ask(broadcastList, {}, staffAdmin);
    expect(broadcasts.find((x) => x.id === b.id)?.counts.recipients).toBe(0);
  });

  it('refuses a broadcast that goes nowhere', async () => {
    const e = await refusal(() =>
      run(broadcastSave, draft({ sendEmail: false, sendApp: false }), staffAdmin),
    );
    expect(e.rule).toBe('broadcast_goes_nowhere');
  });

  it('counts who gets it, and who unsubscribed', async () => {
    const audience = { people: 'owners', businesses: 'picked', workspaceIds: [wsId] };
    expect(await ask(broadcastAudienceCount, audience, staffAdmin)).toEqual({
      people: 1,
      unsubscribed: 0,
    });
    await admin().execute(
      sql`insert into platform.broadcast_unsubscribes (user_id, source) values (${owner.id}, 'link')
          on conflict do nothing`,
    );
    expect(await ask(broadcastAudienceCount, audience, staffAdmin)).toEqual({
      people: 1,
      unsubscribed: 1,
    });
    await admin().execute(
      sql`delete from platform.broadcast_unsubscribes where user_id = ${owner.id}`,
    );
    const all = await ask(
      broadcastAudienceCount,
      { people: 'everyone', businesses: 'all' },
      staffAdmin,
    );
    expect(all.people).toBeGreaterThanOrEqual(2);
    const { businesses } = await ask(broadcastBusinesses, { search: 'Broadcast Te' }, staffAdmin);
    expect(businesses.map((b) => b.id)).toContain(wsId);
    expect(businesses.find((b) => b.id === wsId)?.owners).toContain('Dana Owner');
  });

  it('won’t send until it’s ready, or to nobody', async () => {
    const empty = await save({ body: '' });
    expect(
      (await refusal(() => run(broadcastSend, { broadcastId: empty.id }, staffAdmin))).rule,
    ).toBe('broadcast_not_ready');
    const nobody = await save({
      audience: { people: 'owners', businesses: 'picked', workspaceIds: [] },
    });
    expect(
      (await refusal(() => run(broadcastSend, { broadcastId: nobody.id }, staffAdmin))).rule,
    ).toBe('broadcast_no_one');
  });

  it('schedules it, locks it, and Don’t send yet takes it back to a draft', async () => {
    const b = await save();
    const later = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const out = await run(broadcastSend, { broadcastId: b.id, sendAt: later }, staffAdmin);
    expect(out.people).toBe(1);
    expect(out.broadcast.status).toBe('scheduled');
    expect(out.broadcast.sentBy).toBe('Sam Staff');
    const [event] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.events
          where event_type = 'platform.broadcast_scheduled' and entity_id = ${b.id}`,
    );
    expect(event?.n).toBe(1);
    expect(
      (await refusal(() => run(broadcastSave, draft({ broadcastId: b.id }), staffAdmin))).rule,
    ).toBe('broadcast_locked');
    expect((await refusal(() => run(broadcastSend, { broadcastId: b.id }, staffAdmin))).rule).toBe(
      'broadcast_already_sending',
    );
    const far = (await save()).id;
    const tooFar = new Date(Date.now() + 400 * 86_400_000).toISOString();
    expect(
      (await refusal(() => run(broadcastSend, { broadcastId: far, sendAt: tooFar }, staffAdmin)))
        .rule,
    ).toBe('broadcast_too_far');
    const back = await run(broadcastCancel, { broadcastId: b.id }, staffAdmin);
    expect(back.broadcast.status).toBe('draft');
    expect(back.broadcast.sendAt).toBeNull();
  });

  it('sends a test to the staff member alone', async () => {
    const b = await save();
    const out = await run(broadcastTest, { broadcastId: b.id }, staffAdmin);
    expect(out.sentTo).toBe(staffAdmin.email);
    const page = await ask(broadcastGet, { broadcastId: b.id }, staffAdmin);
    expect(page.recipients).toEqual([]);
    expect(page.fromAddress).toBe('hello@handsfreeos.com');
    expect(page.replyTo).toBe('support@handsfreeos.com');
  });

  it('deletes a draft, never one that started', async () => {
    const b = await save();
    expect(await run(broadcastDelete, { broadcastId: b.id }, staffAdmin)).toEqual({
      deleted: true,
    });
    expect((await refusal(() => ask(broadcastGet, { broadcastId: b.id }, staffAdmin))).status).toBe(
      404,
    );
    const started = await save();
    await admin().execute(
      sql`update platform.broadcasts set status = 'sent', started_at = now(), finished_at = now() where id = ${started.id}`,
    );
    expect(
      (await refusal(() => run(broadcastDelete, { broadcastId: started.id }, staffAdmin))).rule,
    ).toBe('broadcast_not_draft');
  });

  it('writes down who it’s for as it starts, and shows them the message', async () => {
    const b = await save({ title: 'Reports!' });
    await run(broadcastSend, { broadcastId: b.id }, staffAdmin);
    const [started] = await rows<{ n: number }>(
      admin(),
      sql`select private.broadcast_start(${b.id}) as n`,
    );
    expect(started?.n).toBe(1);
    // A second start changes nothing.
    await admin().execute(sql`select private.broadcast_start(${b.id})`);
    const page = await ask(broadcastGet, { broadcastId: b.id }, staffAdmin);
    expect(page.broadcast.status).toBe('sending');
    expect(page.counts.recipients).toBe(1);
    expect(page.recipients.map((r) => [r.userId, r.emailStatus])).toEqual([[owner.id, 'waiting']]);
    const { announcement } = await ask(announcementGet, { broadcastId: b.id }, owner);
    expect(announcement.title).toBe('Reports!');
    expect(announcement.body).toBe('We made reports.\n\nHave a look.');
    // Somebody it wasn't for is told it isn't there.
    expect(
      (await refusal(() => ask(announcementGet, { broadcastId: b.id }, outsider))).status,
    ).toBe(404);
  });
});
