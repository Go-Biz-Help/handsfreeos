/**
 * Design Studio on the database (docs/designstudio.md): its table is mirrored exactly; a design starts on a blank
 * page in a ready size or one typed in; saving carries the revision it was changed from, so a second window can't
 * overwrite the first, and refuses a drawing that's too big or holds another business's picture; its small picture is
 * kept only for the drawing it shows; a design saved as a template is on Templates, and using one starts a design of
 * its own with the same drawing; anyone who can use Design Studio renames and copies, and only owners and admins
 * remove; the editor is told the business's own details and brand kit; a design holds several pages; the drawing each
 * sitting left is kept as an earlier version, and one comes back with the brand kit as it is now; a design goes on a
 * customer as a file the worker is asked to draw, and on each of many with their own details in its blanks; and none
 * of it works while the add-on is off.
 */
import { randomUUID } from 'node:crypto';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { asUser, rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brandColor } from '../../src/addons/design/brand';
import {
  blankDoc,
  DESIGN_LIMITS,
  DesignDoc as DesignDocSchema,
  newLayerId,
  wordsIn,
  type DesignDoc,
} from '../../src/addons/design/doc';
import { designAddon } from '../../src/addons/design/manifest';
import { designAddonServer } from '../../src/addons/design/server';
import { STARTERS, STARTER_KINDS } from '../../src/addons/design/starters';
import { DESIGN_TABLES } from '../../src/addons/design/tables';
import {
  DESIGN_BLUE,
  newPage,
  newShape,
  newText,
  withLayer,
  withPage,
} from '../../src/addons/design/things';
import {
  addonRef,
  companyCreate,
  executeCommand,
  executeQuery,
  leadCreate,
  lookSet,
  organizationCreate,
  personCreate,
  type CommandDef,
  type HumanActor,
  type QueryDef,
  type SystemActor,
} from '../../src/server';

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

/** As a person, in a business (theirs unless another is named). */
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
/** As the worker, acting for the add-on on its own: after the brand kit changes, or as the add-on turns on. */
function worker(name: string, input: Record<string, unknown> = {}): Promise<Any> {
  const actor: SystemActor = {
    type: 'system',
    workspaceId: ws,
    organizationId: orgId,
    addon: addonRef(designAddon),
  };
  return executeCommand(
    testDbs().worker.db,
    op(name) as CommandDef,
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

let owner: TestUser;
let member: TestUser;
let helper: TestUser;
let stranger: TestUser;
let ws: string;
let orgId: string;
let otherWs: string;

/** The add-on on, set up the way the worker sets it up when it arrives: its kind of record. */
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

const PAGE = { width: 816, height: 1056 };
/** A drawing with a heading on it. */
const withHeading = (text: string, from: DesignDoc = blankDoc()): DesignDoc =>
  withLayer(from, newText(PAGE, 'heading', { text, font: 'Hanken Grotesk' }));
/** A tiny JPEG, as the editor sends a design's small picture. */
const PICTURE = `data:image/jpeg;base64,${Buffer.from('a small picture').toString('base64')}`;

/** A design as the table keeps it. */
const stored = async (designId: string) => {
  const [d] = await rows<{
    doc: DesignDoc;
    revision: number;
    preview: string | null;
    previewRevision: number | null;
    updatedAt: string;
    changedAt: string;
    editedBy: string | null;
  }>(
    admin(),
    sql`select doc, revision, preview, preview_revision as "previewRevision",
          updated_at::text as "updatedAt", changed_at::text as "changedAt", edited_by as "editedBy"
        from addon_design.designs where record_id = ${designId}`,
  );
  return d!;
};

beforeAll(async () => {
  [owner, member, helper, stranger] = await Promise.all([
    createTestUser('design-owner', { fullName: 'Olive Owner' }),
    createTestUser('design-member', { fullName: 'Mel Member' }),
    createTestUser('design-helper', { fullName: 'Hal Helper' }),
    createTestUser('design-stranger'),
  ]);
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Bayou Plumbing' },
    human(owner),
    meta(),
  );
  ws = made.output.workspaceId;
  orgId = made.output.organizationId;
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
        values (${ws}, ${member.id}, 'member'), (${ws}, ${helper.id}, 'member')`,
  );
  // A member the owner took "Add and edit customers" from: they design, and can't put a file on a customer.
  await rows(
    admin(),
    sql`insert into app.member_permission_overrides (workspace_id, user_id, permission, allowed)
        values (${ws}, ${helper.id}, 'records.write', false)`,
  );
  await install(ws);
  await install(otherWs);
}, 60_000);
afterAll(closeTestDbs);

describe('Design Studio’s table', () => {
  it('is mirrored in Drizzle exactly, and named in the manifest', async () => {
    for (const table of Object.values(DESIGN_TABLES)) {
      const live = await rows<{ column_name: string }>(
        admin(),
        sql`select column_name from information_schema.columns
            where table_schema = 'addon_design' and table_name = ${getTableName(table)}`,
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
          where c.relnamespace = 'addon_design'::regnamespace and c.relkind = 'r' order by 1`,
    );
    expect(tables.map((t) => t.name)).toEqual([...(designAddon.tables ?? [])].sort());
  });
});

describe('starting a design', () => {
  it('starts a newsletter on a blank page, named after its size until it’s given a name', async () => {
    const made = await as(member, 'design.design.create', { sizeKey: 'newsletter' });
    expect(made).toMatchObject({ name: 'Newsletter', template: false });
    const d = await as(owner, 'design.design.get', { designId: made.designId });
    expect(d).toMatchObject({
      name: 'Newsletter',
      sizeKey: 'newsletter',
      unit: 'in',
      width: 8.5,
      height: 11,
      group: 'print',
      size: 'Newsletter · 8.5 × 11 in',
      revision: 1,
      previewRevision: null,
      editedBy: 'Mel Member',
      template: false,
    });
    expect(d.doc.pages).toHaveLength(1);
    expect(d.doc.pages[0].layers).toEqual([]);
    // It's a record of the add-on's kind, so search, files and its timeline work on it.
    const [record] = await rows<{ name: string; key: string }>(
      admin(),
      sql`select r.name, t.key from app.custom_records r
          join app.custom_record_types t on t.id = r.type_id where r.id = ${made.designId}`,
    );
    expect(record).toEqual({ name: 'Newsletter', key: 'design_design' });
    // Other add-ons read about it in Design Studio's brief, newest first.
    const { lines } = await as(owner, 'design.brief');
    expect(lines[0]).toMatch(/^\d+ designs? in all\.$/);
    expect(lines[1]).toMatch(/^\d+ designs? changed this week: Newsletter/);
  });

  it('starts one in a size typed in, tidied, and says what a size needs', async () => {
    const made = await as(owner, 'design.design.create', {
      name: 'Door hanger',
      unit: 'in',
      width: 4.254,
      height: 11,
    });
    const d = await as(owner, 'design.design.get', { designId: made.designId });
    expect(d).toMatchObject({
      name: 'Door hanger',
      sizeKey: null,
      width: 4.25,
      size: 'Your own size · 4.25 × 11 in',
      group: 'print',
    });
    expect(await refused(as(owner, 'design.design.create', { name: 'No size' }))).toBe(
      'design_size_needed',
    );
    expect(
      await refused(as(owner, 'design.design.create', { unit: 'px', width: 50, height: 800 })),
    ).toBe('design_size_out_of_range');
    expect(
      await refused(as(owner, 'design.design.create', { unit: 'in', width: 60, height: 8 })),
    ).toBe('design_size_out_of_range');
  });
});

