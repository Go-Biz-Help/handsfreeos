/**
 * Send later and Reply on an email, on the local database (a customer, 1 Dec 2026: "maybe a delay where you tell it
 * what time to send the email. My ass sending emails at 1am"; the owner, 2 Dec: Reply and Reply all).
 * - An email sent later waits in the conversation as scheduled (queued, with the moment it goes): not on the timeline
 *   or in the preview yet, and a repeat is the same email. A moment a minute away goes now; a year away is refused;
 *   only a person picks the time.
 * - The worker's release: not before its time; then it goes like any email, on the timeline and as the conversation's
 *   latest, answering the newest email of theirs. An address stopped while it waited refuses it, with the reason.
 * - Cancel send: it never goes. One that went can't be cancelled.
 * - Reply on one email answers it in its thread; an email still waiting is never the one a reply threads under.
 */
import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { activities, conversations, events, messages } from '@hfos/db/schema';
import { closeTestDbs, createTestUser, testDbs, uniq, type TestUser } from '@hfos/db/testing';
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
import { CANCELLED_TEXT, SCHEDULED_TEXT } from '../src/messaging/quiet-hours';
import {
  conversationThread,
  messageCancelScheduled,
  messageReleaseScheduled,
  messageSend,
  organizationCreate,
  personCreate,
} from '../src/server';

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
const system = (): SystemActor => ({
  type: 'system',
  workspaceId: wsId,
  organizationId: orgId,
  onBehalfOf: null,
});
const release = (messageId: string) =>
  executeCommand(
    testDbs().worker.db,
    messageReleaseScheduled,
    { workspaceId: wsId, messageId },
    system(),
    meta(),
  ).then((r) => r.output);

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

const u = uniq();
let dana: TestUser;
let orgId: string;
let wsId: string;
let mikeId: string;
let mikeEmail: string;

const messageRow = async (id: string) =>
  (await admin().select().from(messages).where(eq(messages.id, id)))[0]!;
/** The message's events in the order they were written (a select without an order may come back in any order). */
const eventTypes = async (id: string) =>
  (
    await admin()
      .select()
      .from(events)
      .where(eq(events.entityId, id))
      .orderBy(asc(events.createdAt), asc(events.id))
  ).map((e) => e.eventType);
const entriesOf = (messageId: string) =>
  admin()
    .select()
    .from(activities)
    .where(sql`${activities.meta}->>'messageId' = ${messageId}`);
const conversationOf = async (id: string) =>
  (await admin().select().from(conversations).where(eq(conversations.id, id)))[0]!;
const inAnHour = () => new Date(Date.now() + 60 * 60_000).toISOString();

const email = (over: Record<string, unknown> = {}) =>
  run(
    messageSend,
    {
      workspaceId: wsId,
      personId: mikeId,
      channel: 'email',
      subject: 'Your water heater',
      body: 'Hi Mike, the 50-gallon is $1,480 installed.',
      ...over,
    },
    dana,
  );

beforeAll(async () => {
  dana = await createTestUser('send-later-dana');
  const org = await run(organizationCreate, { businessName: `Bayou Plumbing ${u}` }, dana);
  wsId = org.workspaceId;
  orgId = org.organizationId;
  mikeEmail = `mike-${u}@example.com`.toLowerCase();
  mikeId = (
    await run(
      personCreate,
      { workspaceId: wsId, firstName: 'Mike', lastName: 'Lee', email: mikeEmail },
      dana,
    )
  ).personId;
});
afterAll(closeTestDbs);

