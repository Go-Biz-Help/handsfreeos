/**
 * Design Studio on the database (docs/designstudio.md): its table is mirrored exactly; a design starts on a blank
 * page in a ready size or one typed in; saving carries the revision it was changed from, so a second window can't
 * overwrite the first, and refuses a drawing that's too big or holds another business's picture; its small picture is
 * kept only for the drawing it shows; a design saved as a template is on Templates, and using one starts a design of
 * its own with the same drawing; anyone who can use Design Studio renames and copies, and only owners and admins
 * remove; the editor is told the business's own details and brand kit; and none of it works while the add-on is off.
 */
import { randomUUID } from 'node:crypto';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { blankDoc, DESIGN_LIMITS, newLayerId, type DesignDoc } from '../../src/addons/design/doc';
import { designAddon } from '../../src/addons/design/manifest';
import { designAddonServer } from '../../src/addons/design/server';
import { DESIGN_TABLES } from '../../src/addons/design/tables';
import { newShape, newText, withLayer } from '../../src/addons/design/things';
import {
  executeCommand,
  executeQuery,
  organizationCreate,
  type CommandDef,
  type HumanActor,
  type QueryDef,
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
const refused = (p: Promise<unknown>) =>
  p.then(
    () => 'went through',
    (e: { rule?: string; code?: string }) => e.rule ?? e.code,
  );

let owner: TestUser;
let member: TestUser;
let stranger: TestUser;
let ws: string;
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

beforeAll(async () => {
  [owner, member, stranger] = await Promise.all([
    createTestUser('design-owner', { fullName: 'Olive Owner' }),
    createTestUser('design-member', { fullName: 'Mel Member' }),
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
        values (${ws}, ${member.id}, 'member')`,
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