describe('saving', () => {
  it('keeps the drawing and moves the revision on; a save from an older revision is refused', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const first = withHeading('Clogged drain?');
    const saved = await as(owner, 'design.design.save', { designId, revision: 1, doc: first });
    expect(saved).toMatchObject({ designId, revision: 2 });
    // A second window still on revision 1 can't overwrite what the first saved, and is told who changed it.
    const late = as(member, 'design.design.save', {
      designId,
      revision: 1,
      doc: withHeading('Something else'),
    });
    await expect(late).rejects.toMatchObject({
      rule: 'design_changed_elsewhere',
      message: expect.stringContaining('Olive Owner changed this design'),
    });
    const d = await as(member, 'design.design.get', { designId });
    expect(d.revision).toBe(2);
    expect(d.doc.pages[0].layers[0]).toMatchObject({ kind: 'text', text: 'Clogged drain?' });
    // From the newest revision the member's change goes through, and the design says who changed it last.
    const next = await as(member, 'design.design.save', {
      designId,
      revision: 2,
      doc: withHeading('Gone today.', d.doc),
    });
    expect(next.revision).toBe(3);
    expect((await as(owner, 'design.design.get', { designId })).editedBy).toBe('Mel Member');
  });

  it('tells the business’s history once a sitting, not with every save', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'square' });
    let doc = blankDoc();
    for (let revision = 1; revision <= 4; revision++) {
      doc = withLayer(doc, newShape({ width: 1080, height: 1080 }, 'rect', '#2d69d8', revision));
      await as(owner, 'design.design.save', { designId, revision, doc });
    }
    const told = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.events
          where workspace_id = ${ws} and event_type = 'design.design.saved' and entity_id = ${designId}`,
    );
    expect(told[0]!.n).toBe(1);
    // Someone else picking it up is told again.
    await as(member, 'design.design.save', { designId, revision: 5, doc: blankDoc() });
    const after = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.events
          where workspace_id = ${ws} and event_type = 'design.design.saved' and entity_id = ${designId}`,
    );
    expect(after[0]!.n).toBe(2);
  });

  it('refuses a picture that isn’t this business’s own, and a drawing too big to keep', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'post' });
    const picture = (workspaceId: string) => ({
      id: newLayerId(),
      kind: 'image',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
      picture: {
        from: 'pictures',
        path: `${workspaceId}/${randomUUID()}.webp`,
        width: 1600,
        height: 1200,
      },
    });
    const withPicture = (workspaceId: string) => {
      const doc = blankDoc();
      return { ...doc, pages: [{ ...doc.pages[0]!, layers: [picture(workspaceId)] }] };
    };
    expect(
      await refused(
        as(owner, 'design.design.save', { designId, revision: 1, doc: withPicture(otherWs) }),
      ),
    ).toBe('design_picture_not_yours');
    const mine = await as(owner, 'design.design.save', {
      designId,
      revision: 1,
      doc: withPicture(ws),
    });
    expect(mine.revision).toBe(2);

    let big = blankDoc();
    const words = 'x'.repeat(DESIGN_LIMITS.text);
    for (let i = 0; i < 160; i++) big = withHeading(words, big);
    expect(
      await refused(as(owner, 'design.design.save', { designId, revision: 2, doc: big })),
    ).toBe('design_too_big');
    expect((await as(owner, 'design.design.get', { designId })).revision).toBe(2);
  });

  it('keeps a design’s small picture only for the drawing it shows', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'wide' });
    await as(owner, 'design.design.save', { designId, revision: 1, doc: withHeading('Hello') });
    // One drawn from the revision before is left.
    expect(
      await as(owner, 'design.design.keep_preview', { designId, revision: 1, picture: PICTURE }),
    ).toEqual({ kept: false });
    expect(
      await as(owner, 'design.design.keep_preview', { designId, revision: 2, picture: PICTURE }),
    ).toEqual({ kept: true });
    const list = await as(member, 'design.design.list', { search: 'wide post' });
    expect(list.designs.find((d: Any) => d.id === designId)).toMatchObject({
      revision: 2,
      previewRevision: 2,
    });
    const got = await as(member, 'design.design.previews', { designIds: [designId] });
    expect(got.previews).toEqual([{ designId, revision: 2, picture: PICTURE }]);
    // Anything that isn't a small JPEG is refused before it's kept.
    expect(
      await refused(
        as(owner, 'design.design.keep_preview', {
          designId,
          revision: 2,
          picture: 'data:text/html;base64,PGI+',
        }),
      ),
    ).toBe('validation');
  });
});

describe('the Designs page', () => {
  it('lists designs newest change first, finds them by name, and filters by where they’re going', async () => {
    const all = await as(member, 'design.design.list');
    expect(all.total).toBe(all.designs.length);
    expect(all.total).toBeGreaterThanOrEqual(5);
    const times = all.designs.map((d: Any) => new Date(d.updatedAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(all.designs.every((d: Any) => !d.template)).toBe(true);
    // Removing is for owners and admins.
    expect(all.canRemove).toBe(false);
    expect((await as(owner, 'design.design.list')).canRemove).toBe(true);

    const found = await as(member, 'design.design.list', { search: 'door' });
    expect(found.designs.map((d: Any) => d.name)).toEqual(['Door hanger']);
    const print = await as(member, 'design.design.list', { group: 'print' });
    expect(print.designs.length).toBeGreaterThanOrEqual(3);
    expect(print.designs.every((d: Any) => d.group === 'print')).toBe(true);
    const post = await as(member, 'design.design.list', { group: 'post' });
    expect(post.designs.every((d: Any) => d.group === 'post')).toBe(true);
    expect(print.total + post.total).toBe(all.total);
    const one = await as(member, 'design.design.list', { limit: 1 });
    expect(one.designs).toHaveLength(1);
    expect(one.total).toBe(all.total);
  });

  it('renames a design, and copies one with its drawing', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'card' });
    await as(owner, 'design.design.save', { designId, revision: 1, doc: withHeading('Sam Reyes') });
    expect(
      await as(member, 'design.design.rename', { designId, name: '  Sam’s business card ' }),
    ).toMatchObject({ name: 'Sam’s business card', template: false });
    expect(await refused(as(member, 'design.design.rename', { designId, name: '  ' }))).toBe(
      'validation',
    );
    const copy = await as(member, 'design.design.duplicate', { designId });
    expect(copy).toMatchObject({ name: 'Copy of Sam’s business card', template: false });
    expect(copy.designId).not.toBe(designId);
    const d = await as(owner, 'design.design.get', { designId: copy.designId });
    expect(d).toMatchObject({ revision: 1, sizeKey: 'card', editedBy: 'Mel Member' });
    expect(d.doc.pages[0].layers[0]).toMatchObject({ text: 'Sam Reyes' });
    // Its record carries the new name too, which is what search finds.
    const [record] = await rows<{ name: string }>(
      admin(),
      sql`select name from app.custom_records where id = ${designId}`,
    );
    expect(record!.name).toBe('Sam’s business card');
  });
});

describe('templates', () => {
  it('saves a design as a template, and starts the next one from it', async () => {
    const { designId } = await as(owner, 'design.design.create', {
      sizeKey: 'newsletter',
      name: 'November newsletter',
    });
    await as(owner, 'design.design.save', {
      designId,
      revision: 1,
      doc: withHeading('Winter is coming'),
    });
    await as(owner, 'design.design.keep_preview', { designId, revision: 2, picture: PICTURE });

    const template = await as(member, 'design.template.save', { designId });
    expect(template).toMatchObject({ name: 'November newsletter', template: true });
    expect(template.designId).not.toBe(designId);
    // It's on Templates, with the design's small picture, and the design is still on Designs.
    const templates = await as(member, 'design.design.list', { show: 'templates' });
    expect(templates.designs.map((d: Any) => d.id)).toEqual([template.designId]);
    expect(templates.designs[0]).toMatchObject({ template: true, previewRevision: 1 });
    const designs = await as(member, 'design.design.list', { search: 'november' });
    expect(designs.designs.map((d: Any) => d.id)).toEqual([designId]);

    // The next issue starts from the template, with the same words and a name of its own.
    const next = await as(member, 'design.template.use', {
      templateId: template.designId,
      name: 'December newsletter',
    });
    expect(next).toMatchObject({ name: 'December newsletter', template: false });
    const d = await as(member, 'design.design.get', { designId: next.designId });
    expect(d).toMatchObject({ sizeKey: 'newsletter', revision: 1, template: false });
    expect(d.doc.pages[0].layers[0]).toMatchObject({ text: 'Winter is coming' });
    // Changing the new design leaves the template as it was.
    await as(member, 'design.design.save', {
      designId: next.designId,
      revision: 1,
      doc: withHeading('Happy holidays'),
    });
    const kept = await as(member, 'design.design.get', { designId: template.designId });
    expect(kept.doc.pages[0].layers[0]).toMatchObject({ text: 'Winter is coming' });
    // Left unnamed, it's named after the template.
    expect(
      await as(member, 'design.template.use', { templateId: template.designId }),
    ).toMatchObject({ name: 'November newsletter', template: false });

    // A design isn't a template to start from, and a template isn't saved as one again.
    expect(await refused(as(member, 'design.template.use', { templateId: designId }))).toBe(
      'design_not_template',
    );
    expect(await refused(as(member, 'design.template.save', { designId: template.designId }))).toBe(
      'design_already_template',
    );
  });
});

