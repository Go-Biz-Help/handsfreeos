/**
 * Where calls ring for each person (30 Nov 2026, the owner: "it should be able to ring cells and the app. the user
 * chooses which they want."), on the local database.
 * - **The pick:** a computer rings and the cell doesn't until someone picks; each business keeps its own; the words
 *   the web and the phone both show.
 * - **call_rings.set:** only your own; your cell must be confirmed first; leaving one out keeps it; online only.
 * - **The number's What rings:** the team, each where they picked, and a number's own people only.
 */
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { events, users } from '@hfos/db/schema';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { HfosError } from '../src/errors';
import {
  callRingsOf,
  callRingsShort,
  CallRingsSetInput,
  DEFAULT_CALL_RINGS,
  phoneRingsOnlyComputer,
  phoneRingSummary,
  phoneSetupNextStart,
  phoneSetupStart,
  teamOfNumber,
  teamRingsLine,
  withCallRings,
  type TeamRings,
} from '../src';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { CommandDef, HumanActor, QueryDef, RequestMeta } from '../src/kernel/types';
import { callRingsSet, organizationCreate, phoneSetupStatus, registry } from '../src/server';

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

async function expectRule(fn: () => Promise<unknown>, rule: string): Promise<HfosError> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HfosError);
    expect((e as HfosError).rule).toBe(rule);
    return e as HfosError;
  }
  throw new Error(`expected ${rule}, but the call succeeded`);
}

afterAll(closeTestDbs);

const team = (over: Partial<TeamRings> & { userId: string; name: string }): TeamRings => ({
  computer: true,
  app: false,
  cell: false,
  picked: false,
  ...over,
});

