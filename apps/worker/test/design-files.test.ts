/**
 * What the worker draws of a design (apps/worker/src/addons/design/files.ts):
 *
 * - **A design put on a customer**: `design.design.attach` asks, the worker draws the file and keeps it on the
 *   customer with core's `file.store`. A PDF holds every page at its real size; a PNG is the first page; the brand kit
 *   is the one the business has when the file is drawn; and a job run again keeps one file.
 * - **One design for each of many**: `design.design.attach_many` asks once for each, and each one's file says their
 *   own details where the design has a blank, or nothing where they have none.
 * - **A design kept in Your pictures**: `design.design.keep_picture` asks, the worker draws the page and keeps it
 *   ready in the library with core's `picture.store`, once.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { blankDoc, type DesignDoc } from '@hfos/core/addons/design/doc';
import {
  newPage,
  newText,
  withBackground,
  withLayer,
  withPage,
} from '@hfos/core/addons/design/things';
import {
  ADDON_SERVER_MODULES,
  executeCommand,
  lookSet,
  organizationCreate,
  personCreate,
  type CommandDef,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setDesignFontSource } from '../src/addons/design/files';
import { handlers } from '../src/handlers/index';
import { processJobs } from '../src/jobs';
import { processOnce } from '../src/outbox';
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

let s: TestServices;
let owner: TestUser;
let ws: string;
let person: string;

/** Runs this business's events and due jobs until nothing is left. */
async function drain() {
  for (let i = 0; i < 30; i++) {
    const runner = `vitest-design-${randomUUID().slice(0, 8)}`;
    await rows(
      admin(),
      sql`update app.outbox set locked_at = now(), locked_by = ${runner}
          where status = 'pending' and workspace_id = ${ws}`,
    );
    const outbox = await processOnce({
      ...s,
      handlers,
      workerId: runner,
      batchSize: 100,
      reservedOnly: true,
    });
    await rows(
      admin(),
      sql`update app.scheduled_jobs set locked_at = now(), locked_by = ${runner}
          where status = 'pending' and workspace_id = ${ws} and run_at <= now()`,
    );
    const done = await processJobs({
      ...s,
      jobs,
      workerId: runner,
      batchSize: 100,
      reservedOnly: true,
    });
    if (outbox.claimed === 0 && done.claimed === 0) return;
  }
  throw new Error('the worker never settled');
}

const CARD = { width: 336, height: 192 };
/** A business card: a dark front with the business's name, and a back on the same paper. */
function card(): DesignDoc {
  let doc = withBackground(blankDoc(), '#1a1d23');
  doc = withLayer(
    doc,
    newText(CARD, 'heading', { text: 'Bayou Plumbing', font: 'Poppins', color: '#ffffff' }),
  );
  return withPage(doc, newPage(doc.pages[0]));
}

/** The file as it's kept: its row, and its bytes from Storage. */
async function kept(fileId: string) {
  const [f] = await rows<{
    bucket: string;
    object_path: string;
    name: string;
    mime_type: string;
    record_type: string;
    record_id: string;
    size_bytes: string;
  }>(
    admin(),
    sql`select bucket, object_path, name, mime_type, record_type, record_id, size_bytes::text
        from app.files where id = ${fileId}`,
  );
  return f ? { ...f, bytes: await s.store.download(f.bucket, f.object_path) } : null;
}

beforeAll(async () => {
  s = testServices();
  owner = await createTestUser('design-files-owner', { fullName: 'Olive Owner' });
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
  person = (
    await executeCommand(
      api(),
      personCreate,
      { workspaceId: ws, firstName: 'Linh', lastName: 'Nguyen' },
      human(owner),
      meta(),
    )
  ).output.personId;
  // Fonts from the files the worker ships, whichever is asked for: the test draws without the network.
  const req = createRequire(import.meta.url);
  setDesignFontSource(async (face) =>
    readFileSync(
      req.resolve(
        `@fontsource/poppins/files/poppins-latin-${face.weight === 700 ? 700 : 400}-normal.woff2`,
      ),
    ),
  );
  await drain();
}, 60_000);
afterAll(async () => {
  setDesignFontSource(undefined);
  await closeTestDbs();
});

