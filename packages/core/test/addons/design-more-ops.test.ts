/**
 * Design Studio's "more to add" on the database (docs/designstudio.md, "Finding a design" and "Free photos"), as the
 * people of a business:
 *
 *   - Search everything finds a design by its name, and by the words written on it, whichever page they're on, saying
 *     "Words on it" with the line that found it; a template says it's one; a removed design only with Include
 *     archived; Only mine keeps to the designs the person started; another business's are never found;
 *   - core's own group of designs is left out when Design Studio answered, and stands for someone it doesn't run for;
 *   - a kind's own page pages with its cursor, and is refused while the add-on is off; the query is never a route;
 *   - a drawing with an icon, a QR code, a cropped picture cut to a circle, grouped things and words with an effect
 *     is kept as it was drawn;
 *   - a design that gains a free photo says so once (`design.photo.used`), from the editor's save and from a change
 *     in words, and never again for a photo it already holds;
 *   - a design's sound (docs/designstudio.md, "Sound"): `design.design.get` says where its file is kept, for a copy of
 *     the design too, and says nothing once the file is deleted, or for a file that isn't a ready sound on one of
 *     this business's designs; the Assistant's steps change how it's played and take it off.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { blankDoc, type DesignDoc, type DesignPicture } from '../../src/addons/design/doc';
import { designAddon } from '../../src/addons/design/manifest';
import { designAddonServer } from '../../src/addons/design/server';
import {
  cropped,
  newEffect,
  newIcon,
  newImage,
  newPage,
  newQr,
  newText,
  withGroup,
  withLayer,
  withPage,
} from '../../src/addons/design/things';
import { DESIGN_SEARCH_WORDS } from '../../src/addons/design/words';
import {
  addonSearchIssues,
  executeCommand,
  executeQuery,
  fileDelete,
  organizationCreate,
  permissionSetMember,
  type CommandDef,
  type HumanActor,
  type QueryDef,
} from '../../src/server';
import { everything, expectHfos, groupOf, oneKind, titles } from '../search/helpers';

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

const t = { wsId: '' };
let otherWs: string;

/** As a person, in a business (theirs unless another is named). */
function as(u: TestUser, name: string, input: Record<string, unknown> = {}): Promise<Any> {
  const found = op(name);
  return found.kind === 'command'
    ? executeCommand(
        api(),
        found as CommandDef,
        { workspaceId: t.wsId, ...input },
        human(u),
        meta(),
      ).then((r) => r.output)
    : executeQuery(api(), found as QueryDef, { workspaceId: t.wsId, ...input }, human(u), meta());
}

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
const KIND = 'design.designs';

/** A drawing with boxes of words on its first page. */
const saying = (...words: string[]): DesignDoc =>
  words.reduce<DesignDoc>(
    (doc, text, i) =>
      withLayer(
        doc,
        newText(PAGE, i ? 'body' : 'heading', { text, font: 'Hanken Grotesk', count: i }),
      ),
    blankDoc(),
  );

/** A design by a name, with a drawing. */
async function design(
  by: TestUser,
  name: string,
  doc: DesignDoc,
  more: Record<string, unknown> = {},
): Promise<string> {
  const { designId } = await as(by, 'design.design.create', { sizeKey: 'flyer', name, ...more });
  await as(by, 'design.design.save', { designId, revision: 1, doc });
  return designId;
}

/**
 * Every time a design said it gained a free photo, oldest first. Only what the design said: the kernel adds which
 * add-on said it.
 */
const photosTold = (designId: string) =>
  rows<{ payload: { designId: string; photoId: string; url: string } }>(
    admin(),
    sql`select payload from app.events
        where workspace_id = ${t.wsId} and event_type = 'design.photo.used' and entity_id = ${designId}
        order by created_at, id`,
  ).then((list) =>
    list.map(({ payload: { designId: id, photoId, url } }) => ({ designId: id, photoId, url })),
  );

/** A photo as a search answers it, and as a design keeps it. */
const found = (id: string) => ({
  id,
  url: `https://images.unsplash.com/photo-${id}?ixid=mark-${id}&ixlib=rb-4.1.0`,
  width: 4000,
  height: 3000,
  by: 'Ana Lima',
  byLink: 'https://unsplash.com/@analima',
});
const photo = (id: string): Extract<DesignPicture, { from: 'stock' }> => ({
  from: 'stock',
  ...found(id),
});

