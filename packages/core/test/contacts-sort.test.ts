/**
 * Contacts' Sort (1 Dec 2026, the owner's "build them all"): by name, newest added, or last heard from (their newest
 * timeline entry, with people never heard from last), a page at a time.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { CommandDef, HumanActor, QueryDef, RequestMeta } from '../src/kernel/types';
import { organizationCreate, personList } from '../src/server';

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

let owner: TestUser;
let wsId: string;

/** Someone added `daysAgo` days ago, last heard from `heardDaysAgo` days ago (never, when null). */
async function person(firstName: string, daysAgo: number, heardDaysAgo: number | null) {
  const [p] = await rows<{ id: string }>(
    admin(),
    sql`insert into app.people (workspace_id, first_name, last_name, created_at, updated_at)
        values (${wsId}, ${firstName}, 'Sortcase', now() - make_interval(days => ${daysAgo}),
          now() - make_interval(days => ${daysAgo})) returning id`,
  );
  if (heardDaysAgo !== null)
    await rows(
      admin(),
      sql`insert into app.activities (workspace_id, kind, person_id, occurred_at, actor_type)
          values (${wsId}, 'sms', ${p!.id}, now() - make_interval(days => ${heardDaysAgo}), 'human')`,
    );
}

const names = async (sort: string, limit = 50, cursor?: string) => {
  const out = await ask(
    personList,
    { workspaceId: wsId, q: 'sortcase', sort, limit, cursor },
    owner,
  );
  return { names: out.items.map((p) => p.firstName), next: out.nextCursor };
};

beforeAll(async () => {
  owner = await createTestUser('sort-owner');
  wsId = (await run(organizationCreate, { businessName: 'Sort Test HVAC' }, owner)).workspaceId;
  await person('Avery', 30, 1);
  await person('Blake', 1, null);
  await person('Casey', 10, 5);
  await person('Drew', 20, null);
});

afterAll(closeTestDbs);

describe('sorting Contacts', () => {
  it('sorts by name, newest added, and last heard from', async () => {
    expect((await names('name')).names).toEqual(['Avery', 'Blake', 'Casey', 'Drew']);
    expect((await names('newest')).names).toEqual(['Blake', 'Casey', 'Drew', 'Avery']);
    // Avery wrote yesterday, Casey five days ago; Blake and Drew never did, newest added first among them.
    expect((await names('activity')).names.slice(0, 2)).toEqual(['Avery', 'Casey']);
    expect((await names('activity')).names.slice(2).sort()).toEqual(['Blake', 'Drew']);
  });

  it('pages through newest added and last heard from without repeats', async () => {
    for (const sort of ['newest', 'activity']) {
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await names(sort, 1, cursor);
        seen.push(...page.names);
        cursor = page.next ?? undefined;
      } while (cursor);
      expect(seen).toEqual((await names(sort)).names);
    }
  });
});
