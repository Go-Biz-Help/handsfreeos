/**
 * Design Studio's AI pictures and Change size on the database (docs/designstudio.md, "AI pictures" and "Change
 * size"), as the people of a business:
 *
 *   - Change size makes a copy laid out for the new page, named for its size, and leaves the design it was made from
 *     as it was; a template's copy is a template; the same size is refused;
 *   - or it changes the design itself, every page or only one, keeping what it was as an earlier version first; the
 *     design's own size is its first page's, however that page came to be first; and an earlier version comes back
 *     in the size it was;
 *   - asking for a picture, or for a background to be removed, only writes the ask down and says so: nothing is in
 *     Your pictures, and nothing is charged, until the worker has made it;
 *   - only people who may add to Your pictures may ask, though anyone who uses Design Studio can see how asks went;
 *   - three may wait at once, a full library takes no more, and an ask nobody took up is let go after a quarter of
 *     an hour so it holds nothing back;
 *   - only a ready picture of this business can have its background removed;
 *   - the worker's word on one it finished is the worker's alone, and is kept once.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AI_PICTURE_LIMITS, AI_PICTURE_REFUSALS as R } from '../../src/addons/design/aipictures';
import { blankDoc, type DesignDoc, type TextLayer } from '../../src/addons/design/doc';
import { designAddon } from '../../src/addons/design/manifest';
import { designAddonServer } from '../../src/addons/design/server';
import {
  newPage,
  newShape,
  newText,
  withBackground,
  withLayer,
  withPage,
} from '../../src/addons/design/things';
import { PICTURE_LIBRARY_MAX } from '../../src/look/pictures';
import {
  executeCommand,
  executeQuery,
  organizationCreate,
  permissionSetMember,
  type CommandDef,
  type HumanActor,
  type QueryDef,
} from '../../src/server';
import { expectHfos, system } from '../calendar-helpers';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const ops = [...(designAddonServer.commands ?? []), ...(designAddonServer.queries ?? [])];
const op = (name: string) => {
  const found = ops.find((o) => o.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

let ws: string;
let org: string;
let otherWs: string;
let owner: TestUser;
let member: TestUser;
let nouse: TestUser;
let stranger: TestUser;

/** As a person, in a business (the first one unless another is named). */
function as(u: TestUser, name: string, input: Record<string, unknown> = {}): Promise<Any> {
  const found = op(name);
  const body = { workspaceId: ws, ...input };
  return found.kind === 'command'
    ? executeCommand(api(), found as CommandDef, body, human(u), meta()).then((r) => r.output)
    : executeQuery(api(), found as QueryDef, body, human(u), meta());
}
/** As the worker. */
const finish = (askId: string, said: Record<string, unknown>): Promise<Any> =>
  executeCommand(
    testDbs().worker.db,
    op('design.picture.finish') as CommandDef,
    { workspaceId: ws, askId, ...said },
    system({ workspaceId: ws, organizationId: org }),
    { correlationId: randomUUID(), channel: 'worker' },
  ).then((r) => r.output);

