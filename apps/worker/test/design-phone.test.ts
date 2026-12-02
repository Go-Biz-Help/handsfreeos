/**
 * A page of a design, drawn for a phone (apps/worker/src/addons/design/phone.ts; docs/designstudio.md, "On the phone"):
 *
 * - **To look at**: a JPG no bigger than a phone's screen needs. A first page is kept as the design's small picture
 *   too, when the one it has is missing or behind.
 * - **To share**: a sharper PNG, named after the design and its page. Nothing is kept of it.
 * - A page that has gone answers with the last one there is; a design that has gone, and someone who may not, are
 *   refused.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { blankDoc, PREVIEW_SIDE, type DesignDoc } from '@hfos/core/addons/design/doc';
import { PHONE_DRAW, type DesignPageDrawOutput } from '@hfos/core/addons/design/phone';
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
  organizationCreate,
  type CommandDef,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runAddonAction } from '../src/addons/actions';
import { setDesignFontSource } from '../src/addons/design/files';
import { drawPageNow } from '../src/addons/design/phone';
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
let stranger: TestUser;
let ws: string;

const draw = (input: Record<string, unknown>, by: TestUser = owner) =>
  runAddonAction(s, testDbs().worker.db, {
    manifest: design.manifest,
    action: drawPageNow,
    workspaceId: ws,
    userId: by.id,
    input,
  }) as Promise<DesignPageDrawOutput>;
const refused = (p: Promise<unknown>) =>
  p.then(
    () => 'went through',
    (e: { rule?: string; code?: string }) => e.rule ?? e.code,
  );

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

/** A card with its drawing saved: its id, the revision the save left it at, and the drawing. */
async function madeCard(
  name: string,
): Promise<{ designId: string; revision: number; doc: DesignDoc }> {
  const doc = card();
  const { designId } = await run('design.design.create', { sizeKey: 'card', name });
  const saved = await run('design.design.save', { designId, revision: 1, doc });
  return { designId, revision: saved.revision, doc };
}

const smallPicture = async (designId: string) =>
  (
    await rows<{ preview: string | null; preview_revision: number | null }>(
      admin(),
      sql`select preview, preview_revision from addon_design.designs where record_id = ${designId}`,
    )
  )[0]!;

