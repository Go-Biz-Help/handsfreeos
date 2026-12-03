/**
 * The Inbox's own folders, on the local database (a customer, 1 Dec 2026: "As long as I can create folders and filter
 * what's in the inbox by email address that's basically all I need"; the owner, 2 Dec: "Like Gmail").
 * - The team's: anyone with the Inbox makes them, renames them and takes them away, and everyone sees them. Two can't
 *   share a name, whatever its case.
 * - Moving a conversation into one takes it out of the Inbox; the folder lists it, whatever its status. A new message
 *   from the customer brings it back to the Inbox, still in its folder. Moving it back to the Inbox takes it out of the
 *   folder too.
 * - Taking a folder away puts its conversations back in the Inbox.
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
  conversationClose,
  conversationFile,
  emailReceive,
  inboxList,
  inboxSummary,
  mailFolderCreate,
  mailFolderDelete,
  mailFolderRename,
  organizationCreate,
  personCreate,
} from '../src/server';

const db = () => testDbs().api.db;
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
) => executeCommand(db(), cmd, input, human(u), meta()).then((r) => r.output);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(db(), q, input, human(u), meta());
const system = (): SystemActor => ({ type: 'system', workspaceId: wsId, organizationId: orgId });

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
let member: TestUser;
let wsId: string;
let orgId: string;
let shared: { id: string; address: string };

/** An email from a customer of the business's, in the Inbox. */
async function mailFrom(first: string) {
  const address = `${first.toLowerCase()}-${uniq().toLowerCase()}@example.com`;
  await run(
    personCreate,
    { workspaceId: wsId, firstName: first, lastName: 'Lee', email: address },
    owner,
  );
  const write = () =>
    executeCommand(
      testDbs().worker.db,
      emailReceive,
      {
        workspaceId: wsId,
        provider: 'postmark',
        providerMessageId: `pm-${uniq()}`,
        messageIdHeader: `<${randomUUID()}@mail.example.com>`,
        to: [{ address: shared.address }],
        emailAddressId: shared.id,
        from: { address },
        subject: 'The kitchen',
        bodyText: 'Any news on the kitchen?',
      },
      system(),
      meta(),
    ).then((r) => r.output);
  const got = await write();
  return { conversationId: got.conversationId!, writeAgain: write };
}

const inboxIds = async (u: TestUser = owner) =>
  (await ask(inboxList, { workspaceId: wsId, box: 'all' }, u)).items.map((c) => c.id);
const folderIds = async (folderId: string, u: TestUser = owner) =>
  (await ask(inboxList, { workspaceId: wsId, folderId }, u)).items.map((c) => c.id);
const folderCounts = async (u: TestUser = owner) =>
  (await ask(inboxSummary, { workspaceId: wsId }, u)).folders;

