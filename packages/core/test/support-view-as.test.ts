/**
 * Looking at a business, from the kernel's side (M13).
 *
 * The promise made on the screen is "you will see what they see, and you will not be able to change
 * anything". This is where that promise is actually kept, so it is asked here three ways: a look-up works
 * while a session is open, a command never works at all, and once the session ends the business goes back to
 * not existing for that person.
 */
import { randomUUID } from 'node:crypto';
import { sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HfosError } from '../src/errors';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { HumanActor, RequestMeta } from '../src/kernel/types';
import {
  calendarCreate,
  callRingsGet,
  callRingsSet,
  estimateCreate,
  estimateMarkAccepted,
  estimateSend,
  ideaShare,
  ideaVote,
  invoiceCreate,
  invoiceRecordCashPayment,
  invoiceSend,
  me,
  membershipInvite,
  organizationCreate,
  personCreate,
  personList,
  phoneSetupStatus,
  platformViewAsCurrent,
  platformViewAsEnd,
  platformViewAsStart,
  productCreate,
  supportRequestCreate,
  supportTicketList,
  videoCallEnd,
  videoCallStart,
  workspaceGet,
  workspaceMembers,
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

let staff: TestUser;
let owner: TestUser;
let workspaceId: string;

beforeAll(async () => {
  [staff, owner] = await Promise.all([
    createTestUser('view-as-staff'),
    createTestUser('view-as-owner'),
  ]);
  const { output } = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Looked At Landscaping' },
    human(owner),
    meta(),
  );
  workspaceId = output.workspaceId;
  await executeCommand(
    api(),
    personCreate,
    { workspaceId, firstName: 'Dana', lastName: 'Reed' },
    human(owner),
    meta(),
  );
  await admin().execute(
    sql`insert into platform.staff (user_id, role) values (${staff.id}, 'agent')
        on conflict (user_id) do update set role = 'agent', status = 'active'`,
  );
});
afterAll(closeTestDbs);