describe('a design put on a customer', () => {
  it('becomes a PDF of every page under their files, at its real size', async () => {
    const { designId } = await run('design.design.create', {
      sizeKey: 'card',
      name: 'Linh’s card',
    });
    await run('design.design.save', { designId, revision: 1, doc: card() });
    const asked = await run('design.design.attach', {
      designId,
      recordType: 'person',
      recordId: person,
    });
    // Nothing is there until the worker has drawn it.
    expect(await kept(asked.fileId)).toBeNull();
    await drain();
    const file = await kept(asked.fileId);
    expect(file).toMatchObject({
      bucket: 'attachments',
      name: 'Linh’s card.pdf',
      mime_type: 'application/pdf',
      record_type: 'person',
      record_id: person,
    });
    expect(file!.object_path.startsWith(`${ws}/`)).toBe(true);
    expect(Number(file!.size_bytes)).toBe(file!.bytes.length);
    const pdf = await PDFDocument.load(file!.bytes);
    expect(pdf.getTitle()).toBe('Linh’s card');
    expect(pdf.getPageCount()).toBe(2);
    // 3.5 × 2 inches, in points.
    expect(pdf.getPage(0).getSize()).toEqual({ width: 252, height: 144 });
    // It's on the customer's timeline, as a file the business added is.
    const told = await rows<{ payload: Any }>(
      admin(),
      sql`select payload from app.events
          where workspace_id = ${ws} and event_type = 'file.attached' and entity_id = ${person}`,
    );
    expect(told.map((e) => e.payload.fileId)).toContain(asked.fileId);

    // The job asked for again (the worker restarted mid-way, say) keeps the one file.
    await rows(
      admin(),
      sql`update app.scheduled_jobs set status = 'pending', run_at = now(), locked_at = null, locked_by = null,
            attempts = 0
          where workspace_id = ${ws} and kind = 'design.draw' and payload ->> 'fileId' = ${asked.fileId}`,
    );
    await drain();
    const files = await rows<{ id: string }>(
      admin(),
      sql`select id from app.files where workspace_id = ${ws} and record_id = ${person}`,
    );
    expect(files.map((f) => f.id)).toEqual([asked.fileId]);
  }, 60_000);

  it('becomes a PNG of its first page, in the brand kit as it is when it’s drawn', async () => {
    const { designId } = await run('design.design.create', { sizeKey: 'card', name: 'Front only' });
    let doc = withBackground(blankDoc(), '#2d69d8', true);
    doc = withPage(doc, { ...newPage(), background: '#ffffff' });
    await run('design.design.save', { designId, revision: 1, doc });
    // The brand color changes; the file is asked for before the design has caught up.
    await executeCommand(
      api(),
      lookSet,
      { workspaceId: ws, color: '#e2572b' },
      human(owner),
      meta(),
    );
    const asked = await run('design.design.attach', {
      designId,
      recordType: 'person',
      recordId: person,
      kind: 'png',
    });
    await drain();
    const file = await kept(asked.fileId);
    expect(file).toMatchObject({ name: 'Front only.png', mime_type: 'image/png' });
    const { data, info } = await sharp(file!.bytes).raw().toBuffer({ resolveWithObject: true });
    // A card comes out at a print shop's 300 dots an inch.
    expect([info.width, info.height]).toEqual([1050, 600]);
    expect([...data.subarray(0, 3)]).toEqual([0xe2, 0x57, 0x2b]);
  }, 60_000);

  it('is left alone when the design has gone for good', async () => {
    const { designId } = await run('design.design.create', { sizeKey: 'card', name: 'Gone' });
    await run('design.design.save', { designId, revision: 1, doc: card() });
    const asked = await run('design.design.attach', {
      designId,
      recordType: 'person',
      recordId: person,
    });
    await rows(admin(), sql`delete from addon_design.designs where record_id = ${designId}`);
    await drain();
    expect(await kept(asked.fileId)).toBeNull();
    const [job] = await rows<{ status: string }>(
      admin(),
      sql`select status from app.scheduled_jobs
          where workspace_id = ${ws} and kind = 'design.draw' and payload ->> 'fileId' = ${asked.fileId}`,
    );
    expect(job?.status).toBe('done');
  }, 60_000);
});

