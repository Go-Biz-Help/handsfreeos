/**
 * AI Social Media Content Creator on the database (docs/socialcontent.md): its tables are mirrored exactly; owners and
 * admins pick whose computer reads; anyone on the team ticks niches and creators; the reading computer, and only it,
 * takes the work one thing at a time, saves who it found and their posts, and the posts that beat their neighbours
 * come out as standouts; the worker queues the weekly read and keeps the AI's notes, the Playbook and the ideas;
 * watching videos waits for an owner to try it or turn it on; and none of it works while the add-on is off.
 */
import { randomUUID } from 'node:crypto';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { CALENDAR } from '../../src/addons/socialcontent/calendar';
import { monthGridFrom, weekStartOf } from '../../src/addons/socialcontent/calendar-looks';
import { socialcontentAddon } from '../../src/addons/socialcontent/manifest';
import { socialcontentAddonServer } from '../../src/addons/socialcontent/server';
import { SOCIALCONTENT_TABLES } from '../../src/addons/socialcontent/tables';
import { clockOf } from '../../src/addons/socialcontent/words';
import { addDays } from '../../src/calendar/engine/zoned';
import {
  addonRef,
  executeCommand,
  executeQuery,
  organizationCreate,
  type CommandDef,
  type HumanActor,
  type QueryDef,
  type SystemActor,
} from '../../src/server';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const DAY = 86_400_000;
const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const ops = [
  ...(socialcontentAddonServer.commands ?? []),
  ...(socialcontentAddonServer.queries ?? []),
];
const op = (name: string) => {
  const found = ops.find((o) => o.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

/** As a person, in the business. */
function as(u: TestUser, name: string, input: Record<string, unknown> = {}): Promise<Any> {
  const found = op(name);
  return found.kind === 'command'
    ? executeCommand(
        api(),
        found as CommandDef,
        { workspaceId: ws, ...input },
        human(u),
        meta(),
      ).then((r) => r.output)
    : executeQuery(api(), found as QueryDef, { workspaceId: ws, ...input }, human(u), meta());
}
/** As the worker, acting for the add-on. */
function worker(name: string, input: Record<string, unknown>): Promise<Any> {
  const actor: SystemActor = {
    type: 'system',
    workspaceId: ws,
    organizationId: orgId,
    addon: addonRef(socialcontentAddon),
  };
  return executeCommand(
    testDbs().worker.db,
    op(name) as CommandDef<z.ZodType, z.ZodType>,
    { workspaceId: ws, ...input },
    actor,
    meta(),
  ).then((r) => r.output);
}
const refused = (p: Promise<unknown>) =>
  p.then(
    () => 'went through',
    (e: { rule?: string; code?: string }) => e.rule ?? e.code,
  );
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

let owner: TestUser;
let member: TestUser;
let ws: string;
let orgId: string;

/** The reading computer's next thing, or null. */
async function nextWork(): Promise<Any> {
  return (await as(owner, 'socialcontent.work.next', { reads: ['instagram'] })).work;
}

beforeAll(async () => {
  [owner, member] = await Promise.all([
    createTestUser('content-owner'),
    createTestUser('content-member'),
  ]);
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Pipe Dreams Plumbing' },
    human(owner),
    meta(),
  );
  ws = made.output.workspaceId;
  orgId = made.output.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${ws}, ${member.id}, 'member')`,
  );
  await rows(
    admin(),
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
        values (${ws}, 'socialcontent', 'enabled', ${socialcontentAddon.version})`,
  );
}, 60_000);
afterAll(closeTestDbs);

describe('AI Social Media Content Creator’s tables', () => {
  it('are mirrored in Drizzle exactly, and named in the manifest', async () => {
    for (const table of Object.values(SOCIALCONTENT_TABLES)) {
      const live = await rows<{ column_name: string }>(
        admin(),
        sql`select column_name from information_schema.columns
            where table_schema = 'addon_socialcontent' and table_name = ${getTableName(table)}`,
      );
      expect(
        Object.values(getTableColumns(table))
          .map((c) => c.name)
          .sort(),
        getTableName(table),
      ).toEqual(live.map((c) => c.column_name).sort());
    }
    const tables = await rows<{ name: string }>(
      admin(),
      sql`select c.relname::text as name from pg_class c
          where c.relnamespace = 'addon_socialcontent'::regnamespace and c.relkind = 'r' order by 1`,
    );
    expect(tables.map((t) => t.name)).toEqual([...(socialcontentAddon.tables ?? [])].sort());
  });
});