describe('removing', () => {
  it('is for owners and admins, and archives the design’s record rather than deleting it', async () => {
    const { designId } = await as(member, 'design.design.create', { sizeKey: 'story' });
    await expect(as(member, 'design.design.remove', { designId })).rejects.toMatchObject({
      rule: 'design_remove_forbidden',
      message: expect.stringContaining('owner or admin'),
    });
    expect(await as(owner, 'design.design.remove', { designId })).toMatchObject({
      designId,
      name: 'Story',
    });
    const list = await as(owner, 'design.design.list', { search: 'story' });
    expect(list.designs).toEqual([]);
    expect(await refused(as(owner, 'design.design.get', { designId }))).toBe('not_found');
    expect(
      await refused(as(owner, 'design.design.save', { designId, revision: 1, doc: blankDoc() })),
    ).toBe('not_found');
    // Its row is kept with its archived record, so restoring the record brings the design back.
    const [kept] = await rows<{ archived: boolean; designs: number }>(
      admin(),
      sql`select r.archived_at is not null as archived,
            (select count(*)::int from addon_design.designs d where d.record_id = r.id) as designs
          from app.custom_records r where r.id = ${designId}`,
    );
    expect(kept).toEqual({ archived: true, designs: 1 });
  });
});

describe('the editor’s brand kit', () => {
  it('hands over the business’s own details, and says who may add pictures', async () => {
    const kit = await as(owner, 'design.kit.get');
    expect(kit.business.name).toBe('Bayou Plumbing');
    expect(kit).toMatchObject({ logo: null, canChangeKit: true });
    expect(typeof kit.timeZone).toBe('string');
    // A member uses what's there; uploading to Your pictures is for people who can change the business's pages.
    expect((await as(member, 'design.kit.get')).canChangeKit).toBe(false);
  });
});

describe('the ready-made templates', () => {
  /** The brand kit's color, changed the way Settings → Workspace → Brand kit changes it. */
  const setColor = (color: string) =>
    executeCommand(api(), lookSet, { workspaceId: ws, color }, human(owner), meta());
  const colorsOf = (doc: DesignDoc) =>
    JSON.stringify(doc).match(/#[0-9a-f]{6}/g) ?? ([] as string[]);

  it('arrive filled for the business: its details and its line of work, its own first', async () => {
    await rows(
      admin(),
      sql`update app.workspaces
          set industry = 'plumbing',
              settings = settings || ${JSON.stringify({ website: 'https://bayouplumbing.example/' })}::jsonb
          where id = ${ws}`,
    );
    const { starters } = await as(member, 'design.starter.list');
    expect(starters).toHaveLength(STARTERS.length);
    expect(new Set(starters.map((s: Any) => s.key)).size).toBe(STARTERS.length);
    // A plumber's own come first, marked; then the ones for everyone.
    expect(starters[0]).toMatchObject({ key: 'sign-job-site', kind: 'sign', forYou: true });
    expect(
      starters.filter((s: Any) => s.forYou).every((s: Any, i: number) => starters[i] === s),
    ).toBe(true);
    const flyer = starters.find((s: Any) => s.key === 'flyer-special');
    expect(flyer).toMatchObject({
      name: 'Seasonal special',
      kind: 'flyer',
      sizeKey: 'flyer',
      sizeName: 'Flyer',
      size: 'Flyer · 8.5 × 11 in',
      width: 816,
      height: 1056,
      forYou: false,
    });
    // Each is a whole drawing the editor could open as it is, with the business on it.
    for (const s of starters) expect(DesignDocSchema.safeParse(s.doc).success, s.key).toBe(true);
    const said = wordsIn(flyer.doc).join(' | ');
    expect(said).toContain('Bayou Plumbing');
    expect(said).toContain('bayouplumbing.example');
    expect(said).not.toContain('https://');
    // No phone number yet: a place to type one.
    expect(said).toContain('Your phone number');
    // No brand color yet: HandsFreeOS's own.
    expect(colorsOf(flyer.doc)).toContain(DESIGN_BLUE);

    // One kind at a time.
    for (const kind of STARTER_KINDS) {
      const of = await as(member, 'design.starter.list', { kind });
      expect(of.starters.length, kind).toBe(STARTERS.filter((s) => s.kind === kind).length);
      expect(of.starters.every((s: Any) => s.kind === kind)).toBe(true);
    }
    expect(await refused(as(member, 'design.starter.list', { kind: 'banner' }))).toBe('validation');
    // What the Assistant is told is the list to pick from, not forty drawings.
    const told = op('design.starter.list').ai!.answer!({ starters }, { workspaceId: ws }) as Any;
    expect(told.templates).toHaveLength(STARTERS.length);
    expect(told.templates[0]).toEqual({
      starterKey: 'sign-job-site',
      name: starters[0].name,
      kind: 'sign',
      size: starters[0].size,
      forThisLineOfWork: true,
    });
    expect(JSON.stringify(told).length).toBeLessThan(8000);
  });

  it('start a design in the business’s own color and font, which then keeps up with the brand kit', async () => {
    await executeCommand(
      api(),
      lookSet,
      { workspaceId: ws, color: '#e2572b', font: 'Poppins' },
      human(owner),
      meta(),
    );
    const made = await as(member, 'design.starter.use', { starterKey: 'flyer-special' });
    expect(made).toMatchObject({ name: 'Seasonal special', template: false });
    const d = await as(member, 'design.design.get', { designId: made.designId });
    expect(d).toMatchObject({
      name: 'Seasonal special',
      sizeKey: 'flyer',
      unit: 'in',
      width: 8.5,
      height: 11,
      revision: 1,
      template: false,
      previewRevision: null,
      editedBy: 'Mel Member',
    });
    expect(colorsOf(d.doc)).toContain('#e2572b');
    expect(colorsOf(d.doc)).not.toContain(DESIGN_BLUE);
    expect(
      d.doc.pages[0].layers
        .filter((l: Any) => l.kind === 'text')
        .every((l: Any) => l.font === 'Poppins'),
    ).toBe(true);
    // It's a design like any other: on Designs, and the editor saves over it.
    const list = await as(member, 'design.design.list', { search: 'seasonal special' });
    expect(list.designs.map((x: Any) => x.id)).toContain(made.designId);
    // The business's history says which template it came from.
    const events = await rows<{ payload: Any }>(
      admin(),
      sql`select payload from app.events
          where workspace_id = ${ws} and event_type = 'design.starter.used' and entity_id = ${made.designId}`,
    );
    expect(events).toHaveLength(1);
    expect(events[0]!.payload).toMatchObject({ starterKey: 'flyer-special', sizeKey: 'flyer' });

    // With a name of its own; and one that isn't a template says so.
    expect(
      await as(member, 'design.starter.use', { starterKey: 'card-clean', name: 'My card' }),
    ).toMatchObject({ name: 'My card', template: false });
    await expect(
      as(member, 'design.starter.use', { starterKey: 'flyer-of-the-future' }),
    ).rejects.toMatchObject({
      rule: 'design_starter_gone',
      message: expect.stringContaining('Templates'),
    });

    // The editor drew its small picture. Then the brand color changes.
    await as(member, 'design.design.keep_preview', {
      designId: made.designId,
      revision: 1,
      picture: PICTURE,
    });
    const before = await stored(made.designId);
    expect(before.previewRevision).toBe(1);
    await setColor('#2f9e44');
    // Reading it answers in the new color at once, before the catch-up has run.
    const read = await as(member, 'design.design.get', { designId: made.designId });
    expect(colorsOf(read.doc)).toContain('#2f9e44');
    expect(colorsOf(read.doc)).not.toContain('#e2572b');
    expect(colorsOf((await stored(made.designId)).doc)).toContain('#e2572b');

    // The catch-up (the worker's, on look.changed) keeps it that way, and asks for a new small picture.
    const caught = await worker('design.brand.follow');
    expect(caught.changed).toBeGreaterThanOrEqual(2);
    const after = await stored(made.designId);
    expect(after.doc).toEqual(read.doc);
    expect(colorsOf(after.doc)).toContain(brandColor('text', { color: '#2f9e44' }));
    // Not an edit: the same revision (an open editor's next save isn't a conflict), the same person, and the same
    // Changed time on Designs, which only a person's own change moves.
    expect(after).toMatchObject({
      revision: before.revision,
      editedBy: before.editedBy,
      changedAt: before.changedAt,
      preview: null,
      previewRevision: null,
    });
    expect(new Date(read.updatedAt).getTime()).toBe(new Date(before.changedAt).getTime());
    // Nothing left to catch up; and a design with nothing of the kit's on it was never touched.
    expect(await worker('design.brand.follow')).toEqual({ changed: 0 });
    // It's the add-on's own work: nobody runs it by hand.
    expect(await refused(as(owner, 'design.brand.follow'))).not.toBe('went through');

    // A thing the person recolored themselves stops following: the editor saves it without its mark.
    const mine = read.doc as DesignDoc;
    const band = mine.pages[0]!.layers.find((l) => l.kind === 'shape' && l.fillFrom === 'brand')!;
    const { fillFrom: _was, ...plain } = band as Any;
    await as(member, 'design.design.save', {
      designId: made.designId,
      revision: 1,
      doc: {
        ...mine,
        pages: [
          {
            ...mine.pages[0]!,
            layers: mine.pages[0]!.layers.map((l) =>
              l.id === band.id ? { ...plain, fill: '#111111' } : l,
            ),
          },
        ],
      },
    });
    await setColor('#14325c');
    await worker('design.brand.follow');
    const last = await as(member, 'design.design.get', { designId: made.designId });
    expect(last.doc.pages[0].layers.find((l: Any) => l.id === band.id).fill).toBe('#111111');
    expect(colorsOf(last.doc)).toContain('#14325c');
    expect(colorsOf(last.doc)).not.toContain('#2f9e44');
  });
});

describe('pages', () => {
  it('keeps a design of several pages, says how many, and holds only so many', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'card' });
    const front = withHeading('Sam Reyes');
    const back = { ...newPage(front.pages[0]), background: '#14325c' };
    let doc = withPage(front, back);
    doc = withLayer(
      doc,
      newText(PAGE, 'body', { text: '(504) 555-0142', font: 'Hanken Grotesk' }),
      back.id,
    );
    await as(owner, 'design.design.save', { designId, revision: 1, doc });
    const d = await as(member, 'design.design.get', { designId });
    expect(d.doc.pages).toHaveLength(2);
    expect(d.doc.pages[1]).toMatchObject({ id: back.id, background: '#14325c' });
    expect(d.doc.pages[1].layers[0]).toMatchObject({ text: '(504) 555-0142' });
    expect(wordsIn(d.doc)).toContain('(504) 555-0142');
    const list = await as(member, 'design.design.list', { search: 'business card' });
    expect(list.designs.find((x: Any) => x.id === designId)).toMatchObject({ pages: 2 });

    // One page too many is refused, saying how many a design holds.
    let full = doc;
    while (full.pages.length <= DESIGN_LIMITS.pages)
      full = { ...full, pages: [...full.pages, newPage()] };
    expect(full.pages).toHaveLength(DESIGN_LIMITS.pages + 1);
    expect(
      await refused(as(owner, 'design.design.save', { designId, revision: 2, doc: full })),
    ).toBe('validation');
    // Two pages can't share an id, nor can a thing be on two pages.
    const twin = { ...doc, pages: [doc.pages[0]!, { ...doc.pages[1]!, id: doc.pages[0]!.id }] };
    expect(
      await refused(as(owner, 'design.design.save', { designId, revision: 2, doc: twin })),
    ).toBe('validation');
    const twice = {
      ...doc,
      pages: [doc.pages[0]!, { ...doc.pages[1]!, layers: [...doc.pages[0]!.layers] }],
    };
    expect(
      await refused(as(owner, 'design.design.save', { designId, revision: 2, doc: twice })),
    ).toBe('validation');
    // Twelve is fine.
    const twelve = { ...full, pages: full.pages.slice(0, DESIGN_LIMITS.pages) };
    expect(
      (await as(owner, 'design.design.save', { designId, revision: 2, doc: twelve })).revision,
    ).toBe(3);
  });
});

