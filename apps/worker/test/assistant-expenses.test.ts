/**
 * add_expense (the owner, 25 Nov 2026: "I snap a receipt, it gets filed, and each month I see money in and money
 * out"): a photo of a receipt becomes a card with what the Assistant read off it; Confirm files the expense as the
 * person, with the photo kept as its receipt, and the staged copy goes. Only whoever manages money is offered it.
 * put_expense_receipt puts a receipt they sent on one already filed without one, as Add the receipt does (never in
 * place of one, which a new receipt erases for good), and open_file opens a receipt. Every business and purchase here is made up.
 */
import { randomUUID } from 'node:crypto';
import { AssistantCard, assistantToolByName, expenseList } from '@hfos/core/server';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { rows, sql } from '@hfos/db/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STAGING_BUCKET, stagedPath } from '../src/housekeeping/assistant-staging';
import type { ToolContext } from '../src/assistant/runtime';
import { createToolExecutor } from '../src/assistant/tools-write';
import { admin, makeWorld, query, type World } from './booking-world';
import { consentToAssistant } from './assistant-consent';

let w: World;
let member: TestUser;

// A 1×1 JPEG: a receipt as the model would have seen it.
const RECEIPT =
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

beforeAll(async () => {
  w = await makeWorld('expenses');
  member = await createTestUser('expenses-member');
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role)
        values (${w.workspaceId}, ${member.id}, 'member')`,
  );
  await consentToAssistant(w.owner, member);
}, 120_000);

afterAll(async () => {
  await w?.app.close();
  await closeTestDbs();
});

type Confirm = Extract<AssistantCard, { type: 'confirm' }>;

const ctx = (who: TestUser = w.owner, pictures = 1): ToolContext => ({
  actor: { type: 'human', userId: who.id, email: who.email, claims: who.claims },
  workspaceId: w.workspaceId,
  organizationId: w.organizationId,
  correlationId: randomUUID(),
  timezone: 'America/Chicago',
  pictures: Array.from({ length: pictures }, () => ({
    mediaType: 'image/jpeg' as const,
    data: RECEIPT,
  })),
});
const tools = () =>
  createToolExecutor(testDbs().worker.db, null, null, '', undefined, { services: w.s });
const tool = (name = 'add_expense') => assistantToolByName.get(name)!;
const argsOf = (args: Record<string, unknown>, name = 'add_expense') =>
  tool(name).input.parse(args) as Record<string, unknown>;

const SHELL = {
  spentOn: '2026-11-24',
  amountCents: 4_250,
  taxCents: 312,
  vendor: 'Shell',
  category: 'fuel',
  paidWith: 'card',
  note: 'Gas for the work truck',
  receiptPicture: 1,
};

describe('add_expense', () => {
  it('reads a receipt onto a card, and files it with the photo on Confirm', async () => {
    const args = argsOf(SHELL);
    const callId = randomUUID();
    const prepared = await tools().prepare(tool(), args, ctx(), callId);
    const card = prepared.card as Confirm;
    expect(AssistantCard.safeParse(card).success).toBe(true);
    expect(card.title).toBe('File $42.50 at Shell?');
    expect(card.fields).toEqual([
      { label: 'Paid to', value: 'Shell' },
      { label: 'Amount', value: '$42.50, $3.12 of it tax' },
      { label: 'Day', value: 'Tue, Nov 24, 2026' },
      { label: 'Category', value: 'Gas and fuel' },
      { label: 'Paid with', value: 'Card' },
      { label: 'Note', value: 'Gas for the work truck' },
      { label: 'Receipt', value: 'The picture they sent' },
    ]);
    // Nothing is filed yet; the photo waits for Confirm.
    const staged = stagedPath(w.workspaceId, callId, 'jpg');
    expect(await w.s.store.exists(STAGING_BUCKET, staged)).toBe(true);
    const before = await query(w, expenseList, { workspaceId: w.workspaceId });
    expect(before.count).toBe(0);

    const done = await tools().commit(tool(), args, ctx(), { toolCallId: callId });
    expect(done.outcome).toBe('Filed $42.50 at Shell under Gas and fuel, with the receipt.');
    expect(done.href).toBe(`/app/w/${w.workspaceId}/money/expenses`);
    const after = await query(w, expenseList, { workspaceId: w.workspaceId });
    expect(after.expenses).toHaveLength(1);
    const filed = after.expenses[0]!;
    expect(filed).toMatchObject({
      spentOn: '2026-11-24',
      amountCents: 4_250,
      taxCents: 312,
      vendor: 'Shell',
      category: 'fuel',
      paidWith: 'card',
      note: 'Gas for the work truck',
      source: 'assistant',
    });
    expect(filed.receipt).toMatchObject({
      name: 'Receipt Shell 2026-11-24.jpg',
      mimeType: 'image/jpeg',
    });
    expect(await w.s.store.exists(filed.receipt!.bucket, filed.receipt!.objectPath)).toBe(true);
    expect(await w.s.store.exists(STAGING_BUCKET, staged)).toBe(false);
  });

  it('files one with no receipt from what they said', async () => {
    const args = argsOf({
      ...SHELL,
      vendor: 'Joe’s Diner',
      category: 'meals',
      receiptPicture: undefined,
    });
    const callId = randomUUID();
    const card = (await tools().prepare(tool(), args, ctx(w.owner, 0), callId)).card as Confirm;
    expect(card.fields).toContainEqual({ label: 'Receipt', value: 'None' });
    const done = await tools().commit(tool(), args, ctx(w.owner, 0), { toolCallId: callId });
    expect(done.outcome).toBe('Filed $42.50 at Joe’s Diner under Meals.');
  });

  it('says so when the picture it names didn’t come', async () => {
    await expect(
      tools().prepare(tool(), argsOf({ ...SHELL, receiptPicture: 2 }), ctx(), randomUUID()),
    ).rejects.toThrow('Only one picture came with this question.');
  });

  it('isn’t offered to someone who doesn’t manage money, and refuses them anyway', async () => {
    await expect(
      tools().prepare(tool(), argsOf(SHELL), ctx(member), randomUUID()),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('put_expense_receipt and open_file', () => {
  /** An expense filed with no receipt, as the person. */
  const fileOne = async (vendor: string): Promise<string> => {
    const args = argsOf({ ...SHELL, vendor, receiptPicture: undefined });
    const done = await tools().commit(tool(), args, ctx(w.owner, 0), { toolCallId: randomUUID() });
    return (done.answer as { expenseId: string }).expenseId;
  };
  const receiptOf = async (expenseId: string) =>
    (await query(w, expenseList, { workspaceId: w.workspaceId })).expenses.find(
      (e) => e.id === expenseId,
    )!.receipt;
  const put = tool.bind(null, 'put_expense_receipt');

  it('puts the receipt they sent on an expense on Confirm, and never one in place of another', async () => {
    const expenseId = await fileOne('Home Depot');
    const args = argsOf({ expenseId, receiptPicture: 1 }, 'put_expense_receipt');
    const first = randomUUID();
    const card = (await tools().prepare(put(), args, ctx(), first)).card as Confirm;
    expect(AssistantCard.safeParse(card).success).toBe(true);
    expect(card.title).toBe('Put this receipt on $42.50 at Home Depot?');
    expect(card.fields).toEqual([
      { label: 'Expense', value: '$42.50 at Home Depot, Tue, Nov 24, 2026' },
      { label: 'Receipt', value: 'The picture they sent' },
    ]);
    // Nothing changes until Confirm.
    expect(await receiptOf(expenseId)).toBeNull();
    const done = await tools().commit(put(), args, ctx(), { toolCallId: first });
    expect(done.outcome).toBe('Put the receipt on $42.50 at Home Depot.');
    const now = await receiptOf(expenseId);
    expect(now).toMatchObject({
      name: 'Receipt Home Depot 2026-11-24.jpg',
      mimeType: 'image/jpeg',
    });
    expect(await w.s.store.exists(STAGING_BUCKET, stagedPath(w.workspaceId, first, 'jpg'))).toBe(
      false,
    );

    // Another in its place would erase this one for good: refused before a card, and it stays.
    await expect(tools().prepare(put(), args, ctx(), randomUUID())).rejects.toMatchObject({
      rule: 'expense_receipt_kept',
      message: expect.stringContaining('already has a receipt, Receipt Home Depot 2026-11-24.jpg.'),
    });
    expect((await receiptOf(expenseId))!.fileId).toBe(now!.fileId);

    // And open_file opens it, as See the receipt does.
    const opened = (
      await tools().run(tool('open_file'), argsOf({ fileId: now!.fileId }, 'open_file'), ctx())
    ).result as Record<string, unknown>;
    expect(opened).toMatchObject({ file: 'Receipt Home Depot 2026-11-24.jpg', type: 'image/jpeg' });
    expect((await fetch(String(opened['link']))).status).toBe(200);
  });

  it('asks which receipt when none is named, keeps an expense from someone who doesn’t manage money, and checks again on Confirm', async () => {
    const expenseId = await fileOne('Lowe’s');
    await expect(
      tools().prepare(put(), argsOf({ expenseId }, 'put_expense_receipt'), ctx(), randomUUID()),
    ).rejects.toThrow('Say which picture or PDF they sent is the receipt.');
    await expect(
      tools().prepare(
        put(),
        argsOf({ expenseId, receiptPicture: 1 }, 'put_expense_receipt'),
        ctx(member),
        randomUUID(),
      ),
    ).rejects.toMatchObject({ code: 'not_found' });
    // Two cards while it had none: the second Confirm finds the first one's receipt and leaves it.
    const args = argsOf({ expenseId, receiptPicture: 1 }, 'put_expense_receipt');
    const [callId, later] = [randomUUID(), randomUUID()];
    await tools().prepare(put(), args, ctx(), callId);
    await tools().prepare(put(), args, ctx(), later);
    await tools().commit(put(), args, ctx(), { toolCallId: callId });
    const receipt = await receiptOf(expenseId);
    await expect(tools().commit(put(), args, ctx(), { toolCallId: later })).rejects.toMatchObject({
      rule: 'expense_receipt_kept',
    });
    expect((await receiptOf(expenseId))!.fileId).toBe(receipt!.fileId);
    expect(await w.s.store.exists(STAGING_BUCKET, stagedPath(w.workspaceId, later, 'jpg'))).toBe(
      false,
    );
    await expect(
      tools().run(tool('open_file'), argsOf({ fileId: receipt!.fileId }, 'open_file'), ctx(member)),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});