describe('studying creators', () => {
  let nicheId: string;
  let creatorId: string;

  it('needs a reading computer before it looks for anyone', async () => {
    await as(member, 'socialcontent.niche.add', { name: 'Home plumbing' });
    expect(await refused(as(member, 'socialcontent.find.now'))).toBe('socialcontent_no_reader');
    const shown = await as(member, 'socialcontent.overview');
    expect(shown).toMatchObject({
      mayManage: false,
      readerIsMe: false,
      settings: { networks: ['instagram'], readerUserId: null },
    });
  });

  it('lets owners and admins, not the team, pick whose computer reads', async () => {
    expect(
      await refused(as(member, 'socialcontent.settings.save', { readerUserId: member.id })),
    ).toBe('forbidden');
    // A network the extension doesn't read yet can't be picked.
    expect(
      await refused(
        as(owner, 'socialcontent.settings.save', { networks: ['instagram', 'tiktok'] }),
      ),
    ).toBe('socialcontent_network_not_ready');
    // Threads and X are read from extension 0.139.0 (decision 41, part 17).
    expect(
      (await as(owner, 'socialcontent.settings.save', { networks: ['instagram', 'threads', 'x'] }))
        .networks,
    ).toEqual(['instagram', 'threads', 'x']);
    await as(owner, 'socialcontent.settings.save', { networks: ['instagram'] });
    const saved = await as(owner, 'socialcontent.settings.save', { readerUserId: owner.id });
    expect(saved).toMatchObject({ readerUserId: owner.id, networks: ['instagram'] });
    expect((await as(owner, 'socialcontent.overview')).readerIsMe).toBe(true);
  });

  it('keeps one niche of a name, and searches each picked one once at a time', async () => {
    expect(await refused(as(member, 'socialcontent.niche.add', { name: 'home PLUMBING' }))).toBe(
      'socialcontent_niche_taken',
    );
    const { niches } = await as(member, 'socialcontent.niche.list');
    expect(niches).toHaveLength(1);
    expect(niches[0]).toMatchObject({ name: 'Home plumbing', state: 'picked', addedBy: 'person' });
    nicheId = niches[0].id;
    expect(await as(member, 'socialcontent.find.now')).toMatchObject({
      asked: 1,
      networks: ['instagram'],
      niches: 1,
    });
    // The same search is already waiting.
    expect((await as(member, 'socialcontent.find.now')).asked).toBe(0);
  });

  it('gives the work only to the reading computer', async () => {
    expect(await refused(as(member, 'socialcontent.work.next', { reads: ['instagram'] }))).toBe(
      'socialcontent_not_reader',
    );
    expect((await as(owner, 'socialcontent.work.next', { reads: ['tiktok'] })).work).toBeNull();
  });

  it('suggests the creators a search finds who did well, and keeps the rest aside', async () => {
    const work = await nextWork();
    expect(work).toMatchObject({
      kind: 'find',
      network: 'instagram',
      niche: { id: nicheId, name: 'Home plumbing', searches: ['Home plumbing'] },
      known: [],
    });
    // Asked again (Chrome restarted), the same work comes back.
    expect((await nextWork()).id).toBe(work.id);
    const found = await as(owner, 'socialcontent.creators.found', {
      workId: work.id,
      found: [
        { handle: 'PipeQueen', name: 'Pipe Queen', followers: 48_000, lastPostAt: ago(3) },
        { handle: 'tiny_drips', followers: 900, lastPostAt: ago(2) },
        { handle: 'gone_quiet', followers: 80_000, lastPostAt: ago(90) },
      ],
    });
    expect(found).toEqual({ suggested: 1, didntFit: 2 });
    // What it's doing, as it does it: the extension's account, beside HandsFreeOS's own counts.
    await as(owner, 'socialcontent.work.progress', {
      workId: work.id,
      progress: {
        now: 'Searching Instagram for Home plumbing',
        searched: ['Home plumbing'],
        searches: 1,
        accounts: 7,
        profiles: 3,
      },
    });
    expect(
      await refused(
        as(member, 'socialcontent.work.progress', { workId: work.id, progress: { accounts: 1 } }),
      ),
    ).toBe('socialcontent_not_reader');
    const seen = await as(member, 'socialcontent.overview', {});
    expect(seen.settings.readerSeenAt).not.toBeNull();
    expect(seen.work.find((x: Any) => x.id === work.id)?.progress).toEqual({
      now: 'Searching Instagram for Home plumbing',
      searched: ['Home plumbing'],
      searches: 1,
      accounts: 7,
      profiles: 3,
      suggested: 1,
      didntFit: 2,
    });
    await as(owner, 'socialcontent.work.finish', { workId: work.id });
    const { creators } = await as(member, 'socialcontent.creator.list', { state: 'suggested' });
    expect(creators.map((c: Any) => c.handle)).toEqual(['pipequeen']);
    expect(creators[0]).toMatchObject({ shown: '@pipequeen', nicheId, foundBy: 'search' });
    creatorId = creators[0].id;
    expect(await nextWork()).toBeNull();
  });

  it('reads a ticked creator’s posts, and weighs each post against its neighbours', async () => {
    // A search asked for first still waits: reading the creator someone ticks goes before it.
    expect((await as(member, 'socialcontent.find.now')).asked).toBe(1);
    // Where the computer has no room left today for searches, it isn't given one.
    expect(
      (await as(owner, 'socialcontent.work.next', { reads: ['instagram'], searchOn: [] })).work,
    ).toBeNull();
    await as(member, 'socialcontent.creator.decide', { creatorId, study: true });
    // The search read their profile already, so only their posts are asked for.
    const w = await nextWork();
    expect(w).toMatchObject({ kind: 'posts', creator: { id: creatorId, handle: 'pipequeen' } });
    // Read back 12 months the first time.
    expect(Date.parse(w.since)).toBeLessThan(Date.now() - 360 * DAY);
    expect(await refused(as(member, 'socialcontent.posts.save', { creatorId, posts: [] }))).toBe(
      'socialcontent_not_reader',
    );
    // The owner's example: one post with 100 likes among posts with 20 to 50.
    const saved = await as(owner, 'socialcontent.posts.save', {
      creatorId,
      posts: [20, 35, 100, 50, 30].map((likes, i) => ({
        postKey: `C${i}`,
        link: `https://www.instagram.com/p/C${i}/`,
        postedAt: ago(40 - i),
        kind: 'video',
        likes,
        comments: 0,
      })),
    });
    expect(saved).toMatchObject({ saved: 5, standouts: 1 });
    expect(saved.newStandouts).toHaveLength(1);
    await as(owner, 'socialcontent.work.finish', { workId: w.id });
    // Then the search.
    const search = await nextWork();
    expect(search).toMatchObject({ kind: 'find', niche: { id: nicheId } });
    await as(owner, 'socialcontent.work.finish', { workId: search.id });
    expect(await nextWork()).toBeNull();
    await as(owner, 'socialcontent.creator.read', { creatorId, followers: 49_000 });
    const { posts } = await as(member, 'socialcontent.post.list', { standoutsOnly: true });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      postKey: 'C2',
      likes: 100,
      standout: true,
      standoutOn: 'engagement',
      creatorName: 'Pipe Queen',
    });
    expect(posts[0].engagementTimes).toBeGreaterThan(2.5);
    const [studied] = (await as(member, 'socialcontent.creator.list', { state: 'studying' }))
      .creators;
    expect(studied).toMatchObject({ postsCount: 5, standoutsCount: 1, followers: 49_000 });
    expect(studied.postsReadAt).not.toBeNull();
  });

  it('saves a post again with its newer numbers, and weighs them all again', async () => {
    expect(await as(member, 'socialcontent.read.now', { creatorId })).toEqual({ asked: 1 });
    const w = await nextWork();
    expect(w.kind).toBe('posts');
    const saved = await as(owner, 'socialcontent.posts.save', {
      creatorId,
      posts: [
        {
          postKey: 'C4',
          link: 'https://www.instagram.com/p/C4/',
          postedAt: ago(36),
          kind: 'video',
          likes: 300,
          comments: 0,
        },
      ],
    });
    // C4 grew to 300 and stands out now too; C2 still does.
    expect(saved).toMatchObject({ saved: 1, standouts: 2 });
    await as(owner, 'socialcontent.work.finish', { workId: w.id });
    const { posts } = await as(member, 'socialcontent.post.list', { creatorId });
    expect(posts).toHaveLength(5);
  });

  it('studies someone added from a link straight away, whatever their size', async () => {
    expect(
      await refused(as(member, 'socialcontent.creator.add', { link: 'https://example.com/hank' })),
    ).toBe('socialcontent_link_unreadable');
    const added = await as(member, 'socialcontent.creator.add', {
      link: 'instagram.com/Handy_Hank',
    });
    expect(added).toMatchObject({
      shown: '@handy_hank',
      state: 'studying',
      foundBy: 'person',
      reading: true,
    });
    const kinds: string[] = [];
    for (let w = await nextWork(); w; w = await nextWork()) {
      kinds.push(w.kind);
      if (w.kind === 'profile')
        await as(owner, 'socialcontent.creator.read', {
          creatorId: added.id,
          name: 'Handy Hank',
          followers: 1_200,
          lastPostAt: ago(1),
        });
      else await as(owner, 'socialcontent.posts.save', { creatorId: added.id, posts: [] });
      await as(owner, 'socialcontent.work.finish', { workId: w.id });
    }
    expect(kinds.sort()).toEqual(['posts', 'profile']);
    const { creators } = await as(member, 'socialcontent.creator.list', { state: 'studying' });
    expect(creators.find((c: Any) => c.id === added.id)).toMatchObject({
      name: 'Handy Hank',
      followers: 1_200,
      reading: false,
    });
  });

  it('queues the weekly read for every creator studied, and lets anyone stop it', async () => {
    expect(await worker('socialcontent.work.queue', { kind: 'posts', askedFor: 'weekly' })).toEqual(
      { asked: 2 },
    );
    // Queued twice, nothing is asked twice.
    expect(await worker('socialcontent.work.queue', { kind: 'posts', askedFor: 'weekly' })).toEqual(
      { asked: 0 },
    );
    expect((await as(member, 'socialcontent.overview')).counts.waiting).toBe(2);
    for (let w = await nextWork(); w; w = await nextWork()) {
      expect(w.kind).toBe('posts');
      await as(member, 'socialcontent.work.stop', { workId: w.id });
    }
    expect((await as(member, 'socialcontent.overview')).counts.waiting).toBe(0);
  });

  it('keeps the AI’s notes on a standout, then the Playbook and ideas from them', async () => {
    const { posts } = await as(member, 'socialcontent.post.list', { standoutsOnly: true });
    const c2 = posts.find((p: Any) => p.postKey === 'C2');
    expect(c2).toMatchObject({ notes: null, watched: null, watching: false });
    const notes = {
      why: 'It asks the question people have, unlike the posts around it.',
      hook: 'A question',
      format: 'Short how to',
      topic: 'Leaks',
      techniques: ['Open with a question'],
      useIt: 'Answer the question your customers ask most.',
    };
    expect(await refused(as(member, 'socialcontent.post.note', { postId: c2.id, notes }))).toBe(
      'forbidden',
    );
    await worker('socialcontent.post.note', { postId: c2.id, notes });
    const noted = (await as(member, 'socialcontent.post.list', { standoutsOnly: true })).posts;
    expect(noted.find((p: Any) => p.id === c2.id).notes).toEqual(notes);

    const before = await as(member, 'socialcontent.playbook.get');
    expect(before.playbook).toMatchObject({ writtenAt: null, sections: [], noted: 1 });
    await worker('socialcontent.playbook.put', {
      summary: 'Questions work.',
      sections: [
        {
          title: 'Hooks',
          items: [{ do: 'Ask a question.', why: 'People stop.', examples: [c2.id] }],
        },
      ],
      standouts: 1,
    });
    const book = await as(member, 'socialcontent.playbook.get');
    expect(book.playbook).toMatchObject({ summary: 'Questions work.', standouts: 1, noted: 1 });
    expect(book.playbook.writtenAt).not.toBeNull();
    expect(book.examples).toEqual([
      expect.objectContaining({ id: c2.id, creatorShown: '@pipequeen', kind: 'video' }),
    ]);

    const idea = (title: string) => ({
      title,
      hook: 'Got a leak?',
      format: 'Short how to',
      network: 'instagram',
      outline: 'Ask.\nAnswer.',
      why: 'Questions work.',
      basedOn: [c2.id],
    });
    // A fact found online keeps its kind, topic and page (decisions 34 and 38).
    const fact = {
      ...idea('One fix'),
      angle: 'tip',
      topic: { list: 'topics', line: 'Small leaks' },
      source: { url: 'https://example.com/leaks', name: 'Example News' },
    };
    expect(
      await worker('socialcontent.ideas.put', { ideas: [idea('Leak or not?'), fact] }),
    ).toEqual({ added: 2 });
    const listed = await as(member, 'socialcontent.idea.list');
    expect(listed.ideas.map((i: Any) => i.state)).toEqual(['new', 'new']);
    expect(listed.ideas.find((i: Any) => i.title === 'One fix')).toMatchObject({
      angle: 'tip',
      topic: { list: 'topics', line: 'Small leaks' },
      source: { url: 'https://example.com/leaks', name: 'Example News' },
    });
    expect(listed.ideas.find((i: Any) => i.title === 'Leak or not?')).toMatchObject({
      angle: null,
      topic: null,
      source: null,
    });
    expect(listed.examples.map((e: Any) => e.id)).toEqual([c2.id]);
    const first = listed.ideas[0];
    expect(
      await as(member, 'socialcontent.idea.decide', { ideaId: first.id, state: 'saved' }),
    ).toMatchObject({
      id: first.id,
      state: 'saved',
    });
    expect((await as(member, 'socialcontent.idea.list', { state: 'saved' })).ideas).toHaveLength(1);
    await as(member, 'socialcontent.idea.decide', { ideaId: first.id, state: 'new' });
    expect((await as(member, 'socialcontent.idea.list', { state: 'saved' })).ideas).toHaveLength(0);
    expect(
      await refused(
        as(member, 'socialcontent.idea.decide', { ideaId: randomUUID(), state: 'used' }),
      ),
    ).toBe('not_found');
  });

  it('watches standout videos only when an owner tries it or turns it on', async () => {
    expect(await refused(as(member, 'socialcontent.watch.try'))).toBe('forbidden');
    // C2 and C4 are standout videos: both are asked for, once.
    expect(await as(owner, 'socialcontent.watch.try')).toEqual({ asked: 2 });
    expect(await refused(as(owner, 'socialcontent.watch.try'))).toBe('socialcontent_no_videos');
    const { posts } = await as(member, 'socialcontent.post.list', { standoutsOnly: true });
    expect(posts.every((p: Any) => p.watching)).toBe(true);
    const w = await nextWork();
    expect(w).toMatchObject({ kind: 'watch', post: { id: expect.any(String) } });
    const watched = {
      hook: 'A question to camera.',
      seen: 'A plumber under a sink.',
      heard: 'They ask about leaks.',
      pacing: 'Quick cuts.',
      why: 'It asks first.',
      techniques: ['Ask to camera'],
    };
    await worker('socialcontent.post.watched', { postId: w.post.id, watched });
    await as(owner, 'socialcontent.work.finish', { workId: w.id });
    const after = (await as(member, 'socialcontent.post.list', { standoutsOnly: true })).posts;
    expect(after.find((p: Any) => p.id === w.post.id)).toMatchObject({ watched, watching: false });
    const other = await nextWork();
    expect(other.kind).toBe('watch');
    await as(member, 'socialcontent.work.stop', { workId: other.id });

    // Turned on, a new standout video is watched as it's found.
    expect(await refused(as(member, 'socialcontent.settings.save', { watchVideos: true }))).toBe(
      'forbidden',
    );
    expect(await as(owner, 'socialcontent.settings.save', { watchVideos: true })).toMatchObject({
      watchVideos: true,
    });
    const saved = await as(owner, 'socialcontent.posts.save', {
      creatorId,
      posts: [
        {
          postKey: 'C9',
          link: 'https://www.instagram.com/reel/C9/',
          postedAt: ago(37),
          kind: 'video',
          likes: 900,
          comments: 0,
        },
      ],
    });
    expect(saved.newStandouts).toHaveLength(1);
    const next = await nextWork();
    expect(next).toMatchObject({
      kind: 'watch',
      post: { id: saved.newStandouts[0], postKey: 'C9' },
    });
    await as(member, 'socialcontent.work.stop', { workId: next.id });
    await as(owner, 'socialcontent.settings.save', { watchVideos: false });
  });

  it('stops while the add-on is off', async () => {
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'disabled' where workspace_id = ${ws} and addon_id = 'socialcontent'`,
    );
    try {
      expect(await refused(as(member, 'socialcontent.overview'))).toBe('addon_inactive');
      expect(await refused(nextWork())).toBe('addon_inactive');
      expect(
        await refused(worker('socialcontent.work.queue', { kind: 'find', askedFor: 'monthly' })),
      ).toBe('addon_inactive');
    } finally {
      await rows(
        admin(),
        sql`update app.addon_installations set state = 'enabled' where workspace_id = ${ws} and addon_id = 'socialcontent'`,
      );
    }
  });
});

describe('the business’s own niche', () => {
  const niche = (name: string, why: string | null = null) => ({
    name,
    why,
    searches: { instagram: [`#${name.replace(/\W/g, '').toLowerCase()}`] },
  });

  it('keeps the AI’s own niche, and puts a new one in its place once the old one is skipped', async () => {
    // Studying creators above added "Home plumbing" by hand; the AI's own niche is kept, ticked, beside it.
    await worker('socialcontent.niches.put', {
      own: niche('Home services growth'),
      similar: [niche('Local trades marketing', 'Your customers follow it.')],
    });
    let { niches } = await as(member, 'socialcontent.niche.list');
    const old = niches.find((n: Any) => n.own);
    expect(old).toMatchObject({ name: 'Home services growth', state: 'picked' });
    // Suggested again while it's still theirs: it stays their own.
    await worker('socialcontent.niches.put', { own: niche('AI, CRM and automation'), similar: [] });
    ({ niches } = await as(member, 'socialcontent.niche.list'));
    expect(niches.filter((n: Any) => n.own).map((n: Any) => n.name)).toEqual([
      'Home services growth',
    ]);
    // Skipped (the owner: "I really need to grow as my niche"), the next suggestion takes its place.
    await as(member, 'socialcontent.niche.decide', { nicheId: old.id, state: 'skipped' });
    await worker('socialcontent.niches.put', {
      own: niche('AI, CRM and automation'),
      similar: [niche('SaaS growth', 'Software businesses post about the same things.')],
    });
    ({ niches } = await as(member, 'socialcontent.niche.list'));
    expect(niches.find((n: Any) => n.own)).toMatchObject({
      name: 'AI, CRM and automation',
      state: 'picked',
    });
    expect(niches.find((n: Any) => n.id === old.id)).toMatchObject({
      own: false,
      state: 'skipped',
    });
    expect(niches.find((n: Any) => n.name === 'SaaS growth')).toMatchObject({ state: 'suggested' });
    // Skipped again, and the AI names one already kept as its own: that one is theirs now, ticked.
    const second = niches.find((n: Any) => n.own);
    await as(member, 'socialcontent.niche.decide', { nicheId: second.id, state: 'skipped' });
    await worker('socialcontent.niches.put', { own: niche('SaaS growth'), similar: [] });
    ({ niches } = await as(member, 'socialcontent.niche.list'));
    expect(niches.filter((n: Any) => n.own).map((n: Any) => [n.name, n.state])).toEqual([
      ['SaaS growth', 'picked'],
    ]);
    expect(niches.find((n: Any) => n.id === second.id)).toMatchObject({
      own: false,
      state: 'skipped',
    });
  });
});

