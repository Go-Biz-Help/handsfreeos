/**
 * A person's own mailbox (M19, step 3), through the commands: mail to their address is theirs and wakes nothing,
 * never a customer's; they alone send from it and only in their own mail; they share a thread to hand it to the
 * team; and when they leave, their mail is nobody's until an owner decides.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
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
import {
  conversationGet,
  conversationLinkPerson,
  conversationOpen,
  conversationShare,
  emailAddressCreate,
  emailAddressReassign,
  emailAddressUpdate,
  emailComposeOptions,
  emailReceive,
  inboxList,
  inboxSummary,
  messageSend,
  organizationCreate,
  personCreate,
} from '../src/server';

const db = () => testDbs().api.db;
const admin$ = () => testDbs().admin.db;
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
const system = (): SystemActor => ({ type: 'system', workspaceId: wsId, organizationId: orgId });
const token = () =>
  uniq()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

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

let owner: TestUser;
let admin: TestUser;
let member: TestUser;
let chris: TestUser;
let wsId: string;
let orgId: string;
let domainId: string;
let domain: string;
let chrisAddress: string;
let team: { id: string; address: string };
let bob: string;
let bobId: string;

/** Mail as Postmark's webhook files it, from `from` to one of the business's addresses. */
const receive = (from: string, emailAddressId: string, over: Record<string, unknown> = {}) =>
  executeCommand(
    testDbs().worker.db,
    emailReceive,
    {
      workspaceId: wsId,
      provider: 'postmark',
      providerMessageId: `pm-${token()}`,
      messageIdHeader: `<${randomUUID()}@mail.example.com>`,
      from: { address: from },
      to: [{ address: 'someone@example.com' }],
      subject: 'Dinner Friday?',
      bodyText: 'Are we still on for Friday?',
      emailAddressId,
      ...over,
    },
    system(),
    meta(),
  ).then((r) => r.output);

const thread = async (id: string) =>
  (
    await rows<{
      private_to: string | null;
      person_id: string | null;
      email_address_id: string | null;
    }>(
      admin$(),
      sql`select private_to, person_id, email_address_id from app.conversations where id = ${id}`,
    )
  )[0]!;
/** What was said about it: the event, and what the history owners read keeps of it. */
const eventsOf = async (entityId: string) =>
  rows<{ event_type: string; payload: Record<string, unknown>; after: unknown }>(
    admin$(),
    sql`select e.event_type, e.payload, a.after
        from app.events e left join app.audit_logs a on a.event_id = e.id
        where e.entity_id = ${entityId} order by e.created_at`,
  );
const headerOf = async (messageId: string) =>
  (
    await rows<{ h: string }>(
      admin$(),
      sql`select message_id_header as h from app.messages where id = ${messageId}`,
    )
  )[0]!.h;

