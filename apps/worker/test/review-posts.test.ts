/**
 * A customer's new 5-star review as a social post (docs/socialcontent.md, "Posts from 5-star reviews"; docs/designstudio.md,
 * "A 5-star review as a post"), on the real database with the scripted stand-in for the AI, Design Studio and AI Social
 * Media Content Creator both on. What's worth holding:
 *
 *   - a public 5-star review with words is drawn on the Customer review template, a page in each size the plan's
 *     networks take, kept in Your pictures, and handed to Content Creator, which writes a thank-you post for each
 *     network with posts in the plan, around the picture in its size, waiting for an OK;
 *   - the writer is told to thank them, never to copy the review out;
 *   - asked again, nothing is written twice;
 *   - fewer stars, a private one, the main offer not live yet, or the switch off: nothing is drawn or written.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { designAddon } from '@hfos/core/addons/design/manifest';
import { socialcontentAddon } from '@hfos/core/addons/socialcontent/manifest';
import { socialcontentAddonServer } from '@hfos/core/addons/socialcontent/server';
import { addonRef, executeCommand, type AddonManifest, type CommandDef } from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, testDbs } from '@hfos/db/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setDesignFontSource } from '../src/addons/design/files';
import { scriptedAi } from '../src/ai/scripted';
import { admin, drain, makeWorld, post, run, type World } from './booking-world';

let w: World;
/** Every ask the post writer was sent. */
const written: string[] = [];

const WORDS =
  'Our furnace quit on the coldest night of the year. They came out within the hour, fixed it, and charged exactly what they quoted. Could not be happier!';

/** The stand-in post writer: a short thank-you, as a model would write one from the ask. */
const writer = {
  when: /Write this post\.$/,
  json: (message: string) => {
    written.push(message);
    return {
      title: 'Thank you for the kind words',
      format: 'photo',
      hook: 'This made our week.',
      words: 'Thank you for trusting us on a cold night. Reviews like this keep our team going.',
      hashtags: ['#thankyou'],
      slides: [],
      picture: 'The review',
      pictureWay: 'design',
      photoPrompt: null,
      angle: 'story',
      chain: [],
      link: false,
    };
  },
};

const settingsSave = (socialcontentAddonServer.commands ?? []).find(
  (c) => c.name === 'socialcontent.settings.save',
) as CommandDef;

async function leave(review: { rating: number; body: string; name: string; shared?: boolean }) {
  const sent = await post(w, `/public/review/${w.site}`, {
    rating: review.rating,
    body: review.body,
    name: review.name,
    shared: review.shared ?? true,
    // Told privately, it needs a way back to them.
    email: review.shared === false ? 'cal@example.com' : null,
    phone: null,
  });
  expect(sent.statusCode, sent.body).toBe(200);
  await drain(w, 90_000);
  return (sent.json() as { reviewId: string }).reviewId;
}

/** The posts written from a review, Instagram first. */
const postsFrom = (reviewId: string) =>
  rows<{
    record_id: string;
    network: string;
    state: string;
    format: string;
    words: string;
    picture_state: string;
    picture_way: string;
    file_ids: string[];
    post_at: string | null;
  }>(
    admin(),
    sql`select record_id, network, state, format, words, picture_state, picture_way, file_ids, post_at
        from addon_socialcontent.content
        where workspace_id = ${w.workspaceId} and from_review = ${reviewId}::uuid
        order by array_position(array['instagram','facebook','linkedin','threads','x'], network)`,
  );

/** The pictures Design Studio kept of a review, by the name it gave them. */
const picturesOf = (name: string) =>
  rows<{ name: string; width: number; height: number; status: string }>(
    admin(),
    sql`select name, width, height, status from app.design_pictures
        where workspace_id = ${w.workspaceId} and name like ${`${name}, %`} order by height desc`,
  );