describe('creators whose profile didn’t say when they last posted', () => {
  /** The next search for creators, passing over (finishing) anything else waiting first. */
  async function findWork(): Promise<Any> {
    for (let i = 0; i < 6; i++) {
      const w = await nextWork();
      if (!w) {
        await as(member, 'socialcontent.find.now');
        continue;
      }
      if (w.kind === 'find') return w;
      await as(owner, 'socialcontent.work.finish', { workId: w.id });
    }
    throw new Error('No search for creators came.');
  }

  it('reads them again on the next search, and suggests them once they did well', async () => {
    const first = await findWork();
    expect(
      await as(owner, 'socialcontent.creators.found', {
        workId: first.id,
        found: [
          { handle: 'no_date_yet', followers: 29_000, lastPostAt: null },
          { handle: 'small_no_date', followers: 900, lastPostAt: null },
        ],
      }),
    ).toEqual({ suggested: 0, didntFit: 2 });
    await as(owner, 'socialcontent.work.finish', { workId: first.id });
    // The next search passes over everyone known, but the one with followers enough whose date wasn't known.
    const again = await findWork();
    expect(again.known).toEqual(expect.arrayContaining(['small_no_date', 'pipequeen']));
    expect(again.known).not.toContain('no_date_yet');
    expect(
      await as(owner, 'socialcontent.creators.found', {
        workId: again.id,
        found: [{ handle: 'no_date_yet', followers: 29_000, lastPostAt: ago(4) }],
      }),
    ).toEqual({ suggested: 1, didntFit: 0 });
    await as(owner, 'socialcontent.work.finish', { workId: again.id });
    const { creators } = await as(member, 'socialcontent.creator.list', { state: 'suggested' });
    expect(creators.map((c: Any) => c.handle)).toContain('no_date_yet');
  });
});

