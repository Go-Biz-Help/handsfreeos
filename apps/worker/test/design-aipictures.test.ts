/**
 * AI pictures in the worker (apps/worker/src/addons/design/aipictures.ts), against the real database and Storage with
 * stand-ins for the image model and the cut-out service:
 *
 * - **Make a picture**: `design.picture.make` asks, the worker makes it, keeps it in Your pictures under the ask's
 *   own id and charges it once, at the price of `ai.image`.
 * - **Remove background**: `design.picture.cut_out` asks for a picture already there, and the new one is kept beside
 *   it, see-through where the background was. The first picture stays as it was. It's charged once, at the price
 *   of `ai.cutout`.
 * - **One that can't be made** says why in words for the person, and is never charged or kept.
 * - **A job run again** makes nothing twice.
 */
import { randomUUID } from 'node:crypto';
import { AI_PICTURE_REFUSALS as R } from '@hfos/core/addons/design/aipictures';
import { blankDoc } from '@hfos/core/addons/design/doc';
import { withBackground } from '@hfos/core/addons/design/things';
import {
  ADDON_SERVER_MODULES,
  executeCommand,
  executeQuery,
  organizationCreate,
  PICTURE_BUCKET,
  type CommandDef,
  type HumanActor,
  type QueryDef,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAddonAction } from '../src/addons/actions';
import { picturesCanNow } from '../src/addons/design/aipictures';
import { handlers } from '../src/handlers/index';
import { processJobs } from '../src/jobs';
import { processOnce } from '../src/outbox';
import { PictureError, type PictureMaker } from '../src/pictures';
import { jobs } from '../src/scheduled';
import { testServices, type TestServices } from './helpers';

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const design = ADDON_SERVER_MODULES.find((m) => m.manifest.id === 'design')!;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const run = (name: string, input: Record<string, unknown>): Promise<Any> =>
  executeCommand(
    api(),
    design.commands!.find((c) => c.name === name) as CommandDef,
    { workspaceId: ws, ...input },
    human(owner),
    meta(),
  ).then((r) => r.output);
const asksOf = (ids: string[]): Promise<Any[]> =>
  executeQuery(
    api(),
    design.queries!.find((q) => q.name === 'design.picture.asks') as QueryDef,
    { workspaceId: ws, ids },
    human(owner),
    meta(),
  ).then((out) => (out as Any).asks);
const askOf = async (id: string) => (await asksOf([id]))[0];

let s: TestServices;
let owner: TestUser;
let ws: string;

/** The stand-in image model: a plain picture in the shape asked for, and everything it was asked. */
const asked: { prompt: string; square: boolean; wide: boolean }[] = [];
let failWith: Error | null = null;
const maker: PictureMaker = {
  model: 'stand-in-image',
  backupModel: null,
  async make(prompt, o) {
    asked.push({ prompt, square: o?.square === true, wide: o?.wide === true });
    if (failWith) throw failWith;
    const bytes = await sharp({
      create: {
        width: o?.square ? 1024 : o?.wide ? 1536 : 1024,
        height: o?.square ? 1024 : o?.wide ? 1024 : 1536,
        channels: 3,
        background: '#7a9e5a',
      },
    })
      .png()
      .toBuffer();
    return { bytes, model: 'stand-in-image', usage: null };
  },
};

type With = { pictures?: PictureMaker | null; fake?: boolean };
const services = (w: With) => ({
  ...s,
  pictures: w.pictures ?? null,
  addonConnect: { fake: w.fake === true, platformKeys: {} },
});

/** Runs this business's events and jobs once each; `again` runs the picture jobs waiting to be tried again now. */
async function work(w: With, again = false) {
  const runner = `vitest-aipic-${randomUUID().slice(0, 8)}`;
  await rows(
    admin(),
    sql`update app.outbox set locked_at = now(), locked_by = ${runner}
        where status = 'pending' and workspace_id = ${ws}`,
  );
  const outbox = await processOnce({
    ...services(w),
    handlers,
    workerId: runner,
    batchSize: 100,
    reservedOnly: true,
  });
  await rows(
    admin(),
    again
      ? sql`update app.scheduled_jobs set run_at = now(), locked_at = now(), locked_by = ${runner}
            where status = 'pending' and workspace_id = ${ws} and kind = 'design.aipicture'`
      : sql`update app.scheduled_jobs set locked_at = now(), locked_by = ${runner}
            where status = 'pending' and workspace_id = ${ws} and run_at <= now()`,
  );
  const done = await processJobs({
    ...services(w),
    jobs,
    workerId: runner,
    batchSize: 100,
    reservedOnly: true,
  });
  return outbox.claimed + done.claimed;
}
/** Until nothing is left to do now. */
async function drain(w: With) {
  for (let i = 0; i < 30; i++) if ((await work(w)) === 0) return;
  throw new Error('the worker never settled');
}

