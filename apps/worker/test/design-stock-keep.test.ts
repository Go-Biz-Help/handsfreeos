/**
 * Bringing a free video or song into a design (apps/worker/src/addons/design/stock.ts; docs/designstudio.md, "Free
 * videos and music"), with the stand-in library, whose files are real ones:
 *
 * - **A video** is kept on the design's own record as the file it is, with a still of its first picture beside it,
 *   and answered as the clip a page holds. The Assistant's `add_clip` step then puts it on a page by that clip.
 * - **A song** is kept the same way and answered as the design's sound, which `add_sound` puts under the design.
 * - One that isn't in the library, a design that isn't there and someone who may not are refused, and keep nothing.
 */
import { randomUUID } from 'node:crypto';
import { STOCK_REFUSALS, type DesignStockKeepOutput } from '@hfos/core/addons/design/stock';
import {
  ADDON_SERVER_MODULES,
  executeCommand,
  executeQuery,
  organizationCreate,
  type CommandDef,
  type HumanActor,
  type QueryDef,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAddonAction } from '../src/addons/actions';
import { mediaKindOf } from '../src/addons/design/media';
import { keepStockNow } from '../src/addons/design/stock';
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
const read = (designId: string): Promise<Any> =>
  executeQuery(
    api(),
    design.queries!.find((q) => q.name === 'design.design.get') as QueryDef,
    { workspaceId: ws, designId },
    human(owner),
    meta(),
  );

let s: TestServices;
let owner: TestUser;
let stranger: TestUser;
let ws: string;

/** Brings one in: with the stand-in library, unless free videos and music are off (`none`). */
const keep = (
  input: Record<string, unknown>,
  by: TestUser = owner,
  how: 'fake' | 'none' = 'fake',
) =>
  runAddonAction(
    { ...s, addonConnect: { fake: how === 'fake', platformKeys: {} } },
    testDbs().worker.db,
    {
      manifest: design.manifest,
      action: keepStockNow,
      workspaceId: ws,
      userId: by.id,
      input,
    },
  ) as Promise<DesignStockKeepOutput>;
const refused = (p: Promise<unknown>) =>
  p.then(
    () => ({ rule: 'went through', message: '' }),
    (e: { rule?: string; code?: string; message: string }) => ({
      rule: e.rule ?? e.code,
      message: e.message,
    }),
  );

/** The file as it's kept: its row, and its bytes from Storage. */
async function kept(fileId: string) {
  const [f] = await rows<{
    bucket: string;
    object_path: string;
    name: string;
    mime_type: string;
    record_type: string;
    record_id: string;
    status: string;
  }>(
    admin(),
    sql`select bucket, object_path, name, mime_type, record_type, record_id, status::text
        from app.files where id = ${fileId}`,
  );
  return f ? { ...f, bytes: await s.store.download(f.bucket, f.object_path) } : null;
}
const filesOn = (designId: string) =>
  rows<{ id: string }>(
    admin(),
    sql`select id from app.files where record_type = 'custom_record' and record_id = ${designId}`,
  );

beforeAll(async () => {
  s = testServices();
  [owner, stranger] = await Promise.all([
    createTestUser('design-stock-owner', { fullName: 'Olive Owner' }),
    createTestUser('design-stock-stranger', { fullName: 'Sam Stranger' }),
  ]);
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Bayou Plumbing' },
    human(owner),
    meta(),
  );
  ws = made.output.workspaceId;
  // The add-on on, set up the way the worker sets it up when it arrives: its kind of record.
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
}, 60_000);
afterAll(async () => {
  await closeTestDbs();
});