describe('the business’s own posts', () => {
  const written = (over: Record<string, unknown> = {}) => ({
    title: 'Is that drip a leak?',
    format: 'text',
    hook: 'Got a drip?',
    words: 'Here’s how to tell a drip from a leak.',
    hashtags: ['plumbing'],
    slides: [],
    script: null,
    picture: null,
    pictureWay: 'own',
    ...over,
  });
  let linkedinId: string;
  let facebookId: string;

  beforeAll(async () => {
    // Its kind of record, as turning it on makes it (the business above was put in straight).
    for (const k of socialcontentAddon.recordKinds ?? [])
      await rows(
        admin(),
        sql`insert into app.custom_record_types (workspace_id, key, singular, plural, name_label, icon, position,
              addon_id, write_permission)
            values (${ws}, ${k.key}, ${k.singular}, ${k.plural}, ${k.nameLabel ?? 'Name'}, ${k.icon ?? 'box'}, 900,
              'socialcontent', ${k.writePermission})`,
      );
  });

  it('lets owners and admins, not the team, set the plan and the Facebook Page', async () => {
    expect(
      await refused(
        as(member, 'socialcontent.settings.save', { plan: { linkedin: { perWeek: 5 } } }),
      ),
    ).toBe('forbidden');
    const saved = await as(owner, 'socialcontent.settings.save', {
      plan: { linkedin: { mode: 'ai', perWeek: 5, from: '07:30', to: '18:00' } },
      facebookPage: 'https://www.facebook.com/pipedreams',
      facebookWhere: ['profile', 'page'],
    });
    expect(saved).toMatchObject({
      plan: {
        linkedin: { mode: 'ai', perWeek: 5, perDay: null, from: '07:30', to: '18:00' },
        instagram: { mode: 'ai', perWeek: 3 },
      },
      facebookPage: 'https://www.facebook.com/pipedreams',
      facebookWhere: ['profile', 'page'],
    });
    const cal = await as(member, 'socialcontent.calendar.get');
    expect(cal.plan.linkedin).toMatchObject({ mode: 'ai', perWeek: 5, from: '07:30' });
    // None of its own posts went up yet: what it knows comes from the creators' posts read above.
    expect(cal.learned.linkedin).toMatchObject({ own: 0 });
    expect(cal.filledAt).toBeNull();
    // Five a week on LinkedIn is every weekday in the two weeks shown, between its hours. Today's shows only while
    // it's at least half an hour off (`CALENDAR.todayLeadMs`), so a place there can still be written and OK'd.
    const linkedin = cal.open.filter((o: Any) => o.network === 'linkedin');
    expect(linkedin.length).toBeGreaterThanOrEqual(9);
    for (const o of linkedin.filter((o: Any) => o.date === cal.today))
      expect(Date.parse(o.at) - Date.now()).toBeGreaterThan(CALENDAR.todayLeadMs - 60_000);
    for (const o of linkedin) {
      const hour = Number(clockOf(o.at, cal.timeZone).slice(0, 2));
      expect(hour).toBeGreaterThanOrEqual(8);
      expect(hour).toBeLessThanOrEqual(18);
    }
  });

  it('refuses a plan whose hours or most a day don’t work, saying what to change', async () => {
    expect(
      await refused(
        as(owner, 'socialcontent.settings.save', {
          plan: { instagram: { from: '09:00', to: '09:30' } },
        }),
      ),
    ).toBe('socialcontent_plan_hours');
    expect(
      await refused(
        as(owner, 'socialcontent.settings.save', {
          plan: { instagram: { perWeek: 10, perDay: 1 } },
        }),
      ),
    ).toBe('socialcontent_plan_per_day');
    // I pick keeps its own times, and AI picks' number waits for when it's switched back.
    const mine = await as(owner, 'socialcontent.settings.save', {
      plan: {
        facebook: { mode: 'mine', week: [[], ['09:00', '16:00'], [], ['12:00'], [], [], []] },
      },
    });
    expect(mine.plan.facebook).toMatchObject({ mode: 'mine', perWeek: 3 });
    const cal = await as(member, 'socialcontent.calendar.get');
    const facebook = cal.open.filter((o: Any) => o.network === 'facebook');
    expect(facebook.length).toBeGreaterThanOrEqual(4);
    expect(
      facebook.every((o: Any) => ['09:00', '16:00', '12:00'].includes(clockOf(o.at, cal.timeZone))),
    ).toBe(true);
    await as(owner, 'socialcontent.settings.save', { plan: { facebook: { mode: 'ai' } } });
  });

  it('keeps what the AI writes as a Social post waiting for an OK, on its day, and marks its idea used', async () => {
    const cal = await as(member, 'socialcontent.calendar.get');
    const slot = cal.open.find((o: Any) => o.network === 'linkedin');
    const [idea] = (await as(member, 'socialcontent.idea.list', { state: 'new' })).ideas;
    expect(
      await refused(
        as(member, 'socialcontent.content.put', { network: 'linkedin', post: written() }),
      ),
    ).toBe('forbidden');
    const made = await worker('socialcontent.content.put', {
      network: 'linkedin',
      ideaId: idea.id,
      postAt: new Date(slot.at).toISOString(),
      post: written({ angle: 'problem', topic: { list: 'problems', line: 'Drips at night' } }),
      askedBy: member.id,
    });
    expect(made).toMatchObject({ created: true });
    linkedinId = made.postId;
    const post = await as(member, 'socialcontent.content.get', { postId: linkedinId });
    expect(post).toMatchObject({
      title: 'Is that drip a leak?',
      network: 'linkedin',
      format: 'text',
      state: 'draft',
      ideaId: idea.id,
      stillNeeds: null,
      placedBy: 'ai',
      angle: 'problem',
      topic: { list: 'problems', line: 'Drips at night' },
    });
    const after = await as(member, 'socialcontent.calendar.get');
    expect(after.posts.map((p: Any) => p.id)).toContain(linkedinId);
    expect(after.open).not.toContainEqual(
      expect.objectContaining({ network: 'linkedin', date: slot.date }),
    );
    expect(
      (await as(member, 'socialcontent.idea.list', { state: 'used' })).ideas.map((i: Any) => i.id),
    ).toContain(idea.id);
    // It's a record like any other, of the add-on's kind.
    const [rec] = await rows<{ name: string; key: string }>(
      admin(),
      sql`select r.name, t.key from app.custom_records r join app.custom_record_types t on t.id = r.type_id
          where r.id = ${linkedinId}`,
    );
    expect(rec).toEqual({ name: 'Is that drip a leak?', key: 'socialcontent_post' });
  });

  it('moves the AI’s post to a better hour on its day, keeping its OK, but never one changed meanwhile', async () => {
    expect(await refused(as(member, 'socialcontent.content.retime', { moves: [] }))).toBe(
      'forbidden',
    );
    const was = await as(member, 'socialcontent.content.approve', { postId: linkedinId });
    expect(was.state).toBe('ready');
    const later = new Date(Date.parse(was.postAt) + 3_600_000).toISOString();
    expect(
      await worker('socialcontent.content.retime', {
        moves: [{ postId: linkedinId, from: later, to: was.postAt }],
      }),
    ).toEqual({ moved: 0 });
    expect(
      await worker('socialcontent.content.retime', {
        moves: [{ postId: linkedinId, from: was.postAt, to: later }],
      }),
    ).toEqual({ moved: 1 });
    const moved = await as(member, 'socialcontent.content.get', { postId: linkedinId });
    expect(Date.parse(moved.postAt)).toBe(Date.parse(later));
    expect(moved).toMatchObject({ state: 'ready', placedBy: 'ai' });
    await worker('socialcontent.content.retime', {
      moves: [{ postId: linkedinId, from: later, to: was.postAt }],
    });
    await as(member, 'socialcontent.content.approve', { postId: linkedinId, ok: false });
  });

  it('OKs a post with everything it needs, and takes the OK back when it changes', async () => {
    const okd = await as(member, 'socialcontent.content.approve', { postId: linkedinId });
    expect(okd).toMatchObject({ state: 'ready' });
    expect(okd.approvedAt).not.toBeNull();
    // Other add-ons read it in Content Creator's brief, with the day the next one goes.
    expect((await as(member, 'socialcontent.brief')).lines).toContainEqual(
      expect.stringMatching(
        /^\d+ posts? (is|are) ready to go, the next on \w{3}, \w{3} \d{1,2}\.$/,
      ),
    );
    const changed = await as(member, 'socialcontent.content.save', {
      postId: linkedinId,
      title: 'Drip or leak?',
      words: 'A drip or a leak? Here’s how to tell.',
    });
    expect(changed).toMatchObject({ title: 'Drip or leak?', state: 'draft', approvedAt: null });
    const [rec] = await rows<{ name: string }>(
      admin(),
      sql`select name from app.custom_records where id = ${linkedinId}`,
    );
    expect(rec!.name).toBe('Drip or leak?');
    // Saving with nothing changed keeps an OK.
    await as(member, 'socialcontent.content.approve', { postId: linkedinId });
    expect(
      await as(member, 'socialcontent.content.save', {
        postId: linkedinId,
        title: 'Drip or leak?',
      }),
    ).toMatchObject({ state: 'ready' });
    expect(
      await as(member, 'socialcontent.content.approve', { postId: linkedinId, ok: false }),
    ).toMatchObject({
      state: 'draft',
    });
  });

  it('won’t OK a post still missing something, and says what', async () => {
    const cal = await as(member, 'socialcontent.calendar.get');
    const slot = cal.open.find((o: Any) => o.network === 'facebook');
    const made = await worker('socialcontent.content.put', {
      network: 'facebook',
      postAt: new Date(slot.at).toISOString(),
      post: written({
        title: 'Winter pipes',
        format: 'photo',
        pictureWay: 'design',
        picture: 'A frozen pipe.',
      }),
    });
    facebookId = made.postId;
    const post = await as(member, 'socialcontent.content.get', { postId: facebookId });
    // Facebook posts go where Settings says, and a picture post waits for its picture.
    expect(post).toMatchObject({ facebookWhere: ['profile', 'page'], pictureState: 'waiting' });
    expect(post.stillNeeds).toMatch(/no picture/);
    expect(await refused(as(member, 'socialcontent.content.approve', { postId: facebookId }))).toBe(
      'socialcontent_post_not_ready',
    );
    // A day that has passed can't be picked to OK it.
    await as(member, 'socialcontent.content.save', { postId: linkedinId, postAt: ago(1) });
    expect(await refused(as(member, 'socialcontent.content.approve', { postId: linkedinId }))).toBe(
      'socialcontent_post_not_ready',
    );
    const set = await as(member, 'socialcontent.content.save', {
      postId: linkedinId,
      postAt: new Date(cal.open.find((o: Any) => o.network === 'linkedin').at).toISOString(),
    });
    // A time a person set is theirs: AI picks never moves it.
    expect(set.placedBy).toBe('person');
    expect(
      await worker('socialcontent.content.retime', {
        moves: [
          {
            postId: linkedinId,
            from: set.postAt,
            to: new Date(Date.parse(set.postAt) + 3_600_000).toISOString(),
          },
        ],
      }),
    ).toEqual({ moved: 0 });
  });

  it('OKs the week: every post ready to go, and says which still need something', async () => {
    const week = await as(member, 'socialcontent.content.approve_week');
    expect(week.approved).toBe(1);
    expect(week.notReady).toEqual([
      expect.objectContaining({
        postId: facebookId,
        title: 'Winter pipes',
        needs: expect.stringMatching(/no picture/),
      }),
    ]);
    expect((await as(member, 'socialcontent.content.get', { postId: linkedinId })).state).toBe(
      'ready',
    );
  });

  it('skips a post so its day is open again, and brings it back', async () => {
    const before = await as(member, 'socialcontent.content.get', { postId: facebookId });
    const skipped = await as(member, 'socialcontent.content.skip', { postId: facebookId });
    expect(skipped.state).toBe('skipped');
    const day = (await as(member, 'socialcontent.calendar.get')).open.filter(
      (o: Any) => o.network === 'facebook',
    );
    expect(day.map((o: Any) => Date.parse(o.at))).toContain(Date.parse(before.postAt));
    expect(await refused(as(member, 'socialcontent.content.approve', { postId: facebookId }))).toBe(
      'socialcontent_post_not_ready',
    );
    expect(
      (await as(member, 'socialcontent.content.skip', { postId: facebookId, skip: false })).state,
    ).toBe('draft');
  });

  it('lets an owner remove a post for good, so its day is open for another (the owner, 11 Nov)', async () => {
    const slot = (await as(member, 'socialcontent.calendar.get')).open.find(
      (o: Any) => o.network === 'linkedin',
    );
    const { postId } = await worker('socialcontent.content.put', {
      network: 'linkedin',
      postAt: new Date(slot.at).toISOString(),
      post: written({ title: 'One to remove' }),
    });
    // LinkedIn's open days: another network may post that day too.
    expect(
      (await as(member, 'socialcontent.calendar.get')).open
        .filter((o: Any) => o.network === 'linkedin')
        .map((o: Any) => o.date),
    ).not.toContain(slot.date);
    // Removing archives its record, which is records.archive's: owners and admins.
    expect(await refused(as(member, 'socialcontent.content.remove', { postId }))).toBe(
      'socialcontent_remove_forbidden',
    );
    expect(await as(owner, 'socialcontent.content.remove', { postId })).toEqual({
      postId,
      openDay: slot.date,
    });
    const after = await as(member, 'socialcontent.calendar.get');
    expect(after.posts.map((p: Any) => p.id)).not.toContain(postId);
    expect(after.open).toContainEqual(
      expect.objectContaining({ network: 'linkedin', date: slot.date }),
    );
    expect(await refused(as(member, 'socialcontent.content.get', { postId }))).toBe('not_found');
    // Kept, archived, as an add-on's records are never deleted.
    const [rec] = await rows<{ archived: boolean }>(
      admin(),
      sql`select archived_at is not null as archived from app.custom_records where id = ${postId}`,
    );
    expect(rec).toEqual({ archived: true });
  });

  it('notes when the calendar was filled, and when it fills again', async () => {
    await worker('socialcontent.calendar.filled', { written: 2 });
    const cal = await as(member, 'socialcontent.calendar.get');
    expect(cal.filledAt).not.toBeNull();
    expect(Date.parse(cal.nextFillAt) - Date.parse(cal.filledAt)).toBe(7 * DAY);
    expect(cal.autoFill).toBe(true);
    const { posts } = await as(member, 'socialcontent.content.list');
    expect(posts.map((p: Any) => p.id)).toEqual(expect.arrayContaining([linkedinId, facebookId]));
  });

  it('stops filling the calendar on its own, and starts again (the owner, 11 Nov)', async () => {
    expect(await refused(as(member, 'socialcontent.settings.save', { autoFill: false }))).toBe(
      'forbidden',
    );
    expect(await as(owner, 'socialcontent.settings.save', { autoFill: false })).toMatchObject({
      autoFill: false,
    });
    const off = await as(member, 'socialcontent.calendar.get');
    expect(off.autoFill).toBe(false);
    expect(off.nextFillAt).toBeNull();
    // Saving something else leaves it off.
    expect((await as(owner, 'socialcontent.settings.save', { plan: {} })).autoFill).toBe(false);
    expect(await as(owner, 'socialcontent.settings.save', { autoFill: true })).toMatchObject({
      autoFill: true,
    });
    const on = await as(member, 'socialcontent.calendar.get');
    expect(on.autoFill).toBe(true);
    expect(on.nextFillAt).not.toBeNull();
  });

  it('says whether the main offer is live, since nothing is written until it is (pick 7b, 11 Nov)', async () => {
    expect((await as(member, 'socialcontent.calendar.get')).offerLive).toBe(false);
    expect((await as(member, 'socialcontent.idea.list')).offerLive).toBe(false);
    await rows(
      admin(),
      sql`insert into app.main_offers (workspace_id, live_version) values (${ws}, 1)
          on conflict (workspace_id) do update set live_version = 1`,
    );
    expect((await as(member, 'socialcontent.calendar.get')).offerLive).toBe(true);
    expect((await as(member, 'socialcontent.idea.list')).offerLive).toBe(true);
    await rows(
      admin(),
      sql`update app.main_offers set live_version = null where workspace_id = ${ws}`,
    );
  });
  it('puts an OK’d post up from the reading computer once its time comes, and only once', async () => {
    expect(
      await refused(as(member, 'socialcontent.post.next', { networks: ['facebook', 'linkedin'] })),
    ).toBe('socialcontent_not_reader');
    // Its time hasn't come.
    expect(
      (await as(owner, 'socialcontent.post.next', { networks: ['facebook', 'linkedin'] })).post,
    ).toBeNull();
    await rows(
      admin(),
      sql`update addon_socialcontent.content set post_at = now() - interval '1 minute'
          where record_id = ${linkedinId}`,
    );
    // Not on a network the extension didn't say it posts on.
    expect(
      (await as(owner, 'socialcontent.post.next', { networks: ['facebook'] })).post,
    ).toBeNull();
    const { post } = await as(owner, 'socialcontent.post.next', {
      networks: ['facebook', 'linkedin'],
      version: '0.132.0',
    });
    expect(post).toMatchObject({
      id: linkedinId,
      network: 'linkedin',
      places: ['feed'],
      text: 'A drip or a leak? Here’s how to tell.\n\n#plumbing',
      files: [],
    });
    // Taken: nobody gets it twice, and nobody changes it while it goes up.
    expect(
      (await as(owner, 'socialcontent.post.next', { networks: ['facebook', 'linkedin'] })).post,
    ).toBeNull();
    expect(
      await refused(as(member, 'socialcontent.content.save', { postId: linkedinId, words: 'x' })),
    ).toBe('socialcontent_post_posting');
    expect(
      await refused(
        as(member, 'socialcontent.post.went', {
          postId: linkedinId,
          went: [{ place: 'feed', posted: true }],
        }),
      ),
    ).toBe('socialcontent_not_reader');
    const went = await as(owner, 'socialcontent.post.went', {
      postId: linkedinId,
      went: [
        {
          place: 'feed',
          posted: true,
          link: 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000001/',
        },
      ],
    });
    expect(went).toMatchObject({
      state: 'posted',
      postLink: 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000001/',
      failure: null,
    });
    expect(went.postedTo).toEqual([
      expect.objectContaining({ place: 'feed', link: expect.stringContaining('linkedin.com') }),
    ]);
    expect(
      await refused(as(member, 'socialcontent.content.post_now', { postId: linkedinId })),
    ).toBe('socialcontent_post_posted');
  });

  it('keeps the places a Facebook post went up, and tries only the rest again with Post it now', async () => {
    const made = await worker('socialcontent.content.put', {
      network: 'facebook',
      post: written({ title: 'Shut-off valve', words: 'Know where your shut-off valve is.' }),
    });
    const id = made.postId;
    const now = await as(member, 'socialcontent.content.post_now', { postId: id });
    expect(now).toMatchObject({ state: 'ready', facebookWhere: ['profile', 'page'] });
    expect(Date.parse(now.postAt)).toBeLessThanOrEqual(Date.now());
    const first = await as(owner, 'socialcontent.post.next', { networks: ['facebook'] });
    expect(first.post).toMatchObject({
      id,
      places: ['profile', 'page'],
      facebookPage: 'https://www.facebook.com/pipedreams',
    });
    const half = await as(owner, 'socialcontent.post.went', {
      postId: id,
      went: [
        { place: 'profile', posted: true, link: null },
        { place: 'page', posted: false, failure: 'Business Suite didn’t show Create post.' },
      ],
    });
    expect(half.state).toBe('failed');
    expect(half.failure).toMatch(/^On your Page: Business Suite/);
    expect(half.postedTo.map((p: Any) => p.place)).toEqual(['profile']);
    // It may have gone up all the same: it's looked for on its own, once, 10 minutes on (the owner, 15 Nov).
    expect(Date.parse(half.lookAt) - Date.now()).toBeGreaterThan(9 * 60_000);
    expect(Date.parse(half.lookAt) - Date.now()).toBeLessThanOrEqual(10 * 60_000);
    // Nobody asked for that look: its window comes in front only while the person is away (decision 120).
    const [onItsOwn] = await rows<{ look_asked: boolean }>(
      admin(),
      sql`select look_asked from addon_socialcontent.content where record_id = ${id}`,
    );
    expect(onItsOwn!.look_asked).toBe(false);
    await as(member, 'socialcontent.content.post_now', { postId: id });
    expect((await as(member, 'socialcontent.content.get', { postId: id })).lookAt).toBeNull();
    const again = await as(owner, 'socialcontent.post.next', { networks: ['facebook'] });
    expect(again.post).toMatchObject({ id, places: ['page'] });
    const done = await as(owner, 'socialcontent.post.went', {
      postId: id,
      went: [{ place: 'page', posted: true, link: 'https://www.facebook.com/pipedreams/posts/1' }],
    });
    expect(done).toMatchObject({
      state: 'posted',
      postLink: 'https://www.facebook.com/pipedreams/posts/1',
    });
    expect(done.postedTo.map((p: Any) => p.place)).toEqual(['profile', 'page']);
  });

  it('puts Facebook last of the posts due at the same time, so the rest never wait behind it (16 Nov)', async () => {
    const make = async (network: 'linkedin' | 'facebook', title: string) =>
      (
        await worker('socialcontent.content.put', {
          network,
          post: written({ title, words: `${title}: a tip.` }),
        })
      ).postId as string;
    // Facebook's was written first, which used to put it first.
    const facebook = await make('facebook', 'Same time on Facebook');
    const linkedin = await make('linkedin', 'Same time on LinkedIn');
    const earlier = await make('facebook', 'Earlier on Facebook');
    const ids = `{${facebook},${linkedin},${earlier}}`;
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'ready',
            post_at = case when record_id = ${earlier} then now() - interval '2 minutes'
                           else now() - interval '1 minute' end,
            approved_at = now(), approved_by = ${member.id}::uuid
          where record_id = any(${ids}::uuid[])`,
    );
    const order: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { post } = await as(owner, 'socialcontent.post.next', {
        networks: ['facebook', 'linkedin'],
      });
      order.push(post.id);
    }
    // Soonest first still: only a tie puts Facebook after the rest.
    expect(order).toEqual([earlier, linkedin, facebook]);
    // Out of the way of the posting tests after this one.
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'skipped', posting_at = null,
            approved_at = null, approved_by = null
          where record_id = any(${ids}::uuid[])`,
    );
  });

  it('redoes posts that went up wrong or didn’t go up, one at a time on each network (the owner, 15 Nov)', async () => {
    const make = async (network: 'linkedin' | 'facebook', title: string) =>
      (
        await worker('socialcontent.content.put', {
          network,
          post: written({ title, words: `${title}: a tip.` }),
        })
      ).postId as string;
    const up = await make('linkedin', 'Went up square');
    const missed = await make('linkedin', 'Never went up');
    const half = await make('facebook', 'Profile only');
    const draft = await make('linkedin', 'Still a draft');
    const hidden = await make('linkedin', 'Missed days ago');
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'posted', post_at = now() - interval '1 day',
            approved_at = now() - interval '2 days', approved_by = ${member.id}::uuid,
            posted_at = now() - interval '1 day', checks_due_at = now() + interval '1 day',
            post_link = 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000009/',
            posted_to = jsonb_build_array(jsonb_build_object('place', 'feed', 'link', null, 'at', now()))
          where record_id = ${up}`,
    );
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'failed', failure = 'LinkedIn didn’t take it.',
            post_at = now() - interval '3 days'
          where record_id = any(${`{${missed},${hidden}}`}::uuid[])`,
    );
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'failed', post_at = now() - interval '1 day',
            failure = 'On your Page: Business Suite didn’t show Create post.',
            posted_to = jsonb_build_array(jsonb_build_object('place', 'profile', 'link', null, 'at', now()))
          where record_id = ${half}`,
    );
    // What didn't go up shows under Lately, so it can be redone, even with nothing up and its day gone.
    const before = await as(member, 'socialcontent.calendar.get');
    expect(before.recent.map((p: Any) => p.id)).toEqual(
      expect.arrayContaining([up, missed, half, hidden]),
    );

    const out = await as(member, 'socialcontent.content.redo', {
      postIds: [up, missed, half, draft],
    });
    expect(out.redone).toBe(3);
    expect(out.notRedone).toEqual([
      { postId: draft, title: 'Still a draft', why: expect.stringMatching(/nothing to redo/) },
    ]);
    const [a, b, c] = await Promise.all(
      [up, missed, half].map((postId) => as(member, 'socialcontent.content.get', { postId })),
    );
    // The one that went up goes up again everywhere: what it had was the old post's.
    expect(a).toMatchObject({
      state: 'ready',
      postedTo: [],
      postedAt: null,
      postLink: null,
      placedBy: 'person',
      failure: null,
    });
    expect(a.approvedAt).not.toBeNull();
    // The second on LinkedIn goes 30 minutes after the first; Facebook's first goes now too.
    expect(b).toMatchObject({ state: 'ready', failure: null });
    expect(Date.parse(b.postAt) - Date.parse(a.postAt)).toBe(30 * 60_000);
    expect(c.postAt).toBe(a.postAt);
    expect(Date.parse(a.postAt)).toBeLessThanOrEqual(Date.now());
    // The one half up keeps where it went, so only the Page is tried again.
    expect(c.postedTo.map((p: Any) => p.place)).toEqual(['profile']);
    const [due] = await rows<{ checks_due_at: unknown }>(
      admin(),
      sql`select checks_due_at from addon_socialcontent.content where record_id = ${up}`,
    );
    expect(due!.checks_due_at).toBeNull();
    // Going up now, it's not redone again until it's done.
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'posting', posting_at = now() where record_id = ${b.id}`,
    );
    const again = await as(member, 'socialcontent.content.redo', { postIds: [missed] });
    expect(again).toMatchObject({ redone: 0, lastAt: null });
    expect(again.notRedone[0].why).toMatch(/going up right now/);
    expect(await refused(as(member, 'socialcontent.content.redo', { postIds: [] }))).toBe(
      'validation',
    );
    // Out of the way of the posting tests after this one.
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'skipped', posting_at = null,
            approved_at = null, approved_by = null
          where record_id = any(${`{${up},${missed},${half},${hidden}}`}::uuid[])`,
    );
  });

  it('puts one back when nothing was pressed, and marks as didn’t post one that never said or waited too long', async () => {
    const make = async (title: string) =>
      (
        await worker('socialcontent.content.put', {
          network: 'linkedin',
          post: written({ title, words: `${title}: a tip.` }),
        })
      ).postId as string;
    const back = await make('Back');
    await as(member, 'socialcontent.content.post_now', { postId: back });
    await as(owner, 'socialcontent.post.next', { networks: ['linkedin'] });
    const waits = await as(owner, 'socialcontent.post.went', {
      postId: back,
      went: [],
      again: true,
      failure: 'LinkedIn warned.',
    });
    expect(waits).toMatchObject({ state: 'ready', failure: null });
    // Taken and never said how it went: it may have gone up, so it isn't tried again on its own.
    await as(owner, 'socialcontent.post.next', { networks: ['linkedin'] });
    await rows(
      admin(),
      sql`update addon_socialcontent.content set posting_at = now() - interval '30 minutes'
          where record_id = ${back}`,
    );
    const late = await make('Late');
    await as(member, 'socialcontent.content.post_now', { postId: late });
    await rows(
      admin(),
      sql`update addon_socialcontent.content set post_at = now() - interval '2 days'
          where record_id = ${late}`,
    );
    expect(
      (await as(owner, 'socialcontent.post.next', { networks: ['linkedin'] })).post,
    ).toBeNull();
    const unsure = await as(member, 'socialcontent.content.get', { postId: back });
    expect(unsure).toMatchObject({ state: 'failed' });
    expect(unsure.failure).toMatch(/may have gone up\. Look on LinkedIn/);
    const tooLate = await as(member, 'socialcontent.content.get', { postId: late });
    expect(tooLate.failure).toMatch(/wasn’t on within a day/);
    // A late answer still counts.
    const said = await as(owner, 'socialcontent.post.went', {
      postId: back,
      went: [{ place: 'feed', posted: true }],
    });
    expect(said.state).toBe('posted');
  });

  it('shows a week or a month by its look: the one with today in it, or with the day named (speed audit, Nov 2026)', async () => {
    const make = async (title: string, set: ReturnType<typeof sql>) => {
      const { postId } = await worker('socialcontent.content.put', {
        network: 'linkedin',
        post: written({ title, words: `${title}: a tip.` }),
      });
      await rows(
        admin(),
        sql`update addon_socialcontent.content set ${set} where record_id = ${postId as string}`,
      );
      return postId as string;
    };
    const { today } = await as(member, 'socialcontent.calendar.get');
    // One in this week, one with no day yet, and one that went up before the month shown.
    const thisWeek = await make('In this week', sql`post_at = now()`);
    const noDay = await make('No day yet', sql`post_at = null`);
    const wentUp = await make(
      'Went up two weeks back',
      sql`state = 'posted', post_at = now() - interval '14 days', posted_at = now() - interval '14 days',
          approved_at = now() - interval '15 days',
          posted_to = jsonb_build_array(jsonb_build_object('place', 'feed', 'link', null, 'at', now()))`,
    );
    const ids = (list: Any[]) => list.map((p) => p.id);

    // A week is 7 days from Monday; a month is the 6 weeks it shows. Neither needs today asked for first.
    const week = await as(member, 'socialcontent.calendar.get', { look: 'week' });
    expect(week).toMatchObject({ today, from: weekStartOf(today), days: 7 });
    expect(ids(week.posts)).toContain(thisWeek);
    expect(ids(week.undated)).toContain(noDay);
    expect(ids(week.recent)).toContain(wentUp);
    const month = await as(member, 'socialcontent.calendar.get', { look: 'month' });
    expect(month).toMatchObject({ today, from: monthGridFrom(today), days: 42 });

    // It answers what asking for those days does, each post in its own list.
    for (const byLook of [week, month]) {
      const byDays = await as(member, 'socialcontent.calendar.get', {
        from: byLook.from,
        days: byLook.days,
      });
      expect(byLook.posts).toEqual(byDays.posts);
      expect(byLook.undated).toEqual(byDays.undated);
      expect(byLook.recent).toEqual(byDays.recent);
    }

    // With a day named, it's the week or month with that day in it.
    const later = addDays(today, 40);
    expect(
      await as(member, 'socialcontent.calendar.get', { look: 'week', from: later }),
    ).toMatchObject({ today, from: weekStartOf(later), days: 7 });
    expect(
      await as(member, 'socialcontent.calendar.get', { look: 'month', from: later }),
    ).toMatchObject({ today, from: monthGridFrom(later), days: 42 });
    await as(owner, 'socialcontent.content.remove_many', { postIds: [thisWeek, noDay, wentUp] });
  });

  it('acts on many picked posts: OKs, hides and shows, deletes, and redoes any number (the owner, 15 Nov)', async () => {
    const make = async (title: string, set: ReturnType<typeof sql>) => {
      const { postId } = await worker('socialcontent.content.put', {
        network: 'linkedin',
        post: written({ title, words: `${title}: a tip.` }),
      });
      await rows(
        admin(),
        sql`update addon_socialcontent.content set ${set} where record_id = ${postId as string}`,
      );
      return postId as string;
    };
    const soon = sql`post_at = now() + interval '3 days'`;
    const a = await make('Picked one', soon);
    const b = await make('Picked two', soon);
    const up = await make(
      'Went up last week',
      sql`state = 'posted', post_at = now() - interval '7 days', posted_at = now() - interval '7 days',
          approved_at = now() - interval '8 days',
          posted_to = jsonb_build_array(jsonb_build_object('place', 'feed', 'link', null, 'at', now()))`,
    );

    // OK: only the ones waiting for an OK.
    const ok = await as(member, 'socialcontent.content.approve_many', { postIds: [a, b, up] });
    expect(ok.approved).toBe(2);
    expect(ok.notApproved).toEqual([
      {
        postId: up,
        title: 'Went up last week',
        why: expect.stringMatching(/isn’t waiting for an OK/),
      },
    ]);
    expect((await as(member, 'socialcontent.content.get', { postId: a })).state).toBe('ready');

    // Hide: kept under Hidden, and one not up yet is skipped, so it never goes up while hidden.
    expect(await as(member, 'socialcontent.content.hide', { postIds: [a, up] })).toEqual({
      changed: 2,
      notChanged: [],
    });
    const hidden = await as(member, 'socialcontent.content.get', { postId: a });
    expect(hidden).toMatchObject({ hidden: true, state: 'skipped', approvedAt: null });
    expect(await as(member, 'socialcontent.content.get', { postId: up })).toMatchObject({
      hidden: true,
      state: 'posted',
    });
    // Hiding it again changes nothing.
    expect((await as(member, 'socialcontent.content.hide', { postIds: [a] })).changed).toBe(0);
    // The Calendar still has it, marked, so its Hidden filter can show it.
    const cal = await as(member, 'socialcontent.calendar.get', { days: 7 });
    expect(cal.posts.find((p: Any) => p.id === a)).toMatchObject({ hidden: true });
    // The Pick menu's picks across any date: hidden ones only under everything and Hidden.
    const pick = async (which: string) =>
      (await as(member, 'socialcontent.content.pick', { which })).posts.map((p: Any) => p.id);
    expect(await pick('hidden')).toEqual(expect.arrayContaining([a, up]));
    expect(await pick('all')).toEqual(expect.arrayContaining([a, b, up]));
    expect(await pick('okd')).toContain(b);
    expect(await pick('okd')).not.toContain(a);
    expect(await pick('past')).not.toContain(up);
    // Showing it again brings a skipped one back as waiting for an OK.
    expect(
      (await as(member, 'socialcontent.content.hide', { postIds: [a], hide: false })).changed,
    ).toBe(1);
    expect(await as(member, 'socialcontent.content.get', { postId: a })).toMatchObject({
      hidden: false,
      state: 'draft',
    });
    expect(await pick('waiting')).toContain(a);

    // Delete: owners and admins, and one that went up comes off the Calendar too.
    expect(
      await refused(as(member, 'socialcontent.content.remove_many', { postIds: [a, up] })),
    ).toBe('socialcontent_remove_forbidden');
    expect(await as(owner, 'socialcontent.content.remove_many', { postIds: [a, up] })).toEqual({
      removed: 2,
      notRemoved: [],
    });
    expect(await refused(as(member, 'socialcontent.content.get', { postId: up }))).toBe(
      'not_found',
    );

    // Redo has no 30 cap now: the screens send any number, up to 500 at a time.
    const many = Array.from({ length: 31 }, () => randomUUID());
    const redo = await as(member, 'socialcontent.content.redo', { postIds: many });
    expect(redo.redone).toBe(0);
    expect(redo.notRedone).toHaveLength(31);
    expect(
      await refused(
        as(member, 'socialcontent.content.hide', {
          postIds: Array.from({ length: 501 }, () => randomUUID()),
        }),
      ),
    ).toBe('validation');
    // Out of the way of the posting tests after this one.
    await as(member, 'socialcontent.content.hide', { postIds: [b] });
  });

  it('marks a post that didn’t post as posted, or looks for it on the network (the owner, 15 Nov)', async () => {
    const failed = async (network: 'linkedin' | 'facebook', title: string, extra = sql``) => {
      const { postId } = await worker('socialcontent.content.put', {
        network,
        post: written({ title, words: `${title}: a tip.` }),
      });
      await rows(
        admin(),
        sql`update addon_socialcontent.content set state = 'failed', failure = 'It didn’t show it going up.',
              post_at = now() - interval '1 hour' ${extra}
            where record_id = ${postId as string}`,
      );
      return postId as string;
    };
    const one = await failed('linkedin', 'Marked by hand');
    const two = await failed('linkedin', 'Another one');

    // Mark as posted: a link goes with one post, and has to be that network's.
    expect(
      await refused(
        as(member, 'socialcontent.content.mark_posted', {
          postIds: [one, two],
          link: 'https://www.linkedin.com/feed/update/urn:li:activity:1/',
        }),
      ),
    ).toBe('socialcontent_link_one');
    expect(
      await refused(
        as(member, 'socialcontent.content.mark_posted', {
          postIds: [one],
          link: 'https://www.facebook.com/pipedreams/posts/9',
        }),
      ),
    ).toBe('socialcontent_link_elsewhere');
    const link = 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000042/';
    const marked = await as(member, 'socialcontent.content.mark_posted', { postIds: [one], link });
    expect(marked).toEqual({ marked: 1, notMarked: [] });
    const got = await as(member, 'socialcontent.content.get', { postId: one });
    expect(got).toMatchObject({ state: 'posted', postLink: link, failure: null, lookAt: null });
    expect(got.postedTo).toEqual([{ place: 'feed', link, at: expect.any(String), comment: null }]);
    // Its numbers are read from about its time, as with any post that went up with a link.
    const [due] = await rows<{ checks_due_at: unknown }>(
      admin(),
      sql`select checks_due_at from addon_socialcontent.content where record_id = ${one}`,
    );
    expect(due!.checks_due_at).not.toBeNull();
    // Only one that didn't post can be.
    const again = await as(member, 'socialcontent.content.mark_posted', { postIds: [one] });
    expect(again.notMarked[0].why).toMatch(/Only a post that didn’t post/);

    // Check if it posted: the reading computer looks where it hadn't gone up, by its first words.
    const half = await failed(
      'facebook',
      'Half up',
      sql`, facebook_where = '{profile,page}',
          posted_to = jsonb_build_array(jsonb_build_object('place', 'profile', 'link', null, 'at', now()))`,
    );
    expect(await as(member, 'socialcontent.content.look', { postIds: [half, one] })).toEqual({
      asked: 1,
      notAsked: [
        { postId: one, title: 'Marked by hand', why: expect.stringMatching(/didn’t post/) },
      ],
    });
    expect((await as(member, 'socialcontent.content.get', { postId: half })).lookAt).not.toBeNull();
    // Only the reading computer takes the look.
    expect(
      await refused(as(member, 'socialcontent.post.look_next', { networks: ['facebook'] })),
    ).toBe('socialcontent_not_reader');
    const look = await as(owner, 'socialcontent.post.look_next', { networks: ['facebook'] });
    expect(look.post).toMatchObject({
      id: half,
      network: 'facebook',
      places: ['page'],
      facebookPage: 'https://www.facebook.com/pipedreams',
      // A person asked: its window comes in front for the look right away (the owner, 18 Nov).
      asked: true,
    });
    expect(look.post.text).toMatch(/^Half up: a tip\./);
    // Handed out, it's put off half an hour.
    expect(
      (await as(owner, 'socialcontent.post.look_next', { networks: ['facebook'] })).post,
    ).toBeNull();
    const found = await as(owner, 'socialcontent.post.looked', {
      postId: half,
      found: [{ place: 'page', link: 'https://www.facebook.com/pipedreams/posts/2' }],
    });
    expect(found).toMatchObject({ state: 'posted', failure: null, lookAt: null });
    expect(found.postedTo.map((p: Any) => p.place)).toEqual(['profile', 'page']);
    const [answered] = await rows<{ look_asked: boolean }>(
      admin(),
      sql`select look_asked from addon_socialcontent.content where record_id = ${half}`,
    );
    expect(answered!.look_asked).toBe(false);

    // Not found: it stays as didn't post, saying when it looked; couldn't look: it says why.
    await as(member, 'socialcontent.content.look', { postIds: [two] });
    expect(
      (await as(owner, 'socialcontent.post.look_next', { networks: ['linkedin'] })).post.id,
    ).toBe(two);
    const missing = await as(owner, 'socialcontent.post.looked', { postId: two, found: [] });
    expect(missing).toMatchObject({ state: 'failed', lookAt: null, lookFailure: null });
    expect(missing.lookedAt).not.toBeNull();
    await as(member, 'socialcontent.content.look', { postIds: [two] });
    // A look left over from posting, not asked for, says so to the extension.
    await rows(
      admin(),
      sql`update addon_socialcontent.content set look_asked = false where record_id = ${two}`,
    );
    expect(
      (await as(owner, 'socialcontent.post.look_next', { networks: ['linkedin'] })).post,
    ).toMatchObject({ id: two, asked: false });
    const couldnt = await as(owner, 'socialcontent.post.looked', {
      postId: two,
      found: [],
      failure: 'LinkedIn showed its sign-in page.',
    });
    expect(couldnt).toMatchObject({
      state: 'failed',
      lookFailure: 'LinkedIn showed its sign-in page.',
    });
    // Out of the way of the posting tests after this one.
    await rows(
      admin(),
      sql`update addon_socialcontent.content set state = 'skipped', look_due_at = null where record_id = ${two}`,
    );
  });

  it('won’t put a video up before its video is added (part 10), and says whose computer posts', async () => {
    const reel = await worker('socialcontent.content.put', {
      network: 'instagram',
      post: written({ title: 'Reel idea', format: 'video', pictureWay: 'own' }),
    });
    expect(
      await refused(as(member, 'socialcontent.content.post_now', { postId: reel.postId })),
    ).toBe('socialcontent_post_not_ready');
    const shown = await as(member, 'socialcontent.content.get', { postId: reel.postId });
    expect(shown.stillNeeds).toMatch(/no video yet/);
    const cal = await as(member, 'socialcontent.calendar.get');
    expect(cal.postsOn).toEqual(['facebook', 'linkedin', 'instagram', 'threads', 'x']);
    expect(cal.poster).toMatchObject({ mine: false, version: '0.132.0' });
    expect(cal.poster.seenAt).not.toBeNull();
    expect((await as(owner, 'socialcontent.calendar.get')).poster.mine).toBe(true);
  });

  it('reads its own posts’ numbers 2 and 7 days on, and keeps one that did well for the Playbook (part 11)', async () => {
    const link = 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000001/';
    const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
    // Going up set its first read for 2 days on.
    const [due] = await rows<{ checks_due_at: string | Date }>(
      admin(),
      sql`select checks_due_at from addon_socialcontent.content where record_id = ${linkedinId}`,
    );
    expect(new Date(due!.checks_due_at).getTime() - Date.now()).toBeGreaterThan(1.9 * DAY);
    expect(await refused(as(member, 'socialcontent.own.next', { networks: ['linkedin'] }))).toBe(
      'socialcontent_not_reader',
    );
    expect(
      (await as(owner, 'socialcontent.own.next', { networks: ['facebook', 'linkedin'] })).check,
    ).toBeNull();
    const upAgo = async (days: number) =>
      rows(
        admin(),
        sql`update addon_socialcontent.content
              set posted_to = ${JSON.stringify([{ place: 'feed', link, at: ago(days) }])}::jsonb,
                  post_at = ${ago(days)}::timestamptz, posted_at = ${ago(days)}::timestamptz,
                  checks_due_at = now() - interval '1 minute'
            where record_id = ${linkedinId}`,
      );
    await upAgo(2.1);
    // Not on a network the extension didn't say it reads.
    expect(
      (await as(owner, 'socialcontent.own.next', { networks: ['facebook'] })).check,
    ).toBeNull();
    const { check } = await as(owner, 'socialcontent.own.next', { networks: ['linkedin'] });
    expect(check).toEqual({
      id: linkedinId,
      network: 'linkedin',
      read: 'd2',
      places: [{ place: 'feed', link }],
      text: 'A drip or a leak? Here’s how to tell.\n\n#plumbing',
    });
    // Handed out: put off, so it isn't read twice at once.
    expect(
      (await as(owner, 'socialcontent.own.next', { networks: ['linkedin'] })).check,
    ).toBeNull();
    expect(
      await refused(
        as(member, 'socialcontent.own.read', { postId: linkedinId, read: 'd2', reads: [] }),
      ),
    ).toBe('socialcontent_not_reader');
    const d2 = await as(owner, 'socialcontent.own.read', {
      postId: linkedinId,
      read: 'd2',
      reads: [
        { place: 'feed', likes: 12, comments: 3 },
        // A place it never went up in is left out.
        { place: 'page', likes: 999 },
      ],
    });
    expect(d2.numbers).toEqual({
      feed: { d2: expect.objectContaining({ days: 2, views: null, likes: 12, comments: 3 }) },
    });
    expect(d2.doneWell).toBeNull();
    // Read once: a second answer for the same read changes nothing.
    const twice = await as(owner, 'socialcontent.own.read', {
      postId: linkedinId,
      read: 'd2',
      reads: [{ place: 'feed', likes: 500 }],
    });
    expect(twice.numbers.feed.d2.likes).toBe(12);
    // It shows in the Calendar's Went up lately, with its numbers.
    const cal = await as(member, 'socialcontent.calendar.get');
    expect(cal.recent.map((p: Any) => p.id)).toContain(linkedinId);

    // Others the business posted on LinkedIn before, with their 7-day numbers: what it's weighed against.
    for (let i = 0; i < 5; i++) {
      const other = await worker('socialcontent.content.put', {
        network: 'linkedin',
        post: written({ title: `Older tip ${i}`, words: `Older tip ${i}.` }),
      });
      const at = ago(30 - i);
      await rows(
        admin(),
        sql`update addon_socialcontent.content
              set state = 'posted', post_at = ${at}::timestamptz, posted_at = ${at}::timestamptz,
                  approved_at = ${at}::timestamptz,
                  posted_to = ${JSON.stringify([{ place: 'feed', link: `${link}${i}`, at }])}::jsonb,
                  numbers = ${JSON.stringify({ feed: { d7: { at, days: 7, views: null, likes: 9, comments: 1, shares: null } } })}::jsonb
            where record_id = ${other.postId}`,
      );
    }
    await upAgo(7.1);
    const late = await as(owner, 'socialcontent.own.next', { networks: ['linkedin'] });
    expect(late.check).toMatchObject({ id: linkedinId, read: 'd7' });
    const d7 = await as(owner, 'socialcontent.own.read', {
      postId: linkedinId,
      read: 'd7',
      reads: [{ place: 'feed', likes: 50, comments: 5, shares: 2 }],
    });
    expect(d7.numbers.feed.d7).toMatchObject({ days: 7, likes: 50, comments: 5, shares: 2 });
    expect(d7.doneWell).toMatchObject({ place: 'feed', on: 'engagement' });
    expect(d7.doneWell.times).toBeGreaterThan(2);
    const [heard] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.events
          where workspace_id = ${ws} and event_type = 'socialcontent.content.done_well'`,
    );
    expect(heard!.n).toBe(1);
    // Both reads in: nothing more is due.
    const [after] = await rows<{ checks_due_at: Date | null }>(
      admin(),
      sql`select checks_due_at from addon_socialcontent.content where record_id = ${linkedinId}`,
    );
    expect(after!.checks_due_at).toBeNull();
  });
});