let owner: TestUser;
let member: TestUser;
let nouse: TestUser;
let stranger: TestUser;
/** "Spring flyer", which says "Zinnia tune-up special"; and the rest, below. */
let flyer: string;
let poster: string;
let card: string;
let banner: string;

beforeAll(async () => {
  [owner, member, nouse, stranger] = await Promise.all([
    createTestUser('design-more-owner', { fullName: 'Olive Owner' }),
    createTestUser('design-more-member', { fullName: 'Mel Member' }),
    createTestUser('design-more-nouse', { fullName: 'Ned Nouse' }),
    createTestUser('design-more-stranger'),
  ]);
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Bayou Plumbing' },
    human(owner),
    meta(),
  );
  t.wsId = made.output.workspaceId;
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
        values (${t.wsId}, ${member.id}, 'member'), (${t.wsId}, ${nouse.id}, 'member')`,
  );
  await install(t.wsId);
  await install(otherWs);

  // Found by the words on it alone: its name says nothing of zinnias.
  flyer = await design(
    owner,
    'Spring flyer',
    saying('Zinnia tune-up special', 'Call (504) 555-0142 before the first of May'),
  );
  // Found by its name, and it's the member's own.
  poster = await design(member, 'Zinnia poster', saying('Open house on Saturday'));
  // Its words are on its second page.
  card = await design(
    owner,
    'Thank-you card',
    withPage(saying('Thank you'), {
      ...newPage(),
      layers: [
        newText(PAGE, 'body', {
          text: 'Fresh zinnias for every new customer',
          font: 'Hanken Grotesk',
        }),
      ],
    }),
  );
  // One of the business's own templates.
  const priced = await design(owner, 'Zinnia price list', saying('What it costs'));
  await as(owner, 'design.template.save', { designId: priced });
  // Removed: its record is archived.
  banner = await design(owner, 'Old zinnia banner', saying('Grand opening'));
  await as(owner, 'design.design.remove', { designId: banner });
  // Seven alike, for paging.
  for (let i = 1; i <= 7; i++) await design(owner, `Door hanger ${i}`, saying(`Route ${i}`));
  // Another business's own, never found from here.
  await executeCommand(
    api(),
    op('design.design.create') as CommandDef,
    { workspaceId: otherWs, sizeKey: 'flyer', name: 'Zinnia garden flyer' },
    human(stranger),
    meta(),
  );

  // Someone in the business without "Use Design Studio".
  await executeCommand(
    api(),
    permissionSetMember,
    { workspaceId: t.wsId, userId: nouse.id, permission: 'design.use', allowed: false },
    human(owner),
    meta(),
  );
}, 120_000);
afterAll(closeTestDbs);

describe('the query', () => {
  it('keeps to core’s contract, and is never a route', () => {
    expect(addonSearchIssues([designAddonServer])).toEqual([]);
    const q = designAddonServer.queries!.find((x) => x.name === 'design.search')!;
    expect(q.route).toBe(false);
    expect(q.ai).toBeUndefined();
    expect(designAddon.search).toMatchObject({
      query: 'design.search',
      covers: ['design_design'],
      permission: 'design.use',
    });
  });
});

describe('finding a design', () => {
  it('finds one by its name, opening it in the editor', async () => {
    const a = await everything(t, owner, 'spring fly');
    const group = groupOf(a, KIND)!;
    expect(titles(group)).toEqual(['Spring flyer']);
    expect(group.items[0]).toMatchObject({
      id: flyer,
      href: `/app/w/${t.wsId}/a/design/${flyer}`,
      badges: [],
    });
    // Its line says what size it is, and a plain name match has no chip of its own.
    expect(group.items[0]!.subtitle).toMatch(/8\.5/);
    expect(group.items[0]!.why).toMatchObject({ field: 'name', label: null });
    // Core's own group of the same records is left out: it would show the design twice.
    expect(groupOf(a, 'record.design_design')).toBeUndefined();
  });

  it('finds one by the words written on it, and says which words', async () => {
    const group = groupOf(await everything(t, owner, 'zinnia', { perKind: 5 }), KIND)!;
    expect(group.total).toBe(5);
    const found = titles(group);
    expect([...found].sort()).toEqual([
      'Spring flyer',
      'Thank-you card',
      'Zinnia poster',
      'Zinnia price list',
      'Zinnia price list',
    ]);
    // A name that starts with it comes before words somewhere on a page.
    expect(found.indexOf('Zinnia poster')).toBeLessThan(found.indexOf('Spring flyer'));
    expect(found.indexOf('Zinnia price list')).toBeLessThan(found.indexOf('Thank-you card'));
    const byWords = group.items.find((h) => h.id === flyer)!;
    expect(byWords.why).toMatchObject({ field: 'addon', label: DESIGN_SEARCH_WORDS.onIt });
    expect(byWords.why.snippet!.text).toBe('Zinnia tune-up special');
    expect(byWords.why.snippet!.marks).toEqual([[0, 6]]);
    // Words on a later page find it too, with that box's own line.
    const second = group.items.find((h) => h.id === card)!;
    expect(second.why.snippet!.text).toBe('Fresh zinnias for every new customer');
    // One found by its name says nothing of its words.
    expect(group.items.find((h) => h.id === poster)!.why).toMatchObject({
      field: 'name',
      label: null,
    });
  });

  it('finds words across two boxes, and a phone number as it was typed', async () => {
    expect(titles(groupOf(await everything(t, owner, 'tune-up may'), KIND))).toEqual([
      'Spring flyer',
    ]);
    const a = groupOf(await everything(t, owner, '555-0142'), KIND)!;
    expect(titles(a)).toEqual(['Spring flyer']);
    expect(a.items[0]!.why.snippet!.text).toContain('(504) 555-0142');
  });

  it('says which is a template', async () => {
    const group = groupOf(await everything(t, owner, 'zinnia price'), KIND)!;
    expect(titles(group)).toEqual(['Zinnia price list', 'Zinnia price list']);
    const lines = group.items.map((h) => h.subtitle ?? '');
    expect(lines.filter((l) => l.startsWith(`${DESIGN_SEARCH_WORDS.template} · `))).toHaveLength(1);
  });

  it('shows a removed design only with Include archived', async () => {
    const a = await everything(t, owner, 'zinnia banner');
    expect(titles(groupOf(a, KIND))).toEqual([]);
    expect(titles(a.archived)).toEqual(['Old zinnia banner']);
    const all = await everything(t, owner, 'zinnia banner', { includeArchived: true });
    expect(groupOf(all, KIND)!.items).toEqual([
      expect.objectContaining({ id: banner, title: 'Old zinnia banner', badges: ['archived'] }),
    ]);
    // By its words too.
    expect(titles(groupOf(await everything(t, owner, 'grand opening'), KIND))).toEqual([]);
    expect(
      titles(groupOf(await everything(t, owner, 'grand opening', { includeArchived: true }), KIND)),
    ).toEqual(['Old zinnia banner']);
  });

  it('keeps Only mine to the designs the person started', async () => {
    expect(
      titles(groupOf(await everything(t, member, 'zinnia', { onlyMine: true }), KIND)),
    ).toEqual(['Zinnia poster']);
    expect(
      titles(groupOf(await everything(t, owner, 'zinnia poster', { onlyMine: true }), KIND)),
    ).toEqual([]);
  });

  it('never finds another business’s designs', async () => {
    const mine = groupOf(await everything(t, owner, 'zinnia garden'), KIND);
    expect(titles(mine)).toEqual([]);
    const theirs = groupOf(await everything({ wsId: otherWs }, stranger, 'zinnia'), KIND)!;
    expect(titles(theirs)).toEqual(['Zinnia garden flyer']);
  });

  it('leaves core’s group of designs standing for someone it doesn’t run for', async () => {
    const a = await everything(t, nouse, 'zinnia poster');
    expect(groupOf(a, KIND)).toBeUndefined();
    expect(titles(groupOf(a, 'record.design_design'))).toEqual(['Zinnia poster']);
    // The words on a design are Design Studio's to read: core's records don't hold them.
    const words = await everything(t, nouse, 'tune-up special');
    expect(groupOf(words, KIND)).toBeUndefined();
    expect(groupOf(words, 'record.design_design')).toBeUndefined();
    await expectHfos(() => oneKind(t, nouse, 'zinnia', KIND), 'search_kind_not_allowed', 403);
  });
});

describe('the Designs kind’s own page', () => {
  it('pages in its own order with its cursor, and starts again on one it can’t read', async () => {
    const page = (cursor?: string) =>
      oneKind(t, owner, 'door hanger', KIND, {
        sort: 'name',
        limit: 3,
        ...(cursor ? { cursor } : {}),
      });
    const first = await page();
    expect(first.group.total).toBe(7);
    expect(titles(first.group)).toEqual(['Door hanger 1', 'Door hanger 2', 'Door hanger 3']);
    expect(first.nextCursor).toBe('3');
    const second = await page(first.nextCursor!);
    expect(titles(second.group)[0]).toBe('Door hanger 4');
    const last = await page(second.nextCursor!);
    expect(titles(last.group)).toEqual(['Door hanger 7']);
    expect(last.nextCursor).toBeNull();
    await expectHfos(() => page('not-ours'), 'validation', 400);
    await expectHfos(() => page('999'), 'validation', 400);
  });

  it('finds by the words on a design there too', async () => {
    const found = await oneKind(t, owner, 'route 5', KIND);
    expect(titles(found.group)).toEqual(['Door hanger 5']);
    expect(found.group.items[0]!.why).toMatchObject({ label: DESIGN_SEARCH_WORDS.onIt });
  });

  it('is refused while Design Studio is off, and the rest of the search goes on without it', async () => {
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'disabled'
          where workspace_id = ${t.wsId} and addon_id = 'design'`,
    );
    try {
      await expectHfos(() => oneKind(t, owner, 'zinnia', KIND), 'addon_inactive', 403);
      expect(groupOf(await everything(t, owner, 'tune-up special'), KIND)).toBeUndefined();
    } finally {
      await rows(
        admin(),
        sql`update app.addon_installations set state = 'enabled'
            where workspace_id = ${t.wsId} and addon_id = 'design'`,
      );
    }
    expect(groupOf(await everything(t, owner, 'tune-up special'), KIND)).toBeDefined();
  });
});