async function install(id: string, manifest: AddonManifest) {
  await rows(
    admin(),
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
        values (${w.workspaceId}, ${id}, 'enabled', ${manifest.version})`,
  );
  for (const [i, k] of (manifest.recordKinds ?? []).entries())
    await rows(
      admin(),
      sql`insert into app.custom_record_types (workspace_id, key, singular, plural, name_label, icon, position,
            addon_id, write_permission)
          values (${w.workspaceId}, ${k.key}, ${k.singular}, ${k.plural}, ${k.nameLabel ?? 'Name'},
            ${k.icon ?? 'box'}, ${900 + i}, ${id}, ${k.writePermission})`,
    );
}

beforeAll(async () => {
  w = await makeWorld('revposts', { ai: { provider: scriptedAi([writer]) } as never });
  await install('design', designAddon);
  await install('socialcontent', socialcontentAddon);
  // Fonts from the files the worker ships, whichever is asked for: the test draws without the network.
  const req = createRequire(import.meta.url);
  setDesignFontSource(async (face) =>
    readFileSync(
      req.resolve(
        `@fontsource/poppins/files/poppins-latin-${face.weight === 700 ? 700 : 400}-normal.woff2`,
      ),
    ),
  );
  await drain(w, 60_000);
}, 120_000);
afterAll(async () => {
  setDesignFontSource(undefined);
  await w?.app.close();
  await closeTestDbs();
});

describe('a new 5-star review', () => {
  it('waits for the main offer to be live, as every post does', async () => {
    await leave({ rating: 5, body: WORDS, name: 'Tom Early' });
    expect(await picturesOf('Tom’s 5-star review')).toEqual([]);
    await rows(
      admin(),
      sql`insert into app.main_offers (workspace_id, live_version) values (${w.workspaceId}, 1)
          on conflict (workspace_id) do update set live_version = 1`,
    );
  });

  it('is drawn in each size and written into a post for each network in the plan, waiting for an OK', async () => {
    written.length = 0;
    const reviewId = await leave({ rating: 5, body: WORDS, name: 'Maria Gonzalez' });

    // Design Studio's pictures, in Your pictures: Instagram's 3:4 and the other networks' 4:5.
    const kept = await picturesOf('Maria’s 5-star review');
    expect(kept).toEqual([
      { name: 'Maria’s 5-star review, 1080 × 1440', width: 1080, height: 1440, status: 'ready' },
      { name: 'Maria’s 5-star review, 1080 × 1350', width: 1080, height: 1350, status: 'ready' },
    ]);

    // A post for each network with posts in the plan (Threads and X start off), each with the picture in its size.
    const posts = await postsFrom(reviewId);
    expect(posts.map((p) => p.network)).toEqual(['instagram', 'facebook', 'linkedin']);
    for (const p of posts) {
      expect(p).toMatchObject({
        state: 'draft',
        format: 'photo',
        picture_state: 'made',
        picture_way: 'own',
      });
      expect(p.file_ids).toHaveLength(1);
      expect(p.post_at).not.toBeNull();
      expect(new Date(p.post_at!).getTime()).toBeGreaterThan(Date.now());
      expect(p.words).toContain('Thank you');
    }
    const sizeOf = async (fileId: string) => {
      const [f] = await rows<{ bucket: string; object_path: string; mime_type: string }>(
        admin(),
        sql`select bucket, object_path, mime_type from app.files where id = ${fileId}::uuid`,
      );
      const m = await sharp(await w.s.store.download(f!.bucket, f!.object_path)).metadata();
      return [f!.mime_type, m.width, m.height];
    };
    expect(await sizeOf(posts[0]!.file_ids[0]!)).toEqual(['image/webp', 1080, 1440]);
    expect(await sizeOf(posts[1]!.file_ids[0]!)).toEqual(['image/webp', 1080, 1350]);

    // The writer was asked for a thank-you around the review, never a copy of it.
    expect(written).toHaveLength(3);
    for (const ask of written) {
      expect(ask).toContain('Thank Maria for the 5-star review they left on our review page.');
      expect(ask).toContain('don’t copy it out');
    }
  });

  it('is never written twice, when Content Creator is asked again', async () => {
    const reviewId = await leave({ rating: 5, body: `${WORDS} Ask for Jamal!`, name: 'Ana Ruiz' });
    expect(await postsFrom(reviewId)).toHaveLength(3);
    const pictures = await rows<{ id: string; width: number; height: number }>(
      admin(),
      sql`select id, width, height from app.design_pictures
          where workspace_id = ${w.workspaceId} and name like 'Ana’s 5-star review, %'`,
    );
    const fromReview = (socialcontentAddonServer.commands ?? []).find(
      (c) => c.name === 'socialcontent.content.from_review',
    ) as CommandDef;
    await executeCommand(
      testDbs().worker.db,
      fromReview,
      {
        workspaceId: w.workspaceId,
        reviewId,
        pictures: pictures.map((p) => ({ pictureId: p.id, width: p.width, height: p.height })),
      },
      {
        type: 'system',
        workspaceId: w.workspaceId,
        organizationId: w.organizationId,
        addon: addonRef(designAddon),
      },
      { correlationId: randomUUID(), channel: 'test' },
    );
    await drain(w, 60_000);
    expect(await postsFrom(reviewId)).toHaveLength(3);
  });
});

describe('what isn’t made into a post', () => {
  it('fewer stars, or one told privately', async () => {
    const four = await leave({ rating: 4, body: WORDS, name: 'Bea Four' });
    const told = await leave({ rating: 5, body: WORDS, name: 'Cal Private', shared: false });
    expect(await picturesOf('Bea’s 5-star review')).toEqual([]);
    expect(await picturesOf('Cal’s 5-star review')).toEqual([]);
    expect(await postsFrom(four)).toEqual([]);
    expect(await postsFrom(told)).toEqual([]);
  });

  it('anything, once posts from reviews are turned off in Settings → Posting', async () => {
    await run(w, settingsSave, { workspaceId: w.workspaceId, reviewPosts: false });
    const off = await leave({ rating: 5, body: WORDS, name: 'Dee Later' });
    expect(await picturesOf('Dee’s 5-star review')).toEqual([]);
    expect(await postsFrom(off)).toEqual([]);
  });
});