describe('one design for each of many', () => {
  const add = (input: Record<string, unknown>): Promise<string> =>
    executeCommand(
      api(),
      personCreate,
      { workspaceId: ws, ...input } as Any,
      human(owner),
      meta(),
    ).then((r) => r.output.personId);
  /** How much of a drawn file is ink: its dark dots, on white paper. */
  async function ink(fileId: string, on: string): Promise<number> {
    const file = await kept(fileId);
    expect(file).toMatchObject({
      name: 'Name card.png',
      mime_type: 'image/png',
      record_type: 'person',
      record_id: on,
    });
    const { data, info } = await sharp(file!.bytes).raw().toBuffer({ resolveWithObject: true });
    let dark = 0;
    for (let i = 0; i < data.length; i += info.channels) if (data[i]! < 128) dark++;
    return dark;
  }

  it('draws each customer a file of their own, with their details in its blanks', async () => {
    const ana = await add({ firstName: 'Ana', lastName: 'Diaz' });
    const bartholomew = await add({ firstName: 'Bartholomew', lastName: 'Diaz' });
    // Nothing on file for the blank: only a last name.
    const lee = await add({ lastName: 'Lee' });
    // White paper, and a first name in black: all the ink there is.
    const doc = withLayer(
      withBackground(blankDoc(), '#ffffff'),
      newText(CARD, 'heading', {
        text: '{{person.first_name}}',
        font: 'Poppins',
        color: '#000000',
      }),
    );
    const { designId } = await run('design.design.create', { sizeKey: 'card', name: 'Name card' });
    await run('design.design.save', { designId, revision: 1, doc });

    const asked = await run('design.design.attach_many', {
      designId,
      recordIds: [ana, bartholomew, lee],
      kind: 'png',
    });
    expect(asked).toMatchObject({
      count: 3,
      fileName: 'Name card.png',
      blanks: ['First name'],
      missing: [{ blank: 'First name', who: ['Lee'] }],
    });
    await drain();
    const [forAna, forBartholomew, forLee] = asked.files as { recordId: string; fileId: string }[];
    expect([forAna!.recordId, forBartholomew!.recordId, forLee!.recordId]).toEqual([
      ana,
      bartholomew,
      lee,
    ]);
    // Each is on their own page, saying their own name: a longer one takes more ink.
    const short = await ink(forAna!.fileId, ana);
    const long = await ink(forBartholomew!.fileId, bartholomew);
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThan(short);
    // And where a customer has nothing for a blank, nothing is printed: never the braces.
    expect(await ink(forLee!.fileId, lee)).toBe(0);
    // The design itself still holds its blank, for the next time.
    const [saved] = await rows<{ doc: DesignDoc }>(
      admin(),
      sql`select doc from addon_design.designs where record_id = ${designId}`,
    );
    expect(JSON.stringify(saved!.doc)).toContain('{{person.first_name}}');
  }, 90_000);
});

