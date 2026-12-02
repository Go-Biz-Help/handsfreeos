/**
 * AI words in the worker (apps/worker/src/addons/design/words.ts; docs/designstudio.md, "AI words"), against the local
 * database with the scripted stand-in model: the editor's AI words button, and the Assistant's `design_write_words`.
 * Up to three ways come back, tidied; a rewrite never hands back the words there already; a fix is one way; the ask
 * counts as the add-on's use of the AI; and it's refused, with what to do, when there's nothing to go on.
 */
import { randomUUID } from 'node:crypto';
import {
  ADDON_SERVER_MODULES,
  executeCommand,
  organizationCreate,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAddonAction } from '../src/addons/actions';
import { writeWordsNow } from '../src/addons/design/words';
import { scriptedAi } from '../src/ai/scripted';
import { testServices, type TestServices } from './helpers';

const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const design = ADDON_SERVER_MODULES.find((m) => m.manifest.id === 'design')!;

let s: TestServices;
let owner: TestUser;
let stranger: TestUser;
let ws: string;

const write = (input: Record<string, unknown>, by: TestUser = owner, services = s) =>
  runAddonAction(services, testDbs().worker.db, {
    manifest: design.manifest,
    action: writeWordsNow,
    workspaceId: ws,
    userId: by.id,
    input,
  }) as Promise<{ options: string[] }>;
const refused = (p: Promise<unknown>) =>
  p.then(
    () => 'went through',
    (e: { rule?: string; code?: string }) => e.rule ?? e.code,
  );

beforeAll(async () => {
  s = testServices({ ai: { provider: scriptedAi() } as never });
  [owner, stranger] = await Promise.all([
    createTestUser('design-words-owner', { fullName: 'Olive Owner' }),
    createTestUser('design-words-stranger', { fullName: 'Sam Stranger' }),
  ]);
  const made = await executeCommand(
    testDbs().api.db,
    organizationCreate,
    { businessName: 'Bayou Plumbing', industry: 'plumbing' },
    human(owner),
    meta(),
  );
  ws = made.output.workspaceId;
  await rows(
    admin(),
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
        values (${ws}, 'design', 'enabled', ${design.manifest.version})`,
  );
}, 60_000);
afterAll(closeTestDbs);

describe('AI words', () => {
  it('writes new words three ways from what was asked for, as the add-on’s use of the AI', async () => {
    const before = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.ai_usage where workspace_id = ${ws}`,
    );
    const out = await write({
      how: 'write',
      ask: 'A headline for our spring special',
      kind: 'heading',
      around: ['Bayou Plumbing', '$50 off through May'],
    });
    expect(out.options).toEqual([
      'A headline for our spring special (one)',
      'A headline for our spring special (two)',
      'A headline for our spring special (three)',
    ]);
    const after = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.ai_usage where workspace_id = ${ws}`,
    );
    expect(after[0]!.n).toBe(before[0]!.n + 1);
  });

  it('writes the words there another way, and never hands them back as they are', async () => {
    const text = 'We fix leaks fast. Call any time, day or night.';
    const shorter = await write({ how: 'shorter', text });
    // The stand-in's third way is the words unchanged: that one isn't offered.
    expect(shorter.options).toHaveLength(2);
    expect(shorter.options).not.toContain(text);
    for (const o of shorter.options) expect(o.length).toBeLessThan(text.length);
    const friendlier = await write({ how: 'friendlier', text });
    expect(friendlier.options[0]).toBe(`Hi neighbor! ${text}`);
  });

  it('fixes spelling one way, and gives back words with nothing wrong as they are', async () => {
    expect((await write({ how: 'fix', text: 'i fixed teh sink' })).options).toEqual([
      'I fixed the sink',
    ]);
    expect((await write({ how: 'fix', text: 'Open on Saturdays' })).options).toEqual([
      'Open on Saturdays',
    ]);
  });

  it('says what to do when there’s nothing to go on', async () => {
    await expect(write({ how: 'write' })).rejects.toMatchObject({
      rule: 'design_words_ask_needed',
      message: expect.stringContaining('Say what the words should be about'),
    });
    await expect(write({ how: 'punchier', text: '   ' })).rejects.toMatchObject({
      rule: 'design_words_needed',
      message: expect.stringContaining('Type some first'),
    });
    // A way of writing it doesn't know, or more than it takes, never reaches the model.
    expect(await refused(write({ how: 'funnier', text: 'Hello' }))).toBe('validation');
    expect(await refused(write({ how: 'write', ask: 'x'.repeat(301) }))).toBe('validation');
  });

  it('is for people in the business who use Design Studio, while the AI is there to ask', async () => {
    expect(await refused(write({ how: 'fix', text: 'Hello' }, stranger))).toBe('forbidden');
    // No model set up: said plainly, with nothing written.
    const none = testServices();
    expect(await refused(write({ how: 'fix', text: 'Hello' }, owner, none))).toBe(
      'ai_not_configured',
    );
  });
});