describe('an email sent later', () => {
  it('waits in the conversation, off the timeline and out of the preview, and a repeat is the same email', async () => {
    const sendAt = inAnHour();
    const clientId = randomUUID();
    const out = await email({ sendAt, clientId });
    expect(out).toMatchObject({ status: 'queued', duplicate: false, scheduledFor: sendAt });
    const m = await messageRow(out.messageId);
    expect(m).toMatchObject({ status: 'queued', errorCode: SCHEDULED_TEXT, went: false });
    expect(m.activityId).toBeNull();
    expect(m.occurredAt.toISOString()).toBe(sendAt);
    expect(await eventTypes(out.messageId)).toEqual(['message.scheduled']);
    expect(await entriesOf(out.messageId)).toHaveLength(0);
    expect((await conversationOf(out.conversationId)).lastPreview).toBeNull();
    const thread = await ask(
      conversationThread,
      { workspaceId: wsId, conversationId: out.conversationId },
      dana,
    );
    expect(thread.items.find((i) => i.id === out.messageId)?.scheduledFor).toBe(sendAt);
    expect(await email({ sendAt, clientId })).toMatchObject({
      messageId: out.messageId,
      duplicate: true,
      scheduledFor: sendAt,
    });
  });

  it('goes now for a moment a minute away or less, and refuses one more than a year away', async () => {
    const soon = await email({ sendAt: new Date(Date.now() + 20_000).toISOString() });
    expect(soon.scheduledFor).toBeUndefined();
    expect(await messageRow(soon.messageId)).toMatchObject({ errorCode: null, went: true });
    await expectHfos(
      () => email({ sendAt: new Date(Date.now() + 400 * 86_400_000).toISOString() }),
      'validation',
    );
  });

  it('goes at its time, like any email, credited to the person who wrote it', async () => {
    const out = await email({ sendAt: inAnHour(), subject: 'Thursday visit' });
    expect(await release(out.messageId)).toMatchObject({ outcome: 'waiting' });
    await admin()
      .update(messages)
      .set({ occurredAt: new Date(Date.now() - 1000) })
      .where(eq(messages.id, out.messageId));
    expect(await release(out.messageId)).toMatchObject({ outcome: 'sent' });
    const m = await messageRow(out.messageId);
    expect(m).toMatchObject({ status: 'queued', errorCode: null, went: true });
    expect(m.activityId).not.toBeNull();
    expect(await eventTypes(out.messageId)).toEqual(['message.scheduled', 'message.queued']);
    const [entry] = await entriesOf(out.messageId);
    expect(entry).toMatchObject({ kind: 'email', authorUserId: dana.id });
    expect(entry!.meta).toMatchObject({ subject: 'Thursday visit', scheduled: true });
    expect((await conversationOf(out.conversationId)).lastPreview).toMatch(/^Thursday visit/);
    // Once it went, it can't be cancelled, and releasing again does nothing.
    await expectHfos(
      () => run(messageCancelScheduled, { workspaceId: wsId, messageId: out.messageId }, dana),
      'rule_violation',
      'not_scheduled',
    );
    expect(await release(out.messageId)).toMatchObject({ outcome: 'gone' });
  });

  it('is refused, with the reason, when their address was stopped while it waited', async () => {
    const out = await email({ sendAt: inAnHour() });
    await rows(
      admin(),
      sql`insert into app.email_suppressions (workspace_id, address, reason)
          values (${wsId}, ${mikeEmail}, 'hard_bounce')`,
    );
    try {
      await admin()
        .update(messages)
        .set({ occurredAt: new Date(Date.now() - 1000) })
        .where(eq(messages.id, out.messageId));
      expect(await release(out.messageId)).toMatchObject({ outcome: 'refused' });
      const m = await messageRow(out.messageId);
      expect(m).toMatchObject({ status: 'failed', errorCode: 'recipient_suppressed', went: false });
      expect(m.errorMessage).toBeTruthy();
    } finally {
      await rows(
        admin(),
        sql`delete from app.email_suppressions where workspace_id = ${wsId} and address = ${mikeEmail}`,
      );
    }
  });

  it('never goes once cancelled', async () => {
    const out = await email({ sendAt: inAnHour() });
    expect(
      await run(messageCancelScheduled, { workspaceId: wsId, messageId: out.messageId }, dana),
    ).toEqual({ messageId: out.messageId, changed: true, stays: false });
    expect(await messageRow(out.messageId)).toMatchObject({ errorCode: CANCELLED_TEXT });
    expect(await release(out.messageId)).toMatchObject({ outcome: 'cancelled' });
    expect(await messageRow(out.messageId)).toMatchObject({ status: 'failed', went: false });
  });
});

describe('Reply on one email', () => {
  it('answers that email in its thread; an email still waiting is never the one a reply threads under', async () => {
    const first = await email({ subject: 'First' });
    const second = await email({ subject: 'Second' });
    const [a, b] = await Promise.all([messageRow(first.messageId), messageRow(second.messageId)]);
    const reply = await email({ subject: 'Re: First', inReplyToMessageId: first.messageId });
    expect((await messageRow(reply.messageId)).inReplyToHeader).toBe(a.messageIdHeader);
    const waiting = await email({ sendAt: inAnHour(), subject: 'Later' });
    const next = await email({ subject: 'Next' });
    const n = await messageRow(next.messageId);
    expect(n.inReplyToHeader).not.toBe((await messageRow(waiting.messageId)).messageIdHeader);
    expect([b.messageIdHeader, (await messageRow(reply.messageId)).messageIdHeader]).toContain(
      n.inReplyToHeader,
    );
  });
});

describe('A new email from New message', () => {
  it('starts its own thread in their mail, under its own subject, now or sent later (the owner, 2 Dec 2026)', async () => {
    const before = await email({ subject: 'Your quote' });
    const fresh = await email({ subject: 'Email change requests', fresh: true });
    expect(fresh.conversationId).toBe(before.conversationId);
    expect(await messageRow(fresh.messageId)).toMatchObject({
      subject: 'Email change requests',
      inReplyToHeader: null,
      referencesHeaders: [],
    });
    // Left out, the next one answers the latest, as before.
    const reply = await email({ subject: 'Re: Email change requests' });
    expect((await messageRow(reply.messageId)).inReplyToHeader).toBe(
      (await messageRow(fresh.messageId)).messageIdHeader,
    );
    // Reply on one email wins over it.
    const answer = await email({ fresh: true, inReplyToMessageId: before.messageId });
    expect((await messageRow(answer.messageId)).inReplyToHeader).toBe(
      (await messageRow(before.messageId)).messageIdHeader,
    );
    // Sent later, it's still a new email when it goes, though the thread has emails by then.
    const later = await email({ sendAt: inAnHour(), subject: 'Holiday hours', fresh: true });
    await admin()
      .update(messages)
      .set({ occurredAt: new Date(Date.now() - 1000) })
      .where(eq(messages.id, later.messageId));
    expect(await release(later.messageId)).toMatchObject({ outcome: 'sent' });
    expect(await messageRow(later.messageId)).toMatchObject({
      subject: 'Holiday hours',
      inReplyToHeader: null,
    });
  });
});
