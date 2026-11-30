import { randomUUID } from 'node:crypto';
import {
  assistantToolByName,
  BIN_WORDS,
  createTokenVerifier,
  executeCommand,
  organizationCreate,
  type AssistantCard,
  type AssistantEvent,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import {
  closeTestDbs,
  createTestUser,
  signInTestUser,
  testDbs,
  testEnv,
  type TestUser,
} from '@hfos/db/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { consentToAssistant } from './assistant-consent';
import { testServices } from './helpers';
import { modelMessages } from '../src/assistant/runtime';
import type { ToolContext } from '../src/assistant/runtime';
import { scriptedAssistant } from '../src/assistant/scripted';
import { allScreenReadTools, rowsThatFit } from '../src/assistant/tools-screen-reads';
import { createToolExecutor } from '../src/assistant/tools-write';
import { buildHttpServer } from '../src/http/server';

/**
 * “Delete all of the marketing automation plan invoices” (the owner, 30 Nov 2026). The business had 59 paid plan
 * invoices and one paid one-time invoice with the same name. read_invoice_list was asked for 100 at once, came back cut
 * in the middle of a row with no way on, the model guessed a page number, was told to refresh, and the next answer said
 * it couldn't pull up the list. Now a long page keeps whole rows and the cursor to the rest, a guessed cursor is told
 * how to carry on, an earlier failure isn't read as the tool being down, and the many invoices one look-up finds go on
 * one card by what they match.
 */

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const actor = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});

let owner: TestUser;
let workspaceId: string;
let organizationId: string;
/** The 59 plan invoices, newest first, and the one-time invoice to keep. */
const plan: string[] = [];
let oneTime: string;
let other: string;

const ctx = (): ToolContext => ({
  actor: actor(owner),
  workspaceId,
  organizationId,
  correlationId: randomUUID(),
  timezone: 'America/Chicago',
});

type ConfirmCard = Extract<AssistantCard, { type: 'confirm' }>;
const prepare = async (args: Record<string, unknown>) => {
  const tool = assistantToolByName.get('move_to_bin')!;
  const parsed = tool.input.parse(args) as Record<string, unknown>;
  const out = await createToolExecutor(api()).prepare(tool, parsed, ctx(), randomUUID());
  return {
    card: out.card as ConfirmCard,
    result: out.result as Record<string, unknown>,
    parsed,
  };
};
const confirm = (parsed: Record<string, unknown>) =>
  createToolExecutor(api()).commit(assistantToolByName.get('move_to_bin')!, parsed, ctx(), {
    toolCallId: randomUUID(),
  });
const field = (card: ConfirmCard, label: string) =>
  card.fields.find((f) => f.label === label)?.value;

const readInvoices = async (args: Record<string, unknown>) => {
  const tool = allScreenReadTools().find((t) => t.name === 'read_invoice_list')!;
  return (await createToolExecutor(api()).run(tool, tool.input.parse(args), ctx())) as {
    result: {
      data: { invoices: { id: string }[]; nextCursor: string | null } | string;
      note?: string;
      cutShort?: boolean;
    };
    isError?: boolean;
  };
};

/** A paid invoice as the move from HighLevel left them: sent, with one payment by hand. */
async function paidInvoice(
  personId: string,
  title: string,
  purpose: 'subscription' | 'quick',
  daysAgo: number,
): Promise<string> {
  const [inv] = await rows<{ id: string }>(
    admin(),
    sql`insert into app.invoices (workspace_id, person_id, number, sent_at, status, purpose, origin, title,
          subtotal_cents, total_cents, created_at)
        values (${workspaceId}, ${personId}, ${`INV-${randomUUID().slice(0, 8)}`}, now(), 'sent',
          ${purpose}::app.invoice_purpose, ${purpose === 'subscription' ? 'subscription' : 'staff'}::app.money_origin,
          ${title}, 30000, 30000, now() - make_interval(days => ${daysAgo}))
        returning id`,
  );
  await rows(
    admin(),
    sql`insert into app.payments (workspace_id, invoice_id, amount_cents, method, status, received_at)
        values (${workspaceId}, ${inv!.id}, 30000, 'other', 'succeeded', now())`,
  );
  return inv!.id;
}