describe('earlier versions', () => {
  const versions = (designId: string) =>
    as(member, 'design.version.list', { designId }).then((r) => r.versions as Any[]);
  /** The design left alone for an hour, with all that was kept of it: its next save starts a new sitting. */
  const anHourOn = async (designId: string) => {
    await rows(
      admin(),
      sql`update addon_design.designs set changed_at = changed_at - interval '1 hour'
          where record_id = ${designId}`,
    );
    await rows(
      admin(),
      sql`update addon_design.design_versions set saved_at = saved_at - interval '1 hour'
          where record_id = ${designId}`,
    );
  };

  it('keeps the drawing each sitting left, and brings one back with nothing lost', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    // A blank page isn't worth keeping, and saves within a sitting keep nothing more.
    await as(owner, 'design.design.save', { designId, revision: 1, doc: withHeading('One') });
    await as(owner, 'design.design.save', { designId, revision: 2, doc: withHeading('Two') });
    expect(await versions(designId)).toEqual([]);
    // Back an hour later: what the last sitting left is kept as the new one starts.
    await anHourOn(designId);
    const left = (await stored(designId)).changedAt;
    await as(owner, 'design.design.save', { designId, revision: 3, doc: withHeading('Three') });
    let kept = await versions(designId);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({
      revision: 3,
      why: 'sitting',
      savedBy: 'Olive Owner',
      pages: 1,
    });
    expect(new Date(kept[0].savedAt).getTime()).toBe(new Date(left).getTime());
    // Someone else picking it up starts a sitting too.
    await as(member, 'design.design.save', { designId, revision: 4, doc: withHeading('Four') });
    kept = await versions(designId);
    expect(kept.map((v) => v.revision)).toEqual([4, 3]);

    // One opens with its drawing, for the editor to show.
    const two = await as(member, 'design.version.get', { designId, versionId: kept[1].id });
    expect(two).toMatchObject({ revision: 3, why: 'sitting' });
    expect(two.doc.pages[0].layers[0]).toMatchObject({ text: 'Two' });

    // Bringing it back keeps what was there first, moves the revision on and asks for a new small picture.
    await as(member, 'design.design.keep_preview', { designId, revision: 5, picture: PICTURE });
    const back = await as(member, 'design.version.restore', { designId, versionId: kept[1].id });
    expect(back).toMatchObject({ designId, revision: 6, template: false });
    expect(back.doc.pages[0].layers[0]).toMatchObject({ text: 'Two' });
    const now = await as(owner, 'design.design.get', { designId });
    expect(now).toMatchObject({ revision: 6, previewRevision: null, editedBy: 'Mel Member' });
    expect(now.doc).toEqual(back.doc);
    kept = await versions(designId);
    expect(kept[0]).toMatchObject({ revision: 5, why: 'restore', savedBy: 'Mel Member' });
    expect(
      (await as(owner, 'design.version.get', { designId, versionId: kept[0].id })).doc,
    ).toMatchObject({ pages: [{ layers: [{ text: 'Four' }] }] });
    // An open editor still on the old revision can't save over it.
    expect(
      await refused(
        as(owner, 'design.design.save', { designId, revision: 5, doc: withHeading('Late') }),
      ),
    ).toBe('design_changed_elsewhere');
    // The business's history says it came back, and from which.
    const told = await rows<{ payload: Any }>(
      admin(),
      sql`select payload from app.events
          where workspace_id = ${ws} and event_type = 'design.version.restored' and entity_id = ${designId}`,
    );
    expect(told.map((e) => e.payload)).toEqual([
      expect.objectContaining({ revision: 6, fromRevision: 3 }),
    ]);

    // A version of another design, or one that's gone, says so.
    const other = await as(owner, 'design.design.create', { sizeKey: 'post' });
    await expect(
      as(owner, 'design.version.restore', { designId: other.designId, versionId: kept[0].id }),
    ).rejects.toMatchObject({
      rule: 'design_version_gone',
      message: expect.stringContaining('Earlier versions'),
    });
    expect(
      await refused(as(owner, 'design.version.get', { designId, versionId: randomUUID() })),
    ).toBe('design_version_gone');
  });

  it('keeps how a copied or ready-made design started, and only the newest of many', async () => {
    const made = await as(member, 'design.starter.use', { starterKey: 'card-clean' });
    await as(member, 'design.design.save', {
      designId: made.designId,
      revision: 1,
      doc: withHeading('All mine now'),
    });
    const kept = await versions(made.designId);
    expect(kept.map((v) => v.revision)).toEqual([1]);

    // Thirty are kept: one more, and the oldest goes.
    const [d] = await rows<{ doc: Any }>(
      admin(),
      sql`select doc from addon_design.designs where record_id = ${made.designId}`,
    );
    for (let i = 0; i < DESIGN_LIMITS.versions + 2; i++)
      await rows(
        admin(),
        sql`insert into addon_design.design_versions
              (record_id, workspace_id, revision, doc, why, saved_by, saved_at)
            values (${made.designId}, ${ws}, ${100 + i}, ${JSON.stringify(d!.doc)}::jsonb, 'sitting',
              ${member.id}, now() - make_interval(days => ${i + 1}))`,
      );
    await anHourOn(made.designId);
    await as(member, 'design.design.save', {
      designId: made.designId,
      revision: 2,
      doc: withHeading('Another day'),
    });
    const after = await versions(made.designId);
    expect(after).toHaveLength(DESIGN_LIMITS.versions);
    // The newest stay: this sitting’s, then the days before, newest first; the oldest went.
    expect(after[0]).toMatchObject({ revision: 2 });
    expect(after.map((v) => v.revision)).not.toContain(100 + DESIGN_LIMITS.versions + 1);
    expect(after.map((v) => v.revision)).not.toContain(100 + DESIGN_LIMITS.versions);
    const times = after.map((v) => new Date(v.savedAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it('goes with its design, and stays inside its business', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'square' });
    await as(owner, 'design.design.save', { designId, revision: 1, doc: withHeading('Mine') });
    await anHourOn(designId);
    await as(owner, 'design.design.save', { designId, revision: 2, doc: withHeading('Still') });
    const [v] = await versions(designId);
    expect(await refused(as(stranger, 'design.version.list', { designId }))).not.toBe(
      'went through',
    );
    expect(
      await refused(as(stranger, 'design.version.list', { workspaceId: otherWs, designId })),
    ).toBe('not_found');
    expect(
      await refused(
        as(stranger, 'design.version.restore', {
          workspaceId: otherWs,
          designId,
          versionId: v.id,
        }),
      ),
    ).toBe('not_found');
    // The other business reads none of its rows, even asking the table itself.
    const seen = await asUser(api(), stranger.claims, (tx) =>
      rows<{ n: number }>(tx, sql`select count(*)::int as n from addon_design.design_versions`),
    );
    expect(seen[0]!.n).toBe(0);
    const mine = await asUser(api(), member.claims, (tx) =>
      rows<{ n: number }>(
        tx,
        sql`select count(*)::int as n from addon_design.design_versions where record_id = ${designId}`,
      ),
    );
    expect(mine[0]!.n).toBe(1);
  });
});