describe('a free video brought into a design', () => {
  it('is kept on the design as its own file, with a still, and answered as a clip', async () => {
    const { designId } = await run('design.design.create', {
      sizeKey: 'flyer',
      name: 'Open house',
    });
    const out = await keep({ designId, kind: 'video', id: 'hfos-stand-in-v1' });
    if (out.kind !== 'video') throw new Error('not a video');
    expect(out.clip).toMatchObject({
      from: 'clip',
      name: 'A plumber fixing a sink.webm',
      stock: 'hfos-stand-in-v1',
    });
    // Two seconds, wider than it's tall: read from the file where ffmpeg is here, the library's word where it isn't.
    expect(out.clip.seconds).toBeGreaterThan(1.5);
    expect(out.clip.seconds).toBeLessThan(2.6);
    expect(out.clip.width).toBeGreaterThan(out.clip.height);
    expect(out.files.map((f) => f.fileId)).toEqual([out.clip.file, out.clip.poster]);

    const video = (await kept(out.clip.file))!;
    expect(video).toMatchObject({
      bucket: 'attachments',
      name: 'A plumber fixing a sink.webm',
      mime_type: 'video/webm',
      record_type: 'custom_record',
      record_id: designId,
      status: 'ready',
    });
    expect(video.object_path).toBe(out.files[0]!.objectPath);
    expect(video.object_path.startsWith(`${ws}/`)).toBe(true);
    expect(mediaKindOf(video.bytes)).toBe('webm');

    const still = (await kept(out.clip.poster))!;
    expect(still).toMatchObject({
      name: 'A plumber fixing a sink (still).jpg',
      mime_type: 'image/jpeg',
      record_id: designId,
      status: 'ready',
    });
    const shown = await sharp(still.bytes).metadata();
    expect(shown.format).toBe('jpeg');
    expect(shown.width!).toBeGreaterThan(shown.height!);
    expect(Math.max(shown.width!, shown.height!)).toBeLessThanOrEqual(1920);

    // Nothing shows in the design until a step puts the clip on a page, exactly as answered.
    expect((await read(designId)).doc.pages[0].layers).toHaveLength(0);
    const changed = await run('design.design.change', {
      designId,
      steps: [{ do: 'add_clip', clip: out.clip }],
    });
    expect(changed.added).toHaveLength(1);
    const now = await read(designId);
    expect(now.doc.pages[0].layers[0]).toMatchObject({ kind: 'image', picture: out.clip });
    expect(now.clipFiles.map((f: { fileId: string }) => f.fileId).sort()).toEqual(
      [out.clip.file, out.clip.poster].sort(),
    );
  });

  it('keeps a tall one tall', async () => {
    const { designId } = await run('design.design.create', { sizeKey: 'flyer', name: 'Coffee' });
    const out = await keep({ designId, kind: 'video', id: 'hfos-stand-in-v3' });
    if (out.kind !== 'video') throw new Error('not a video');
    expect(out.clip.height).toBeGreaterThan(out.clip.width);
    const shown = await sharp((await kept(out.clip.poster))!.bytes).metadata();
    expect(shown.height!).toBeGreaterThan(shown.width!);
  });
});

describe('a free song brought into a design', () => {
  it('is kept on the design as its own file, and answered as its sound', async () => {
    const { designId } = await run('design.design.create', {
      sizeKey: 'flyer',
      name: 'Spring sale',
    });
    const out = await keep({ designId, kind: 'song', id: 'hfos-stand-in-s1' });
    if (out.kind !== 'song') throw new Error('not a song');
    expect(out.sound).toMatchObject({
      file: out.file.fileId,
      name: 'Morning Light.mp3',
      stock: 'hfos-stand-in-s1',
    });
    expect(out.sound.seconds).toBeGreaterThan(1.5);
    expect(out.sound.seconds).toBeLessThan(2.6);
    const song = (await kept(out.sound.file))!;
    expect(song).toMatchObject({
      bucket: 'attachments',
      name: 'Morning Light.mp3',
      mime_type: 'audio/mpeg',
      record_type: 'custom_record',
      record_id: designId,
      status: 'ready',
    });
    expect(mediaKindOf(song.bytes)).toBe('mp3');

    expect((await read(designId)).doc.sound).toBeUndefined();
    const changed = await run('design.design.change', {
      designId,
      steps: [{ do: 'add_sound', sound: out.sound }],
    });
    expect(changed.said.join(' ')).toContain('Morning Light.mp3');
    const now = await read(designId);
    expect(now.doc.sound).toEqual(out.sound);
    expect(now.soundFile).toEqual({ bucket: 'attachments', objectPath: out.file.objectPath });
  });
});

describe('one that can’t be brought in', () => {
  it('is refused, saying why, and keeps nothing', async () => {
    const { designId } = await run('design.design.create', {
      sizeKey: 'flyer',
      name: 'Nothing yet',
    });
    // Not in the library anymore.
    expect(await refused(keep({ designId, kind: 'video', id: 'gone-0001' }))).toEqual({
      rule: 'stock_gone',
      message: STOCK_REFUSALS.gone,
    });
    // A song asked for as a video.
    expect((await refused(keep({ designId, kind: 'video', id: 'hfos-stand-in-s1' }))).rule).toBe(
      'stock_gone',
    );
    // Free videos and music off.
    expect(
      await refused(keep({ designId, kind: 'song', id: 'hfos-stand-in-s1' }, owner, 'none')),
    ).toEqual({ rule: 'stock_off', message: STOCK_REFUSALS.off });
    // Someone who isn't in this business.
    expect(
      (await refused(keep({ designId, kind: 'video', id: 'hfos-stand-in-v1' }, stranger))).rule,
    ).toBe('forbidden');
    // An id no search could have answered.
    expect((await refused(keep({ designId, kind: 'video', id: '../../videos' }))).rule).toBe(
      'validation',
    );
    expect(await filesOn(designId)).toEqual([]);
  });

  it('is refused for a design that isn’t there', async () => {
    expect(
      await refused(keep({ designId: randomUUID(), kind: 'video', id: 'hfos-stand-in-v1' })),
    ).toEqual({ rule: 'stock_design_gone', message: STOCK_REFUSALS.designGone });
  });
});