describe('the pick', () => {
  it('rings a computer and not the cell until someone picks, and keeps each business apart', () => {
    expect(callRingsOf(null, 'ws-a')).toEqual(DEFAULT_CALL_RINGS);
    expect(DEFAULT_CALL_RINGS).toEqual({ computer: true, app: false, cell: false });
    const settings = { theme: 'dark', calls: { 'ws-a': { computer: false, cell: true } } };
    // A pick from before the app could ring (30 Nov 2026) leaves the app off.
    expect(callRingsOf(settings, 'ws-a')).toEqual({ computer: false, app: false, cell: true });
    expect(callRingsOf(settings, 'ws-b')).toEqual(DEFAULT_CALL_RINGS);
    // A pick with a missing or odd half fills it from the defaults.
    expect(callRingsOf({ calls: { 'ws-a': { cell: 'yes' } } }, 'ws-a')).toEqual(DEFAULT_CALL_RINGS);
    expect(withCallRings(settings, 'ws-b', { computer: true, app: true, cell: true })).toEqual({
      'ws-a': { computer: false, app: false, cell: true },
      'ws-b': { computer: true, app: true, cell: true },
    });
  });

  it('says it the same way on the web and the phone', () => {
    expect(callRingsShort({ computer: true, app: false, cell: true })).toBe('Computer and cell');
    expect(callRingsShort({ computer: true, app: true, cell: true })).toBe(
      'Computer, app and cell',
    );
    expect(callRingsShort({ computer: false, app: true, cell: false })).toBe('App');
    expect(callRingsShort({ computer: false, app: false, cell: true })).toBe('Cell');
    expect(callRingsShort({ computer: false, app: false, cell: false })).toBe('Nothing');
    const people = [
      team({ userId: 'u1', name: 'Dana Owner', cell: true, picked: true }),
      team({
        userId: 'u2',
        name: 'Blake Smith',
        computer: false,
        app: true,
        cell: true,
        picked: true,
      }),
      team({ userId: 'u3', name: 'Sam Lee' }),
    ];
    expect(teamRingsLine(people, 'u1')).toBe(
      'You: computer and cell. Blake: app and cell. Sam: computer.',
    );
    expect(teamOfNumber(people, [])).toHaveLength(3);
    expect(teamOfNumber(people, ['u2']).map((t) => t.name)).toEqual(['Blake Smith']);
  });

  it('shows the team on the number’s What rings, and a cell that rings is a phone that rings', () => {
    const people = [
      team({ userId: 'u1', name: 'Dana Owner', picked: true }),
      team({ userId: 'u2', name: 'Blake Smith', computer: false, cell: true, picked: true }),
    ];
    expect(
      phoneRingSummary(
        [{ label: 'Front desk', number: '(256) 555-0100', enabled: true }],
        'customer',
        { team: people, me: 'u1' },
      ),
    ).toEqual({
      value: 'Your team, each where they picked · 1 other phone',
      sub: 'You: computer. Blake: cell. Front desk is (256) 555-0100. It shows the customer’s number.',
    });
    expect(
      phoneRingSummary(
        [{ label: 'Front desk', number: '(256) 555-0100', enabled: false }],
        'business',
        { team: people, me: 'u1' },
      ),
    ).toEqual({
      value: 'Your team, each where they picked',
      sub: 'You: computer. Blake: cell. Your other phone is switched off.',
    });
    expect(phoneRingSummary([], 'customer', { team: people, me: null }).value).toBe(
      'Your team, each where they picked',
    );
    // Without the team, as before.
    expect(phoneRingSummary([], 'customer').value).toBe('Only HandsFreeOS on a computer');

    const number = {
      status: 'active',
      routing: { forwarding: [], voicemailEnabled: true, ringChosen: false },
    };
    const settings = { teammateAnswers: null };
    expect(phoneRingsOnlyComputer({ number, settings, teammate: null, team: [people[0]!] })).toBe(
      true,
    );
    expect(phoneRingsOnlyComputer({ number, settings, teammate: null, team: people })).toBe(false);

    // The next steps don't offer a cell to add when someone's own cell already rings.
    const ctx = {
      mode: 'next' as const,
      businessName: 'Bella’s Salon',
      teammate: null,
      textingSettled: true,
      businessE164: '+17196232211',
    };
    const now = phoneSetupStart(ctx);
    const me = { firstName: 'Dana', cell: '+12565550117' };
    expect(phoneSetupNextStart(now, ctx, me).phones).toHaveLength(1);
    expect(phoneSetupNextStart(now, { ...ctx, team: people }, me).phones).toHaveLength(0);
  });

  it('needs something to change', () => {
    const ws = randomUUID();
    expect(CallRingsSetInput.safeParse({ workspaceId: ws }).success).toBe(false);
    expect(CallRingsSetInput.safeParse({ workspaceId: ws, cell: false }).success).toBe(true);
  });
});