beforeAll(async () => {
  [owner, member] = await Promise.all([
    createTestUser('inbox-folders-owner'),
    createTestUser('inbox-folders-member'),
  ]);
  const created = await run(
    organizationCreate,
    { businessName: `Folders Remodel ${uniq()}` },
    owner,
  );
  wsId = created.workspaceId;
  orgId = created.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${wsId}, ${member.id}, 'member')`,
  );
  shared = (
    await rows<{ id: string; address: string }>(
      admin(),
      sql`select id, address from app.email_addresses where workspace_id = ${wsId} and is_default`,
    )
  )[0]!;
});
afterAll(closeTestDbs);

describe('the team’s folders', () => {
  it('anyone with the Inbox makes and renames them, everyone sees them, and two can’t share a name', async () => {
    const made = await run(mailFolderCreate, { workspaceId: wsId, name: '  Vendors ' }, member);
    expect(made.name).toBe('Vendors');
    expect((await folderCounts(owner)).map((f) => f.name)).toContain('Vendors');
    await expectHfos(
      () => run(mailFolderCreate, { workspaceId: wsId, name: 'vendors' }, owner),
      'rule_violation',
      'mail_folder_name_taken',
    );
    await expectHfos(
      () => run(mailFolderCreate, { workspaceId: wsId, name: '   ' }, owner),
      'validation',
    );
    expect(
      await run(
        mailFolderRename,
        { workspaceId: wsId, folderId: made.folderId, name: 'Suppliers' },
        owner,
      ),
    ).toEqual({ folderId: made.folderId, name: 'Suppliers', changed: true });
    expect(
      await run(
        mailFolderRename,
        { workspaceId: wsId, folderId: made.folderId, name: 'Suppliers' },
        owner,
      ),
    ).toMatchObject({ changed: false });
  });
});

describe('moving a conversation into a folder', () => {
  it('takes it out of the Inbox, and the folder lists it whatever its status', async () => {
    const { conversationId } = await mailFrom('Ana');
    const { folderId } = await run(mailFolderCreate, { workspaceId: wsId, name: 'Clients' }, owner);
    expect(await inboxIds()).toContain(conversationId);
    expect(
      await run(conversationFile, { workspaceId: wsId, conversationId, folderId }, member),
    ).toEqual({ conversationId, folderId, changed: true });
    expect(await inboxIds()).not.toContain(conversationId);
    expect(await folderIds(folderId)).toEqual([conversationId]);
    expect(await folderIds(folderId, member)).toEqual([conversationId]);
    const row = (await ask(inboxList, { workspaceId: wsId, folderId }, owner)).items[0]!;
    expect(row).toMatchObject({ mailFolder: { id: folderId, name: 'Clients' }, filed: true });
    expect((await folderCounts()).find((f) => f.id === folderId)).toMatchObject({
      count: 1,
      unread: 1,
    });
    // Closed, it's still in its folder.
    await run(conversationClose, { workspaceId: wsId, conversationId }, owner);
    expect(await folderIds(folderId)).toEqual([conversationId]);
    // Moving it there again changes nothing.
    expect(
      await run(conversationFile, { workspaceId: wsId, conversationId, folderId }, owner),
    ).toMatchObject({ changed: false });
  });

  it('comes back to the Inbox when the customer writes again, still in its folder', async () => {
    const { conversationId, writeAgain } = await mailFrom('Ben');
    const { folderId } = await run(
      mailFolderCreate,
      { workspaceId: wsId, name: 'Invoices' },
      owner,
    );
    await run(conversationFile, { workspaceId: wsId, conversationId, folderId }, owner);
    expect(await inboxIds()).not.toContain(conversationId);
    await writeAgain();
    expect(await inboxIds()).toContain(conversationId);
    const row = (await ask(inboxList, { workspaceId: wsId, box: 'all' }, owner)).items.find(
      (c) => c.id === conversationId,
    )!;
    expect(row).toMatchObject({ mailFolder: { id: folderId, name: 'Invoices' }, filed: false });
    expect(await folderIds(folderId)).toEqual([conversationId]);
  });

  it('back to the Inbox takes it out of the folder too', async () => {
    const { conversationId } = await mailFrom('Cal');
    const { folderId } = await run(mailFolderCreate, { workspaceId: wsId, name: 'Quotes' }, owner);
    await run(conversationFile, { workspaceId: wsId, conversationId, folderId }, owner);
    expect(
      await run(conversationFile, { workspaceId: wsId, conversationId, folderId: null }, owner),
    ).toEqual({ conversationId, folderId: null, changed: true });
    expect(await inboxIds()).toContain(conversationId);
    expect(await folderIds(folderId)).toEqual([]);
  });

  it('refuses a folder that was taken away, saying so', async () => {
    const { conversationId } = await mailFrom('Dee');
    const { folderId } = await run(
      mailFolderCreate,
      { workspaceId: wsId, name: 'Old jobs' },
      owner,
    );
    await run(mailFolderDelete, { workspaceId: wsId, folderId }, owner);
    await expectHfos(
      () => run(conversationFile, { workspaceId: wsId, conversationId, folderId }, owner),
      'not_found',
    );
  });
});

describe('taking a folder away', () => {
  it('puts its conversations back in the Inbox, and nothing else changes', async () => {
    const { conversationId } = await mailFrom('Eve');
    const { folderId } = await run(mailFolderCreate, { workspaceId: wsId, name: 'Someday' }, owner);
    await run(conversationFile, { workspaceId: wsId, conversationId, folderId }, owner);
    expect(await run(mailFolderDelete, { workspaceId: wsId, folderId }, member)).toEqual({
      folderId,
      deleted: true,
      backInInbox: 1,
    });
    expect(await inboxIds()).toContain(conversationId);
    expect((await folderCounts()).map((f) => f.id)).not.toContain(folderId);
    const [c] = await rows<{ mail_folder_id: string | null; filed_at: Date | null }>(
      admin(),
      sql`select mail_folder_id, filed_at from app.conversations where id = ${conversationId}`,
    );
    expect(c).toEqual({ mail_folder_id: null, filed_at: null });
    // Taking it away again is nothing.
    expect(await run(mailFolderDelete, { workspaceId: wsId, folderId }, owner)).toMatchObject({
      deleted: false,
    });
  });
});