describe('putting a design on a customer', () => {
  it('asks for the file to be drawn, for whoever could add a file there', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    await as(owner, 'design.design.rename', { designId, name: 'Fall flyer' });
    await as(owner, 'design.design.save', { designId, revision: 1, doc: withHeading('Fall') });
    const person = (
      await executeCommand(
        api(),
        personCreate,
        { workspaceId: ws, firstName: 'Linh', lastName: 'Nguyen' },
        human(owner),
        meta(),
      )
    ).output.personId;

    const asked = await as(member, 'design.design.attach', {
      designId,
      recordType: 'person',
      recordId: person,
    });
    expect(asked).toMatchObject({
      designId,
      fileName: 'Fall flyer.pdf',
      onName: 'Linh Nguyen',
      recordType: 'person',
      recordId: person,
    });
    // The worker hears which drawing, what kind of file and where it goes; the file itself comes from there.
    const events = await rows<{ payload: Any }>(
      admin(),
      sql`select payload from app.events
          where workspace_id = ${ws} and event_type = 'design.file.asked' and entity_id = ${designId}`,
    );
    expect(events.map((e) => e.payload)).toEqual([
      expect.objectContaining({
        designId,
        revision: 2,
        kind: 'pdf',
        recordType: 'person',
        recordId: person,
        fileId: asked.fileId,
        fileName: 'Fall flyer.pdf',
      }),
    ]);
    const png = await as(owner, 'design.design.attach', {
      designId,
      recordType: 'person',
      recordId: person,
      kind: 'png',
    });
    expect(png.fileName).toBe('Fall flyer.png');
    expect(png.fileId).not.toBe(asked.fileId);

    // Someone who can't add to customers is told who can; and a customer who isn't there, that they're gone.
    await expect(
      as(helper, 'design.design.attach', { designId, recordType: 'person', recordId: person }),
    ).rejects.toMatchObject({
      rule: 'design_attach_forbidden',
      message: expect.stringContaining('owner'),
    });
    await expect(
      as(owner, 'design.design.attach', {
        designId,
        recordType: 'lead',
        recordId: randomUUID(),
      }),
    ).rejects.toMatchObject({ rule: 'design_attach_gone' });
    // A template is something to start from, not something to hand a customer.
    const template = await as(owner, 'design.template.save', { designId });
    await expect(
      as(owner, 'design.design.attach', {
        designId: template.designId,
        recordType: 'person',
        recordId: person,
      }),
    ).rejects.toMatchObject({
      rule: 'design_attach_template',
      message: expect.stringContaining('Start a design from it'),
    });
    // Another business's customer is never this one's to put a file on.
    const theirs = (
      await executeCommand(
        api(),
        personCreate,
        { workspaceId: otherWs, firstName: 'Not', lastName: 'Ours' },
        human(stranger),
        meta(),
      )
    ).output.personId;
    expect(
      await refused(
        as(owner, 'design.design.attach', { designId, recordType: 'person', recordId: theirs }),
      ),
    ).toBe('design_attach_gone');
  });
});