async function install(id: string): Promise<void> {
  await rows(
    admin(),
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
        values (${id}, 'design', 'enabled', ${designAddon.version})`,
  );
  for (const [i, k] of (designAddon.recordKinds ?? []).entries())
    await rows(
      admin(),
      sql`insert into app.custom_record_types (workspace_id, key, singular, plural, name_label, icon, position,
            addon_id, write_permission)
          values (${id}, ${k.key}, ${k.singular}, ${k.plural}, ${k.nameLabel ?? 'Name'}, ${k.icon ?? 'box'},
            ${900 + i}, 'design', ${k.writePermission})`,
    );
}

/** A picture in a business's Your pictures: ready, unless said. */
async function libraryPicture(workspaceId: string, name: string, ready = true): Promise<string> {
  const id = randomUUID();
  await rows(
    admin(),
    sql`insert into app.design_pictures (id, workspace_id, name, status, path, width, height)
        values (${id}, ${workspaceId}, ${name}, ${ready ? 'ready' : 'making'},
          ${ready ? `${workspaceId}/${id}.webp` : null}, ${ready ? 1600 : null}, ${ready ? 1200 : null})`,
  );
  return id;
}
const askRow = (id: string) =>
  rows<{ status: string; problem: string | null; kind: string; name: string }>(
    admin(),
    sql`select status, problem, kind, name from addon_design.picture_asks where id = ${id}`,
  ).then((r) => r[0] ?? null);
const eventsOf = (id: string, type: string) =>
  rows<{ payload: Any }>(
    admin(),
    sql`select payload from app.events
        where workspace_id = ${ws} and event_type = ${type} and entity_id = ${id}`,
  );
/** Every ask in the first business is finished, so the next test starts with none waiting. */
const settle = () =>
  rows(
    admin(),
    sql`update addon_design.picture_asks set status = 'failed', problem = 'settled by the test', done_at = now()
        where workspace_id = ${ws} and status = 'waiting'`,
  );

beforeAll(async () => {
  [owner, member, nouse, stranger] = await Promise.all([
    createTestUser('design-aipic-ops-owner', { fullName: 'Olive Owner' }),
    createTestUser('design-aipic-ops-member', { fullName: 'Mel Member' }),
    createTestUser('design-aipic-ops-nouse', { fullName: 'Ned Nouse' }),
    createTestUser('design-aipic-ops-stranger'),
  ]);
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Bayou Plumbing' },
    human(owner),
    meta(),
  );
  ws = made.output.workspaceId;
  const [w] = await rows<{ org: string }>(
    admin(),
    sql`select organization_id as org from app.workspaces where id = ${ws}`,
  );
  org = w!.org;
  const other = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Another Business' },
    human(stranger),
    meta(),
  );
  otherWs = other.output.workspaceId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role)
        values (${ws}, ${member.id}, 'member'), (${ws}, ${nouse.id}, 'member')`,
  );
  await install(ws);
  await install(otherWs);
  await executeCommand(
    api(),
    permissionSetMember,
    { workspaceId: ws, userId: nouse.id, permission: 'design.use', allowed: false },
    human(owner),
    meta(),
  );
}, 120_000);
afterAll(closeTestDbs);