describe('a drawing with more on it', () => {
  it('is kept as it was drawn: an icon, a QR code, a cropped picture in a circle, a group, an effect', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const heading = {
      ...newText(PAGE, 'heading', { text: 'Now booking', font: 'Hanken Grotesk' }),
      effect: newEffect('outline', '#1a1d23'),
    };
    const icon = newIcon(PAGE, 'phone', '#e2572b');
    const qr = newQr(PAGE, 'https://bayouplumbing.example/book');
    const whole = newImage(PAGE, photo('abcd1'));
    const picture = {
      ...whole,
      ...cropped(whole, { x: 0.25, y: 0, width: 0.5, height: 1 }),
      frame: 'oval' as const,
    };
    let doc = [heading, icon, qr, picture].reduce<DesignDoc>(
      (d, layer) => withLayer(d, layer),
      blankDoc(),
    );
    doc = withGroup(doc, [heading.id, icon.id]);
    await as(owner, 'design.design.save', { designId, revision: 1, doc });
    const kept: DesignDoc = (await as(owner, 'design.design.get', { designId })).doc;
    const layers = kept.pages[0]!.layers;
    expect(layers.map((l) => l.kind)).toEqual(['text', 'icon', 'qr', 'image']);
    expect(layers[0]).toMatchObject({ id: heading.id, effect: heading.effect });
    expect(layers[1]).toMatchObject({ id: icon.id, icon: 'phone', color: '#e2572b' });
    expect(layers[2]).toMatchObject({
      id: qr.id,
      link: 'https://bayouplumbing.example/book',
      background: '#ffffff',
    });
    expect(layers[3]).toMatchObject({
      id: picture.id,
      picture: photo('abcd1'),
      crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
      frame: 'oval',
      width: picture.width,
      height: picture.height,
    });
    // The heading and the icon are one group; the rest stand alone.
    expect(layers[0]!.group).toBeTruthy();
    expect(layers[1]!.group).toBe(layers[0]!.group);
    expect(layers[2]!.group).toBeUndefined();
    expect(layers[3]!.group).toBeUndefined();
  });

  it('refuses an icon that isn’t one of its own, and a photo from anywhere but the photo library', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const refused = (doc: unknown) =>
      as(owner, 'design.design.save', { designId, revision: 1, doc }).then(
        () => 'went through',
        (e: { rule?: string; code?: string }) => e.rule ?? e.code,
      );
    const withOne = (layer: unknown) => {
      const doc = blankDoc();
      return { ...doc, pages: [{ ...doc.pages[0]!, layers: [layer] }] };
    };
    expect(
      await refused(withOne({ ...newIcon(PAGE, 'phone', '#e2572b'), icon: 'not-an-icon' })),
    ).toBe('validation');
    for (const url of [
      'https://example.com/photo.jpg',
      'https://plus.unsplash.com/premium_photo-abcd1',
      'http://images.unsplash.com/photo-abcd1',
    ])
      expect(await refused(withOne(newImage(PAGE, { ...photo('abcd1'), url }))), url).toBe(
        'validation',
      );
    // Nothing was kept of any of them.
    expect((await as(owner, 'design.design.get', { designId })).doc.pages[0].layers).toEqual([]);
  });
});