describe('one design for each of many', () => {
  /** A customer, a company or a lead, added the way a screen adds one: in the adder's own business. */
  const add = (def: unknown, input: Record<string, unknown>, by: TestUser = owner): Promise<Any> =>
    executeCommand(
      api(),
      def as CommandDef,
      { workspaceId: by === stranger ? otherWs : ws, ...input },
      human(by),
      meta(),
    ).then((r) => r.output);
  const askedFor = (designId: string) =>
    rows<{ payload: Any }>(
      admin(),
      sql`select payload from app.events
          where workspace_id = ${ws} and event_type = 'design.file.asked' and entity_id = ${designId}`,
    );

  it('says what each one fills a design’s blanks with, in the order asked', async () => {
    const { companyId } = await add(companyCreate, { name: 'Lopez Bakery' });
    const { personId: maria } = await add(personCreate, {
      firstName: 'Maria',
      lastName: 'Lopez',
      email: 'maria.lopez@example.com',
      phone: '(713) 555-0177',
      companyId,
      address: {
        line1: '120 Elm St',
        line2: 'Apt 4',
        city: 'Dallas',
        state: 'TX',
        postalCode: '75201',
      },
    });
    const { personId: lee } = await add(personCreate, { lastName: 'Lee' });
    const { personId: theirs } = await add(
      personCreate,
      { firstName: 'Not', lastName: 'Ours' },
      stranger,
    );
    const { leadId } = await add(leadCreate, { title: 'AC replacement', personId: maria });
    const marias = {
      'person.first_name': 'Maria',
      'person.last_name': 'Lopez',
      'person.name': 'Maria Lopez',
      'person.email': 'maria.lopez@example.com',
      'person.phone': '(713) 555-0177',
      'person.address': '120 Elm St, Apt 4',
      'person.city': 'Dallas',
      'person.state': 'TX',
      'person.zip': '75201',
      'company.name': 'Lopez Bakery',
    };

    // Customers are who it's for unless something else is named. One asked for twice comes back once; another
    // business's customer, and one who was never there, don't come back at all.
    const people = await as(owner, 'design.fill.list', {
      recordIds: [lee, theirs, maria, randomUUID(), lee],
    });
    expect(people.fills).toEqual([
      // Only what they have: a blank for anything else comes out empty.
      { recordId: lee, name: 'Lee', values: { 'person.last_name': 'Lee', 'person.name': 'Lee' } },
      { recordId: maria, name: 'Maria Lopez', values: marias },
    ]);

    // A company has no person; a lead says its own title and its customer's details.
    const companies = await as(owner, 'design.fill.list', {
      recordType: 'company',
      recordIds: [companyId],
    });
    expect(companies.fills).toEqual([
      { recordId: companyId, name: 'Lopez Bakery', values: { 'company.name': 'Lopez Bakery' } },
    ]);
    const leads = await as(owner, 'design.fill.list', { recordType: 'lead', recordIds: [leadId] });
    expect(leads.fills).toEqual([
      {
        recordId: leadId,
        name: 'AC replacement',
        values: { ...marias, 'lead.title': 'AC replacement' },
      },
    ]);
    // A record of one of the business's own kinds says its name. A design is one.
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    await as(owner, 'design.design.rename', { designId, name: 'Job 1042' });
    const records = await as(owner, 'design.fill.list', {
      recordType: 'custom_record',
      recordIds: [designId],
    });
    expect(records.fills).toEqual([
      { recordId: designId, name: 'Job 1042', values: { 'record.name': 'Job 1042' } },
    ]);

    // Nobody picked, or more than a hundred of them, is refused before anything is read.
    expect(await refused(as(owner, 'design.fill.list', { recordIds: [] }))).toBe('validation');
    expect(
      await refused(
        as(owner, 'design.fill.list', {
          recordIds: Array.from({ length: 101 }, () => randomUUID()),
        }),
      ),
    ).toBe('validation');
    // Another business can't ask about this one's customers.
    expect(
      (await as(stranger, 'design.fill.list', { workspaceId: otherWs, recordIds: [maria] })).fills,
    ).toEqual([]);
  });

  it('asks for a file on each of them, all or none', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    await as(owner, 'design.design.rename', { designId, name: 'Thank-you card' });
    await as(owner, 'design.design.save', {
      designId,
      revision: 1,
      doc: withHeading('Thank you, {{person.first_name}}!\n{{person.city}}'),
    });
    const { personId: ana } = await add(personCreate, { firstName: 'Ana', lastName: 'Diaz' });
    const { personId: ben } = await add(personCreate, { firstName: 'Ben', lastName: 'Okafor' });

    const asked = await as(member, 'design.design.attach_many', {
      designId,
      recordIds: [ana, ben, ana],
    });
    expect(asked).toMatchObject({
      designId,
      fileName: 'Thank-you card.pdf',
      recordType: 'person',
      count: 2,
      // What the design's blanks are called, so whoever asked can be told what gets filled,
      blanks: ['First name', 'City'],
      // and who has nothing on file for one: it's left out of their copy.
      missing: [{ blank: 'City', who: ['Ana Diaz', 'Ben Okafor'] }],
    });
    expect(asked.files).toEqual([
      { recordId: ana, fileId: expect.any(String), onName: 'Ana Diaz' },
      { recordId: ben, fileId: expect.any(String), onName: 'Ben Okafor' },
    ]);
    expect(asked.files[0].fileId).not.toBe(asked.files[1].fileId);
    // The worker hears once for each of them: it draws each one's own copy, and keeps it on their page.
    const events = await askedFor(designId);
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.payload)).toEqual(
      expect.arrayContaining(
        asked.files.map((f: { recordId: string; fileId: string }) =>
          expect.objectContaining({
            designId,
            revision: 2,
            kind: 'pdf',
            recordType: 'person',
            recordId: f.recordId,
            fileId: f.fileId,
            fileName: 'Thank-you card.pdf',
          }),
        ),
      ),
    );

    // One of them gone: nobody gets one, and the refusal says how many.
    await expect(
      as(owner, 'design.design.attach_many', { designId, recordIds: [ana, randomUUID(), ben] }),
    ).rejects.toMatchObject({
      rule: 'design_attach_gone',
      message: expect.stringContaining('1 of those 3 customers'),
    });
    // Asked about one only, it reads the way putting it on one customer does.
    await expect(
      as(owner, 'design.design.attach_many', { designId, recordIds: [randomUUID()] }),
    ).rejects.toMatchObject({
      rule: 'design_attach_gone',
      message: expect.stringContaining('That customer'),
    });
    // Someone who can't add to customers is told who can.
    await expect(
      as(helper, 'design.design.attach_many', { designId, recordIds: [ana, ben] }),
    ).rejects.toMatchObject({
      rule: 'design_attach_forbidden',
      message: expect.stringContaining('owner'),
    });
    expect(
      await refused(
        as(owner, 'design.design.attach_many', {
          designId,
          recordIds: Array.from({ length: 101 }, () => randomUUID()),
        }),
      ),
    ).toBe('validation');
    expect(await askedFor(designId)).toHaveLength(2);

    // A design with no blank still goes on each of them, and says every copy will be the same.
    const plain = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const same = await as(owner, 'design.design.attach_many', {
      designId: plain.designId,
      recordIds: [ana],
      kind: 'png',
    });
    expect(same).toMatchObject({ count: 1, blanks: [], missing: [] });
    expect(same.fileName.endsWith('.png')).toBe(true);
    // A template is something to start from, not something to hand a customer.
    const template = await as(owner, 'design.template.save', { designId });
    await expect(
      as(owner, 'design.design.attach_many', { designId: template.designId, recordIds: [ana] }),
    ).rejects.toMatchObject({ rule: 'design_attach_template' });
  });
});

