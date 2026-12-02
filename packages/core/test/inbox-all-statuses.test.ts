/**
 * The Inbox's All, and a search on one status that shows the other statuses too (Chris, 2026-12-02: "we need to
 * default to an All that has closed, open, snoozed etc results in the list. also if we are on open … after that with a
 * separator there should be results from the others as well").
 *
 * **Needs the stack up**: it is `inbox.list` deciding, in the database, which customers each part holds.
 *
 *   all          open, snoozed and closed together, each customer once
 *   first part   a search on Open finds only the open ones, as before
 *   second part  `otherStatuses` finds the snoozed and closed ones, and leaves out a customer the first part shows,
 *                however many closed lanes of theirs match too
 */
import { randomUUID } from 'node:crypto';
import { sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type {
  CommandDef,
  HumanActor,
  QueryDef,
  RequestMeta,
  SystemActor,
} from '../src/kernel/types';
import {
  conversationClose,
  conversationSnooze,
  inboxList,
  intakeSourceUpdate,
  messageReceive,
  organizationCreate,
  personCreate,
} from '../src/server';

const db = () => testDbs().api.db;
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
) => executeCommand(db(), cmd, input, human(u), meta()).then((r) => r.output);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(db(), q, input, human(u), meta());
const sys = <I extends z.ZodType, O extends z.ZodType>(cmd: CommandDef<I, O>, input: unknown) =>
  executeCommand(
    testDbs().worker.db,
    cmd,
    input,
    { type: 'system', workspaceId: wsId, organizationId: orgId } as SystemActor,
    meta(),
  ).then((r) => r.output);

const randomE164 = () =>
  `+1${2 + Math.floor(Math.random() * 8)}${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

let owner: TestUser;
let orgId: string;
let wsId: string;
/** Open on the front desk, and a closed thread on the second line: in the first part only. */
let kim: string;
/** Only a closed thread. */
let blake: string;
/** Only a snoozed thread. */
let sam: string;
let frontDesk: string;
let dispatch: string;

const textFrom = async (from: string, to: string, body: string) =>
  (
    await sys(messageReceive, {
      workspaceId: wsId,
      provider: 'fake',
      providerMessageId: `SM${randomUUID().replace(/-/g, '')}`,
      from,
      to,
      body,
    })
  ).conversationId;

const customer = async (firstName: string, lastName: string, phone: string) =>
  (await run(personCreate, { workspaceId: wsId, firstName, lastName, phone }, owner)).personId;

const close = (conversationId: string) =>
  run(conversationClose, { workspaceId: wsId, conversationId }, owner);

beforeAll(async () => {
  owner = await createTestUser('all-statuses-owner');
  const org = await run(
    organizationCreate,
    { businessName: 'All Statuses Co', organizationName: 'All Statuses Agency' },
    owner,
  );
  orgId = org.organizationId;
  wsId = org.workspaceId;
  await run(intakeSourceUpdate, { workspaceId: wsId, kind: 'text', active: false }, owner);
  frontDesk = randomE164();
  dispatch = randomE164();
  for (const [e164, isDefault] of [
    [frontDesk, true],
    [dispatch, false],
  ] as const)
    await testDbs().admin.db.execute(
      sql`insert into app.phone_numbers (workspace_id, e164, number_type, status, label, is_default)
          values (${wsId}, ${e164}, 'local', 'active', ${isDefault ? 'Front desk' : 'Dispatch'}, ${isDefault})`,
    );

  kim = await customer('Kim', 'Burroughs', '(713) 555-0142');
  blake = await customer('Blake', 'Burroughs', '(713) 555-0143');
  sam = await customer('Sam', 'Burroughs', '(713) 555-0144');

  // Kim: a closed thread on the second line, then an open one on the front desk.
  await close(await textFrom('+17135550142', dispatch, 'Last year’s quote'));
  await textFrom('+17135550142', frontDesk, 'Can you come Friday?');
  // Blake: closed. Sam: snoozed.
  await close(await textFrom('+17135550143', frontDesk, 'Thanks, all done'));
  const samThread = await textFrom('+17135550144', frontDesk, 'Call me next week');
  await run(
    conversationSnooze,
    {
      workspaceId: wsId,
      conversationId: samThread,
      until: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    },
    owner,
  );
}, 60_000);

afterAll(closeTestDbs);

const people = (items: { person: { id: string } | null }[]) =>
  items.map((c) => c.person?.id).sort();

describe('All', () => {
  it('lists open, snoozed and closed together, each customer once', async () => {
    const { items } = await ask(inboxList, { workspaceId: wsId, status: 'all' }, owner);
    expect(people(items)).toEqual([kim, blake, sam].sort());
    // Kim's row is her newest thread, the open one, carrying the closed lane too.
    const row = items.find((c) => c.person?.id === kim)!;
    expect(row.status).toBe('open');
    expect(row.lanes).toHaveLength(2);
  });

  it('searches every status', async () => {
    const { items } = await ask(inboxList, { workspaceId: wsId, status: 'all', q: 'Blake' }, owner);
    expect(people(items)).toEqual([blake]);
  });
});

describe('a search on one status', () => {
  it('finds only that status’s matches first, as before', async () => {
    const { items } = await ask(
      inboxList,
      { workspaceId: wsId, status: 'open', q: 'Burroughs' },
      owner,
    );
    expect(people(items)).toEqual([kim]);
  });

  it('then the other statuses’ matches, without a customer the first part shows', async () => {
    const { items } = await ask(
      inboxList,
      { workspaceId: wsId, status: 'open', otherStatuses: true, q: 'Burroughs' },
      owner,
    );
    // Kim's closed thread matches too, but she's in the open part already.
    expect(people(items)).toEqual([blake, sam].sort());
    expect(items.map((c) => c.status).sort()).toEqual(['closed', 'snoozed']);
  });

  it('finds Blake from Open when his conversation is closed', async () => {
    const first = await ask(inboxList, { workspaceId: wsId, status: 'open', q: 'Blake' }, owner);
    expect(first.items).toEqual([]);
    const rest = await ask(
      inboxList,
      { workspaceId: wsId, status: 'open', otherStatuses: true, q: 'Blake' },
      owner,
    );
    expect(people(rest.items)).toEqual([blake]);
  });

  it('works the same from Closed: the open and snoozed ones follow', async () => {
    const first = await ask(
      inboxList,
      { workspaceId: wsId, status: 'closed', q: 'Burroughs' },
      owner,
    );
    // Kim's closed lane and Blake's.
    expect(people(first.items)).toEqual([kim, blake].sort());
    const rest = await ask(
      inboxList,
      { workspaceId: wsId, status: 'closed', otherStatuses: true, q: 'Burroughs' },
      owner,
    );
    expect(people(rest.items)).toEqual([sam]);
  });
});