beforeAll(async () => {
  owner = await createTestUser('many-invoices-owner', { fullName: 'Chris Owner' });
  const org = (
    await executeCommand(
      api(),
      organizationCreate,
      { businessName: 'Many Invoices Digital' },
      actor(owner),
      { correlationId: randomUUID(), channel: 'test' },
    )
  ).output as { workspaceId: string; organizationId: string };
  workspaceId = org.workspaceId;
  organizationId = org.organizationId;
  const people = await rows<{ id: string; first_name: string }>(
    admin(),
    sql`insert into app.people (workspace_id, first_name, last_name)
        select ${workspaceId}, f, 'Client' from unnest(array['Spencer', 'Kirk', 'Jacob', 'Sam', 'Lynn',
          'Avery', 'Blake', 'Casey', 'Drew']) f
        returning id, first_name`,
  );
  const who = (name: string) => people.find((p) => p.first_name === name)!.id;
  const plans = people.filter((p) => p.first_name !== 'Lynn');
  for (let i = 0; i < 59; i++)
    plan.push(
      await paidInvoice(
        plans[i % plans.length]!.id,
        i < 54
          ? 'Marketing Automation - Monthly'
          : 'Total Control - Marketing Automation - Monthly',
        'subscription',
        i + 1,
      ),
    );
  oneTime = await paidInvoice(who('Lynn'), 'Marketing Automation', 'quick', 100);
  other = await paidInvoice(who('Spencer'), 'Diamond SEO', 'subscription', 2);
}, 120_000);
let app: FastifyInstance | undefined;
afterAll(async () => {
  await app?.close();
  await closeTestDbs();
});

describe('a long list, read a page at a time', () => {
  it('keeps whole rows and the cursor to the rest when 100 are asked for at once', async () => {
    const asked = { search: 'marketing automation', openOnly: false, limit: 100 };
    const first = await readInvoices(asked);
    expect(first.isError).toBeFalsy();
    expect(first.result.cutShort).toBeUndefined();
    const page = first.result.data as { invoices: { id: string }[]; nextCursor: string | null };
    expect(page.invoices.length).toBeGreaterThan(1);
    expect(page.invoices.length).toBeLessThan(60);
    expect(JSON.stringify(page).length).toBeLessThanOrEqual(16_000);
    expect(page.nextCursor).toEqual(expect.any(String));
    expect(first.result.note).toContain(`Only the first ${page.invoices.length} fit`);

    // Read on with nextCursor, exactly as given: every one, once, with nothing skipped.
    const seen = [...page.invoices.map((i) => i.id)];
    let cursor = page.nextCursor;
    for (let n = 0; cursor && n < 10; n++) {
      const next = (await readInvoices({ ...asked, cursor })).result.data as typeof page;
      seen.push(...next.invoices.map((i) => i.id));
      cursor = next.nextCursor;
    }
    expect(cursor).toBeNull();
    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(seen)).toEqual(new Set([...plan, oneTime]));
  });

  it('says how to carry on when the model passes a page number as the cursor', async () => {
    await expect(
      readInvoices({
        search: 'marketing automation',
        purpose: ['subscription'],
        openOnly: false,
        limit: 15,
        cursor: '15',
      }),
    ).rejects.toThrow('Pass nextCursor exactly as the last answer gave it');
  });

  it('works out how many whole rows fit, and leaves any other answer alone', () => {
    const rowsOf = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: i, words: 'x'.repeat(90) }));
    expect(rowsThatFit({ invoices: rowsOf(10), nextCursor: null }, 500)).toEqual({
      key: 'invoices',
      rows: 4,
    });
    expect(rowsThatFit({ invoices: rowsOf(3), nextCursor: null }, 5_000)).toBeNull();
    expect(rowsThatFit({ invoices: rowsOf(10) }, 500)).toBeNull();
    expect(rowsThatFit({ a: rowsOf(10), b: rowsOf(10), nextCursor: null }, 500)).toBeNull();
    expect(
      rowsThatFit({ invoices: [{ words: 'x'.repeat(900) }], nextCursor: null }, 500),
    ).toBeNull();
  });

  it('tells the next answer an earlier failure was that time only, with why', () => {
    const said = modelMessages([
      {
        role: 'user',
        text: 'Delete all of the marketing automation plan invoices',
        pictures: 0,
        files: [],
        actions: [],
      },
      {
        role: 'assistant',
        text: 'Should I leave out the one-time one?',
        pictures: 0,
        files: [],
        actions: [
          { tool: 'read_invoice_list', status: 'done', result: null },
          {
            tool: 'read_invoice_list',
            status: 'failed',
            result: null,
            error: 'That cursor isn’t one this list gave.',
          },
        ],
      },
      {
        role: 'user',
        text: 'yes leave out the non plan one. delete the rest.',
        pictures: 0,
        files: [],
        actions: [],
      },
    ]);
    expect(said[1]!.content).toContain(
      'read_invoice_list: failed that time (That cursor isn’t one this list gave.), which doesn’t stop it working now',
    );
    expect(said[1]!.content).not.toContain('read_invoice_list: failed;');
  });
});