describe('a design kept in Your pictures', () => {
  const picture = (pictureId: string) =>
    rows<{
      name: string;
      words: string;
      status: string;
      path: string;
      width: number;
      height: number;
      created_by: string | null;
    }>(
      admin(),
      sql`select name, words, status, path, width, height, created_by
          from app.design_pictures where id = ${pictureId}`,
    ).then((r) => r[0] ?? null);

  it('becomes a picture of its page, ready in the library, once', async () => {
    const { designId } = await run('design.design.create', { sizeKey: 'card', name: 'Our card' });
    await run('design.design.save', { designId, revision: 1, doc: card() });
    const asked = await run('design.design.keep_picture', { designId });
    expect(asked.pictureName).toBe('Our card.png');
    // Nothing is there until the worker has drawn it.
    expect(await picture(asked.pictureId)).toBeNull();
    await drain();
    const kept = await picture(asked.pictureId);
    // It says what it shows, for people who can't see it: the page's biggest words.
    expect(kept).toMatchObject({
      name: 'Our card.png',
      words: 'Bayou Plumbing',
      status: 'ready',
      path: `${ws}/${asked.pictureId}.webp`,
      created_by: owner.id,
    });
    // The copy everyone sees, made the way an upload is: a WebP, the card at a print shop's 300 dots an inch.
    const made = await sharp(await s.store.download('pictures', kept!.path)).metadata();
    expect(made.format).toBe('webp');
    expect([made.width, made.height]).toEqual([1050, 600]);
    expect([kept!.width, kept!.height]).toEqual([1050, 600]);

    // The job asked for again keeps the one picture, and says so once.
    await rows(
      admin(),
      sql`update app.scheduled_jobs set status = 'pending', run_at = now(), locked_at = null, locked_by = null,
            attempts = 0
          where workspace_id = ${ws} and kind = 'design.draw' and payload ->> 'pictureId' = ${asked.pictureId}`,
    );
    await drain();
    const said = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.events
          where workspace_id = ${ws} and event_type = 'picture.ready' and entity_id = ${asked.pictureId}`,
    );
    expect(said[0]!.n).toBe(1);
  }, 60_000);

  it('keeps the page asked for, never bigger than the library keeps', async () => {
    // A poster, 18 × 24 inches: far more pixels than the library's 2000 on the longer side.
    const { designId } = await run('design.design.create', { sizeKey: 'poster', name: 'Sale' });
    let doc = withBackground(blankDoc(), '#ffffff');
    doc = withPage(doc, { ...newPage(), background: '#e2572b' });
    await run('design.design.save', { designId, revision: 1, doc });
    const asked = await run('design.design.keep_picture', { designId, page: 2 });
    expect(asked.pictureName).toBe('Sale page 2.png');
    await drain();
    const kept = await picture(asked.pictureId);
    expect(kept).toMatchObject({ status: 'ready', words: '' });
    const longer = Math.max(kept!.width, kept!.height);
    expect(longer).toBeGreaterThanOrEqual(1999);
    expect(longer).toBeLessThanOrEqual(2000);
    const { data } = await sharp(await s.store.download('pictures', kept!.path))
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Page 2's own color, give or take what WebP does to it.
    expect(Math.abs(data[0]! - 0xe2)).toBeLessThan(6);
    expect(Math.abs(data[1]! - 0x57)).toBeLessThan(6);
  }, 60_000);

  it('keeps the page shown on a product: the scene, with the page on it, said for what it is', async () => {
    const { designId } = await run('design.design.create', { sizeKey: 'card', name: 'Our card' });
    await run('design.design.save', { designId, revision: 1, doc: card() });
    const asked = await run('design.design.keep_picture', {
      designId,
      onProduct: 'yard-sign',
      productColor: '#1f3a6e',
    });
    expect(asked).toMatchObject({
      pictureName: 'Our card on a yard sign.png',
      onProduct: 'Yard sign',
    });
    await drain();
    const kept = await picture(asked.pictureId);
    // It says what it shows, for people who can't see it: the page's biggest words, and what they're on.
    expect(kept).toMatchObject({
      name: 'Our card on a yard sign.png',
      words: 'Bayou Plumbing on a yard sign',
      status: 'ready',
      created_by: owner.id,
    });
    // The whole scene, as big as the library keeps: wider than tall, whatever shape the page is.
    expect([kept!.width, kept!.height]).toEqual([2000, 1500]);
    const made = await sharp(await s.store.download('pictures', kept!.path)).metadata();
    expect([made.format, made.width, made.height]).toEqual(['webp', 2000, 1500]);
  }, 60_000);
});
