/**
 * Social Outreach: Waiting for you (docs/outreach.md, decisions 40 and 42). One list of what waits for the person:
 * replies handed over, messages to OK, steps the extension needs them for, and friend requests that are theirs to
 * decide (every request lately that Today doesn't list to confirm, so none is on neither). A need is the same need
 * when noted again, stays quiet a week after Let it go, and clears when its step is noted; a message that didn't go
 * becomes one. Each is on its profile's network and links there: the link given on it, else their page. Approve all leaves the messages that wait one at a time, and Today counts them the same way. A press
 * that waited keeps its moment. The Live tab and the team view count what waits as the list does.
 */
import { rows, sql } from '@hfos/db/client';
import { workspaceMemberships } from '@hfos/db/schema';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTOMATION_DEFAULTS } from '../../src/addons/outreach/automation';
import { PLAYBOOK_TEMPLATES } from '../../src/addons/outreach/playbooks';
import { oneByOne, RETRIED_WHY } from '../../src/addons/outreach/waiting';
import { checkedAs, outreachBusiness, refused, runAs } from './outreach-fixture';

const admin = () => testDbs().admin.db;
const MIN = 60_000;
const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms);
const fb = (username: string) => ({
  id: null,
  username,
  url: `https://www.facebook.com/${username}`,
});

type Item = {
  kind: 'reply' | 'message' | 'need' | 'request';
  send?: { sendId: string; name: string; handedOver: boolean; needsYou: string | null };
  need?: {
    needId: string;
    step: string;
    platform: string;
    name: string;
    url: string | null;
    text: string | null;
    why: string;
  };
  request?: { profileId: string; name: string; held: string | null; why: string[] };
};
const named = (items: Item[]) =>
  items.map((i) => `${i.kind}: ${i.send?.name ?? i.need?.name ?? i.request?.name ?? '?'}`);

let owner: TestUser;
let member: TestUser;

beforeAll(async () => {
  [owner, member] = await Promise.all([
    createTestUser('outw-owner', { fullName: 'Morgan Owner' }),
    createTestUser('outw-member', { fullName: 'Riley Member' }),
  ]);
}, 60_000);
afterAll(closeTestDbs);

/** A business with the owner and member in it, and the CRM demos playbook in use unless asked not to. */
async function business(name: string, playbook = true): Promise<string> {
  const ws = await outreachBusiness(owner, name);
  await admin()
    .insert(workspaceMemberships)
    .values({ workspaceId: ws, userId: member.id, role: 'member' });
  if (playbook) {
    const crm = PLAYBOOK_TEMPLATES.crm_demos;
    await runAs(owner, ws, 'outreach.playbook.save', {
      name: crm.name,
      template: 'crm_demos',
      details: crm.details,
    });
  }
  return ws;
}

const profileOf = async (ws: string, username: string) => {
  const [p] = await rows<{ id: string }>(
    admin(),
    sql`select id from addon_outreach.profiles where workspace_id = ${ws} and username = ${username}`,
  );
  return p!.id;
};
/**
 * When someone asked, moved back: a request the AI hasn't read yet waits off the list for a day with a playbook in use
 * (decision 136), then shows, saying so.
 */
const askedAgo = (ws: string, username: string, ms: number) =>
  rows(
    admin(),
    sql`update addon_outreach.friends f set since = ${new Date(Date.now() - ms).toISOString()}::timestamptz
        from addon_outreach.profiles p
        where p.id = f.profile_id and p.workspace_id = ${ws} and p.username = ${username}`,
  );
const intro = (ws: string, username: string, line: string) =>
  rows(
    admin(),
    sql`update addon_outreach.profiles set intro = array[${line}]
        where workspace_id = ${ws} and username = ${username}`,
  );
/**
 * A step handed to the person before decision 200. One Today's list takes back (a request, a confirm, a like before a
 * request, a comment on a post kept) goes again on its own now, off Steps it needs you for, so those still on it are
 * ones handed over before (and messages and comments that may have gone).
 */
const handedBefore = (needId: string) =>
  rows(admin(), sql`update addon_outreach.needs set retry_at = null where id = ${needId}`);