describe('Your link (the owner, 24 Nov)', () => {
  const written = (over: Record<string, unknown> = {}) => ({
    title: 'Book a check-up',
    format: 'text',
    hook: null,
    words: 'Winter is hard on pipes. Book a check-up, link in the first comment.',
    hashtags: [],
    slides: [],
    script: null,
    picture: null,
    pictureWay: 'own',
    ...over,
  });

  it('lets owners and admins set the link and where it goes, and shows it to everyone on the Playbook', async () => {
    expect(
      await refused(as(member, 'socialcontent.link.save', { link: 'pipedreams.example' })),
    ).toBe('forbidden');
    expect(await refused(as(owner, 'socialcontent.link.save', { link: 'call us maybe' }))).toBe(
      'socialcontent_link_not_a_link',
    );
    const seen = await as(member, 'socialcontent.playbook.get');
    expect(seen).toMatchObject({ link: null, mayManage: false });
    expect(seen.linkPlaces).toMatchObject({ instagram: 'bio', facebook: 'post' });
    const placed = await as(owner, 'socialcontent.link.save', {
      places: { facebook: 'comment', linkedin: 'comment' },
    });
    expect(placed).toMatchObject({ link: null, carried: 0 });
    expect(placed.places).toMatchObject({
      facebook: 'comment',
      linkedin: 'comment',
      instagram: 'bio',
    });
    expect((await as(owner, 'socialcontent.playbook.get')).mayManage).toBe(true);
  });

  it('won’t OK a post that points to a link there isn’t, and gives it the link once one is added', async () => {
    const fb = (
      await worker('socialcontent.content.put', {
        network: 'facebook',
        post: written(),
        postAt: new Date(Date.now() + 3 * DAY).toISOString(),
      })
    ).postId;
    const plain = (
      await worker('socialcontent.content.put', {
        network: 'linkedin',
        post: written({ title: 'Drips', words: 'A drip a second is 3,000 gallons a year.' }),
        postAt: new Date(Date.now() + 3 * DAY).toISOString(),
      })
    ).postId;
    expect((await as(member, 'socialcontent.content.get', { postId: fb })).stillNeeds).toMatch(
      /no link yet/,
    );
    expect(await refused(as(member, 'socialcontent.content.approve', { postId: fb }))).not.toBe(
      'went through',
    );
    const saved = await as(owner, 'socialcontent.link.save', { link: 'pipedreams.example/book' });
    expect(saved).toMatchObject({ link: 'https://pipedreams.example/book' });
    expect(saved.carried).toBeGreaterThanOrEqual(1);
    const got = await as(member, 'socialcontent.content.get', { postId: fb });
    // Its words say the first comment, so that's where it goes.
    expect(got).toMatchObject({ linkPlace: 'comment', stillNeeds: null });
    expect((await as(member, 'socialcontent.content.get', { postId: plain })).linkPlace).toBeNull();
    const cal = await as(member, 'socialcontent.calendar.get');
    expect(cal.link).toBe('https://pipedreams.example/book');
    // Changed on the post's sheet: in the post itself.
    expect(
      (await as(member, 'socialcontent.content.save', { postId: fb, linkPlace: 'post' })).linkPlace,
    ).toBe('post');
    await as(member, 'socialcontent.content.save', { postId: fb, linkPlace: 'comment' });
  });

  it('hands the extension the link as the first comment, and keeps whether it went', async () => {
    const [row] = await rows<{ id: string }>(
      admin(),
      sql`select record_id as id from addon_socialcontent.content
          where workspace_id = ${ws} and link_place = 'comment' and network = 'facebook' limit 1`,
    );
    const id = row!.id;
    await as(member, 'socialcontent.content.save', { postId: id, facebookWhere: ['profile'] });
    await as(member, 'socialcontent.content.post_now', { postId: id });
    const { post } = await as(owner, 'socialcontent.post.next', { networks: ['facebook'] });
    expect(post).toMatchObject({ id, comment: 'https://pipedreams.example/book', chain: [] });
    expect(post.text).not.toContain('pipedreams.example');
    const went = await as(owner, 'socialcontent.post.went', {
      postId: id,
      went: [{ place: 'profile', posted: true, link: null, comment: false }],
    });
    expect(went.state).toBe('posted');
    expect(went.postedTo).toEqual([expect.objectContaining({ place: 'profile', comment: false })]);
  });

  it('puts it in the post’s words, or as the last reply of a chain on X', async () => {
    await as(owner, 'socialcontent.link.save', { places: { x: 'comment' } });
    const inPost = (
      await worker('socialcontent.content.put', {
        network: 'linkedin',
        post: written({ title: 'Book now', words: 'Book a check-up at the link below.' }),
      })
    ).postId;
    await as(owner, 'socialcontent.link.save', { places: { linkedin: 'post' } });
    await rows(
      admin(),
      sql`update addon_socialcontent.content set link_place = 'post' where record_id = ${inPost}`,
    );
    await as(member, 'socialcontent.content.post_now', { postId: inPost });
    const li = (await as(owner, 'socialcontent.post.next', { networks: ['linkedin'] })).post;
    expect(li).toMatchObject({ id: inPost, comment: null });
    expect(li.text).toBe('Book a check-up at the link below.\n\nhttps://pipedreams.example/book');
    await as(owner, 'socialcontent.post.went', {
      postId: inPost,
      went: [{ place: 'feed', posted: true, link: null }],
    });
    const onX = (
      await worker('socialcontent.content.put', {
        network: 'x',
        post: written({ title: 'X', words: 'Pipes freeze at 20°F. Link in the reply below.' }),
      })
    ).postId;
    await rows(
      admin(),
      sql`update addon_socialcontent.content set link_place = 'comment' where record_id = ${onX}`,
    );
    await as(member, 'socialcontent.content.post_now', { postId: onX });
    const x = (await as(owner, 'socialcontent.post.next', { networks: ['x'] })).post;
    expect(x).toMatchObject({ id: onX, comment: null });
    expect(x.chain.at(-1)).toBe('https://pipedreams.example/book');
    await as(owner, 'socialcontent.post.went', {
      postId: onX,
      went: [{ place: 'feed', posted: true, link: null }],
    });
  });

  it('lets owners and admins pick how its pictures look, and shows the words a drawn picture can have changed (design tools, part 6)', async () => {
    expect(
      await refused(as(member, 'socialcontent.settings.save', { pictureLook: { logo: 'never' } })),
    ).toBe('forbidden');
    expect(
      await refused(
        as(owner, 'socialcontent.settings.save', { pictureLook: { layouts: ['list', 'quote'] } }),
      ),
    ).toBe('validation');
    // Unset is the logo in a corner, and the brand kit's font: Lora draws as classic.
    await rows(
      admin(),
      sql`update app.workspaces
          set settings = jsonb_set(coalesce(settings, '{}'), '{look}',
            coalesce(settings->'look', '{}') || '{"font": {"name": "Lora", "at": "2026-11-27T12:00:00.000Z"}}')
          where id = ${ws}`,
    );
    const unset = await as(owner, 'socialcontent.settings.save', {});
    expect(unset).toMatchObject({
      pictureLook: { logo: 'corner', fonts: null, layouts: null },
      kit: { font: 'Lora', fontAs: 'classic', logo: false },
    });
    const saved = await as(owner, 'socialcontent.settings.save', {
      pictureLook: {
        logo: 'last',
        fonts: ['loud', 'modern'],
        layouts: ['clean', 'list', 'framed'],
      },
    });
    expect(saved.pictureLook).toEqual({
      logo: 'last',
      fonts: ['modern', 'loud'],
      layouts: ['clean', 'list', 'framed'],
    });
    // Only what's given changes; null follows the brand kit again.
    const back = await as(owner, 'socialcontent.settings.save', { pictureLook: { fonts: null } });
    expect(back.pictureLook).toEqual({ ...saved.pictureLook, fonts: null });
    const [kept] = await rows<{ picture_look: unknown }>(
      admin(),
      sql`select picture_look from addon_socialcontent.settings where workspace_id = ${ws}`,
    );
    expect(kept!.picture_look).toEqual({
      logo: 'last',
      fonts: null,
      layouts: ['clean', 'list', 'framed'],
    });
    await as(owner, 'socialcontent.settings.save', {
      pictureLook: { logo: 'corner', layouts: null },
    });

    // A drawn carousel's words, to change by hand; none on one whose words OpenAI made.
    const drawn = (
      await worker('socialcontent.content.put', {
        network: 'instagram',
        postAt: new Date(Date.now() + 2 * DAY).toISOString(),
        post: written({
          title: 'Three signs',
          format: 'carousel',
          pictureWay: 'design',
          slides: [
            { heading: 'Three signs', body: 'Know them early.' },
            { heading: 'Drips', body: 'A drip a second adds up.' },
          ],
        }),
      })
    ).postId;
    const designed = {
      font: 'modern',
      pages: [
        {
          layout: 'list',
          kicker: null,
          heading: 'Three signs',
          body: null,
          items: ['Drips', 'Stains'],
          mark: null,
          footer: null,
        },
        {
          layout: 'clean',
          kicker: 'Last',
          heading: 'Call us',
          body: 'Today.',
          items: [],
          mark: null,
          footer: 'Pipe Dreams',
        },
      ],
    };
    await rows(
      admin(),
      sql`update addon_socialcontent.content
          set picture_state = 'made', design = ${JSON.stringify(designed)}::jsonb
          where record_id = ${drawn}`,
    );
    const shown = async () =>
      (await as(member, 'socialcontent.calendar.get')).posts.find((p: Any) => p.id === drawn);
    expect((await shown()).pictureWords).toEqual([
      expect.objectContaining({
        layout: 'list',
        heading: 'Three signs',
        items: ['Drips', 'Stains'],
      }),
      expect.objectContaining({ layout: 'clean', kicker: 'Last', footer: 'Pipe Dreams' }),
    ]);
    expect((await shown()).ownPhotoId).toBeNull();
    await rows(
      admin(),
      sql`update addon_socialcontent.content
          set design = design || '{"graphic": {"tried": true, "passed": true}}'::jsonb
          where record_id = ${drawn}`,
    );
    expect((await shown()).pictureWords).toBeNull();
  });
});