const inLibrary = (pictureId: string) =>
  rows<{
    name: string;
    words: string;
    status: string;
    path: string;
    width: number;
    height: number;
  }>(
    admin(),
    sql`select name, words, status, path, width, height from app.design_pictures where id = ${pictureId}`,
  ).then((r) => r[0] ?? null);
const chargesFor = (askId: string) =>
  rows<{ rate_key: string; meta: Any }>(
    admin(),
    sql`select rate_key, meta from app.usage_ledger
        where workspace_id = ${ws} and meta->>'askId' = ${askId}`,
  );

beforeAll(async () => {
  s = testServices();
  owner = await createTestUser('design-aipic-owner', { fullName: 'Olive Owner' });
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Bayou Plumbing' },
    human(owner),
    meta(),
  );
  ws = made.output.workspaceId;
  await rows(
    admin(),
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
        values (${ws}, 'design', 'enabled', ${design.manifest.version})`,
  );
  for (const [i, k] of (design.manifest.recordKinds ?? []).entries())
    await rows(
      admin(),
      sql`insert into app.custom_record_types (workspace_id, key, singular, plural, name_label, icon, position,
            addon_id, write_permission)
          values (${ws}, ${k.key}, ${k.singular}, ${k.plural}, ${k.nameLabel ?? 'Name'}, ${k.icon ?? 'box'},
            ${900 + i}, 'design', ${k.writePermission})`,
    );
  await drain({});
}, 60_000);
afterAll(closeTestDbs);

describe('Make a picture', () => {
  it('is made in the shape asked for, kept in Your pictures and charged once', async () => {
    asked.length = 0;
    const out = await run('design.picture.make', {
      ask: 'A plumber fixing a kitchen sink, photo',
      shape: 'wide',
    });
    expect(out).toMatchObject({ kind: 'make', pictureId: out.askId, cents: 9 });
    // Nothing is there until the worker has made it.
    expect(await askOf(out.askId)).toMatchObject({ status: 'waiting', picture: null });
    expect(await inLibrary(out.askId)).toBeNull();

    await drain({ pictures: maker });
    expect(asked).toEqual([
      {
        prompt: expect.stringContaining('A plumber fixing a kitchen sink, photo'),
        square: false,
        wide: true,
      },
    ]);
    // A design's words are typed on top, so the picture is asked for without any.
    expect(asked[0]!.prompt).toContain('No words');

    const path = `${ws}/${out.askId}.webp`;
    expect(await askOf(out.askId)).toMatchObject({
      status: 'ready',
      problem: null,
      picture: { from: 'pictures', path, width: 1536, height: 1024 },
    });
    expect(await inLibrary(out.askId)).toMatchObject({
      name: 'AI picture: A plumber fixing a kitchen sink, photo',
      words: 'A plumber fixing a kitchen sink, photo',
      status: 'ready',
      path,
      width: 1536,
      height: 1024,
    });
    const kept = await sharp(await s.store.download(PICTURE_BUCKET, path)).metadata();
    expect([kept.format, kept.width, kept.height]).toEqual(['webp', 1536, 1024]);
    const charges = await chargesFor(out.askId);
    expect(charges.map((c) => c.rate_key)).toEqual(['ai.image']);
    expect(charges[0]!.meta).toMatchObject({ kind: 'make', model: 'stand-in-image' });
  });

  it('is never charged or kept when the AI turns it down, and says how to ask again', async () => {
    asked.length = 0;
    failWith = new PictureError('safety system', false, true);
    try {
      const out = await run('design.picture.make', { ask: 'Something it won’t draw' });
      await drain({ pictures: maker });
      // Asked once: saying the same again wouldn't go differently.
      expect(asked).toHaveLength(1);
      expect(await askOf(out.askId)).toMatchObject({
        status: 'failed',
        problem: R.turnedDown,
        picture: null,
      });
      expect(await inLibrary(out.askId)).toBeNull();
      expect(await chargesFor(out.askId)).toEqual([]);
    } finally {
      failWith = null;
    }
  });

  it('tries a busy AI three times, then says so and charges nothing', async () => {
    asked.length = 0;
    failWith = new PictureError('overloaded', true);
    try {
      const out = await run('design.picture.make', { ask: 'A roofer on a ladder' });
      await drain({ pictures: maker });
      expect(asked).toHaveLength(1);
      expect(await askOf(out.askId)).toMatchObject({ status: 'waiting' });
      await work({ pictures: maker }, true);
      expect(await askOf(out.askId)).toMatchObject({ status: 'waiting' });
      await work({ pictures: maker }, true);
      expect(asked).toHaveLength(3);
      expect(await askOf(out.askId)).toMatchObject({ status: 'failed', problem: R.busy });
      expect(await chargesFor(out.askId)).toEqual([]);
      // Nothing more is asked of it.
      await work({ pictures: maker }, true);
      expect(asked).toHaveLength(3);
    } finally {
      failWith = null;
    }
  });

  it('says it isn’t set up where there’s no image model', async () => {
    const out = await run('design.picture.make', { ask: 'A fence being painted' });
    await drain({});
    expect(await askOf(out.askId)).toMatchObject({ status: 'failed', problem: R.makeOff });
  });

  it('makes nothing twice when its job runs again after the picture was uploaded', async () => {
    asked.length = 0;
    const out = await run('design.picture.make', { ask: 'A lawn being mowed', shape: 'square' });
    await drain({ pictures: maker });
    expect(asked).toHaveLength(1);
    // As if the worker stopped before it could say so: the ask waits again, and its job runs once more.
    await rows(
      admin(),
      sql`update addon_design.picture_asks set status = 'waiting', done_at = null where id = ${out.askId}`,
    );
    const again = await rows<{ id: string }>(
      admin(),
      sql`update app.scheduled_jobs
            set status = 'pending', run_at = now(), finished_at = null, attempts = 0
          where kind = 'design.aipicture' and payload->>'askId' = ${out.askId}
          returning id`,
    );
    expect(again).toHaveLength(1);
    await drain({ pictures: maker });
    expect(asked).toHaveLength(1);
    expect(await askOf(out.askId)).toMatchObject({ status: 'ready' });
    expect(await chargesFor(out.askId)).toHaveLength(1);
  });
});

describe('Remove background', () => {
  /** A picture in Your pictures: a design's page, kept there by the worker. */
  async function libraryPicture(name: string): Promise<{ id: string; path: string }> {
    const { designId } = await run('design.design.create', { sizeKey: 'square', name });
    await run('design.design.save', {
      designId,
      revision: 1,
      doc: withBackground(blankDoc(), '#c0392b'),
    });
    const kept = await run('design.design.keep_picture', { designId });
    await drain({});
    const row = await inLibrary(kept.pictureId);
    expect(row).toMatchObject({ status: 'ready' });
    return { id: kept.pictureId, path: row!.path };
  }

  it('keeps a new picture beside the first, see-through where the background was', async () => {
    const source = await libraryPicture('Truck');
    const before = await s.store.download(PICTURE_BUCKET, source.path);
    const out = await run('design.picture.cut_out', { pictureId: source.id });
    expect(out).toMatchObject({ kind: 'cutout', cents: 3 });
    expect(out.name).toMatch(/\(no background\)$/);

    await drain({ fake: true });
    const ask = await askOf(out.askId);
    expect(ask).toMatchObject({ status: 'ready', sourcePath: source.path });
    expect(ask.picture.path).toBe(`${ws}/${out.askId}.webp`);
    const row = await inLibrary(out.askId);
    expect(row).toMatchObject({ name: out.name, status: 'ready' });

    // The same size as the first, with its corners see-through and its middle still the picture's own red.
    const first = await sharp(before).metadata();
    const cut = sharp(await s.store.download(PICTURE_BUCKET, row!.path));
    const size = await cut.metadata();
    expect([size.width, size.height, size.hasAlpha]).toEqual([first.width, first.height, true]);
    const { data, info } = await cut.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => {
      const i = (y * info.width + x) * 4;
      return [...data.subarray(i, i + 4)];
    };
    expect(at(2, 2)[3]).toBe(0);
    const middle = at(Math.floor(info.width / 2), Math.floor(info.height / 2));
    expect(middle[3]).toBe(255);
    expect(middle[0]).toBeGreaterThan(150);
    expect(middle[2]).toBeLessThan(90);

    // The first picture is as it was.
    expect((await s.store.download(PICTURE_BUCKET, source.path)).equals(before)).toBe(true);
    // Charged on the cut-out's own line, which costs a third of a picture made.
    expect((await chargesFor(out.askId)).map((c) => c.rate_key)).toEqual(['ai.cutout']);
  });

  it('says so when the picture was removed before the worker got to it', async () => {
    const source = await libraryPicture('Van');
    const out = await run('design.picture.cut_out', { pictureId: source.id });
    await s.store.remove(PICTURE_BUCKET, source.path);
    await drain({ fake: true });
    expect(await askOf(out.askId)).toMatchObject({ status: 'failed', problem: R.sourceGone });
    expect(await chargesFor(out.askId)).toEqual([]);
  });

  it('says it isn’t set up where there’s no cut-out service', async () => {
    const source = await libraryPicture('Ladder');
    const out = await run('design.picture.cut_out', { pictureId: source.id });
    await drain({});
    expect(await askOf(out.askId)).toMatchObject({ status: 'failed', problem: R.cutoutOff });
  });
});

describe('What’s set up, as the editor asks it', () => {
  const can = (w: With) =>
    runAddonAction(services(w) as never, testDbs().worker.db, {
      manifest: design.manifest,
      action: picturesCanNow,
      workspaceId: ws,
      userId: owner.id,
      input: {},
    });

  it('offers only what the worker can do', async () => {
    expect(await can({})).toEqual({ make: false, cutout: false, stopped: null });
    expect(await can({ pictures: maker })).toEqual({ make: true, cutout: false, stopped: null });
    // The stand-ins, in development and the browser tests.
    expect(await can({ fake: true })).toEqual({ make: true, cutout: true, stopped: null });
  });
});