const events = async (ws: string, type: string) =>
  (
    await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.events where workspace_id = ${ws} and event_type = ${type}`,
    )
  )[0]!.n;
const requests = (
  u: TestUser,
  ws: string,
  people: { username: string; name: string; mutual?: number }[],
  at?: Date,
) =>
  runAs(
    u,
    ws,
    'outreach.friends.save',
    {
      list: 'requests',
      people: people.map((p) => ({
        profile: fb(p.username),
        name: p.name,
        mutualFriends: p.mutual ?? null,
      })),
    },
    at,
  );

describe('Waiting for you', () => {
  let ws: string;
  const waiting = (u: TestUser = owner, items = true) =>
    runAs(u, ws, 'outreach.waiting', { items });
  const list = async (u: TestUser = owner) => named((await waiting(u)).items as Item[]);
  let dana: string;
  let ana: string;
  let eli: string;
  let opener: { sendId: string };
  let reply: { sendId: string };

  beforeAll(async () => {
    ws = await business('Outreach Waiting Co');
    await runAs(owner, ws, 'outreach.automation.save', {
      settings: { ...AUTOMATION_DEFAULTS, sending: 'steps', replies: 'simple' },
    });
    await runAs(owner, ws, 'outreach.wheels.end', { userId: owner.id });
    // A first message to someone who accepted two days ago, waiting for an OK.
    await runAs(
      owner,
      ws,
      'outreach.touch.save',
      { kind: 'friend_request', profile: fb('dana.reyes.4'), name: 'Dana Reyes' },
      ago(3 * DAY),
    );
    dana = await profileOf(ws, 'dana.reyes.4');
    await rows(
      admin(),
      sql`update addon_outreach.friends set state = 'friends', since = now() - interval '2 days'
          where workspace_id = ${ws} and user_id = ${owner.id} and profile_id = ${dana}`,
    );
    opener = await runAs(owner, ws, 'outreach.send.queue', {
      profileId: dana,
      kind: 'opener',
      text: 'Hi Dana! How do you keep track of customers?',
    });
    // A reply to someone asking for a refund: handed over, with why.
    await runAs(owner, ws, 'outreach.chats.collect', {
      chats: [
        {
          name: 'Ana Moss',
          thread: { id: '4001', encrypted: false },
          profile: fb('ana.moss.3'),
          messages: [{ fromMe: false, text: 'Can I get a refund?', at: new Date().toISOString() }],
        },
      ],
    });
    ana = await profileOf(ws, 'ana.moss.3');
    const [chat] = await rows<{ id: string }>(
      admin(),
      sql`select id from addon_outreach.file_chats where workspace_id = ${ws} and profile_id = ${ana}`,
    );
    reply = await runAs(owner, ws, 'outreach.send.queue', {
      profileId: ana,
      kind: 'reply',
      chatId: chat!.id,
      text: 'Sure, let me look into it.',
      simple: true,
    });
    // Someone the extension couldn't send a friend request to.
    await runAs(owner, ws, 'outreach.friend.set', {
      profile: fb('eli.brook.2'),
      name: 'Eli Brook',
      keep: false,
    });
    eli = await profileOf(ws, 'eli.brook.2');
  }, 60_000);

  it('lists each kind once, in order, and counts them', async () => {
    const noted = await runAs(owner, ws, 'outreach.need.note', {
      step: 'friend_request',
      profileId: eli,
      name: 'Eli Brook',
      url: 'https://www.facebook.com/eli.brook.2',
      why: 'couldn’t find “Add friend”',
    });
    // It goes again on its own (decision 200), and nobody hears of it: here, one handed over before that.
    expect(noted).toEqual({ needId: expect.any(String), fresh: false });
    await handedBefore(noted.needId);
    await requests(owner, ws, [
      { username: 'rowan.vale.4', name: 'Rowan Vale', mutual: 6 },
      { username: 'kit.morrow.8', name: 'Kit Morrow', mutual: 0 },
      { username: 'sage.hill.1', name: 'Sage Hill' },
      { username: 'lane.park.5', name: 'Lane Park' },
      { username: 'quinn.ray.6', name: 'Quinn Ray', mutual: 6 },
    ]);
    // Rowan fits well: Today's to confirm. Quinn fits well but is on Don't pitch: theirs to decide.
    await intro(ws, 'rowan.vale.4', 'Owner at Vale Roofing');
    await intro(ws, 'quinn.ray.6', 'Owner at Ray Painting');
    await runAs(owner, ws, 'outreach.friend.set', {
      profileId: await profileOf(ws, 'quinn.ray.6'),
      dontPitch: true,
    });
    // Sage asked three weeks ago; Lane is set aside.
    await rows(
      admin(),
      sql`update addon_outreach.friends f set since = now() - interval '21 days'
          from addon_outreach.profiles p
          where p.id = f.profile_id and p.workspace_id = ${ws} and p.username = 'sage.hill.1'`,
    );
    await runAs(owner, ws, 'outreach.request.set_aside', {
      profileId: await profileOf(ws, 'lane.park.5'),
    });
    // Kit asked two days ago and the AI hasn't read them yet: they show, saying so.
    await askedAgo(ws, 'kit.morrow.8', 2 * DAY);
    // The member's own of each kind are theirs: Jo, whom the AI read and isn't sure of.
    await requests(member, ws, [{ username: 'jo.west.2', name: 'Jo West' }]);
    await checkedAs(member, ws, await profileOf(ws, 'jo.west.2'), {
      fit: 'maybe',
      why: ['Paints houses'],
      request: { answer: 'ask', why: 'Paints houses, but nothing says they’d buy' },
    });
    await handedBefore(
      (
        await runAs(member, ws, 'outreach.need.note', {
          step: 'warm_up',
          profileId: dana,
          name: 'Dana Reyes',
          url: null,
          why: 'couldn’t find “Like”',
        })
      ).needId,
    );

    expect(await list()).toEqual([
      'reply: Ana Moss',
      'message: Dana Reyes',
      'need: Eli Brook',
      // The newest first: Kit asked two days ago.
      'request: Quinn Ray',
      'request: Kit Morrow',
    ]);
    const all = await waiting();
    const handed = (all.items as Item[]).find((i) => i.kind === 'reply')!.send!;
    expect(handed).toMatchObject({ handedOver: true, needsYou: expect.any(String) });
    const quinn = (all.items as Item[]).find((i) => i.request?.name === 'Quinn Ray')!.request!;
    expect(quinn.held).toBe('dont_pitch');
    const kit = (all.items as Item[]).find((i) => i.request?.name === 'Kit Morrow')!.request!;
    expect(kit).toMatchObject({ held: null, why: ['The AI hasn’t read their profile yet'] });
    expect(all.kinds).toMatchObject({
      reply: { count: 1 },
      message: { count: 1 },
      need: { count: 1 },
      request: { count: 2 },
    });
    expect(all.count).toBe(5);
    expect(all).toMatchObject({ pushes: 'bundled', hours: AUTOMATION_DEFAULTS.hours });
    // The counts alone, the same.
    const counts = await waiting(owner, false);
    expect(counts).toMatchObject({ count: 5, items: [] });
    expect(counts.kinds).toEqual(all.kinds);
    expect(await list(member)).toEqual(['need: Dana Reyes', 'request: Jo West']);
    expect(
      ((await waiting(member)).items as Item[]).find((i) => i.kind === 'request')!.request!.why,
    ).toEqual(['The AI isn’t sure: Paints houses, but nothing says they’d buy']);
    // Rowan is on Today, so not here.
    const today = await runAs(owner, ws, 'outreach.today', {});
    expect(
      today.items
        .filter((i: { kind: string }) => i.kind === 'confirm')
        .map((i: { name: string }) => i.name),
    ).toEqual(['Rowan Vale']);
  });

  it('keeps a step noted again as the same need, and quiet a week after Let it go', async () => {
    const before = await events(ws, 'outreach.need.noted');
    const need = ((await waiting()).items as Item[]).find((i) => i.kind === 'need')!.need!;
    const again = await runAs(owner, ws, 'outreach.need.note', {
      step: 'friend_request',
      profileId: eli,
      name: 'Eli Brook',
      url: null,
      why: 'Facebook showed a different page',
    });
    expect(again).toEqual({ needId: need.needId, fresh: false });
    expect(await events(ws, 'outreach.need.noted')).toBe(before);
    // Seen again, it goes again on its own the next day (decision 200), off Steps till then, with the newest why.
    expect(await list()).not.toContain('need: Eli Brook');
    const [kept] = await rows<{ why: string; retry_at: string }>(
      admin(),
      sql`select why, retry_at from addon_outreach.needs where id = ${need.needId}`,
    );
    expect(kept!.why).toBe('Facebook showed a different page');
    expect(new Date(kept!.retry_at).getTime()).toBeGreaterThan(Date.now() + 19 * 60 * MIN);

    expect(
      await runAs(owner, ws, 'outreach.need.clear', { needId: need.needId, how: 'dismissed' }),
    ).toEqual({ needId: need.needId, state: 'dismissed' });
    expect(await list()).not.toContain('need: Eli Brook');
    // Let go: the same step for them within the week keeps nothing.
    expect(
      await runAs(owner, ws, 'outreach.need.note', {
        step: 'friend_request',
        profileId: eli,
        name: 'Eli Brook',
        url: null,
        why: 'couldn’t find “Add friend”',
      }),
    ).toEqual({ needId: null, fresh: false });
    // Cleared already, or someone else's: not found.
    expect(
      await refused(runAs(owner, ws, 'outreach.need.clear', { needId: need.needId, how: 'done' })),
    ).toBe('not_found');
    const theirs = ((await waiting(member)).items as Item[]).find((i) => i.kind === 'need')!.need!;
    expect(
      await refused(
        runAs(owner, ws, 'outreach.need.clear', { needId: theirs.needId, how: 'done' }),
      ),
    ).toBe('not_found');
    // Someone not kept here, or a post not on their list: not found.
    const elsewhere = await business('Outreach Waiting Elsewhere Co', false);
    const stranger = (
      await runAs(owner, elsewhere, 'outreach.friend.set', {
        profile: fb('zed.far.1'),
        name: 'Zed Far',
        keep: true,
      })
    ).profileId as string;
    expect(
      await refused(
        runAs(owner, ws, 'outreach.need.note', {
          step: 'confirm',
          profileId: stranger,
          name: 'Zed Far',
          url: null,
          why: 'couldn’t find “Confirm”',
        }),
      ),
    ).toBe('not_found');
    expect(
      await refused(
        runAs(owner, ws, 'outreach.need.note', {
          step: 'comment',
          profileId: eli,
          postId: crypto.randomUUID(),
          name: 'Eli Brook',
          url: null,
          why: 'couldn’t find the box to comment in',
        }),
      ),
    ).toBe('not_found');
  });

  it('goes again on its own the day after it didn’t, off Steps, and is let go after five days of tries', async () => {
    // Decision 200 (the owner's Steps of 3 Dec 2026): never handed to the person, as the extension can do it.
    const kit = await profileOf(ws, 'kit.morrow.8');
    const confirm = {
      step: 'confirm',
      profileId: kit,
      name: 'Kit Morrow',
      url: null,
      why: 'couldn’t find “Confirm”',
    } as const;
    const before = await events(ws, 'outreach.need.noted');
    const first = await runAs(owner, ws, 'outreach.need.note', confirm);
    expect(first).toEqual({ needId: expect.any(String), fresh: false });
    expect(await events(ws, 'outreach.need.noted')).toBe(before);
    expect(await list()).not.toContain('need: Kit Morrow');
    const retried = async () =>
      (
        (await runAs(owner, ws, 'outreach.today', {})).items as {
          kind: string;
          name: string;
          why: string[];
          retry?: { needId: string };
        }[]
      ).find((i) => i.name === 'Kit Morrow' && i.retry);
    // Not till its time comes, the next day: then first on Today's list, saying why.
    expect(await retried()).toBeUndefined();
    const due = (createdAgo = '0 days') =>
      rows(
        admin(),
        sql`update addon_outreach.needs set retry_at = now() - interval '1 minute',
              created_at = now() - ${createdAgo}::interval where id = ${first.needId}`,
      );
    await due();
    const item = await retried();
    expect(item).toMatchObject({ kind: 'confirm', retry: { needId: first.needId } });
    expect(item!.why[0]).toBe(RETRIED_WHY);
    // It didn't go again: the next day once more, still off Steps, and still nobody hears of it.
    expect(await runAs(owner, ws, 'outreach.need.note', confirm)).toEqual({
      needId: first.needId,
      fresh: false,
    });
    expect(await retried()).toBeUndefined();
    expect(await list()).not.toContain('need: Kit Morrow');
    // Five days of tries, and it still didn't go: let go on its own, said in the day's feed, and quiet after.
    await due('6 days');
    const cleared = await events(ws, 'outreach.need.cleared');
    expect(await runAs(owner, ws, 'outreach.need.note', confirm)).toEqual({
      needId: null,
      fresh: false,
    });
    expect(await events(ws, 'outreach.need.cleared')).toBe(cleared + 1);
    const [gone] = await rows<{ state: string }>(
      admin(),
      sql`select state from addon_outreach.needs where id = ${first.needId}`,
    );
    expect(gone!.state).toBe('dismissed');
    const [line] = await rows<{ kind: string; line: string }>(
      admin(),
      sql`select kind, line from addon_outreach.live_steps
          where workspace_id = ${ws} and user_id = ${owner.id} order by at desc limit 1`,
    );
    expect(line).toEqual({
      kind: 'passed',
      line: 'Let go of answering Kit Morrow’s request on Facebook: it didn’t go in 5 days of tries (couldn’t find “Confirm”).',
    });
    expect(await runAs(owner, ws, 'outreach.need.note', confirm)).toEqual({
      needId: null,
      fresh: false,
    });
    expect(await list()).not.toContain('need: Kit Morrow');
    // Confirm pressed: it's done.
    await runAs(owner, ws, 'outreach.friend.note', {
      answer: 'confirm',
      profile: fb('kit.morrow.8'),
      name: 'Kit Morrow',
    });
    expect(await list()).not.toContain('request: Kit Morrow');
  });

  it('clears a need when its step is noted: a friend request by profile, a comment by its post', async () => {
    const noor = (
      await runAs(owner, ws, 'outreach.friend.set', {
        profile: fb('noor.haddad.2'),
        name: 'Noor Haddad',
        keep: false,
      })
    ).profileId as string;
    const [one, two] = await rows<{ id: string; url: string }>(
      admin(),
      sql`insert into addon_outreach.posts (workspace_id, user_id, profile_id, url, body, found, seen_at)
          values (${ws}, ${owner.id}, ${noor}, 'https://www.facebook.com/groups/77/posts/1/', 'Any CRM tips?', 'find', now()),
                 (${ws}, ${owner.id}, ${noor}, 'https://www.facebook.com/groups/77/posts/2/', 'Who does follow-ups?', 'find', now())
          returning id, url`,
    );
    for (const post of [one!, two!])
      await handedBefore(
        (
          await runAs(owner, ws, 'outreach.need.note', {
            step: 'comment',
            profileId: noor,
            postId: post.id,
            name: 'Noor Haddad',
            url: post.url,
            why: 'Facebook didn’t take the comment',
          })
        ).needId,
      );
    await handedBefore(
      (
        await runAs(owner, ws, 'outreach.need.note', {
          step: 'friend_request',
          profileId: noor,
          name: 'Noor Haddad',
          url: null,
          why: 'couldn’t find “Add friend”',
        })
      ).needId,
    );
    expect((await list()).filter((n) => n === 'need: Noor Haddad')).toHaveLength(3);
    await runAs(owner, ws, 'outreach.touch.save', {
      kind: 'comment',
      profile: fb('noor.haddad.2'),
      name: 'Noor Haddad',
      postUrl: one!.url,
    });
    const left = ((await waiting()).items as Item[]).filter((i) => i.need?.name === 'Noor Haddad');
    expect(left.map((i) => i.need!.step).sort()).toEqual(['comment', 'friend_request']);
    await runAs(owner, ws, 'outreach.touch.save', {
      kind: 'friend_request',
      profile: fb('noor.haddad.2'),
      name: 'Noor Haddad',
    });
    const after = ((await waiting()).items as Item[]).filter((i) => i.need?.name === 'Noor Haddad');
    expect(after.map((i) => i.need!.step)).toEqual(['comment']);
  });

  it('clears a comment with no post kept by its link, links only on its network, and waits from when it arrived', async () => {
    const ivy = (
      await runAs(owner, ws, 'outreach.friend.set', {
        profile: fb('ivy.stone.3'),
        name: 'Ivy Stone',
        keep: false,
      })
    ).profileId as string;
    const postUrl = 'https://www.facebook.com/groups/77/posts/9/';
    // Noted offline three hours ago, with no post kept.
    const noted = await runAs(
      owner,
      ws,
      'outreach.need.note',
      { step: 'comment', profileId: ivy, name: 'Ivy Stone', url: postUrl, why: 'no comment box' },
      ago(3 * 60 * MIN),
    );
    const [kept] = await rows<{ seen_at: Date; created_at: Date }>(
      admin(),
      sql`select seen_at, created_at from addon_outreach.needs where id = ${noted.needId}`,
    );
    expect(Date.now() - new Date(kept!.seen_at).getTime()).toBeGreaterThan(2 * 60 * MIN);
    // It began to wait when it reached HandsFreeOS: the bundled push takes it for new.
    expect(Date.now() - new Date(kept!.created_at).getTime()).toBeLessThan(5 * MIN);
    // A link on no network of theirs isn't kept: their page on Facebook is.
    const elsewhere = await runAs(owner, ws, 'outreach.need.note', {
      step: 'warm_up',
      profileId: ivy,
      name: 'Ivy Stone',
      url: 'https://example.com/ivy',
      why: 'couldn’t find “Like”',
    });
    await handedBefore(elsewhere.needId);
    const shown = ((await waiting()).items as Item[]).filter((i) => i.need?.name === 'Ivy Stone');
    expect(shown.find((i) => i.need!.needId === elsewhere.needId)!.need).toMatchObject({
      platform: 'facebook',
      url: 'https://www.facebook.com/ivy.stone.3',
    });
    // The comment's post, kept as its link.
    expect(shown.find((i) => i.need!.needId === noted.needId)!.need!.url).toBe(postUrl);
    await runAs(owner, ws, 'outreach.touch.save', {
      kind: 'comment',
      profile: fb('ivy.stone.3'),
      name: 'Ivy Stone',
      postUrl,
    });
    const left = ((await waiting()).items as Item[]).filter((i) => i.need?.name === 'Ivy Stone');
    expect(left.map((i) => i.need!.step)).toEqual(['warm_up']);
  });

  it('links each step on its own network: Alignable’s keeps its link, and one kept with none opens their page', async () => {
    const page = 'https://www.alignable.com/springfield-il/lane-landscaping-co';
    const lane = (
      await runAs(owner, ws, 'outreach.friend.set', {
        platform: 'alignable',
        profile: { id: null, username: 'lane-landscaping-co', url: page },
        name: 'Lane Landscaping Co',
        keep: false,
      })
    ).profileId as string;
    const noted = await runAs(owner, ws, 'outreach.need.note', {
      step: 'friend_request',
      profileId: lane,
      name: 'Lane Landscaping Co',
      url: page,
      why: 'couldn’t find Connect on their page',
    });
    await handedBefore(noted.needId);
    const shown = async () =>
      ((await waiting()).items as Item[]).find((i) => i.need?.needId === noted.needId)!.need!;
    expect(await shown()).toMatchObject({
      step: 'friend_request',
      platform: 'alignable',
      url: page,
    });
    // One kept with no link, as every network's but Facebook's were till now: it opens their page, on Alignable.
    await rows(admin(), sql`update addon_outreach.needs set url = null where id = ${noted.needId}`);
    expect(await shown()).toMatchObject({ platform: 'alignable', url: page });
    // Seen again with a link on another network: their page is kept instead.
    await runAs(owner, ws, 'outreach.need.note', {
      step: 'friend_request',
      profileId: lane,
      name: 'Lane Landscaping Co',
      url: 'https://www.facebook.com/lane.landscaping',
      why: 'couldn’t find Connect on their page',
    });
    const [kept] = await rows<{ url: string | null }>(
      admin(),
      sql`select url from addon_outreach.needs where id = ${noted.needId}`,
    );
    expect(kept!.url).toBe(page);
    await runAs(owner, ws, 'outreach.need.clear', { needId: noted.needId, how: 'dismissed' });
  });

  it('keeps a press that waited at its moment: the extension couldn’t again after it, so it stays', async () => {
    const lee = (
      await runAs(owner, ws, 'outreach.friend.set', {
        profile: fb('lee.ford.7'),
        name: 'Lee Ford',
        keep: false,
      })
    ).profileId as string;
    const noted = await runAs(
      owner,
      ws,
      'outreach.need.note',
      { step: 'warm_up', profileId: lee, name: 'Lee Ford', url: null, why: 'couldn’t find “Like”' },
      ago(2 * 60 * MIN),
    );
    await handedBefore(noted.needId);
    // Seen again after the person pressed I did it on a phone with no signal.
    await runAs(
      owner,
      ws,
      'outreach.need.note',
      { step: 'warm_up', profileId: lee, name: 'Lee Ford', url: null, why: 'couldn’t find “Like”' },
      ago(30 * MIN),
    );
    expect(
      await runAs(
        owner,
        ws,
        'outreach.need.clear',
        { needId: noted.needId, how: 'done' },
        ago(60 * MIN),
      ),
    ).toEqual({ needId: noted.needId, state: 'open' });
    const [still] = await rows<{ state: string }>(
      admin(),
      sql`select state from addon_outreach.needs where id = ${noted.needId}`,
    );
    expect(still!.state).toBe('open');
    expect(
      await runAs(owner, ws, 'outreach.need.clear', { needId: noted.needId, how: 'done' }),
    ).toEqual({ needId: noted.needId, state: 'done' });
  });

  it('makes a message that didn’t go a need, with its words', async () => {
    await runAs(owner, ws, 'outreach.touch.save', {
      kind: 'friend_request',
      profile: fb('fern.ash.9'),
      name: 'Fern Ash',
    });
    const fern = await profileOf(ws, 'fern.ash.9');
    const s = await runAs(owner, ws, 'outreach.send.queue', {
      profileId: fern,
      kind: 'opener',
      text: 'Hi Fern!',
    });
    await runAs(owner, ws, 'outreach.send.approve', { sends: [{ sendId: s.sendId }] });
    await runAs(owner, ws, 'outreach.send.done', {
      sendId: s.sendId,
      sent: false,
      why: 'couldn’t find the box to write in',
    });
    const need = ((await waiting()).items as Item[]).find(
      (i) => i.need?.name === 'Fern Ash',
    )!.need!;
    expect(need).toMatchObject({
      step: 'message',
      text: 'Hi Fern!',
      why: 'couldn’t find the box to write in',
      // No chat with them yet: their page, on their network.
      platform: 'facebook',
      url: 'https://www.facebook.com/fern.ash.9',
    });
    // Sent by hand: noted, and done.
    await runAs(owner, ws, 'outreach.touch.save', {
      kind: 'message',
      profile: fb('fern.ash.9'),
      name: 'Fern Ash',
    });
    expect(await list()).not.toContain('need: Fern Ash');
  });

  it('leaves replies handed over out of Approve all, and Today counts Approve all the same', async () => {
    // Today lists Ana's reply from her chat, read as a likely prospect's.
    await rows(
      admin(),
      sql`update addon_outreach.file_chats set read_state = 'read', prospect = true, last_from_me = false,
            last_at = now() where workspace_id = ${ws} and profile_id = ${ana}`,
    );
    const today = await runAs(owner, ws, 'outreach.today', {});
    const sends = today.items
      .map(
        (i: { send: { state: string; handedOver: boolean; needsYou: string | null } | null }) =>
          i.send,
      )
      .filter(Boolean);
    expect(sends.some((s: { handedOver: boolean }) => s.handedOver)).toBe(true);
    const counted = sends.filter(
      (s: { state: string; handedOver: boolean; needsYou: string | null }) =>
        s.state === 'waiting' && !oneByOne(s),
    ).length;
    const ok = await runAs(owner, ws, 'outreach.send.approve', {});
    expect(ok.approved).toEqual([opener.sendId]);
    expect(ok.approved).toHaveLength(counted);
    expect(await list()).toContain('reply: Ana Moss');
    expect(await list()).not.toContain('message: Dana Reyes');
    // Named in an Approve all (the phone's, `partial`, any build) it's passed over too; named among others, refused.
    expect(
      (
        await runAs(owner, ws, 'outreach.send.approve', {
          sends: [{ sendId: reply.sendId }],
          partial: true,
        })
      ).approved,
    ).toEqual([]);
    expect(
      await refused(
        runAs(owner, ws, 'outreach.send.approve', {
          sends: [{ sendId: reply.sendId }, { sendId: opener.sendId }],
        }),
      ),
    ).toBe('outreach_send_one_by_one');
    expect(await list()).toContain('reply: Ana Moss');
    // Named alone, it's OK'd.
    expect(
      (await runAs(owner, ws, 'outreach.send.approve', { sends: [{ sendId: reply.sendId }] }))
        .approved,
    ).toEqual([reply.sendId]);
    expect(await list()).not.toContain('reply: Ana Moss');
  });

  it('sets a request aside until they ask again; a press that waited never hides a newer request', async () => {
    const jamie = 'jamie.cole.3';
    await requests(owner, ws, [{ username: jamie, name: 'Jamie Cole' }]);
    const id = await profileOf(ws, jamie);
    await checkedAs(owner, ws, id, {
      fit: 'maybe',
      why: ['Owns a cafe'],
      request: { answer: 'ask', why: 'Owns a cafe' },
    });
    // Pressed before they asked (it waited on a phone): it stays.
    expect(
      await runAs(owner, ws, 'outreach.request.set_aside', { profileId: id }, ago(30 * MIN)),
    ).toEqual({ profileId: id });
    expect(await list()).toContain('request: Jamie Cole');
    await runAs(owner, ws, 'outreach.request.set_aside', { profileId: id });
    expect(await list()).not.toContain('request: Jamie Cole');
    // Turned down on Facebook, then they ask again: back.
    await runAs(owner, ws, 'outreach.friend.note', {
      answer: 'delete',
      profile: fb(jamie),
      name: 'Jamie Cole',
    });
    expect(await refused(runAs(owner, ws, 'outreach.request.set_aside', { profileId: id }))).toBe(
      'not_found',
    );
    await requests(owner, ws, [{ username: jamie, name: 'Jamie Cole' }]);
    expect(await list()).toContain('request: Jamie Cole');
  });

  it('counts the same on the Live tab and the team view', async () => {
    const mine = await waiting(owner, false);
    const theirs = await waiting(member, false);
    expect((await runAs(owner, ws, 'outreach.live', {})).waiting).toBe(mine.count);
    const team = await runAs(owner, ws, 'outreach.live.team', {});
    const of = (u: TestUser) =>
      team.people.find((p: { userId: string }) => p.userId === u.id)?.waiting;
    expect(of(owner)).toBe(mine.count);
    expect(of(member)).toBe(theirs.count);
  });
});

describe('Retry on any step (decision 145)', () => {
  type TodayRow = {
    kind: string;
    name: string;
    why: string[];
    retry?: { needId: string; at: string };
  };
  const stepsOf = async (ws: string, u: TestUser = owner) =>
    ((await runAs(u, ws, 'outreach.waiting', {})).items as Item[])
      .filter((i) => i.kind === 'need')
      .map((i) => i.need!.name)
      .sort();
  const todayOf = async (ws: string) =>
    (await runAs(owner, ws, 'outreach.today', {})).items as TodayRow[];
  const keep = async (ws: string, username: string, name: string) =>
    (await runAs(owner, ws, 'outreach.friend.set', { profile: fb(username), name, keep: false }))
      .profileId as string;

  it('puts a request back on Today for the next go, off the list meanwhile, and hands it back if it can’t go', async () => {
    const ws = await business('Outreach Retry Co');
    const sky = await keep(ws, 'sky.lane.5', 'Sky Lane');
    const noted = await runAs(
      owner,
      ws,
      'outreach.need.note',
      {
        step: 'friend_request',
        profileId: sky,
        name: 'Sky Lane',
        url: null,
        why: 'Facebook didn’t take it',
      },
      ago(2 * MIN),
    );
    await handedBefore(noted.needId);
    expect(await stepsOf(ws)).toEqual(['Sky Lane']);
    // Someone else's isn't theirs to try again.
    expect(
      await refused(runAs(member, ws, 'outreach.need.retry', { needIds: [noted.needId] })),
    ).toBe('not_found');

    expect(await runAs(owner, ws, 'outreach.need.retry', {})).toMatchObject({
      retried: [{ needId: noted.needId }],
      passed: 0,
    });
    // Off Steps it needs you for, and not counted, while it's on Today's list: first, saying why.
    expect(await stepsOf(ws)).toEqual([]);
    expect((await runAs(owner, ws, 'outreach.waiting', { items: false })).kinds.need.count).toBe(0);
    const item = (await todayOf(ws)).find((i) => i.name === 'Sky Lane')!;
    expect(item).toMatchObject({ kind: 'friend_request', retry: { needId: noted.needId } });
    expect(item.why[0]).toBe(RETRIED_WHY);
    // On Today already: not put back twice.
    expect(
      await refused(runAs(owner, ws, 'outreach.need.retry', { needIds: [noted.needId] })),
    ).toBe('not_found');

    // It couldn't go again: it goes again on its own the next day (decision 200), off Steps, quietly.
    const before = await events(ws, 'outreach.need.noted');
    expect(
      await runAs(owner, ws, 'outreach.need.note', {
        step: 'friend_request',
        profileId: sky,
        name: 'Sky Lane',
        url: null,
        why: 'Facebook didn’t take it',
      }),
    ).toEqual({ needId: noted.needId, fresh: false });
    expect(await events(ws, 'outreach.need.noted')).toBe(before);
    expect(await stepsOf(ws)).toEqual([]);
    expect((await todayOf(ws)).find((i) => i.name === 'Sky Lane')?.retry).toBeUndefined();
    // Waiting for its next try, it isn't the person's to press Retry on.
    expect(
      await refused(runAs(owner, ws, 'outreach.need.retry', { needIds: [noted.needId] })),
    ).toBe('not_found');

    // Its time came, and it went: done.
    await rows(
      admin(),
      sql`update addon_outreach.needs set retry_at = now() - interval '1 minute' where id = ${noted.needId}`,
    );
    expect((await todayOf(ws)).find((i) => i.name === 'Sky Lane')?.retry).toMatchObject({
      needId: noted.needId,
    });
    await runAs(owner, ws, 'outreach.touch.save', {
      kind: 'friend_request',
      profile: fb('sky.lane.5'),
      name: 'Sky Lane',
    });
    expect(await stepsOf(ws)).toEqual([]);
    expect((await todayOf(ws)).find((i) => i.name === 'Sky Lane')).toBeUndefined();
  });

  it('waits again on its own once it’s been on Today a few days, and isn’t offered to someone on Don’t pitch', async () => {
    const ws = await business('Outreach Retry Later Co');
    const [ivy, jo] = [
      await keep(ws, 'ivy.reed.3', 'Ivy Reed'),
      await keep(ws, 'jo.park.6', 'Jo Park'),
    ];
    for (const [profileId, name] of [
      [ivy, 'Ivy Reed'],
      [jo, 'Jo Park'],
    ] as const)
      await runAs(
        owner,
        ws,
        'outreach.need.note',
        { step: 'friend_request', profileId, name, url: null, why: 'couldn’t find “Add friend”' },
        ago(MIN),
      );
    await runAs(owner, ws, 'outreach.need.retry', {});
    // Ivy was put back four days ago: she waits for the person again.
    await rows(
      admin(),
      sql`update addon_outreach.needs set retry_at = now() - interval '4 days'
          where workspace_id = ${ws} and profile_id = ${ivy}`,
    );
    // Jo is on Don't pitch now: not offered, and off the list till it waits again.
    await rows(
      admin(),
      sql`update addon_outreach.profiles set dont_pitch = true where workspace_id = ${ws} and id = ${jo}`,
    );
    expect(await stepsOf(ws)).toEqual(['Ivy Reed']);
    const names = (await todayOf(ws)).filter((i) => i.retry).map((i) => i.name);
    expect(names).toEqual([]);
  });

  it('sends a message again through its send, and leaves it for a press when the extension retries after an update', async () => {
    const ws = await business('Outreach Retry Sends Co');
    await runAs(owner, ws, 'outreach.automation.save', {
      settings: { ...AUTOMATION_DEFAULTS, sending: 'steps' },
    });
    await runAs(owner, ws, 'outreach.wheels.end', { userId: owner.id });
    await runAs(owner, ws, 'outreach.touch.save', {
      kind: 'friend_request',
      profile: fb('lou.hart.4'),
      name: 'Lou Hart',
    });
    const lou = await profileOf(ws, 'lou.hart.4');
    const s = await runAs(owner, ws, 'outreach.send.queue', {
      profileId: lou,
      kind: 'opener',
      text: 'Hi Lou!',
    });
    await runAs(owner, ws, 'outreach.send.approve', { sends: [{ sendId: s.sendId }] });
    await runAs(owner, ws, 'outreach.send.done', {
      sendId: s.sendId,
      sent: false,
      why: 'couldn’t find the box to write in',
    });
    const confirmer = await keep(ws, 'max.cole.1', 'Max Cole');
    await handedBefore(
      (
        await runAs(owner, ws, 'outreach.need.note', {
          step: 'confirm',
          profileId: confirmer,
          name: 'Max Cole',
          url: null,
          why: 'couldn’t find “Confirm”',
        })
      ).needId,
    );
    expect(await stepsOf(ws)).toEqual(['Lou Hart', 'Max Cole']);
    // The extension's own Retry all after an update: the confirm goes back on Today, the message waits for a press.
    const auto = await runAs(owner, ws, 'outreach.need.retry', { sends: false });
    expect(auto.retried).toHaveLength(1);
    expect(await stepsOf(ws)).toEqual(['Lou Hart']);
    expect((await todayOf(ws)).find((i) => i.name === 'Max Cole')).toMatchObject({
      kind: 'confirm',
      retry: { needId: auto.retried[0].needId },
    });
    // The person's Retry all: the message goes again, OK'd as it was.
    const pressed = await runAs(owner, ws, 'outreach.need.retry', {});
    expect(pressed).toMatchObject({ passed: 0 });
    expect(pressed.retried).toHaveLength(1);
    expect(await stepsOf(ws)).toEqual([]);
    const [again] = await rows<{ state: string; text: string }>(
      admin(),
      sql`select state, text from addon_outreach.sends
          where workspace_id = ${ws} and profile_id = ${lou} and id <> ${s.sendId}`,
    );
    expect(again).toEqual({ state: 'approved', text: 'Hi Lou!' });
  });
});

describe('friend requests to decide', () => {
  it('has every request Today doesn’t: with no playbook, a good fit is the person’s', async () => {
    const ws = await business('Outreach No Playbook Co', false);
    await requests(owner, ws, [{ username: 'ari.lake.2', name: 'Ari Lake', mutual: 14 }]);
    await rows(
      admin(),
      sql`insert into addon_outreach.groups (workspace_id, platform, platform_id, url, name)
          values (${ws}, 'facebook', '88', 'https://www.facebook.com/groups/88/', 'Lakeside Owners')`,
    );
    await rows(
      admin(),
      sql`update addon_outreach.profiles set group_id = (select id from addon_outreach.groups
            where workspace_id = ${ws}) where workspace_id = ${ws} and username = 'ari.lake.2'`,
    );
    const got = await runAs(owner, ws, 'outreach.waiting', {});
    expect(got.items).toHaveLength(1);
    expect(got.items[0].request).toMatchObject({
      name: 'Ari Lake',
      fit: 'good',
      held: 'no_playbook',
    });
    expect(
      (await runAs(owner, ws, 'outreach.today', {})).items.filter(
        (i: { kind: string }) => i.kind === 'confirm',
      ),
    ).toEqual([]);
  });

  it('leaves out the good fits past the most Today lists at once: Today confirms them on a later day', async () => {
    const ws = await business('Outreach Many Requests Co');
    const people = Array.from({ length: 21 }, (_, i) => ({
      username: `sam.shop.${String(i).padStart(2, '0')}`,
      name: `Sam Shop ${String(i).padStart(2, '0')}`,
      mutual: 2,
    }));
    await requests(owner, ws, people);
    await rows(
      admin(),
      sql`update addon_outreach.profiles set intro = array['Owner at a shop'] where workspace_id = ${ws}`,
    );
    const today = await runAs(owner, ws, 'outreach.today', {});
    const confirmed = today.items.filter((i: { kind: string }) => i.kind === 'confirm');
    expect(confirmed).toHaveLength(20);
    const got = await runAs(owner, ws, 'outreach.waiting', {});
    expect(got.items).toEqual([]);
    expect(got.count).toBe(0);
  });
});

describe('a friend request accepted', () => {
  it('clears the need to send it once their friends list has them, but one noted after that look', async () => {
    const ws = await business('Outreach Accepted Co', false);
    const opal = (
      await runAs(owner, ws, 'outreach.friend.set', {
        profile: fb('opal.reed.3'),
        name: 'Opal Reed',
        keep: false,
      })
    ).profileId as string;
    const need = (u: TestUser) =>
      runAs(u, ws, 'outreach.need.note', {
        step: 'friend_request',
        profileId: opal,
        name: 'Opal Reed',
        url: null,
        why: 'couldn’t find “Add friend”',
      });
    const needs = async (u: TestUser) =>
      ((await runAs(u, ws, 'outreach.waiting', {})).items as Item[]).flatMap((i) =>
        i.need ? [`${i.need.step}: ${i.need.name}`] : [],
      );
    const friends = (u: TestUser, at?: Date) =>
      runAs(
        u,
        ws,
        'outreach.friends.save',
        { list: 'friends', people: [{ profile: fb('opal.reed.3'), name: 'Opal Reed' }] },
        at,
      );
    await handedBefore((await need(owner)).needId);
    await handedBefore((await need(member)).needId);
    // A look at the friends list from before the need leaves it open (Waiting for you hides it all the same, as
    // they're friends now).
    const cleared = await events(ws, 'outreach.need.cleared');
    await friends(owner, ago(MIN));
    expect(await events(ws, 'outreach.need.cleared')).toBe(cleared);
    await friends(owner);
    expect(await needs(owner)).toEqual([]);
    expect(await events(ws, 'outreach.need.cleared')).toBe(cleared + 1);
    // The member's own need is theirs, till their list has Opal.
    expect(await needs(member)).toEqual(['friend_request: Opal Reed']);
    await friends(member);
    expect(await needs(member)).toEqual([]);
  });
});