describe('a free photo on a design', () => {
  it('is told once as the editor saves it, and not again while the design holds it', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    expect(await photosTold(designId)).toEqual([]);
    const first = newImage(PAGE, photo('abcd1'));
    let doc = withLayer(blankDoc(), first);
    await as(owner, 'design.design.save', { designId, revision: 1, doc });
    expect(await photosTold(designId)).toEqual([
      { designId, photoId: 'abcd1', url: photo('abcd1').url },
    ]);
    // Moved, and the same photo put on twice more: nothing new to tell.
    doc = withLayer(
      { ...doc, pages: [{ ...doc.pages[0]!, layers: [{ ...first, x: 40, y: 60 }] }] },
      newImage(PAGE, photo('abcd1')),
    );
    await as(owner, 'design.design.save', { designId, revision: 2, doc });
    expect(await photosTold(designId)).toHaveLength(1);
    // Another photo is told, alone.
    doc = withLayer(doc, newImage(PAGE, photo('wxyz9')));
    await as(owner, 'design.design.save', { designId, revision: 3, doc });
    expect((await photosTold(designId)).map((p) => p.photoId)).toEqual(['abcd1', 'wxyz9']);
  });

  it('is told when a change in words adds one, with who took it kept on the design', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const changed = await as(owner, 'design.design.change', {
      designId,
      steps: [{ do: 'add_photo', photo: { ...found('qrst5'), alt: 'A bright kitchen' } }],
    });
    expect(changed.added).toHaveLength(1);
    expect(await photosTold(designId)).toEqual([
      { designId, photoId: 'qrst5', url: photo('qrst5').url },
    ]);
    const kept: DesignDoc = (await as(owner, 'design.design.get', { designId })).doc;
    const layer = kept.pages[0]!.layers[0]!;
    expect(layer).toMatchObject({ kind: 'image', picture: photo('qrst5') });
    // A later change that adds nothing tells nothing.
    await as(owner, 'design.design.change', {
      designId,
      steps: [{ do: 'add_qr', link: 'bayouplumbing.example/book' }],
    });
    expect(await photosTold(designId)).toHaveLength(1);
  });
});