describe('call_rings.set', () => {
  let dana: TestUser;
  let blake: TestUser;
  let outsider: TestUser;
  let wsId: string;
  let otherWs: string;
  let numberId: string;

  beforeAll(async () => {
    [dana, blake, outsider] = await Promise.all([
      createTestUser('rings-dana', { fullName: 'Dana Owner' }),
      createTestUser('rings-blake', { fullName: 'Blake Member' }),
      createTestUser('rings-outsider'),
    ]);
    wsId = (await run(organizationCreate, { businessName: 'Rings Salon' }, dana)).workspaceId;
    otherWs = (await run(organizationCreate, { businessName: 'Rings Second Shop' }, dana))
      .workspaceId;
    await rows(
      admin(),
      sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${wsId}, ${blake.id}, 'member')`,
    );
    const [account] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.telephony_accounts (workspace_id, provider, account_sid, status)
          values (${wsId}, 'fake', ${`ACrings${randomUUID().slice(0, 8)}`}, 'active') returning id`,
    );
    const [number] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.phone_numbers (workspace_id, account_id, provider_sid, e164, number_type, status)
          values (${wsId}, ${account!.id}, ${`PNrings${randomUUID().slice(0, 8)}`},
                  ${`+1833${String(1000000 + Math.floor(Math.random() * 8999999))}`}, 'toll_free', 'active')
          returning id`,
    );
    numberId = number!.id;
  });

  it('refuses the cell until it’s confirmed, and says how to confirm it', async () => {
    const none = await expectRule(
      () => run(callRingsSet, { workspaceId: wsId, cell: true }, blake),
      'cell_not_confirmed',
    );
    expect(none.message).toContain('My cell phone');
    await rows(
      admin(),
      sql`insert into app.user_phones (user_id, e164) values (${blake.id}, '+12565550144')`,
    );
    const unconfirmed = await expectRule(
      () => run(callRingsSet, { workspaceId: wsId, cell: true }, blake),
      'cell_not_confirmed',
    );
    expect(unconfirmed.message).toContain('(256) 555-0144');
    await rows(
      admin(),
      sql`update app.user_phones set verified_at = now() where user_id = ${blake.id}`,
    );
    expect(await run(callRingsSet, { workspaceId: wsId, cell: true }, blake)).toEqual({
      rings: { computer: true, app: false, cell: true },
      changed: true,
    });
  });

  it('keeps what’s left out, saves only for that business, and records the change', async () => {
    expect(await run(callRingsSet, { workspaceId: wsId, computer: false }, blake)).toEqual({
      rings: { computer: false, app: false, cell: true },
      changed: true,
    });
    // The app needs nothing confirmed: it rings the phones Blake is signed in on.
    expect(await run(callRingsSet, { workspaceId: wsId, app: true }, blake)).toEqual({
      rings: { computer: false, app: true, cell: true },
      changed: true,
    });
    // The same again changes nothing.
    expect((await run(callRingsSet, { workspaceId: wsId, computer: false }, blake)).changed).toBe(
      false,
    );
    const [row] = await admin().select().from(users).where(eq(users.id, blake.id));
    expect(callRingsOf(row!.settings, wsId)).toEqual({ computer: false, app: true, cell: true });
    expect(callRingsOf(row!.settings, otherWs)).toEqual(DEFAULT_CALL_RINGS);
    const changed = await admin()
      .select()
      .from(events)
      .where(and(eq(events.actorId, blake.id), eq(events.eventType, 'call_rings.changed')));
    expect(changed.length).toBeGreaterThanOrEqual(3);
    expect(changed.some((e) => (e.payload as { app?: boolean }).app === true)).toBe(true);
  });

  it('turning the cell off needs no confirmed cell', async () => {
    expect(
      (await run(callRingsSet, { workspaceId: otherWs, computer: true, cell: false }, dana)).rings,
    ).toEqual({ computer: true, app: false, cell: false });
  });

  it('is for people in the business who use the inbox, and online only from a phone', async () => {
    await expect(
      run(callRingsSet, { workspaceId: wsId, computer: false }, outsider),
    ).rejects.toThrow();
    expect(registry.command('call_rings.set')!.offline).toBe('online');
  });

  it('shows the team on the number, each where they picked, and whether they picked', async () => {
    const status = await ask(phoneSetupStatus, { workspaceId: wsId }, dana);
    expect(status.team[0]).toMatchObject({ userId: dana.id, computer: true, cell: false });
    expect(status.team.find((t) => t.userId === blake.id)).toMatchObject({
      name: 'Blake Member',
      computer: false,
      app: true,
      cell: true,
      picked: true,
    });
    // A teammate sees their own pick first.
    const asBlake = await ask(phoneSetupStatus, { workspaceId: wsId }, blake);
    expect(asBlake.team[0]?.userId).toBe(blake.id);
    // A number with people of its own rings only them.
    const theNumber = status.numbers.find((n) => n.id === numberId)!;
    expect(teamOfNumber(status.team, theNumber.memberUserIds)).toHaveLength(status.team.length);
    expect(teamOfNumber(status.team, [blake.id]).map((t) => t.userId)).toEqual([blake.id]);
  });
});