describe('deleting the many invoices one look-up finds, on one card', () => {
  it('puts every plan invoice on one card, leaves the one-time one out, and moves them to the bin on Confirm', async () => {
    const { card, result, parsed } = await prepare({
      kind: 'invoice',
      matching: { search: 'marketing automation', purpose: ['subscription'] },
    });
    expect(card.title).toBe('Delete 59 invoices?');
    expect(field(card, 'Matching')).toBe('“marketing automation”, plan');
    expect(field(card, '59 invoices')).toBe(
      'Marketing Automation - Monthly (54), Total Control - Marketing Automation - Monthly (5)',
    );
    expect(field(card, 'Customers')).toContain('and 3 more');
    expect(field(card, 'Customers')).not.toContain('Lynn');
    expect(card.body).toContain('They have $17,700 paid on them');
    expect(card.confirmLabel).toBe(BIN_WORDS.submit);
    expect(result).toMatchObject({ waiting: true, invoices: 59 });

    // Nothing goes until Confirm.
    const binned = async () =>
      (
        await rows<{ id: string }>(
          admin(),
          sql`select id from app.invoices where workspace_id = ${workspaceId} and bin_item_id is not null`,
        )
      ).map((r) => r.id);
    expect(await binned()).toEqual([]);

    const done = await confirm(parsed);
    expect(done.outcome).toContain('59 invoices deleted');
    expect(done.command).toBe('invoice.delete');
    expect(new Set(await binned())).toEqual(new Set(plan));
    // The one-time invoice and another plan's stay.
    const left = await rows<{ id: string }>(
      admin(),
      sql`select id from app.invoices where workspace_id = ${workspaceId} and bin_item_id is null`,
    );
    expect(new Set(left.map((r) => r.id))).toEqual(new Set([oneTime, other]));

    // Brought back for the next test, as the bin does.
    const items = await rows<{ id: string }>(
      admin(),
      sql`select id from app.bin_items where workspace_id = ${workspaceId} and kind = 'invoice'`,
    );
    const restore = assistantToolByName.get('restore_from_bin')!;
    for (const item of items)
      await createToolExecutor(api()).commit(restore, { binItemId: item.id }, ctx(), {
        toolCallId: randomUUID(),
      });
    expect(await binned()).toEqual([]);
  });

  it('leaves out the ones they said to keep, by id', async () => {
    const { card, parsed } = await prepare({
      kind: 'invoice',
      matching: { search: 'marketing automation' },
      except: [oneTime],
    });
    expect(card.title).toBe('Delete 59 invoices?');
    expect(field(card, 'Left out')).toBe('1 invoice');
    expect(parsed['except']).toEqual([oneTime]);
  });

  it('says when nothing matches, when too many do, and takes ids or matching, not both', async () => {
    await expect(
      prepare({ kind: 'invoice', matching: { search: 'nothing like this' } }),
    ).rejects.toThrow('No invoices match “nothing like this”');
    await expect(
      prepare({ kind: 'invoice', ids: [plan[0]], matching: { search: 'marketing' } }),
    ).rejects.toThrow('not both');
    await expect(prepare({ kind: 'person', matching: { search: 'Spencer' } })).rejects.toThrow(
      'Only invoices can be picked by what they match',
    );
    await expect(prepare({ kind: 'invoice' })).rejects.toThrow('Say what to delete');

    const [p] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.people (workspace_id, first_name, last_name) values (${workspaceId}, 'Many', 'Bills') returning id`,
    );
    await rows(
      admin(),
      sql`insert into app.invoices (workspace_id, person_id, status, purpose, title, subtotal_cents, total_cents)
          select ${workspaceId}, ${p!.id}, 'draft', 'standard', 'Weekly mowing', 1000, 1000
          from generate_series(1, 101)`,
    );
    await expect(
      prepare({ kind: 'invoice', matching: { search: 'weekly mowing' } }),
    ).rejects.toMatchObject({ rule: 'bin_too_many' });
    await expect(
      prepare({ kind: 'invoice', matching: { search: 'weekly mowing' } }),
    ).rejects.toThrow('More than 100 invoices match “weekly mowing”');
  });
});

describe('the owner’s own words, asked in the panel', () => {
  it('deletes every plan invoice on one card, and only what the card showed', async () => {
    await consentToAssistant(owner);
    const token = await signInTestUser(owner);
    const env = testEnv();
    const httpDb = testDbs().worker.db;
    app = await buildHttpServer({
      ...testServices(),
      httpDb,
      verifyToken: createTokenVerifier({
        jwksUrl: `${env.supabaseUrl}/auth/v1/.well-known/jwks.json`,
        jwtIssuer: `${env.supabaseUrl}/auth/v1`,
      }),
      webOrigins: ['http://localhost:3000'],
      assistant: { provider: scriptedAssistant(), tools: createToolExecutor(httpDb) },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/assistant/messages',
      headers: { authorization: `Bearer ${token}` },
      payload: { workspaceId, text: 'Delete all of the marketing automation plan invoices' },
    });
    expect(res.statusCode).toBe(200);
    const events = res.body
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice(6)) as AssistantEvent);
    const card = events
      .flatMap((e) => (e.type === 'card' ? [e.card] : []))
      .find((c) => c.type === 'confirm') as ConfirmCard;
    expect(card).toMatchObject({ tool: 'move_to_bin', title: 'Delete 59 invoices?' });
    expect(events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('')).toContain(
      'Here are all 59 plan invoices on one card',
    );

    // One written after the card was drawn matches too, but wasn’t on it: it stays.
    const [spencer] = await rows<{ id: string }>(
      admin(),
      sql`select id from app.people where workspace_id = ${workspaceId} and first_name = 'Spencer'`,
    );
    const later = await paidInvoice(
      spencer!.id,
      'Marketing Automation - Monthly',
      'subscription',
      0,
    );

    const answer = await app.inject({
      method: 'POST',
      url: `/v1/assistant/tool-calls/${card.toolCallId}/confirm`,
      headers: { authorization: `Bearer ${token}` },
      payload: { workspaceId },
    });
    expect(answer.json()).toMatchObject({ status: 'confirmed' });
    expect(String(answer.json().outcome)).toContain('59 invoices deleted');
    const left = await rows<{ id: string }>(
      admin(),
      sql`select id from app.invoices where workspace_id = ${workspaceId} and bin_item_id is null
            and title not like 'Weekly mowing'`,
    );
    expect(new Set(left.map((r) => r.id))).toEqual(new Set([oneTime, other, later]));
  });
});