describe('keeping a design in Your pictures', () => {
  it('asks for the page to be drawn, for whoever could add a picture themselves', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    await as(owner, 'design.design.rename', { designId, name: 'Fall flyer' });
    await as(owner, 'design.design.save', { designId, revision: 1, doc: withHeading('Fall') });

    const asked = await as(owner, 'design.design.keep_picture', { designId });
    expect(asked).toMatchObject({ designId, pictureName: 'Fall flyer.png', page: 1 });
    // The worker hears which drawing, which page, and the picture's own id and name; it draws and keeps it.
    const events = await rows<{ payload: Any }>(
      admin(),
      sql`select payload from app.events
          where workspace_id = ${ws} and event_type = 'design.picture.asked' and entity_id = ${designId}`,
    );
    expect(events.map((e) => e.payload)).toEqual([
      expect.objectContaining({
        designId,
        revision: 2,
        page: 1,
        pictureId: asked.pictureId,
        pictureName: 'Fall flyer.png',
        by: owner.id,
      }),
    ]);
    // Nothing is in the library until the worker has drawn it.
    const kept = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.design_pictures where id = ${asked.pictureId}`,
    );
    expect(kept[0]!.n).toBe(0);

    // A page the design doesn't have is refused with how many it does.
    await expect(
      as(owner, 'design.design.keep_picture', { designId, page: 2 }),
    ).rejects.toMatchObject({
      rule: 'design_page_gone',
      message: expect.stringContaining('one page'),
    });
    // Someone who can't add to Your pictures is told who can.
    await expect(as(member, 'design.design.keep_picture', { designId })).rejects.toMatchObject({
      rule: 'design_keep_forbidden',
      message: expect.stringContaining('owner or admin'),
    });
    // Another business's design is never this one's to keep.
    expect(await refused(as(stranger, 'design.design.keep_picture', { designId }))).not.toBe(
      'went through',
    );
  });

  it('asks for the page shown on a product, in a color it reads and a size it tidies', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    await as(owner, 'design.design.rename', { designId, name: 'Fall flyer' });
    const asked = await as(owner, 'design.design.keep_picture', {
      designId,
      onProduct: 'mug',
      productColor: 'Black',
      designSize: 60,
    });
    // Named for what it shows, and told what the product is called.
    expect(asked).toMatchObject({
      pictureName: 'Fall flyer on a mug.png',
      onProduct: 'Mug',
      page: 1,
    });
    const said = async (pictureId: string) =>
      (
        await rows<{ payload: Any }>(
          admin(),
          sql`select payload from app.events
              where workspace_id = ${ws} and event_type = 'design.picture.asked'
                and payload ->> 'pictureId' = ${pictureId}`,
        )
      )[0]!.payload;
    // The worker hears the product, its color as hex and the size: all it needs to draw it.
    expect(await said(asked.pictureId)).toMatchObject({
      pictureName: 'Fall flyer on a mug.png',
      mockup: { product: 'mug', color: '#000000', size: 60 },
    });
    // With no color and no size said, the product's own.
    const plain = await as(owner, 'design.design.keep_picture', { designId, onProduct: 'tote' });
    expect(plain.pictureName).toBe('Fall flyer on a tote bag.png');
    expect((await said(plain.pictureId)).mockup).toEqual({
      product: 'tote',
      color: '#efe6d2',
      size: 85,
    });
    // The page as it is says nothing of a product.
    const flat = await as(owner, 'design.design.keep_picture', { designId });
    expect(flat.onProduct).toBeUndefined();
    expect((await said(flat.pictureId)).mockup).toBeUndefined();

    // Something that isn't a color is turned down, saying how to say one.
    await expect(
      as(owner, 'design.design.keep_picture', {
        designId,
        onProduct: 'shirt',
        productColor: 'navy blue',
      }),
    ).rejects.toMatchObject({
      rule: 'design_mockup_color',
      message: expect.stringContaining('hex'),
    });
    // A color or a size with no product is asked which product.
    await expect(
      as(owner, 'design.design.keep_picture', { designId, productColor: '#1f3a6e' }),
    ).rejects.toMatchObject({
      rule: 'design_mockup_no_product',
      message: expect.stringContaining('onProduct'),
    });
    await expect(
      as(owner, 'design.design.keep_picture', { designId, designSize: 50 }),
    ).rejects.toMatchObject({ rule: 'design_mockup_no_product' });
  });
});

describe('made and changed in words', () => {
  /** A picture in a business's Your pictures: ready, unless said. */
  const picture = async (
    workspaceId: string,
    size: { width: number; height: number } = { width: 1600, height: 1200 },
    ready = true,
  ): Promise<string> => {
    const id = randomUUID();
    await rows(
      admin(),
      sql`insert into app.design_pictures (id, workspace_id, name, status, path, width, height)
          values (${id}, ${workspaceId}, 'van.jpg', ${ready ? 'ready' : 'making'},
            ${ready ? `${workspaceId}/${id}.webp` : null}, ${ready ? size.width : null},
            ${ready ? size.height : null})`,
    );
    return id;
  };
  const events = (designId: string, type: string) =>
    rows<{ payload: Any }>(
      admin(),
      sql`select payload from app.events
          where workspace_id = ${ws} and event_type = ${type} and entity_id = ${designId}`,
    ).then((list) => list.map((e) => e.payload));

  it('makes a design from what it should say, a page for each', async () => {
    const photo = await picture(ws);
    const made = await as(member, 'design.design.make', {
      sizeKey: 'flyer',
      pages: [
        {
          kicker: 'This month only',
          headline: 'Spring tune-up special',
          sub: 'Get your water heater flushed and checked before the busy season starts.',
          points: ['Same-day visits', 'Up-front prices'],
          offer: '$50 off',
          action: 'Call today',
          pictureId: photo,
        },
        { headline: 'Book online' },
      ],
    });
    // Named after its headline until someone names it; on paper it takes the band look.
    expect(made).toMatchObject({
      name: 'Spring tune-up special',
      template: false,
      revision: 1,
      pages: 2,
      look: 'band',
      leftOut: false,
    });
    expect(made.size).toContain('8.5 × 11');
    const kept = await stored(made.designId);
    expect(DesignDocSchema.safeParse(kept.doc).success).toBe(true);
    expect(kept).toMatchObject({ revision: 1, editedBy: member.id });
    expect(wordsIn(kept.doc)).toEqual(
      expect.arrayContaining(['Spring tune-up special', '$50 off', 'Call today', 'Book online']),
    );
    expect(kept.doc.pages).toHaveLength(2);
    expect(
      kept.doc.pages[0]!.layers.some(
        (l) =>
          l.kind === 'image' &&
          l.picture.from === 'pictures' &&
          l.picture.path === `${ws}/${photo}.webp`,
      ),
    ).toBe(true);
    // It's a design like any other: on Designs, opened in the editor, and in the business's history.
    const got = await as(owner, 'design.design.get', { designId: made.designId });
    expect(got).toMatchObject({ name: 'Spring tune-up special', pages: 2, sizeKey: 'flyer' });
    expect(await events(made.designId, 'design.design.made')).toEqual([
      expect.objectContaining({
        designId: made.designId,
        sizeKey: 'flyer',
        look: 'band',
        pages: 2,
      }),
    ]);

    // A design for a screen takes the look for screens, the name given, and only what's asked for on it.
    const post = await as(owner, 'design.design.make', {
      sizeKey: 'square',
      name: 'Hiring post',
      look: 'clean',
      pages: [{ headline: 'We’re hiring plumbers' }],
      logo: false,
      details: false,
    });
    expect(post).toMatchObject({ name: 'Hiring post', look: 'clean', pages: 1 });
    expect(wordsIn((await stored(post.designId)).doc)).toEqual(['We’re hiring plumbers']);
    const own = await as(owner, 'design.design.make', {
      unit: 'px',
      width: 1200,
      height: 628,
      pages: [{ headline: 'Open Saturdays' }],
    });
    expect(own).toMatchObject({ look: 'bold', name: 'Open Saturdays' });
  });

  it('makes nothing from a picture that isn’t the business’s own and ready, or with no size', async () => {
    const theirs = await picture(otherWs);
    const notYet = await picture(ws, undefined, false);
    for (const pictureId of [theirs, notYet, randomUUID()])
      await expect(
        as(owner, 'design.design.make', {
          sizeKey: 'post',
          pages: [{ headline: 'One' }, { headline: 'Two', pictureId }],
        }),
      ).rejects.toMatchObject({
        rule: 'design_picture_gone',
        message: expect.stringContaining('page 2'),
      });
    expect(
      await refused(as(owner, 'design.design.make', { pages: [{ headline: 'No size' }] })),
    ).toBe('design_size_needed');
    expect(
      await refused(
        as(stranger, 'design.design.make', { sizeKey: 'post', pages: [{ headline: 'Hi' }] }),
      ),
    ).not.toBe('went through');
    expect((await as(owner, 'design.design.list', { search: 'No size' })).designs).toEqual([]);
  });

  it('makes it on the design open in the editor, in its size, keeping what was there', async () => {
    // A blank one: the made pages are its pages now, in its own size and with its own name.
    const { designId, name } = await as(owner, 'design.design.create', { sizeKey: 'post' });
    const made = await as(member, 'design.design.make', {
      designId,
      sizeKey: 'flyer',
      pages: [{ kicker: 'Here’s the truth', headline: 'Most owners don’t use their CRM' }],
    });
    expect(made).toMatchObject({
      designId,
      name,
      revision: 2,
      pages: 1,
      look: 'bold',
      onOpen: true,
      replaced: false,
    });
    expect(made.size).toContain('1080 × 1350');
    const now = await stored(designId);
    expect(DesignDocSchema.safeParse(now.doc).success).toBe(true);
    expect(now).toMatchObject({ revision: 2, preview: null, editedBy: member.id });
    expect(wordsIn(now.doc)).toContain('Most owners don’t use their CRM');
    expect(await as(owner, 'design.design.get', { designId })).toMatchObject({
      name,
      sizeKey: 'post',
      pages: 1,
    });
    // Nothing new on Designs, and a blank page isn't worth an earlier version.
    expect((await as(owner, 'design.design.list', { search: 'CRM' })).designs).toEqual([]);
    expect((await as(owner, 'design.version.list', { designId })).versions).toEqual([]);
    expect(await events(designId, 'design.design.changed')).toEqual([
      expect.objectContaining({ designId, revision: 2, made: true, pages: 1 }),
    ]);
    expect(await events(designId, 'design.design.made')).toEqual([]);

    // One with things on it: they're in Earlier versions, and the answer says they were replaced.
    const again = await as(owner, 'design.design.make', {
      designId,
      pages: [{ headline: 'We do' }, { headline: 'Book a demo' }],
    });
    expect(again).toMatchObject({ revision: 3, pages: 2, onOpen: true, replaced: true });
    expect(wordsIn((await stored(designId)).doc)).toEqual(
      expect.arrayContaining(['We do', 'Book a demo']),
    );
    const { versions } = await as(owner, 'design.version.list', { designId });
    expect(versions[0]).toMatchObject({ revision: 2, why: 'sitting' });
    const was = await as(owner, 'design.version.get', { designId, versionId: versions[0].id });
    expect(wordsIn(was.doc)).toContain('Most owners don’t use their CRM');

    // A design that isn't there is refused, and nothing new is made in its place.
    expect(
      await refused(
        as(owner, 'design.design.make', { designId: randomUUID(), pages: [{ headline: 'Hi' }] }),
      ),
    ).toBe('not_found');
  });

  it('puts a template on the design open in the editor, laid out for its size, keeping what was there', async () => {
    // A ready-made flyer on a blank square post: the post keeps its size and name, and nothing new is on Designs.
    const { designId, name } = await as(owner, 'design.design.create', { sizeKey: 'square' });
    const before = (await as(owner, 'design.design.list', {})).designs.length;
    const put = await as(member, 'design.starter.use', { starterKey: 'flyer-special', designId });
    expect(put).toMatchObject({ designId, name, template: false, onOpen: true, replaced: false });
    expect(put.size).toContain('1080 × 1080');
    const d = await as(owner, 'design.design.get', { designId });
    expect(d).toMatchObject({ name, sizeKey: 'square', revision: 2 });
    expect(DesignDocSchema.safeParse(d.doc).success).toBe(true);
    expect(d.doc.pages[0].layers.length).toBeGreaterThan(0);
    // Laid out again for the square page, as Change size does: its band stretches to the square's edges (the flyer
    // is 816 across), and every box of words sits on the page.
    const layers = d.doc.pages[0].layers as Any[];
    expect(layers[0]).toMatchObject({ kind: 'shape', x: 0, width: 1080 });
    for (const l of layers.filter((x) => x.kind === 'text')) {
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.x + l.width).toBeLessThanOrEqual(1080.5);
    }
    expect((await as(owner, 'design.design.list', {})).designs.length).toBe(before);
    expect((await as(owner, 'design.version.list', { designId })).versions).toEqual([]);
    expect(await events(designId, 'design.design.changed')).toEqual([
      expect.objectContaining({ designId, revision: 2, starterKey: 'flyer-special' }),
    ]);

    // One of the business's own templates on it next: what the ready-made put there is kept in Earlier versions.
    const { designId: from } = await as(owner, 'design.design.create', { sizeKey: 'newsletter' });
    await as(owner, 'design.design.save', {
      designId: from,
      revision: 1,
      doc: withHeading('Winter is coming'),
    });
    const template = await as(owner, 'design.template.save', { designId: from });
    const again = await as(owner, 'design.template.use', {
      templateId: template.designId,
      designId,
    });
    expect(again).toMatchObject({ designId, name, onOpen: true, replaced: true });
    const now = await as(owner, 'design.design.get', { designId });
    expect(now).toMatchObject({ sizeKey: 'square', revision: 3 });
    expect(wordsIn(now.doc)).toContain('Winter is coming');
    const { versions } = await as(owner, 'design.version.list', { designId });
    expect(versions[0]).toMatchObject({ revision: 2, why: 'sitting' });
    // The template stays as it was.
    expect(await as(owner, 'design.design.get', { designId: template.designId })).toMatchObject({
      sizeKey: 'newsletter',
      revision: 1,
    });

    // newDesign makes a new one, as before, and leaves the open one alone.
    const fresh = await as(member, 'design.starter.use', {
      starterKey: 'flyer-special',
      designId,
      newDesign: true,
    });
    expect(fresh.designId).not.toBe(designId);
    expect(fresh).toMatchObject({ onOpen: false, replaced: false });
    expect((await stored(designId)).revision).toBe(3);
    const made = await as(owner, 'design.design.make', {
      designId,
      newDesign: true,
      sizeKey: 'story',
      pages: [{ headline: 'A story of its own' }],
    });
    expect(made.designId).not.toBe(designId);
    expect(made).toMatchObject({ onOpen: false });
    expect(made.size).toContain('1080 × 1920');
    expect((await stored(designId)).revision).toBe(3);
  });

  it('changes a design in steps, keeping what it was first', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'square' });
    await as(owner, 'design.design.save', {
      designId,
      revision: 1,
      doc: withHeading('Spring special'),
    });
    await as(owner, 'design.design.keep_preview', { designId, revision: 2, picture: PICTURE });
    const heading = (await stored(designId)).doc.pages[0]!.layers[0]!.id;
    const photo = await picture(ws);

    const done = await as(member, 'design.design.change', {
      designId,
      steps: [
        { do: 'change', thingId: heading, text: 'Fall special', color: '#1c7ed6' },
        { do: 'add_picture', pictureId: photo, width: 400, x: 0, y: 0, order: 'toBack' },
        { do: 'add_page', background: '#1a1d23' },
        { do: 'add_words', page: 2, text: 'Book online', style: 'heading', color: 'white' },
      ],
    });
    expect(done).toMatchObject({ designId, revision: 3, pages: 2, template: false });
    expect(done.said).toEqual([
      'Change “Spring special”: its words, to “Fall special” and its color',
      'Add a picture',
      'Add a page',
      'Add a heading: “Book online” on page 2',
    ]);
    expect(done.added.map((a: Any) => [a.step, a.page])).toEqual([
      [2, 1],
      [3, 2],
      [4, 2],
    ]);
    const now = await stored(designId);
    expect(DesignDocSchema.safeParse(now.doc).success).toBe(true);
    // A new revision, by whoever asked, with its small picture to be drawn again.
    expect(now).toMatchObject({ revision: 3, preview: null, editedBy: member.id });
    expect(now.doc.pages[0]!.layers.map((l) => l.kind)).toEqual(['image', 'text']);
    expect(now.doc.pages[0]!.layers[1]).toMatchObject({ text: 'Fall special', color: '#1c7ed6' });
    expect(now.doc.pages[1]).toMatchObject({ background: '#1a1d23' });
    expect(wordsIn(now.doc)).toContain('Book online');
    // What it was is in Earlier versions, and an editor still on the old revision can't save over the change.
    const { versions } = await as(owner, 'design.version.list', { designId });
    expect(versions[0]).toMatchObject({ revision: 2, why: 'sitting', savedBy: 'Olive Owner' });
    const was = await as(owner, 'design.version.get', { designId, versionId: versions[0].id });
    expect(wordsIn(was.doc)).toEqual(['Spring special']);
    expect(
      await refused(
        as(owner, 'design.design.save', { designId, revision: 2, doc: withHeading('Late') }),
      ),
    ).toBe('design_changed_elsewhere');
    expect(await events(designId, 'design.design.changed')).toEqual([
      expect.objectContaining({ designId, revision: 3, steps: 4, template: false }),
    ]);
    // Read back, each thing has its id, for the next change to name.
    const got = await as(member, 'design.design.get', { designId });
    expect(got.revision).toBe(3);
    expect(got.doc.pages[0].layers.map((l: Any) => l.id)).toContain(heading);
  });

  it('does none of a change when one step can’t be done', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'square' });
    await as(owner, 'design.design.save', { designId, revision: 1, doc: withHeading('Mine') });
    const heading = (await stored(designId)).doc.pages[0]!.layers[0]!.id;
    await expect(
      as(owner, 'design.design.change', {
        designId,
        steps: [
          { do: 'change', thingId: heading, text: 'Changed' },
          { do: 'remove', thingId: 'nothere12345' },
        ],
      }),
    ).rejects.toMatchObject({
      rule: 'design_step_refused',
      message: expect.stringMatching(/^Step 2: .*nothere12345/),
    });
    // Another business's picture is no picture here; and one far too tall for a page can't be kept.
    const theirs = await picture(otherWs);
    await expect(
      as(owner, 'design.design.change', {
        designId,
        steps: [{ do: 'add_picture', pictureId: theirs }],
      }),
    ).rejects.toMatchObject({
      rule: 'design_step_refused',
      message: expect.stringContaining('Your pictures'),
    });
    const sliver = await picture(ws, { width: 100, height: 10_000 });
    expect(
      await refused(
        as(owner, 'design.design.change', {
          designId,
          steps: [{ do: 'add_picture', pictureId: sliver, width: 1000 }],
        }),
      ),
    ).toBe('design_change_wont_keep');
    const now = await stored(designId);
    expect(now.revision).toBe(2);
    expect(wordsIn(now.doc)).toEqual(['Mine']);
    expect((await as(owner, 'design.version.list', { designId })).versions).toEqual([]);
    // And it's this business's design only.
    expect(
      await refused(
        as(stranger, 'design.design.change', {
          workspaceId: otherWs,
          designId,
          steps: [{ do: 'remove', thingId: heading }],
        }),
      ),
    ).toBe('not_found');
  });
});

describe('another business', () => {
  it('can’t see or change this one’s designs', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'poster' });
    // Someone outside the business is refused outright.
    expect(await refused(as(stranger, 'design.design.get', { designId }))).not.toBe('went through');
    expect(await refused(as(stranger, 'design.design.list'))).not.toBe('went through');
    // And from their own business, this one's design isn't there.
    expect(
      await refused(as(stranger, 'design.design.get', { workspaceId: otherWs, designId })),
    ).toBe('not_found');
    expect(
      await refused(
        as(stranger, 'design.design.save', {
          workspaceId: otherWs,
          designId,
          revision: 1,
          doc: blankDoc(),
        }),
      ),
    ).toBe('not_found');
    expect(
      await refused(
        as(stranger, 'design.template.use', { workspaceId: otherWs, templateId: designId }),
      ),
    ).toBe('not_found');
    expect(
      await refused(
        as(stranger, 'design.design.make', {
          workspaceId: otherWs,
          designId,
          pages: [{ headline: 'Not yours' }],
        }),
      ),
    ).toBe('not_found');
    expect(
      await refused(
        as(stranger, 'design.starter.use', {
          workspaceId: otherWs,
          starterKey: 'flyer-special',
          designId,
        }),
      ),
    ).toBe('not_found');
    expect((await stored(designId)).revision).toBe(1);
    expect((await as(stranger, 'design.design.list', { workspaceId: otherWs })).designs).toEqual(
      [],
    );
  });
});

describe('with the add-on off', () => {
  it('refuses its work', async () => {
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'disabled' where workspace_id = ${ws} and addon_id = 'design'`,
    );
    try {
      expect(await refused(as(owner, 'design.design.create', { sizeKey: 'flyer' }))).not.toBe(
        'went through',
      );
      expect(await refused(as(owner, 'design.design.list'))).not.toBe('went through');
    } finally {
      await rows(
        admin(),
        sql`update app.addon_installations set state = 'enabled' where workspace_id = ${ws} and addon_id = 'design'`,
      );
    }
  });
});