describe('a design’s sound', () => {
  /** A file as core keeps one on a record: the sound a person added, unless said otherwise. */
  async function fileOn(
    recordId: string,
    more: { ws?: string; name?: string; type?: string; status?: 'ready' | 'pending' } = {},
  ): Promise<{ id: string; path: string }> {
    const ws = more.ws ?? t.wsId;
    const name = more.name ?? 'Jingle.mp3';
    const id = randomUUID();
    const path = `${ws}/custom_record/${recordId}/${id}/${name}`;
    await rows(
      admin(),
      sql`insert into app.files (id, workspace_id, record_type, record_id, name, mime_type, size_bytes, status,
            object_path, created_by)
          values (${id}, ${ws}, 'custom_record', ${recordId}, ${name}, ${more.type ?? 'audio/mpeg'}, 2048,
            ${more.status ?? 'ready'}::app.file_status, ${path}, ${ws === t.wsId ? owner.id : stranger.id})`,
    );
    return { id, path };
  }
  /** A drawing with a sound under it. */
  const sung = (file: string, more: Record<string, unknown> = {}): DesignDoc => ({
    ...saying('Grand opening'),
    sound: { file, name: 'Jingle.mp3', seconds: 12, ...more },
  });
  const got = (by: TestUser, designId: string): Promise<Any> =>
    as(by, 'design.design.get', { designId });

  it('says where its file is kept, for a copy too, and nothing once the file is deleted', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    expect(await got(owner, designId)).toMatchObject({ sound: true, soundFile: null });
    const file = await fileOn(designId);
    await as(owner, 'design.design.save', {
      designId,
      revision: 1,
      doc: sung(file.id, { volume: 0.6, from: 2 }),
    });
    // Anyone in the business who can open the design can hear it.
    const read = await got(member, designId);
    expect(read.soundFile).toEqual({ bucket: 'attachments', objectPath: file.path });
    expect(read.doc.sound).toEqual({
      file: file.id,
      name: 'Jingle.mp3',
      seconds: 12,
      volume: 0.6,
      from: 2,
    });
    // A copy plays the sound of the design it was copied from.
    const copy = await as(owner, 'design.design.duplicate', { designId });
    expect((await got(owner, copy.designId)).soundFile).toEqual({
      bucket: 'attachments',
      objectPath: file.path,
    });
    // Deleted, where any record's file is: the drawing still names it, and there's nowhere to play it from.
    await executeCommand(
      api(),
      fileDelete,
      { workspaceId: t.wsId, fileId: file.id },
      human(owner),
      meta(),
    );
    const after = await got(owner, designId);
    expect(after.soundFile).toBeNull();
    expect(after.doc.sound).toMatchObject({ file: file.id });
    expect((await got(owner, copy.designId)).soundFile).toBeNull();
  });

  it('never takes a file’s place from the drawing: only a ready sound on one of this business’s designs', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const theirs = await executeCommand(
      api(),
      op('design.design.create') as CommandDef,
      { workspaceId: otherWs, sizeKey: 'flyer', name: 'Their jingle flyer' },
      human(stranger),
      meta(),
    );
    const not = [
      // A file on the design that isn't a sound.
      await fileOn(designId, { name: 'Price list.pdf', type: 'application/pdf' }),
      // A sound that never finished uploading.
      await fileOn(designId, { status: 'pending' }),
      // A sound on something that isn't a design.
      await fileOn(randomUUID()),
      // Another business's sound, on its own design.
      await fileOn((theirs.output as Any).designId, { ws: otherWs }),
      // No file at all.
      { id: randomUUID(), path: '' },
    ];
    let revision = 1;
    for (const file of not) {
      const saved = await as(owner, 'design.design.save', {
        designId,
        revision,
        doc: sung(file.id),
      });
      revision = saved.revision;
      expect((await got(owner, designId)).soundFile).toBeNull();
    }
  });

  it('is played another way in words, and taken off, by the Assistant’s steps', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const file = await fileOn(designId);
    await as(owner, 'design.design.save', { designId, revision: 1, doc: sung(file.id) });
    const changed = await as(owner, 'design.design.change', {
      designId,
      steps: [{ do: 'change_sound', volume: 40, playAgain: true, fadeOut: false }],
    });
    expect(changed.said).toHaveLength(1);
    expect(changed.said[0]).toContain('Jingle.mp3');
    const now = await got(owner, designId);
    expect(now.doc.sound).toEqual({
      file: file.id,
      name: 'Jingle.mp3',
      seconds: 12,
      volume: 0.4,
      fade: false,
      again: true,
    });
    expect(now.soundFile).toEqual({ bucket: 'attachments', objectPath: file.path });
    // Past its end is refused, saying how long it is.
    await expect(
      as(owner, 'design.design.change', {
        designId,
        steps: [{ do: 'change_sound', soundFrom: 30 }],
      }),
    ).rejects.toMatchObject({ rule: 'design_step_refused' });
    await as(owner, 'design.design.change', { designId, steps: [{ do: 'remove_sound' }] });
    const off = await got(owner, designId);
    expect(off.doc.sound).toBeUndefined();
    expect(off.soundFile).toBeNull();
    // With no sound there's nothing to change, and the refusal says how one is added.
    await expect(
      as(owner, 'design.design.change', { designId, steps: [{ do: 'remove_sound' }] }),
    ).rejects.toMatchObject({ rule: 'design_step_refused' });
  });

  it('takes a free video and a free song that were brought in, by the files they were kept as', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const video = await fileOn(designId, { name: 'Sunrise.mp4', type: 'video/mp4' });
    const still = await fileOn(designId, { name: 'Sunrise (still).jpg', type: 'image/jpeg' });
    const song = await fileOn(designId, { name: 'Morning Light.mp3' });
    const clip = {
      from: 'clip',
      file: video.id,
      poster: still.id,
      name: 'Sunrise.mp4',
      seconds: 12,
      width: 1920,
      height: 1080,
      stock: 'abcd1234',
    };
    const sound = { file: song.id, name: 'Morning Light.mp3', seconds: 85, stock: 'wxyz5678' };
    const changed = await as(owner, 'design.design.change', {
      designId,
      steps: [
        { do: 'add_clip', clip },
        { do: 'add_sound', sound },
      ],
    });
    expect(changed.added).toHaveLength(1);
    expect(changed.said.join(' ')).toContain('Morning Light.mp3');
    const now = await got(owner, designId);
    expect(now.doc.pages[0].layers[0]).toMatchObject({ kind: 'image', picture: clip });
    expect(now.doc.sound).toEqual(sound);
    expect(now.soundFile).toEqual({ bucket: 'attachments', objectPath: song.path });
    expect(now.clipFiles.map((f: { fileId: string }) => f.fileId).sort()).toEqual(
      [video.id, still.id].sort(),
    );
  });

  it('refuses one by a file that isn’t this business’s design’s to play', async () => {
    const { designId } = await as(owner, 'design.design.create', { sizeKey: 'flyer' });
    const theirs = await executeCommand(
      api(),
      op('design.design.create') as CommandDef,
      { workspaceId: otherWs, sizeKey: 'flyer', name: 'Their free video flyer' },
      human(stranger),
      meta(),
    );
    const mine = await fileOn(designId, { name: 'Sunrise.mp4', type: 'video/mp4' });
    const stillOf = (recordId: string, more: Parameters<typeof fileOn>[1] = {}) =>
      fileOn(recordId, { name: 'Sunrise (still).jpg', type: 'image/jpeg', ...more });
    const clipOf = (file: string, poster: string) => ({
      from: 'clip',
      file,
      poster,
      name: 'Sunrise.mp4',
      seconds: 12,
      width: 1920,
      height: 1080,
      stock: 'abcd1234',
    });
    const theirDesign = (theirs.output as Any).designId as string;
    for (const clip of [
      // Never kept at all; a still that's still on its way; and another business's.
      clipOf(randomUUID(), randomUUID()),
      clipOf(mine.id, (await stillOf(designId, { status: 'pending' })).id),
      clipOf(
        (await fileOn(theirDesign, { ws: otherWs, name: 'Sunrise.mp4', type: 'video/mp4' })).id,
        (await stillOf(theirDesign, { ws: otherWs })).id,
      ),
    ])
      await expect(
        as(owner, 'design.design.change', { designId, steps: [{ do: 'add_clip', clip }] }),
      ).rejects.toMatchObject({ rule: 'design_step_refused' });
    // A song, the same: one on a record that isn't a design.
    const elsewhere = await fileOn(randomUUID(), { name: 'Morning Light.mp3' });
    await expect(
      as(owner, 'design.design.change', {
        designId,
        steps: [
          {
            do: 'add_sound',
            sound: {
              file: elsewhere.id,
              name: 'Morning Light.mp3',
              seconds: 85,
              stock: 'wxyz5678',
            },
          },
        ],
      }),
    ).rejects.toMatchObject({ rule: 'design_step_refused' });
    expect((await got(owner, designId)).doc.pages[0].layers).toHaveLength(0);
  });
});