describe('Change size', () => {
  const FLYER = { width: 816, height: 1056 };
  /** A flyer with a heading, and a band of color along its bottom edge. */
  function flyer(): DesignDoc {
    let doc = withBackground(blankDoc(), '#f4f1ea');
    doc = withLayer(doc, newText(FLYER, 'heading', { text: 'Spring tune-up', font: 'Poppins' }));
    const band = {
      ...newShape(FLYER, 'rect', '#1f6f5c', 1),
      x: 0,
      y: 956,
      width: 816,
      height: 100,
    };
    return withLayer(doc, band);
  }
  async function saved(name: string): Promise<string> {
    const { designId } = await as(member, 'design.design.create', { sizeKey: 'flyer', name });
    await as(member, 'design.design.save', { designId, revision: 1, doc: flyer() });
    return designId;
  }

  it('makes a copy laid out for the new page, and leaves the first as it was', async () => {
    const designId = await saved('Spring flyer');
    const out = await as(member, 'design.design.resize', { designId, sizeKey: 'square' });
    expect(out).toMatchObject({
      name: 'Spring flyer (Square post)',
      template: false,
      fromDesignId: designId,
      fromName: 'Spring flyer',
      pages: 1,
    });
    expect(out.designId).not.toBe(designId);
    expect(out.fromSize).toContain('8.5');
    expect(out.size).toContain('1080');

    const copy = await as(member, 'design.design.get', { designId: out.designId });
    expect(copy).toMatchObject({ sizeKey: 'square', unit: 'px', width: 1080, height: 1080 });
    const [heading, band] = copy.doc.pages[0].layers;
    const was = flyer().pages[0]!.layers[0] as TextLayer;
    // Everything is bigger by the same amount, and the band still reaches the page's edges.
    const scale = 1080 / 1056;
    expect(heading.size).toBeCloseTo(was.size * scale, 1);
    expect(heading.text).toBe('Spring tune-up');
    expect([band.x, band.width]).toEqual([0, 1080]);
    expect(band.y + band.height).toBeCloseTo(1080, 1);
    expect(copy.doc.pages[0].background).toBe('#f4f1ea');

    const first = await as(member, 'design.design.get', { designId });
    expect(first).toMatchObject({ name: 'Spring flyer', sizeKey: 'flyer', revision: 2 });
    expect(first.doc.pages[0].layers).toHaveLength(2);
    expect((await eventsOf(out.designId, 'design.design.resized'))[0]!.payload).toMatchObject({
      designId: out.designId,
      fromDesignId: designId,
      sizeKey: 'square',
    });
  });

  it('takes a size of the person’s own, and a name', async () => {
    const designId = await saved('Door hanger');
    const out = await as(member, 'design.design.resize', {
      designId,
      unit: 'in',
      width: 4.25,
      height: 11,
      name: 'Door hanger, tall',
    });
    expect(out.name).toBe('Door hanger, tall');
    // A very different shape leaves room, and says so.
    expect(out.room).toBe(true);
    expect(await as(member, 'design.design.get', { designId: out.designId })).toMatchObject({
      sizeKey: null,
      unit: 'in',
      width: 4.25,
      height: 11,
    });
    // Unnamed, it's called after the first and its measurements.
    const again = await as(member, 'design.design.resize', {
      designId,
      unit: 'px',
      width: 1200,
      height: 1500,
    });
    expect(again.name).toBe('Door hanger (1200 × 1500)');
    expect(again.room).toBe(false);
  });

  it('refuses the size it already is, and a design that isn’t this business’s', async () => {
    const designId = await saved('Same size');
    await expectHfos(
      () => as(member, 'design.design.resize', { designId, sizeKey: 'flyer' }),
      'design_size_same',
      409,
    );
    await expectHfos(
      () => as(member, 'design.design.resize', { designId, unit: 'in', width: 8.5, height: 11 }),
      'design_size_same',
    );
    await expectHfos(
      () =>
        as(stranger, 'design.design.resize', { workspaceId: otherWs, designId, sizeKey: 'square' }),
      'not_found',
    );
    await expectHfos(
      () => as(nouse, 'design.design.resize', { designId, sizeKey: 'square' }),
      'forbidden',
    );
  });

  it('makes a template’s copy a template', async () => {
    const designId = await saved('Monthly special');
    const template = await as(member, 'design.template.save', { designId });
    const out = await as(member, 'design.design.resize', {
      designId: template.designId,
      sizeKey: 'story',
    });
    expect(out).toMatchObject({ template: true, name: 'Monthly special (Story)' });
    expect(await as(member, 'design.design.get', { designId: out.designId })).toMatchObject({
      template: true,
      sizeKey: 'story',
    });
  });

  const FLYER_SIZE = { sizeKey: 'flyer', unit: 'in', width: 8.5, height: 11 };
  const SQUARE_SIZE = { sizeKey: 'square', unit: 'px', width: 1080, height: 1080 };
  const STORY_SIZE = { sizeKey: 'story', unit: 'px', width: 1080, height: 1920 };
  const versions = (designId: string) =>
    as(member, 'design.version.list', { designId }).then((r) => r.versions as Any[]);
  /** A flyer of two pages: the one above, and a plain one after it. */
  async function savedTwoPages(name: string): Promise<string> {
    const { designId } = await as(member, 'design.design.create', { sizeKey: 'flyer', name });
    const doc = flyer();
    await as(member, 'design.design.save', {
      designId,
      revision: 1,
      doc: withPage(doc, { ...newPage(doc.pages[0]), background: '#14325c' }),
    });
    return designId;
  }

  it('changes the design itself, every page, and keeps what it was first', async () => {
    const designId = await saved('Open house');
    const out = await as(member, 'design.design.resize', {
      designId,
      sizeKey: 'square',
      copy: false,
    });
    expect(out).toMatchObject({
      designId,
      name: 'Open house',
      fromDesignId: designId,
      pages: 1,
      copy: false,
      page: null,
      room: false,
    });
    expect(out.fromSize).toContain('8.5');
    expect(out.size).toContain('1080');

    // The design is that size now, its page says so, and everything on it was laid out again.
    const now = await as(member, 'design.design.get', { designId });
    expect(now).toMatchObject({ ...SQUARE_SIZE, name: 'Open house', revision: 3, pageSizes: true });
    expect(now.doc.pages[0].size).toEqual(SQUARE_SIZE);
    const [heading, band] = now.doc.pages[0].layers;
    expect(heading.text).toBe('Spring tune-up');
    expect([band.x, band.width]).toEqual([0, 1080]);
    expect(band.y + band.height).toBeCloseTo(1080, 1);
    // No copy was made, and the business's history says what changed.
    expect(await eventsOf(designId, 'design.design.resized')).toEqual([]);
    expect(await eventsOf(designId, 'design.design.changed')).toHaveLength(1);

    // What it was is an earlier version, which still says the size it was drawn for.
    const kept = await versions(designId);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ revision: 2 });
    const was = await as(member, 'design.version.get', { designId, versionId: kept[0].id });
    expect(was).toMatchObject(SQUARE_SIZE);
    expect(was.doc.pages[0].size).toEqual(FLYER_SIZE);
    expect(was.doc.pages[0].layers[1]).toMatchObject({ width: 816, height: 100 });

    // Brought back, the design is a flyer again, and the square one is kept in its turn.
    const back = await as(member, 'design.version.restore', { designId, versionId: kept[0].id });
    expect(back).toMatchObject({ ...FLYER_SIZE, revision: 4 });
    expect(back.doc.pages[0].size).toEqual(FLYER_SIZE);
    expect(await as(member, 'design.design.get', { designId })).toMatchObject({
      ...FLYER_SIZE,
      revision: 4,
    });
    const [square] = await versions(designId);
    expect(
      (await as(member, 'design.version.get', { designId, versionId: square.id })).doc.pages[0]
        .size,
    ).toEqual(SQUARE_SIZE);
  });

  it('changes only one page, and the design’s size is its first page’s', async () => {
    const designId = await savedTwoPages('Two sizes');
    // Page 2 becomes a story: the design is still a flyer, and each page says its size.
    const out = await as(member, 'design.design.resize', {
      designId,
      sizeKey: 'story',
      copy: false,
      page: 2,
    });
    expect(out).toMatchObject({ copy: false, page: 2, pages: 2 });
    expect(out.fromSize).toContain('8.5');
    let now = await as(member, 'design.design.get', { designId });
    expect(now).toMatchObject(FLYER_SIZE);
    expect(now.doc.pages.map((p: Any) => p.size)).toEqual([FLYER_SIZE, STORY_SIZE]);

    // A design with pages of two sizes says so, and the first page is changed alone.
    const first = await as(member, 'design.design.resize', {
      designId,
      sizeKey: 'square',
      copy: false,
      page: 1,
    });
    expect(first.fromSize).toContain('8.5');
    now = await as(member, 'design.design.get', { designId });
    expect(now).toMatchObject(SQUARE_SIZE);
    expect(now.doc.pages.map((p: Any) => p.size)).toEqual([SQUARE_SIZE, STORY_SIZE]);

    // The story moved to the front makes the design a story: its size follows whichever page is first.
    await as(member, 'design.design.change', {
      designId,
      steps: [{ do: 'move_page', page: 2, to: 'earlier' }],
    });
    now = await as(member, 'design.design.get', { designId });
    expect(now).toMatchObject(STORY_SIZE);
    expect(now.doc.pages.map((p: Any) => p.size)).toEqual([STORY_SIZE, SQUARE_SIZE]);

    // Every page, asked of a design whose pages differ, makes them all that size.
    const all = await as(member, 'design.design.resize', {
      designId,
      sizeKey: 'story',
      copy: false,
    });
    expect(all.fromSize).toBe('Pages of different sizes');
    now = await as(member, 'design.design.get', { designId });
    expect(now.doc.pages.map((p: Any) => p.size)).toEqual([STORY_SIZE, STORY_SIZE]);

    // A copy is one size all through, so none of its pages says a size of its own.
    const copy = await as(member, 'design.design.resize', { designId, sizeKey: 'square' });
    expect(copy).toMatchObject({ copy: true, page: null, pages: 2 });
    const made = await as(member, 'design.design.get', { designId: copy.designId });
    expect(made).toMatchObject(SQUARE_SIZE);
    expect(made.doc.pages.map((p: Any) => p.size)).toEqual([undefined, undefined]);
  });

  it('follows the editor’s save: a first page of another size is the design’s size', async () => {
    const designId = await saved('From the editor');
    const doc = flyer();
    const sized = {
      ...doc,
      pages: [{ ...doc.pages[0]!, size: { sizeKey: null, unit: 'px', width: 1200, height: 1500 } }],
    };
    await as(member, 'design.design.save', { designId, revision: 2, doc: sized });
    expect(await as(member, 'design.design.get', { designId })).toMatchObject({
      sizeKey: null,
      unit: 'px',
      width: 1200,
      height: 1500,
      revision: 3,
    });
    // A page saying the size the design already is changes nothing about the design.
    await as(member, 'design.design.save', { designId, revision: 3, doc: sized });
    expect(await as(member, 'design.design.get', { designId })).toMatchObject({
      sizeKey: null,
      width: 1200,
      revision: 4,
    });
    // A page can't say a ready size it isn't, or one no page can be.
    const wrong = (size: unknown) => ({ ...doc, pages: [{ ...doc.pages[0]!, size }] });
    for (const size of [
      { sizeKey: 'square', unit: 'px', width: 1080, height: 1920 },
      { sizeKey: null, unit: 'px', width: 5, height: 1080 },
    ])
      await expectHfos(
        () => as(member, 'design.design.save', { designId, revision: 4, doc: wrong(size) }),
        'validation',
      );
  });

  it('refuses the size a page already is, a page that isn’t there, and a copy of one page', async () => {
    const designId = await savedTwoPages('Refused');
    await expectHfos(
      () => as(member, 'design.design.resize', { designId, sizeKey: 'flyer', copy: false }),
      'design_size_same',
      409,
    );
    await expectHfos(
      () =>
        as(member, 'design.design.resize', { designId, sizeKey: 'flyer', copy: false, page: 2 }),
      'design_size_same',
      409,
    );
    await expectHfos(
      () =>
        as(member, 'design.design.resize', { designId, sizeKey: 'square', copy: false, page: 3 }),
      'design_size_page_gone',
      404,
    );
    await expectHfos(
      () => as(member, 'design.design.resize', { designId, sizeKey: 'square', page: 2 }),
      'design_copy_whole_only',
      400,
    );
    // Nothing changed, and nothing was kept.
    expect(await as(member, 'design.design.get', { designId })).toMatchObject({
      ...FLYER_SIZE,
      revision: 2,
    });
    expect(await versions(designId)).toEqual([]);
    // A newsletter is a flyer's measurements under another name: the design itself can take the name, though a
    // copy that size would be the design again.
    const named = await as(member, 'design.design.resize', {
      designId,
      sizeKey: 'newsletter',
      copy: false,
    });
    expect(named.room).toBe(false);
    expect(await as(member, 'design.design.get', { designId })).toMatchObject({
      sizeKey: 'newsletter',
      unit: 'in',
      width: 8.5,
      height: 11,
    });
  });
});