beforeAll(async () => {
  s = testServices();
  [owner, stranger] = await Promise.all([
    createTestUser('design-phone-owner', { fullName: 'Olive Owner' }),
    createTestUser('design-phone-stranger', { fullName: 'Sam Stranger' }),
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
  // Fonts from the files the worker ships, whichever is asked for: the test draws without the network.
  const req = createRequire(import.meta.url);
  setDesignFontSource(async (face) =>
    readFileSync(
      req.resolve(
        `@fontsource/poppins/files/poppins-latin-${face.weight === 700 ? 700 : 400}-normal.woff2`,
      ),
    ),
  );
}, 60_000);
afterAll(async () => {
  setDesignFontSource(undefined);
  await closeTestDbs();
});

describe('a page drawn for a phone to look at', () => {
  it('is a JPG no bigger than the screen needs, and becomes the small picture', async () => {
    const { designId, revision } = await madeCard('Linh’s card');
    // The editor hasn't drawn its small picture: it was saved from somewhere that can't.
    expect(await smallPicture(designId)).toEqual({ preview: null, preview_revision: null });
    const out = await draw({ designId });
    expect(out).toMatchObject({
      designId,
      name: 'Linh’s card',
      revision,
      pages: 2,
      page: 1,
      mimeType: 'image/jpeg',
      fileName: 'Linh’s card 1.jpg',
    });
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(PHONE_DRAW.showSide);
    const seen = await sharp(Buffer.from(out.data, 'base64')).metadata();
    expect([seen.format, seen.width, seen.height]).toEqual(['jpeg', out.width, out.height]);
    // The card's own shape: 3.5 by 2.
    expect(out.width / out.height).toBeCloseTo(CARD.width / CARD.height, 1);

    const kept = await smallPicture(designId);
    expect(kept.preview_revision).toBe(revision);
    expect(kept.preview!.startsWith('data:image/jpeg;base64,')).toBe(true);
    const small = await sharp(Buffer.from(kept.preview!.split(',')[1]!, 'base64')).metadata();
    expect(Math.max(small.width!, small.height!)).toBeLessThanOrEqual(PREVIEW_SIDE);
  });

  it('leaves a small picture that’s up to date, and brings one that’s behind or gone up to date', async () => {
    const { designId, revision, doc } = await madeCard('Proof card');
    const theEditors = 'data:image/jpeg;base64,AAAA';
    await run('design.design.keep_preview', { designId, revision, picture: theEditors });
    await draw({ designId });
    expect((await smallPicture(designId)).preview).toBe(theEditors);
    // The editor saves again, and is closed before it draws its small picture: that's a revision behind.
    await run('design.design.save', { designId, revision, doc });
    expect((await smallPicture(designId)).preview_revision).toBe(revision);
    const next = await draw({ designId });
    expect(next.revision).toBe(revision + 1);
    const caughtUp = await smallPicture(designId);
    expect(caughtUp.preview_revision).toBe(revision + 1);
    expect(caughtUp.preview).not.toBe(theEditors);
    // Its words change, as they do from the phone: no browser drew that, so the small picture is taken away.
    const changed = await run('design.design.change', {
      designId,
      steps: [
        { do: 'change', thingId: doc.pages[0]!.layers[0]!.id, text: 'Bayou Plumbing & Drain' },
      ],
    });
    expect(changed.revision).toBe(revision + 2);
    expect(await smallPicture(designId)).toEqual({ preview: null, preview_revision: null });
    // The next look at its first page draws the new words, and keeps them as the small picture.
    const again = await draw({ designId });
    expect(again.revision).toBe(revision + 2);
    const kept = await smallPicture(designId);
    expect(kept.preview_revision).toBe(revision + 2);
    expect(kept.preview).not.toBe(caughtUp.preview);
    expect(kept.preview!.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('answers with the last page when the one asked for has gone', async () => {
    const { designId } = await madeCard('Two sides');
    const out = await draw({ designId, page: 7 });
    expect(out).toMatchObject({ page: 2, pages: 2, fileName: 'Two sides 2.jpg' });
    // The second page isn't the small picture's: none was kept from it.
    expect((await smallPicture(designId)).preview).toBeNull();
  });
});

describe('a page drawn for a phone to share', () => {
  it('is a sharper PNG named after the design, and nothing is kept of it', async () => {
    const { designId } = await madeCard('Shop card');
    const count = async () =>
      (
        await rows<{ n: number }>(
          admin(),
          sql`select count(*)::int as n from app.files where workspace_id = ${ws}`,
        )
      )[0]!.n;
    const before = await count();
    const show = await draw({ designId });
    const out = await draw({ designId, page: 2, for: 'share' });
    expect(out).toMatchObject({ page: 2, mimeType: 'image/png', fileName: 'Shop card 2.png' });
    expect(out.width).toBeGreaterThanOrEqual(show.width);
    expect(out.width * out.height).toBeLessThanOrEqual(PHONE_DRAW.sharePixels);
    const seen = await sharp(Buffer.from(out.data, 'base64')).metadata();
    expect([seen.format, seen.width, seen.height]).toEqual(['png', out.width, out.height]);
    expect(await count()).toBe(before);
  });
});

describe('who it draws for', () => {
  it('refuses a design that isn’t there, and one that was removed', async () => {
    expect(await refused(draw({ designId: randomUUID() }))).toBe('not_found');
    const { designId } = await madeCard('Old card');
    await run('design.design.remove', { designId });
    expect(await refused(draw({ designId }))).toBe('not_found');
  });

  it('refuses someone who isn’t on the team, and an ask that doesn’t fit', async () => {
    const { designId } = await madeCard('Team card');
    expect(await refused(draw({ designId }, stranger))).toBe('forbidden');
    expect(await refused(draw({ designId, for: 'print' }))).toBe('validation');
    expect(await refused(draw({ designId, page: 0 }))).toBe('validation');
  });
});