beforeAll(async () => {
  [owner, admin, member, chris] = await Promise.all([
    createTestUser('own-core-owner'),
    createTestUser('own-core-admin'),
    createTestUser('own-core-member'),
    createTestUser('own-core-chris'),
  ]);
  const created = await run(organizationCreate, { businessName: 'Own Mailbox HVAC' }, owner);
  wsId = created.workspaceId;
  orgId = created.organizationId;
  await rows(
    admin$(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role)
        values (${wsId}, ${admin.id}, 'admin'), (${wsId}, ${member.id}, 'member'), (${wsId}, ${chris.id}, 'member')`,
  );
  domain = `${token()}.example.com`;
  const [d] = await rows<{ id: string }>(
    admin$(),
    sql`insert into app.email_domains (workspace_id, domain, status, receiving, ownership_proved_at)
        values (${wsId}, ${domain}, 'verified', 'on', now()) returning id`,
  );
  domainId = d!.id;
  chrisAddress = (
    await run(
      emailAddressCreate,
      {
        workspaceId: wsId,
        emailDomainId: domainId,
        localPart: 'chris',
        displayName: 'Own Mailbox HVAC',
        ownerUserId: chris.id,
      },
      admin,
    )
  ).emailAddressId;
  team = (
    await rows<{ id: string; address: string }>(
      admin$(),
      sql`select id, address from app.email_addresses where workspace_id = ${wsId} and is_default`,
    )
  )[0]!;
  bob = `bob-${token()}@example.com`;
  bobId = (
    await run(
      personCreate,
      { workspaceId: wsId, firstName: 'Bob', lastName: 'Diaz', email: bob },
      owner,
    )
  ).personId;
});
afterAll(closeTestDbs);

describe('mail to someone’s own address', () => {
  it('is theirs, never a customer’s, and nothing hears what it says', async () => {
    const got = await receive(bob, chrisAddress);
    expect(got).toMatchObject({ outcome: 'filed', folder: 'inbox' });
    expect(await thread(got.conversationId!)).toEqual({
      private_to: chris.id,
      person_id: null,
      email_address_id: chrisAddress,
    });
    const events = await eventsOf(got.messageId!);
    expect(events.map((e) => e.event_type)).toEqual(['email.filed']);
    expect(events[0]!.payload).toMatchObject({ private: true });
    // The history owners read says it came, not who from or what about.
    expect(JSON.stringify(events[0]!.after)).not.toContain('Dinner');
    expect(JSON.stringify(events[0]!.after)).not.toContain(bob);
    const timeline = await rows(
      admin$(),
      sql`select 1 from app.activities where person_id = ${bobId} and kind = 'email'`,
    );
    expect(timeline).toHaveLength(0);
  });

  it('never crosses into a team thread by its headers, nor the team’s into theirs', async () => {
    const teamMail = await receive(bob, team.id, { subject: 'Quote for a tune-up' });
    expect((await thread(teamMail.conversationId!)).private_to).toBeNull();
    const privateMail = await receive(bob, chrisAddress, { subject: 'See you Friday' });

    const toChris = await receive(bob, chrisAddress, {
      inReplyTo: await headerOf(teamMail.messageId!),
    });
    expect(toChris.conversationId).toBe(privateMail.conversationId);
    const toTeam = await receive(bob, team.id, {
      inReplyTo: await headerOf(privateMail.messageId!),
    });
    expect(toTeam.conversationId).toBe(teamMail.conversationId);
  });

  it('shows in its person’s own mail and among the team’s for them, and in nobody else’s inbox', async () => {
    const got = await receive(`pal-${token()}@example.com`, chrisAddress);
    const ids = async (u: TestUser, mailbox: 'team' | 'mine') =>
      (await ask(inboxList, { workspaceId: wsId, mailbox, limit: 100 }, u)).items.map((i) => i.id);
    expect(await ids(chris, 'mine')).toContain(got.conversationId);
    expect(await ids(chris, 'team')).toContain(got.conversationId);
    for (const u of [owner, admin, member]) {
      expect(await ids(u, 'team')).not.toContain(got.conversationId);
      expect(await ids(u, 'mine')).not.toContain(got.conversationId);
    }
  });

  it('is its own row among the team’s, marked, in Mine and never in Unassigned or the AI teammate’s boxes', async () => {
    const pal = `pal-${token()}@example.com`;
    const own = await receive(pal, chrisAddress, { subject: 'Lunch?' });
    const teamMail = await receive(pal, team.id, { subject: 'A quote, please' });
    const list = async (u: TestUser, input: Record<string, unknown> = {}) =>
      (await ask(inboxList, { workspaceId: wsId, limit: 100, ...input }, u)).items;
    // Wherever the team's thread was filed, the two are never one row, nor lanes of each other.
    const everything = async (u: TestUser) => [
      ...(await list(u)),
      ...(await list(u, { box: 'other' })),
    ];
    const seen = await everything(chris);
    const mine = seen.find((i) => i.id === own.conversationId);
    expect(mine).toMatchObject({ private: true });
    expect(mine!.lanes.map((l) => l.id)).toEqual([own.conversationId]);
    const theirs = seen.find((i) => i.id === teamMail.conversationId);
    expect(theirs).toMatchObject({ private: false });
    expect(theirs!.lanes.map((l) => l.id)).not.toContain(own.conversationId);
    const ids = async (box: string) => (await list(chris, { box })).map((i) => i.id);
    expect(await ids('mine')).toContain(own.conversationId);
    for (const box of ['unassigned', 'needs_person', 'ai'])
      expect(await ids(box)).not.toContain(own.conversationId);
    for (const u of [owner, admin, member])
      expect((await everything(u)).map((i) => i.id)).not.toContain(own.conversationId);
  });
});

describe('sending from someone’s own address', () => {
  it('is its person’s alone, and stays in their own mail', async () => {
    const sent = await run(
      messageSend,
      {
        workspaceId: wsId,
        channel: 'email',
        toEmail: bob,
        emailAddressId: chrisAddress,
        subject: 'Friday',
        body: 'See you at 7.',
      },
      chris,
    );
    expect((await thread(sent.conversationId)).private_to).toBe(chris.id);
    expect((await eventsOf(sent.messageId)).map((e) => e.event_type)).toEqual([
      'email.private_queued',
    ]);
    const [m] = await rows<{ activity_id: string | null }>(
      admin$(),
      sql`select activity_id from app.messages where id = ${sent.messageId}`,
    );
    expect(m!.activity_id).toBeNull();

    await expectHfos(
      () =>
        run(
          messageSend,
          {
            workspaceId: wsId,
            channel: 'email',
            toEmail: bob,
            emailAddressId: chrisAddress,
            subject: 'Hi',
            body: 'Hi',
          },
          member,
        ),
      'rule_violation',
      'email_address_private',
    );
    // Picked in a team thread, it goes in their own thread with the customer, never the team's (the owner, 2 Dec
    // 2026: "still can't send this email as chris@…"). Nobody else can pick it there either.
    const teamThread = (await receive(bob, team.id)).conversationId!;
    const fromTeamThread = (u: TestUser) =>
      run(
        messageSend,
        {
          workspaceId: wsId,
          channel: 'email',
          conversationId: teamThread,
          emailAddressId: chrisAddress,
          body: 'From me',
        },
        u,
      );
    const moved = await fromTeamThread(chris);
    expect(moved.conversationId).toBe(sent.conversationId);
    expect((await eventsOf(moved.messageId)).map((e) => e.event_type)).toEqual([
      'email.private_queued',
    ]);
    const [inTeam] = await rows<{ n: number }>(
      admin$(),
      sql`select count(*)::int as n from app.messages
          where conversation_id = ${teamThread} and direction = 'outbound'`,
    );
    expect(inTeam!.n).toBe(0);
    await expectHfos(() => fromTeamThread(member), 'rule_violation', 'email_address_private');
    await expectHfos(
      () =>
        run(
          messageSend,
          {
            workspaceId: wsId,
            channel: 'email',
            conversationId: sent.conversationId,
            emailAddressId: team.id,
            body: 'From the team',
          },
          chris,
        ),
      'rule_violation',
      'email_address_private_thread',
    );
  });

  it('is never where HandsFreeOS writes to a customer: that goes to the team’s thread', async () => {
    const reminder = await executeCommand(
      testDbs().worker.db,
      messageSend,
      {
        workspaceId: wsId,
        channel: 'email',
        personId: bobId,
        subject: 'Your tune-up is tomorrow',
        body: 'See you at 9.',
      },
      system(),
      meta(),
    );
    expect((await thread(reminder.output.conversationId)).private_to).toBeNull();
  });

  it('is offered only to its person, and only where it can send', async () => {
    const offered = async (u: TestUser, input: Record<string, unknown>) =>
      (await ask(emailComposeOptions, { workspaceId: wsId, ...input }, u)).addresses.map(
        (a) => a.id,
      );
    expect(await offered(member, { personId: bobId })).not.toContain(chrisAddress);
    expect(await offered(chris, { personId: bobId })).toContain(chrisAddress);
    const mine = await receive(`pen-${token()}@example.com`, chrisAddress);
    expect(await offered(chris, { conversationId: mine.conversationId })).toEqual([chrisAddress]);
    // In a team thread too, marked as taking the email to their own (2026-12-02); it starts from the team's.
    const teamThread = (await receive(bob, team.id)).conversationId!;
    const there = await ask(
      emailComposeOptions,
      { workspaceId: wsId, conversationId: teamThread },
      chris,
    );
    expect(there.addresses.find((a) => a.id === chrisAddress)).toMatchObject({
      mine: true,
      moves: true,
    });
    expect(there.addresses.find((a) => a.id === team.id)).not.toHaveProperty('moves');
    expect(there.fromAddressId).toBe(team.id);
    expect(await offered(member, { conversationId: teamThread })).not.toContain(chrisAddress);
  });
  it('starts from New message as their own mail with the customer, not the team’s thread (2026-12-02)', async () => {
    const carl = `carl-${token()}@example.com`;
    const carlId = (
      await run(
        personCreate,
        { workspaceId: wsId, firstName: 'Carl', lastName: 'Reyes', email: carl },
        owner,
      )
    ).personId;
    const open = (u: TestUser, over: Record<string, unknown> = {}) =>
      run(conversationOpen, { workspaceId: wsId, personId: carlId, channel: 'email', ...over }, u);
    // Left out, it's the team's thread, as it always was.
    const teamThread = (await open(chris)).conversationId;
    expect((await thread(teamThread)).private_to).toBeNull();

    const mine = await open(chris, { emailAddressId: chrisAddress });
    expect(mine.created).toBe(true);
    expect(mine.conversationId).not.toBe(teamThread);
    expect(await thread(mine.conversationId)).toEqual({
      private_to: chris.id,
      person_id: null,
      email_address_id: chrisAddress,
    });
    const events = await eventsOf(mine.conversationId);
    expect(events.map((e) => e.event_type)).toEqual(['conversation.created']);
    expect(events[0]!.payload).toMatchObject({ private: true, personId: null });
    expect(JSON.stringify(events[0]!.after)).not.toContain(carl);
    // Again, the same one; its box offers only their address, and the email goes in it.
    expect(await open(chris, { emailAddressId: chrisAddress })).toEqual({
      conversationId: mine.conversationId,
      created: false,
    });
    expect(
      (
        await ask(
          emailComposeOptions,
          { workspaceId: wsId, conversationId: mine.conversationId },
          chris,
        )
      ).addresses.map((a) => a.id),
    ).toEqual([chrisAddress]);
    const sent = await run(
      messageSend,
      {
        workspaceId: wsId,
        channel: 'email',
        conversationId: mine.conversationId,
        emailAddressId: chrisAddress,
        subject: 'Hello',
        body: 'Hi Carl',
      },
      chris,
    );
    expect(sent.conversationId).toBe(mine.conversationId);

    // A team address picked is that address's thread with them: here the one with no address yet, taken over.
    const team$ = await open(chris, { emailAddressId: team.id });
    expect(team$).toEqual({ conversationId: teamThread, created: false });
    expect(await thread(teamThread)).toMatchObject({ private_to: null, email_address_id: team.id });

    // Nobody else starts from it, and a text has no address.
    await expectHfos(
      () => open(member, { emailAddressId: chrisAddress }),
      'rule_violation',
      'email_address_private',
    );
    await expectHfos(
      () => open(chris, { channel: 'sms', emailAddressId: team.id }),
      'rule_violation',
      'channel_mismatch',
    );
  });
});

describe('sharing with the team', () => {
  it('is how a person’s own thread reaches the team and a customer’s record', async () => {
    const got = await receive(bob, chrisAddress, { subject: 'About the invoice' });
    await expectHfos(
      () =>
        run(
          conversationLinkPerson,
          { workspaceId: wsId, conversationId: got.conversationId, personId: bobId },
          chris,
        ),
      'rule_violation',
      'conversation_private',
    );
    // Nobody else can even find it to share it.
    await expectHfos(
      () =>
        run(conversationShare, { workspaceId: wsId, conversationId: got.conversationId }, owner),
      'not_found',
    );
    expect(
      await run(
        conversationShare,
        { workspaceId: wsId, conversationId: got.conversationId },
        chris,
      ),
    ).toEqual({ conversationId: got.conversationId, personId: bobId });
    expect(await thread(got.conversationId!)).toMatchObject({
      private_to: null,
      person_id: bobId,
    });
    const events = (await eventsOf(got.conversationId!)).map((e) => e.event_type);
    expect(events).toEqual(expect.arrayContaining(['conversation.shared', 'conversation.linked']));
  });
});

describe('who an email nobody has linked is from (2026-10-29)', () => {
  // The owner: "quickly create a new contact from it or assign that email to an existing contact". Their own mail
  // offers it once it's shared with the team, which stays its own step (the owner's pick, 2026-10-29).
  const senderOf = async (conversationId: string, u: TestUser = chris) =>
    (await ask(conversationGet, { workspaceId: wsId, conversationId }, u)).sender;

  it('keeps the name the email came from, and offers it for a new contact once it’s the team’s', async () => {
    const address = `greg-${token()}@example.com`;
    const got = await receive(address, chrisAddress, {
      from: { address, name: '"Gregory Lyons"' },
      subject: 'Zoom meeting with Gregory Lyons',
    });
    const [m] = await rows<{ from_name: string | null }>(
      admin$(),
      sql`select from_name from app.messages where id = ${got.messageId}`,
    );
    expect(m!.from_name).toBe('"Gregory Lyons"');
    // Chris's own: nothing to add or link until it's shared.
    expect(await senderOf(got.conversationId!)).toBeNull();
    await run(conversationShare, { workspaceId: wsId, conversationId: got.conversationId }, chris);
    expect(await senderOf(got.conversationId!)).toEqual({ name: 'Gregory Lyons', customer: null });
  });

  it('says who already has the address, until the thread is linked to them', async () => {
    // Chris shares mail from somebody nobody has yet: the team's now, and still nobody's. (Mail to the team's own
    // address from a stranger is usually made a customer by lead intake as it comes in.)
    const ann = `ann-${token()}@example.com`;
    const got = await receive(ann, chrisAddress, { subject: 'One more thing' });
    await run(conversationShare, { workspaceId: wsId, conversationId: got.conversationId }, chris);
    expect(await thread(got.conversationId!)).toMatchObject({ private_to: null, person_id: null });
    expect(await senderOf(got.conversationId!, member)).toEqual({ name: null, customer: null });
    // Somebody adds her from elsewhere: the thread is still nobody's, and now says whose address it is.
    const p = await run(
      personCreate,
      { workspaceId: wsId, firstName: 'Ann', lastName: 'Ruiz', email: ann },
      owner,
    );
    expect(await senderOf(got.conversationId!, member)).toEqual({
      name: null,
      customer: { id: p.personId, fullName: 'Ann Ruiz' },
    });
    await run(
      conversationLinkPerson,
      { workspaceId: wsId, conversationId: got.conversationId, personId: p.personId },
      member,
    );
    expect(await senderOf(got.conversationId!, member)).toBeNull();
  });
});

describe('linking the team’s thread to a customer', () => {
  it('leaves the linker’s own thread with the same sender theirs, and off the customer', async () => {
    const pal = `pal-${token()}@example.com`;
    const own = await receive(pal, chrisAddress, { subject: 'Lunch?' });
    const teamMail = await receive(pal, team.id, { subject: 'A quote, please' });
    // Lead intake made a customer of the team's mail; Chris puts it on the right one.
    const p = await run(
      personCreate,
      {
        workspaceId: wsId,
        firstName: 'Pal',
        lastName: 'Jones',
        email: `pj-${token()}@example.com`,
      },
      owner,
    );
    // Chris can see both threads; linking the team's must not reach into his own.
    await run(
      conversationLinkPerson,
      { workspaceId: wsId, conversationId: teamMail.conversationId, personId: p.personId },
      chris,
    );
    expect(await thread(teamMail.conversationId!)).toMatchObject({
      private_to: null,
      person_id: p.personId,
    });
    expect(await thread(own.conversationId!)).toMatchObject({
      private_to: chris.id,
      person_id: null,
    });
  });
});

describe('the inbox badge', () => {
  it('counts someone’s own unread mail for them alone, and shows My mail only to who has any', async () => {
    const before = await ask(inboxSummary, { workspaceId: wsId }, chris);
    const theirs = await ask(inboxSummary, { workspaceId: wsId }, member);
    expect(before.mail.own).toBe(true);
    await receive(`buddy-${token()}@example.com`, chrisAddress);
    const after = await ask(inboxSummary, { workspaceId: wsId }, chris);
    expect(after.mail.mine).toBe(before.mail.mine + 1);
    // It's in their list beside the team's, so it counts in their Mine and All, and never in Unassigned.
    expect(after.unread).toEqual({
      mine: before.unread.mine + 1,
      unassigned: before.unread.unassigned,
      all: before.unread.all + 1,
    });
    expect(after.open.all).toBe(before.open.all + 1);
    // Nobody else's badge moves.
    const still = await ask(inboxSummary, { workspaceId: wsId }, member);
    expect(still.unread).toEqual(theirs.unread);
    expect(still.mail).toMatchObject({ mine: 0, own: false });
  });
});

describe('someone’s own address', () => {
  it('is given by an admin on the business’s own domain, and taken from no one', async () => {
    const given = await run(
      emailAddressCreate,
      {
        workspaceId: wsId,
        emailDomainId: domainId,
        localPart: `m${token()}`,
        displayName: 'Own Mailbox HVAC',
        ownerUserId: member.id,
      },
      admin,
    );
    await expectHfos(
      () =>
        run(
          emailAddressUpdate,
          { workspaceId: wsId, emailAddressId: given.emailAddressId, ownerUserId: admin.id },
          admin,
        ),
      'rule_violation',
      'email_address_owner_is_theirs',
    );
    await expectHfos(
      () =>
        run(
          emailAddressUpdate,
          { workspaceId: wsId, emailAddressId: given.emailAddressId, isDefault: true },
          admin,
        ),
      'rule_violation',
      'email_address_owner_default',
    );
    await expectHfos(
      () =>
        run(
          emailAddressCreate,
          {
            workspaceId: wsId,
            localPart: `s${token()}`,
            displayName: 'Own Mailbox HVAC',
            ownerUserId: member.id,
          },
          admin,
        ),
      'rule_violation',
      'email_address_owner_domain',
    );
  });
});

describe('when someone leaves', () => {
  it('their new mail goes to the team, their old mail to nobody, until an owner decides', async () => {
    const before = await receive(`old-${token()}@example.com`, chrisAddress);
    await rows(
      admin$(),
      sql`delete from app.workspace_memberships where workspace_id = ${wsId} and user_id = ${chris.id}`,
    );
    const after = await receive(`new-${token()}@example.com`, chrisAddress);
    expect(await thread(after.conversationId!)).toMatchObject({
      private_to: null,
      email_address_id: team.id,
    });
    const reassign = (u: TestUser, to: 'team' | 'person' | 'remove', userId?: string) =>
      run(
        emailAddressReassign,
        { workspaceId: wsId, emailAddressId: chrisAddress, to, ...(userId ? { userId } : {}) },
        u,
      );
    await expectHfos(
      () => reassign(admin, 'team'),
      'rule_violation',
      'email_address_reassign_owner',
    );
    const shared = await reassign(owner, 'team');
    expect(shared.to).toBe('team');
    expect(shared.threads).toBeGreaterThan(0);
    expect((await thread(before.conversationId!)).private_to).toBeNull();
    await expectHfos(() => reassign(owner, 'remove'), 'rule_violation', 'email_address_not_owned');
  });
});

describe('the address an answer goes from', () => {
  it('is the business’s own-domain default once there is one, not the free starter address (2026-12-02)', async () => {
    const dee = `dee-${token()}@example.com`;
    const conv = (await receive(dee, team.id, { subject: 'Gutters' })).conversationId!;
    const usual = async () =>
      (await ask(emailComposeOptions, { workspaceId: wsId, conversationId: conv }, owner))
        .fromAddressId;
    expect(await usual()).toBe(team.id);
    const office = (
      await run(
        emailAddressCreate,
        {
          workspaceId: wsId,
          emailDomainId: domainId,
          localPart: `o${token()}`,
          displayName: 'Own Mailbox HVAC',
        },
        owner,
      )
    ).emailAddressId;
    await run(
      emailAddressUpdate,
      { workspaceId: wsId, emailAddressId: office, isDefault: true },
      owner,
    );
    expect(await usual()).toBe(office);
    const send = (over: Record<string, unknown>) =>
      run(
        messageSend,
        { workspaceId: wsId, channel: 'email', conversationId: conv, ...over },
        owner,
      );
    const fromOf = async (messageId: string) =>
      (
        await rows<{ id: string | null }>(
          admin$(),
          sql`select email_address_id as id from app.messages where id = ${messageId}`,
        )
      )[0]!.id;
    const sent = await send({ body: 'We can come Monday.' });
    expect(sent.conversationId).toBe(conv);
    expect(await fromOf(sent.messageId)).toBe(office);
    // Their answer to it comes back to the same conversation.
    const back = await receive(dee, office, {
      subject: 'Re: Gutters',
      inReplyTo: await headerOf(sent.messageId),
    });
    expect(back.conversationId).toBe(conv);
    // Picked, the starter address still sends.
    expect(
      await fromOf((await send({ body: 'Or Tuesday.', emailAddressId: team.id })).messageId),
    ).toBe(team.id);
  });
});