describe('asking for an AI picture', () => {
  it('writes the ask down and says so, with nothing in Your pictures yet', async () => {
    await settle();
    const out = await as(owner, 'design.picture.make', {
      ask: 'A plumber fixing a kitchen sink, photo',
      shape: 'tall',
    });
    expect(out).toMatchObject({
      pictureId: out.askId,
      kind: 'make',
      name: 'AI picture: A plumber fixing a kitchen sink, photo',
      cents: 9,
    });
    const { asks } = await as(owner, 'design.picture.asks', { ids: [out.askId] });
    expect(asks).toEqual([
      expect.objectContaining({
        id: out.askId,
        kind: 'make',
        ask: 'A plumber fixing a kitchen sink, photo',
        shape: 'tall',
        status: 'waiting',
        problem: null,
        picture: null,
        sourcePath: null,
      }),
    ]);
    expect((await eventsOf(out.askId, 'design.aipicture.asked'))[0]!.payload).toMatchObject({
      askId: out.askId,
      kind: 'make',
    });
    const [kept] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.design_pictures where id = ${out.askId}`,
    );
    expect(kept!.n).toBe(0);
  });

  it('is for people who may add to Your pictures; anyone who uses Design Studio sees how asks went', async () => {
    await settle();
    const e = await expectHfos(
      () => as(member, 'design.picture.make', { ask: 'A red truck' }),
      'design_picture_forbidden',
      403,
    );
    expect(e.message).toBe(R.notYours);
    const pictureId = await libraryPicture(ws, 'Truck');
    await expectHfos(
      () => as(member, 'design.picture.cut_out', { pictureId }),
      'design_picture_forbidden',
    );
    expect((await as(member, 'design.picture.asks')).asks.length).toBeGreaterThan(0);
    await expectHfos(() => as(nouse, 'design.picture.asks'), 'forbidden');
    await expectHfos(() => as(nouse, 'design.picture.make', { ask: 'A red truck' }), 'forbidden');
    // Another business's asks are never read.
    expect((await as(stranger, 'design.picture.asks', { workspaceId: otherWs })).asks).toEqual([]);
  });

  it('lets three wait at once, and says to wait for one to finish', async () => {
    await settle();
    for (let i = 0; i < AI_PICTURE_LIMITS.atOnce; i++)
      await as(owner, 'design.picture.make', { ask: `Picture number ${i + 1}` });
    const e = await expectHfos(
      () => as(owner, 'design.picture.make', { ask: 'One too many' }),
      'design_pictures_waiting',
      429,
    );
    expect(e.message).toBe(R.tooMany(AI_PICTURE_LIMITS.atOnce));
    const pictureId = await libraryPicture(ws, 'Van');
    await expectHfos(
      () => as(owner, 'design.picture.cut_out', { pictureId }),
      'design_pictures_waiting',
    );
    // The newest first.
    const { asks } = await as(owner, 'design.picture.asks');
    expect(asks.slice(0, 3).map((a: Any) => a.ask)).toEqual([
      'Picture number 3',
      'Picture number 2',
      'Picture number 1',
    ]);
  });

  it('lets go of an ask nobody took up, so it holds nothing back', async () => {
    await settle();
    const lost = await as(owner, 'design.picture.make', { ask: 'A picture nobody made' });
    for (let i = 1; i < AI_PICTURE_LIMITS.atOnce; i++)
      await as(owner, 'design.picture.make', { ask: `Still waiting ${i}` });
    await rows(
      admin(),
      sql`update addon_design.picture_asks set asked_at = now() - interval '20 minutes'
          where id = ${lost.askId}`,
    );
    // Reading says so at once, whatever the row says.
    const { asks } = await as(owner, 'design.picture.asks', { ids: [lost.askId] });
    expect(asks[0]).toMatchObject({ status: 'failed', problem: R.lost });
    expect(await askRow(lost.askId)).toMatchObject({ status: 'waiting' });
    // The next ask writes it down, and isn't held back by it.
    await as(owner, 'design.picture.make', { ask: 'The next one' });
    expect(await askRow(lost.askId)).toMatchObject({ status: 'failed', problem: R.lost });
  });

  it('takes no more when Your pictures is full, counting the ones on their way', async () => {
    // In the other business, so the first one's library stays small.
    await rows(
      admin(),
      sql`insert into app.design_pictures (id, workspace_id, name, status, path, width, height)
          select f.id, ${otherWs}::uuid, 'filler ' || f.n, 'ready',
            ${otherWs}::text || '/' || f.id || '.webp', 800, 600
          from (select gen_random_uuid() as id, n
                from generate_series(1, ${PICTURE_LIBRARY_MAX - 1}::int) as n) f`,
    );
    const other = (name: string, input: Record<string, unknown>) =>
      as(stranger, name, { workspaceId: otherWs, ...input });
    // One place left: the first ask takes it, though nothing is made yet.
    await other('design.picture.make', { ask: 'The last one that fits' });
    await expectHfos(
      () => other('design.picture.make', { ask: 'One more than fits' }),
      'picture_library_full',
    );
  });
});

describe('asking for a background to be removed', () => {
  it('asks for a new picture named after the first, which stays as it is', async () => {
    await settle();
    const pictureId = await libraryPicture(ws, 'Truck');
    const out = await as(owner, 'design.picture.cut_out', { pictureId });
    expect(out).toMatchObject({ kind: 'cutout', name: 'Truck (no background)', cents: 3 });
    expect(out.askId).not.toBe(pictureId);
    const { asks } = await as(owner, 'design.picture.asks', { ids: [out.askId] });
    expect(asks[0]).toMatchObject({
      kind: 'cutout',
      ask: 'Truck',
      shape: null,
      status: 'waiting',
      sourcePath: `${ws}/${pictureId}.webp`,
    });
    expect((await eventsOf(out.askId, 'design.aipicture.asked'))[0]!.payload).toMatchObject({
      askId: out.askId,
      kind: 'cutout',
    });
  });

  it('is only for a ready picture of this business', async () => {
    await settle();
    const e = await expectHfos(
      () => as(owner, 'design.picture.cut_out', { pictureId: randomUUID() }),
      'design_picture_gone',
      404,
    );
    expect(e.message).toBe(R.sourceGone);
    const theirs = await libraryPicture(otherWs, 'Their van');
    await expectHfos(
      () => as(owner, 'design.picture.cut_out', { pictureId: theirs }),
      'design_picture_gone',
    );
    const making = await libraryPicture(ws, 'Still uploading', false);
    await expectHfos(
      () => as(owner, 'design.picture.cut_out', { pictureId: making }),
      'design_picture_gone',
    );
    const removed = await libraryPicture(ws, 'Removed');
    await rows(
      admin(),
      sql`update app.design_pictures set removed_at = now() where id = ${removed}`,
    );
    await expectHfos(
      () => as(owner, 'design.picture.cut_out', { pictureId: removed }),
      'design_picture_gone',
    );
  });
});

describe('the worker’s word on one it finished', () => {
  it('is kept once, and shows the picture once it’s in Your pictures', async () => {
    await settle();
    const out = await as(owner, 'design.picture.make', {
      ask: 'A lawn being mowed',
      shape: 'wide',
    });
    // The worker keeps the picture under the ask's own id, then says so.
    const path = `${ws}/${out.askId}.webp`;
    await rows(
      admin(),
      sql`insert into app.design_pictures (id, workspace_id, name, status, path, width, height)
          values (${out.askId}, ${ws}, ${out.name}, 'ready', ${path}, 1536, 1024)`,
    );
    expect(await finish(out.askId, { status: 'ready', width: 1536, height: 1024 })).toEqual({
      askId: out.askId,
      changed: true,
    });
    const { asks } = await as(member, 'design.picture.asks', { ids: [out.askId] });
    expect(asks[0]).toMatchObject({
      status: 'ready',
      problem: null,
      picture: { from: 'pictures', path, width: 1536, height: 1024 },
    });
    expect((await eventsOf(out.askId, 'design.aipicture.finished'))[0]!.payload).toMatchObject({
      askId: out.askId,
      kind: 'make',
      status: 'ready',
    });
    // Said again (its job ran twice), nothing changes.
    expect(await finish(out.askId, { status: 'failed', problem: R.busy })).toEqual({
      askId: out.askId,
      changed: false,
    });
    expect(await askRow(out.askId)).toMatchObject({ status: 'ready', problem: null });
    expect(await eventsOf(out.askId, 'design.aipicture.finished')).toHaveLength(1);

    // The Assistant is told its pictureId, to put it on a design.
    const told = op('design.picture.asks').ai!.answer!({ asks }, { workspaceId: ws }) as Any;
    expect(told.pictures[0]).toMatchObject({
      askId: out.askId,
      status: 'ready',
      pictureId: out.askId,
      width: 1536,
      height: 1024,
    });
  });

  it('says why one wasn’t made, in words to pass on', async () => {
    await settle();
    const out = await as(owner, 'design.picture.make', { ask: 'Something it won’t draw' });
    await finish(out.askId, { status: 'failed', problem: R.turnedDown });
    const { asks } = await as(owner, 'design.picture.asks', { ids: [out.askId] });
    expect(asks[0]).toMatchObject({ status: 'failed', problem: R.turnedDown, picture: null });
    const told = op('design.picture.asks').ai!.answer!({ asks }, { workspaceId: ws }) as Any;
    expect(told.pictures[0]).toMatchObject({ status: 'failed', why: R.turnedDown });
    expect(told.pictures[0].pictureId).toBeUndefined();
  });

  it('is the worker’s alone', async () => {
    await settle();
    const out = await as(owner, 'design.picture.make', { ask: 'A fence being painted' });
    await expect(
      executeCommand(
        api(),
        op('design.picture.finish') as CommandDef,
        { workspaceId: ws, askId: out.askId, status: 'ready', width: 10, height: 10 },
        human(owner),
        meta(),
      ),
    ).rejects.toThrow();
    expect(await askRow(out.askId)).toMatchObject({ status: 'waiting' });
  });
});