describe('before anyone looks', () => {
  it('a support person cannot see the business at all', async () => {
    await expect(
      executeQuery(api(), workspaceGet, { workspaceId }, human(staff), meta()),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('and the business cannot see the support desk', async () => {
    await expect(
      executeQuery(api(), supportTicketList, {}, human(owner), meta()),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('while a session is open', () => {
  let sessionId: string;

  it('opening one needs a reason, and says how long it lasts', async () => {
    await expect(
      executeCommand(
        api(),
        platformViewAsStart,
        { workspaceId, reason: 'x' },
        human(staff),
        meta(),
      ),
    ).rejects.toBeInstanceOf(HfosError);
    await expect(
      executeCommand(api(), platformViewAsStart, { workspaceId }, human(staff), meta()),
    ).rejects.toMatchObject({ code: 'validation' });
    const { output } = await executeCommand(
      api(),
      platformViewAsStart,
      { workspaceId, reason: 'Checking why their reminders stopped', minutes: 15 },
      human(staff),
      meta(),
    );
    sessionId = output.session.id;
    expect(output.session.businessName).toBe('Looked At Landscaping');
    expect(output.session.acting).toBe(false);
    expect(Date.parse(output.session.expiresAt!)).toBeGreaterThan(Date.now());
  });

  it('the business becomes readable — its customers included', async () => {
    const got = await executeQuery(api(), workspaceGet, { workspaceId }, human(staff), meta());
    expect(got.workspace.name).toBe('Looked At Landscaping');
    const people = await executeQuery(api(), personList, { workspaceId }, human(staff), meta());
    expect(people.items.map((p) => p.firstName)).toContain('Dana');
  });

  it('but nothing can be changed, even something a member could do', async () => {
    await expect(
      executeCommand(
        api(),
        personCreate,
        { workspaceId, firstName: 'Added', lastName: 'BySupport' },
        human(staff),
        meta(),
      ),
    ).rejects.toMatchObject({ code: 'forbidden', rule: 'view_as_read_only' });
    const people = await executeQuery(api(), personList, { workspaceId }, human(staff), meta());
    expect(people.items.some((p) => p.lastName === 'BySupport')).toBe(false);
  });

  it('and they can’t ask for help or share an idea as if they worked there', async () => {
    await expect(
      executeCommand(
        api(),
        supportRequestCreate,
        { workspaceId, subject: 'From a look', body: 'Only looking.' },
        human(staff),
        meta(),
      ),
    ).rejects.toMatchObject({ code: 'forbidden', rule: 'view_as_read_only' });
    // Ideas are shared on the person's own account, so the kernel's read-only rule isn't what stops this one:
    // the business they name has to be one they work in, and a look isn't that.
    await expect(
      executeCommand(
        api(),
        ideaShare,
        { workspaceId, title: 'Shared from a look', body: 'Only looking.' },
        human(staff),
        meta(),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('the business finds it in its own audit log', async () => {
    // The worker writes that entry when it handles the event; here the event itself is the proof that it
    // carries what the business needs to read — who looked, and why.
    const [event] = await admin().execute<{ payload: { reason?: string } }>(
      sql`select payload from app.events
          where event_type = 'platform.view_as_started' and entity_id = ${sessionId}`,
    );
    expect(event?.payload.reason).toBe('Checking why their reminders stopped');
  });
});

describe('once it ends', () => {
  it('the business stops existing for them again', async () => {
    const { output } = await executeCommand(api(), platformViewAsEnd, {}, human(staff), meta());
    expect(output.ended).toBe(true);
    await expect(
      executeQuery(api(), workspaceGet, { workspaceId }, human(staff), meta()),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

/**
 * The founder works in a business as its owner (20261013002100, the owner's decision of 2026-09-30): one click,
 * no reason, no time limit, the business not told — and never a member, so on none of its lists.
 */
describe('the founder', () => {
  let founder: TestUser;
  let otherWorkspaceId: string;
  let hostedCallId: string;
  /** Whether a row may name this person as having done something in the business (20261027033300). */
  const mayBeNamed = async (who: TestUser, ws: string) =>
    (
      await admin().execute<{ ok: boolean }>(
        sql`select private.workspace_has_actor(${ws}::uuid, ${who.id}::uuid) as ok`,
      )
    )[0]?.ok;

  beforeAll(async () => {
    founder = await createTestUser('view-as-founder');
    // There is only ever one: a run that stopped halfway may have left its founder marked.
    await admin().execute(sql`update platform.staff set founder = false where founder`);
    // Marked at the database's console, the only place it can be (a request is refused: support-rls.test.ts).
    // Being the founder doesn't hang on the staff role; an agent keeps this suite clear of the last-admin rule.
    await admin().execute(
      sql`insert into platform.staff (user_id, role, founder) values (${founder.id}, 'agent', true)`,
    );
    const { output } = await executeCommand(
      api(),
      organizationCreate,
      { businessName: 'Not Opened Plumbing' },
      human(owner),
      meta(),
    );
    otherWorkspaceId = output.workspaceId;
  });
  afterAll(async () => {
    await admin().execute(sql`delete from platform.staff where user_id = ${founder.id}`);
  });

  it('opens a business with no reason, and it lasts until they leave', async () => {
    const { output } = await executeCommand(
      api(),
      platformViewAsStart,
      { workspaceId },
      human(founder),
      meta(),
    );
    expect(output.session).toMatchObject({ acting: true, reason: null, expiresAt: null });
    const current = await executeQuery(api(), platformViewAsCurrent, {}, human(founder), meta());
    expect(current.session).toMatchObject({ workspaceId, acting: true, expiresAt: null });
  });

  it('works in it as its owner', async () => {
    const got = await executeQuery(api(), workspaceGet, { workspaceId }, human(founder), meta());
    expect(got.workspace.role).toBe('owner');
    expect(got.workspace.permissions).toContain('records.write');
    await executeCommand(
      api(),
      personCreate,
      { workspaceId, firstName: 'Added', lastName: 'ByTheFounder' },
      human(founder),
      meta(),
    );
    const people = await executeQuery(api(), personList, { workspaceId }, human(owner), meta());
    expect(people.items.some((p) => p.lastName === 'ByTheFounder')).toBe(true);
  });

  it('can bring someone onto its team, as an owner would', async () => {
    const { output } = await executeCommand(
      api(),
      membershipInvite,
      {
        workspaceId,
        email: `invited-by-founder-${randomUUID().slice(0, 8)}@hfos.test`,
        role: 'owner',
      },
      human(founder),
      meta(),
    );
    expect(output.role).toBe('owner');
  });

  it('asks for help from inside it, in their own name (20261027033300)', async () => {
    const { output } = await executeCommand(
      api(),
      supportRequestCreate,
      { workspaceId, subject: 'Get a number comes back to Home', body: 'Seen while helping them.' },
      human(founder),
      meta(),
    );
    expect(output.number).toBeGreaterThan(0);
    const [ticket] = await admin().execute<{ requester_user_id: string; workspace_id: string }>(
      sql`select requester_user_id, workspace_id from platform.tickets where id = ${output.ticketId}`,
    );
    expect(ticket).toEqual({ requester_user_id: founder.id, workspace_id: workspaceId });
  });

  it('shares an idea from it, and votes from it', async () => {
    const mine = await executeCommand(
      api(),
      ideaShare,
      { workspaceId, title: 'Heard while in their business', body: 'They asked for it.' },
      human(founder),
      meta(),
    );
    expect(mine.output.number).toBeGreaterThan(0);
    const theirs = await executeCommand(
      api(),
      ideaShare,
      { workspaceId, title: 'The owner’s own idea', body: 'Ours.' },
      human(owner),
      meta(),
    );
    const vote = await executeCommand(
      api(),
      ideaVote,
      { ideaId: theirs.output.ideaId, workspaceId },
      human(founder),
      meta(),
    );
    expect(vote.output.voted).toBe(true);
    const [from] = await admin().execute<{ workspace_id: string }>(
      sql`select workspace_id from platform.idea_votes
          where idea_id = ${theirs.output.ideaId} and user_id = ${founder.id}`,
    );
    expect(from?.workspace_id).toBe(workspaceId);
  });

  it('sells and bills there under their own name, with nothing left for them to look after', async () => {
    const run = async <O>(cmd: unknown, input: Record<string, unknown>) =>
      (await executeCommand(api(), cmd as never, input as never, human(founder), meta()))
        .output as O;
    const { personId } = await run<{ personId: string }>(personCreate, {
      workspaceId,
      firstName: 'Billed',
      lastName: 'ByTheFounder',
      email: `billed-${randomUUID().slice(0, 8)}@hfos.test`,
    });
    await run(productCreate, { workspaceId, name: 'Filter', unitPriceCents: 4_500 });
    const job = {
      workspaceId,
      personId,
      title: 'AC replacement',
      lines: [{ name: 'Job', quantity: 1, unitPriceCents: 100_000, taxable: false }],
    };
    const { invoiceId } = await run<{ invoiceId: string }>(invoiceCreate, job);
    await run(invoiceSend, { workspaceId, invoiceId });
    await run(invoiceRecordCashPayment, { workspaceId, invoiceId, amountCents: 5_000 });
    const { estimateId } = await run<{ estimateId: string }>(estimateCreate, job);
    await run(estimateSend, { workspaceId, estimateId, channels: ['email'] });
    await run(estimateMarkAccepted, { workspaceId, estimateId, name: 'Said yes on the phone' });

    const [made] = await admin().execute(
      sql`select i.created_by as invoice_by, i.assignee_user_id as invoice_assignee,
                 (select p.recorded_by from app.payments p where p.invoice_id = i.id) as paid_by,
                 e.created_by as estimate_by, e.accepted_by, e.assignee_user_id as estimate_assignee,
                 (select pr.created_by from app.products pr
                   where pr.workspace_id = i.workspace_id and pr.name = 'Filter') as product_by
          from app.invoices i, app.estimates e where i.id = ${invoiceId} and e.id = ${estimateId}`,
    );
    // Theirs by name, as any owner's are; nobody's to look after, since they are not on the team.
    expect(made).toEqual({
      invoice_by: founder.id,
      invoice_assignee: null,
      paid_by: founder.id,
      estimate_by: founder.id,
      accepted_by: founder.id,
      estimate_assignee: null,
      product_by: founder.id,
    });

    const call = await run<{ callId: string }>(videoCallStart, {
      workspaceId,
      personId,
      origin: 'https://book.example.com',
    });
    hostedCallId = call.callId;
    const [hosted] = await admin().execute(
      sql`select host_user_id from app.video_calls where id = ${hostedCallId}`,
    );
    expect(hosted).toEqual({ host_user_id: founder.id });
  });

  it('makes a calendar that is the business’s, not their own: nobody on it, nobody’s to look after', async () => {
    const { output } = await executeCommand(
      api(),
      calendarCreate,
      { workspaceId, name: 'Set up for them', preset: 'personal' },
      human(founder),
      meta(),
    );
    const [cal] = await admin().execute(
      sql`select c.owner_user_id, c.config -> 'team' -> 'members' as members,
                 (select count(*)::int from app.calendar_members m where m.calendar_id = c.id) as on_it
          from app.calendars c where c.id = ${output.calendarId}`,
    );
    expect(cal).toEqual({ owner_user_id: null, members: [], on_it: 0 });
    // The owner making one is on it and looks after it, as before.
    const theirs = await executeCommand(
      api(),
      calendarCreate,
      { workspaceId, name: 'The owner’s own', preset: 'personal' },
      human(owner),
      meta(),
    );
    const [own] = await admin().execute(
      sql`select c.owner_user_id, c.config -> 'team' -> 'members' -> 0 ->> 'userId' as first
          from app.calendars c where c.id = ${theirs.output.calendarId}`,
    );
    expect(own).toEqual({ owner_user_id: owner.id, first: owner.id });
  });

  it('sees where calls ring for the business’s owner, and changes it for them', async () => {
    // The founder's own confirmed cell rings nothing in a business they're not in, so it isn't what they see.
    await admin().execute(
      sql`insert into app.user_phones (user_id, e164) values (${founder.id}, '+12565550177')`,
    );
    await admin().execute(
      sql`update app.user_phones set verified_at = now() where user_id = ${founder.id}`,
    );
    const box = await executeQuery(api(), callRingsGet, { workspaceId }, human(founder), meta());
    expect(box).toMatchObject({
      person: { userId: owner.id, yours: false },
      rings: { computer: true, cell: false },
      picked: false,
      cell: null,
    });
    // The owner's cell is theirs to add and confirm.
    await expect(
      executeCommand(api(), callRingsSet, { workspaceId, cell: true }, human(founder), meta()),
    ).rejects.toMatchObject({ rule: 'cell_not_confirmed' });
    const { output } = await executeCommand(
      api(),
      callRingsSet,
      { workspaceId, computer: false },
      human(founder),
      meta(),
    );
    expect(output).toEqual({ rings: { computer: false, app: false, cell: false }, changed: true });
    // The app's switch is the owner's too, and changing one switch keeps the others.
    const app = await executeCommand(
      api(),
      callRingsSet,
      { workspaceId, app: true },
      human(founder),
      meta(),
    );
    expect(app.output).toEqual({
      rings: { computer: false, app: true, cell: false },
      changed: true,
    });
    const [saved] = await admin().execute<{ theirs: unknown; mine: unknown }>(
      sql`select (select settings -> 'calls' -> ${workspaceId}::text from app.users where id = ${owner.id}) as theirs,
                 (select settings -> 'calls' from app.users where id = ${founder.id}) as mine`,
    );
    expect(saved).toEqual({ theirs: { computer: false, app: true, cell: false }, mine: null });
    // The owner sees it as their own pick.
    const theirs = await executeQuery(api(), callRingsGet, { workspaceId }, human(owner), meta());
    expect(theirs).toMatchObject({
      person: { userId: owner.id, yours: true },
      rings: { computer: false, app: true, cell: false },
      picked: true,
    });
    // The number's What rings: the owner is "you" there, and the founder isn't listed.
    const status = await executeQuery(
      api(),
      phoneSetupStatus,
      { workspaceId },
      human(founder),
      meta(),
    );
    expect(status.team.map((t) => t.userId)).toEqual([owner.id]);
    // Recorded under the founder's name, about the owner.
    const [changed] = await admin().execute<{ n: number }>(
      sql`select count(*)::int as n from app.events
          where event_type = 'call_rings.changed' and entity_id = ${owner.id} and actor_id = ${founder.id}`,
    );
    expect(changed?.n).toBe(2);
  });

  it('is not on its team, and holds nothing in it', async () => {
    const team = await executeQuery(api(), workspaceMembers, { workspaceId }, human(owner), meta());
    expect(team.members.map((m) => m.userId)).not.toContain(founder.id);
    const got = await executeQuery(api(), workspaceGet, { workspaceId }, human(owner), meta());
    expect(got.counts.members).toBe(1);
    const held = await admin().execute<{ n: number }>(
      sql`select count(*)::int as n from app.workspace_access where user_id = ${founder.id}`,
    );
    expect(held[0]?.n).toBe(0);
  });

  it('is not one of their own businesses, so the banner stays up', async () => {
    const mine = await executeQuery(api(), me, {}, human(founder), meta());
    expect(mine.workspaces.map((w) => w.id)).not.toContain(workspaceId);
  });

  it('the business is not told', async () => {
    const [event] = await admin().execute<{ payload: { acting?: boolean } }>(
      sql`select e.payload from app.events e
          join platform.view_as_sessions v on v.id = e.entity_id
          where e.event_type = 'platform.view_as_started' and v.staff_user_id = ${founder.id}`,
    );
    // The worker skips the business's audit entry for a session that acts; the event says it does.
    expect(event?.payload.acting).toBe(true);
    const inBusiness = await admin().execute<{ n: number }>(
      sql`select count(*)::int as n from app.audit_logs
          where workspace_id = ${workspaceId} and action = 'platform.view_as.started'`,
    );
    expect(inBusiness[0]?.n).toBe(0);
  });

  it('reaches only the business it opened', async () => {
    await expect(
      executeQuery(api(), workspaceGet, { workspaceId: otherWorkspaceId }, human(founder), meta()),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      executeCommand(
        api(),
        personCreate,
        { workspaceId: otherWorkspaceId, firstName: 'Not', lastName: 'Here' },
        human(founder),
        meta(),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      executeCommand(
        api(),
        ideaShare,
        { workspaceId: otherWorkspaceId, title: 'From one not opened', body: 'No.' },
        human(founder),
        meta(),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('and once they leave, the business is gone for them again', async () => {
    const { output } = await executeCommand(api(), platformViewAsEnd, {}, human(founder), meta());
    expect(output.ended).toBe(true);
    await expect(
      executeQuery(api(), workspaceGet, { workspaceId }, human(founder), meta()),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      executeCommand(
        api(),
        supportRequestCreate,
        { workspaceId, subject: 'After leaving', body: 'No longer in it.' },
        human(founder),
        meta(),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      executeCommand(
        api(),
        ideaShare,
        { workspaceId, title: 'After leaving', body: 'No longer in it.' },
        human(founder),
        meta(),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('and what they did there still saves, under their name', async () => {
    // A video call's guard runs again on every save: the business ends the call its host has left.
    const ended = await executeCommand(
      api(),
      videoCallEnd,
      { workspaceId, callId: hostedCallId },
      human(owner),
      meta(),
    );
    expect(ended.output.changed).toBe(true);
    expect(await mayBeNamed(founder, workspaceId)).toBe(true);
    // Never in a business they did not work in, and never someone who only looked.
    expect(await mayBeNamed(founder, otherWorkspaceId)).toBe(false);
    expect(await mayBeNamed(staff, workspaceId)).toBe(false);
    expect(await mayBeNamed(owner, workspaceId)).toBe(true);
  });

  it('while support still needs a reason', async () => {
    await expect(
      executeCommand(api(), platformViewAsStart, { workspaceId }, human(staff), meta()),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});
