/**
 * The business's logo and colour on the local database (HANDSFREEOS_ONBOARDING_QUICK_SETUP_IMPLEMENTATION_PLAN.md
 * §4, "Your logo and colour"):
 * - **Uploading** reserves a place for that person's picture, hands it to the worker once it's there, and the
 *   worker keeps the logo it made and the colour it stands for, or says why the picture couldn't be used.
 * - **The website** is looked at for a logo once it's saved, and on "Look on … again"; a logo found there never
 *   replaces one kept, and nothing found replaces a colour a person picked.
 * - **The colour** is a person's pick, and the website chat follows it unless it was given its own.
 * - It's for those who may change the business; the settings key is the look commands' own.
 * - **The bigger kit** (Design Studio's part 8): more colours and a heading font, and more logos beside the main
 *   one, each made by the worker the same way.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { HfosError } from '../src/errors';
import { executeCommand } from '../src/kernel/execute';
import type { CommandDef, HumanActor, RequestMeta, SystemActor } from '../src/kernel/types';
import {
  LOOK_DEFAULT_COLOR,
  LOOK_MORE_LOGOS_MAX,
  lookColorsOf,
  lookLogosOf,
  lookOf,
  type BusinessLook,
} from '../src/look/index';
import { customerFooterOf } from '../src/look/email-contact';
import {
  chatWidgetCreate,
  chatWidgetUpdate,
  lookBeginUpload,
  lookFind,
  lookNoteUpload,
  lookNoteWebsite,
  lookSet,
  lookUseUpload,
  onboardingSetupGet,
  onboardingSetupSave,
  organizationCreate,
  workspaceUpdate,
} from '../src/server';
import { executeQuery } from '../src/kernel/execute';

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const worker = () => testDbs().worker.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = (): RequestMeta => ({ correlationId: randomUUID(), channel: 'test' });
const run = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeCommand(api(), cmd, input, human(u), meta()).then((r) => r.output);

async function expectHfos(fn: () => Promise<unknown>, code: HfosError['code'], rule?: string) {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HfosError);
    const err = e as HfosError;
    expect({ code: err.code, rule: err.rule }).toMatchObject({ code, ...(rule ? { rule } : {}) });
    return err;
  }
  throw new Error(`expected ${code}${rule ? ` (${rule})` : ''}, but the call succeeded`);
}

const lookIn = async (workspaceId: string): Promise<BusinessLook> => {
  const [w] = await rows<{ settings: Record<string, unknown> }>(
    admin(),
    sql`select settings from app.workspaces where id = ${workspaceId}`,
  );
  return lookOf(w!.settings);
};
const eventCount = async (workspaceId: string, type: string) => {
  const [r] = await rows<{ n: number }>(
    admin(),
    sql`select count(*)::int as n from app.events where workspace_id = ${workspaceId} and event_type = ${type}`,
  );
  return r!.n;
};
/** Stands in for the browser's upload: the object as Storage records it. */
const putObject = (path: string, size = 2048, mimetype = 'image/png') =>
  rows(
    admin(),
    sql`insert into storage.objects (bucket_id, name, metadata)
        values ('brand-uploads', ${path}, ${JSON.stringify({ size, mimetype })}::jsonb)`,
  );

let dale: TestUser;
let marco: TestUser;
let ws: string;
let org: string;

const system = (): SystemActor => ({ type: 'system', workspaceId: ws, organizationId: org });
const asWorker = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
) =>
  executeCommand(worker(), cmd, input, system(), { ...meta(), channel: 'worker' }).then(
    (r) => r.output,
  );
const madeLogo = () => ({ path: `${ws}/logo/${randomUUID()}.png`, width: 600, height: 180 });

beforeAll(async () => {
  [dale, marco] = await Promise.all([
    createTestUser('look-owner', { fullName: 'Dale Owner' }),
    createTestUser('look-member', { fullName: 'Marco Member' }),
  ]);
  ws = (
    await run(organizationCreate, { businessName: 'Look Plumbing', industry: 'plumbing' }, dale)
  ).workspaceId;
  const [w] = await rows<{ organizationId: string }>(
    admin(),
    sql`select organization_id as "organizationId" from app.workspaces where id = ${ws}`,
  );
  org = w!.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${ws}, ${marco.id}, 'member')`,
  );
});
afterAll(closeTestDbs);

describe('uploading a logo', () => {
  it('takes only a picture, and not too big a one', async () => {
    await expectHfos(
      () =>
        run(
          lookBeginUpload,
          { workspaceId: ws, name: 'logo.pdf', mimeType: 'application/pdf', sizeBytes: 100 },
          dale,
        ),
      'rule_violation',
      'look_upload_type',
    );
    const big = await expectHfos(
      () =>
        run(
          lookBeginUpload,
          { workspaceId: ws, name: 'logo.png', mimeType: 'image/png', sizeBytes: 6 * 1024 * 1024 },
          dale,
        ),
      'rule_violation',
      'look_upload_size',
    );
    expect(big.message).toBe('logo.png is over 5 MB. Upload a smaller picture of your logo.');
  });

  it('is for those who may change the business', async () => {
    await expectHfos(
      () =>
        run(
          lookBeginUpload,
          { workspaceId: ws, name: 'logo.png', mimeType: 'image/png', sizeBytes: 100 },
          marco,
        ),
      'forbidden',
    );
  });

  it('reserves a place, hands the picture over once it’s there, and keeps the logo the worker made', async () => {
    const begun = await run(
      lookBeginUpload,
      { workspaceId: ws, name: 'Logo Final.png', mimeType: 'image/png', sizeBytes: 2048 },
      dale,
    );
    expect(begun.bucket).toBe('brand-uploads');
    expect(begun.objectPath.startsWith(`${ws}/`)).toBe(true);
    expect((await lookIn(ws)).upload).toMatchObject({
      path: begun.objectPath,
      name: 'Logo Final.png',
      by: dale.id,
      sent: false,
    });

    // Nothing there yet, and not someone else's place.
    await expectHfos(
      () => run(lookUseUpload, { workspaceId: ws, objectPath: begun.objectPath }, dale),
      'rule_violation',
      'look_not_uploaded',
    );
    await expectHfos(
      () => run(lookUseUpload, { workspaceId: ws, objectPath: `${ws}/${randomUUID()}.png` }, dale),
      'rule_violation',
      'look_upload_unknown',
    );

    await putObject(begun.objectPath);
    const used = await run(lookUseUpload, { workspaceId: ws, objectPath: begun.objectPath }, dale);
    expect(used.look.upload?.sent).toBe(true);
    expect(await eventCount(ws, 'look.upload_ready')).toBe(1);
    // Twice is once.
    await run(lookUseUpload, { workspaceId: ws, objectPath: begun.objectPath }, dale);
    expect(await eventCount(ws, 'look.upload_ready')).toBe(1);

    // The worker made it: the logo is kept, and the colour it stands for.
    const logo = madeLogo();
    expect(
      await asWorker(lookNoteUpload, {
        workspaceId: ws,
        objectPath: begun.objectPath,
        logo,
        color: '#b42318',
        problem: null,
      }),
    ).toEqual({ kept: true });
    const look = await lookIn(ws);
    expect(look.logo).toMatchObject({ ...logo, from: 'upload' });
    expect(look.color).toMatchObject({ hex: '#b42318', from: 'logo' });
    expect(look.upload).toBeNull();
    expect(await eventCount(ws, 'look.changed')).toBe(1);

    // Late news about the same picture changes nothing.
    expect(
      await asWorker(lookNoteUpload, {
        workspaceId: ws,
        objectPath: begun.objectPath,
        logo: madeLogo(),
        color: '#2d69d8',
        problem: null,
      }),
    ).toEqual({ kept: false });
    expect((await lookIn(ws)).logo?.path).toBe(logo.path);
  });

  it('says why a picture couldn’t be used, and keeps the logo there was', async () => {
    const before = await lookIn(ws);
    const begun = await run(
      lookBeginUpload,
      { workspaceId: ws, name: 'tiny.gif', mimeType: 'image/gif', sizeBytes: 90 },
      dale,
    );
    await putObject(begun.objectPath, 90, 'image/gif');
    await run(lookUseUpload, { workspaceId: ws, objectPath: begun.objectPath }, dale);
    await asWorker(lookNoteUpload, {
      workspaceId: ws,
      objectPath: begun.objectPath,
      logo: null,
      color: null,
      problem: 'That logo is too small to look sharp. Upload one at least 64 pixels across.',
    });
    const look = await lookIn(ws);
    expect(look.problem?.message).toContain('too small');
    expect(look.upload).toBeNull();
    expect(look.logo).toEqual(before.logo);
    // The screens waiting on it hear that it's over.
    expect(await eventCount(ws, 'look.upload_refused')).toBe(1);
  });
});

describe('the colour', () => {
  it('is a person’s pick, which nothing found later replaces', async () => {
    const r = await run(lookSet, { workspaceId: ws, color: '#0E7490' }, dale);
    expect(r).toMatchObject({ changed: true, look: { color: { hex: '#0e7490', from: 'person' } } });
    expect((await run(lookSet, { workspaceId: ws, color: '#0e7490' }, dale)).changed).toBe(false);

    const begun = await run(
      lookBeginUpload,
      { workspaceId: ws, name: 'new.png', mimeType: 'image/png', sizeBytes: 2048 },
      dale,
    );
    await putObject(begun.objectPath);
    await run(lookUseUpload, { workspaceId: ws, objectPath: begun.objectPath }, dale);
    await asWorker(lookNoteUpload, {
      workspaceId: ws,
      objectPath: begun.objectPath,
      logo: madeLogo(),
      color: '#008743',
      problem: null,
    });
    expect((await lookIn(ws)).color).toMatchObject({ hex: '#0e7490', from: 'person' });
  });

  it('is for those who may change the business, and its key is the look commands’ own', async () => {
    await expectHfos(() => run(lookSet, { workspaceId: ws, color: '#191d25' }, marco), 'forbidden');
    await expectHfos(
      () =>
        run(
          workspaceUpdate,
          { workspaceId: ws, settings: { look: { color: { hex: '#000000' } } } },
          dale,
        ),
      'validation',
    );
  });

  it('takes the logo off, so the initials stand in', async () => {
    const r = await run(lookSet, { workspaceId: ws, removeLogo: true }, dale);
    expect(r.changed).toBe(true);
    expect((await lookIn(ws)).logo).toBeNull();
  });
});

describe('the brand kit’s font and corners', () => {
  it('are unset until picked, and null puts HandsFreeOS’s own back', async () => {
    expect(await lookIn(ws)).toMatchObject({ font: null, corners: null, matched: null });
    const r = await run(lookSet, { workspaceId: ws, font: 'Poppins', corners: 'round' }, dale);
    expect(r).toMatchObject({
      changed: true,
      look: { font: { name: 'Poppins' }, corners: { value: 'round' } },
    });
    expect(
      (await run(lookSet, { workspaceId: ws, font: 'Poppins', corners: 'round' }, dale)).changed,
    ).toBe(false);
    const back = await run(lookSet, { workspaceId: ws, font: null, corners: null }, dale);
    expect(back.changed).toBe(true);
    expect(await lookIn(ws)).toMatchObject({ font: null, corners: null });
  });

  it('keep the site they were matched to, with the colour', async () => {
    const before = await eventCount(ws, 'look.changed');
    const r = await run(
      lookSet,
      {
        workspaceId: ws,
        color: '#c2410c',
        font: 'Montserrat',
        corners: 'square',
        matchedSite: 'https://lonestarhvac.com/',
      },
      dale,
    );
    expect(r.look).toMatchObject({
      color: { hex: '#c2410c', from: 'person' },
      font: { name: 'Montserrat' },
      corners: { value: 'square' },
      matched: { site: 'https://lonestarhvac.com/' },
    });
    expect(await eventCount(ws, 'look.changed')).toBe(before + 1);
  });

  it('take only a font’s name, and are for those who may change the business', async () => {
    await expectHfos(
      () => run(lookSet, { workspaceId: ws, font: 'Poppins; } body { display:none' }, dale),
      'validation',
    );
    await expectHfos(() => run(lookSet, { workspaceId: ws, corners: 'wavy' }, dale), 'validation');
    await expectHfos(() => run(lookSet, { workspaceId: ws, font: 'Lato' }, marco), 'forbidden');
  });
});

describe('how emails look, and the social links (design tools, part 5)', () => {
  it('keeps the email layout, and null goes back to the usual look', async () => {
    expect((await lookIn(ws)).email).toBeNull();
    const r = await run(
      lookSet,
      { workspaceId: ws, email: { band: true, logo: 'center', footer: true } },
      dale,
    );
    expect(r).toMatchObject({
      changed: true,
      look: { email: { band: true, logo: 'center', footer: true } },
    });
    expect(
      (
        await run(
          lookSet,
          { workspaceId: ws, email: { band: true, logo: 'center', footer: true } },
          dale,
        )
      ).changed,
    ).toBe(false);
    await run(lookSet, { workspaceId: ws, email: null }, dale);
    expect((await lookIn(ws)).email).toBeNull();
    await expectHfos(
      () =>
        run(lookSet, { workspaceId: ws, email: { band: true, logo: 'top', footer: true } }, dale),
      'validation',
    );
  });

  it('keeps social links as web addresses named for their sites, once each, and [] takes them off', async () => {
    const r = await run(
      lookSet,
      {
        workspaceId: ws,
        socials: [
          'facebook.com/lookplumbing',
          'https://www.instagram.com/lookplumbing/',
          'http://facebook.com/lookplumbing',
          'lookplumbing.com/blog',
        ],
      },
      dale,
    );
    expect(r.look.socials?.links).toEqual([
      { kind: 'facebook', url: 'https://facebook.com/lookplumbing' },
      { kind: 'instagram', url: 'https://www.instagram.com/lookplumbing/' },
      { kind: 'other', url: 'https://lookplumbing.com/blog' },
    ]);
    const err = await expectHfos(
      () => run(lookSet, { workspaceId: ws, socials: ['not a link'] }, dale),
      'validation',
    );
    expect(JSON.stringify(err.details)).toContain('facebook.com/yourbusiness');
    await expectHfos(
      () => run(lookSet, { workspaceId: ws, socials: ['javascript:alert(1)'] }, dale),
      'validation',
    );
    await expectHfos(
      () => run(lookSet, { workspaceId: ws, socials: ['facebook.com/x'] }, marco),
      'forbidden',
    );
    await run(lookSet, { workspaceId: ws, socials: [] }, dale);
    expect((await lookIn(ws)).socials).toBeNull();
  });
});

describe('the license number, at the bottom of the customer’s pages (design tools, part 7)', () => {
  const footerOf = () => admin().transaction((tx) => customerFooterOf(tx, ws));

  it('keeps it as typed, empty or null takes it off, and the footer shows it', async () => {
    expect((await lookIn(ws)).license).toBeNull();
    const r = await run(lookSet, { workspaceId: ws, license: '  TX HVAC Lic. TACLA12345C ' }, dale);
    expect(r).toMatchObject({
      changed: true,
      look: { license: { text: 'TX HVAC Lic. TACLA12345C' } },
    });
    expect((await footerOf())?.license).toBe('TX HVAC Lic. TACLA12345C');
    // The same number again changes nothing, and keeps when it was set.
    const again = await run(
      lookSet,
      { workspaceId: ws, license: 'TX HVAC Lic. TACLA12345C' },
      dale,
    );
    expect(again.changed).toBe(false);
    expect(again.look.license?.at).toBe(r.look.license?.at);
    // Changing something else keeps it.
    await run(lookSet, { workspaceId: ws, corners: 'round' }, dale);
    expect((await lookIn(ws)).license?.text).toBe('TX HVAC Lic. TACLA12345C');
    await run(lookSet, { workspaceId: ws, license: '' }, dale);
    expect((await lookIn(ws)).license).toBeNull();
    await run(lookSet, { workspaceId: ws, license: 'Lic. 1' }, dale);
    await run(lookSet, { workspaceId: ws, license: null, corners: null }, dale);
    expect((await lookIn(ws)).license).toBeNull();
    expect((await footerOf())?.license ?? null).toBeNull();
  });

  it('takes only a short one, from those who may change the business', async () => {
    const err = await expectHfos(
      () => run(lookSet, { workspaceId: ws, license: 'x'.repeat(81) }, dale),
      'validation',
    );
    expect(JSON.stringify(err.details)).toContain('under 80 characters');
    await expectHfos(
      () => run(lookSet, { workspaceId: ws, license: 'Lic. 9' }, marco),
      'forbidden',
    );
  });

  it('shows the social links with it, and nothing when there’s nothing to say', async () => {
    await run(lookSet, { workspaceId: ws, socials: ['facebook.com/lookplumbing'] }, dale);
    expect((await footerOf())?.socials).toEqual([
      { kind: 'facebook', url: 'https://facebook.com/lookplumbing' },
    ]);
    await run(lookSet, { workspaceId: ws, socials: [] }, dale);
    const footer = await footerOf();
    // A business with no address, number or website yet has no footer at all.
    if (footer)
      expect(
        footer.address.length + (footer.phone ? 1 : 0) + (footer.website ? 1 : 0),
      ).toBeGreaterThan(0);
  });
});

describe('the website chat', () => {
  it('starts in the business’s colour, and follows it unless it was given its own', async () => {
    const r = await run(
      organizationCreate,
      { businessName: 'Chat Colours', industry: 'plumbing' },
      dale,
    );
    const biz = r.workspaceId;
    const blue = await run(
      chatWidgetCreate,
      { workspaceId: biz, allowedOrigins: ['https://blue.example'] },
      dale,
    );
    const own = await run(
      chatWidgetCreate,
      { workspaceId: biz, allowedOrigins: ['https://own.example'], accentColor: '#7c3aed' },
      dale,
    );
    const accent = async (widgetId: string) => {
      const [w] = await rows<{ accent: string }>(
        admin(),
        sql`select accent_color as accent from app.chat_widgets where id = ${widgetId}`,
      );
      return w!.accent;
    };
    expect(await accent(blue.widgetId)).toBe(LOOK_DEFAULT_COLOR);

    await run(lookSet, { workspaceId: biz, color: '#b42318' }, dale);
    expect(await accent(blue.widgetId)).toBe('#b42318');
    expect(await accent(own.widgetId)).toBe('#7c3aed');
    await run(lookSet, { workspaceId: biz, color: '#008743' }, dale);
    expect(await accent(blue.widgetId)).toBe('#008743');

    // Someone picks the chat its own colour: it keeps it.
    await run(
      chatWidgetUpdate,
      { workspaceId: biz, widgetId: blue.widgetId, accentColor: '#191d25' },
      dale,
    );
    await run(lookSet, { workspaceId: biz, color: '#0e7490' }, dale);
    expect(await accent(blue.widgetId)).toBe('#191d25');

    const later = await run(
      chatWidgetCreate,
      { workspaceId: biz, allowedOrigins: ['https://later.example'] },
      dale,
    );
    expect(await accent(later.widgetId)).toBe('#0e7490');
  });
});

describe('the website', () => {
  // As saving the website keeps it.
  const SITE = 'https://sitelook.example/';
  let biz: string;
  let bizOrg: string;
  const sys = (): SystemActor => ({ type: 'system', workspaceId: biz, organizationId: bizOrg });
  const note = (input: Record<string, unknown>) =>
    executeCommand(worker(), lookNoteWebsite, { workspaceId: biz, ...input }, sys(), {
      ...meta(),
      channel: 'worker',
    }).then((r) => r.output);

  beforeAll(async () => {
    biz = (await run(organizationCreate, { businessName: 'Site Look', industry: 'hvac' }, dale))
      .workspaceId;
    const [w] = await rows<{ organizationId: string }>(
      admin(),
      sql`select organization_id as "organizationId" from app.workspaces where id = ${biz}`,
    );
    bizOrg = w!.organizationId;
  });

  it('is looked at for a logo once it’s saved, and not again while that look is fresh', async () => {
    await expectHfos(
      () => run(lookFind, { workspaceId: biz }, dale),
      'rule_violation',
      'look_no_website',
    );
    const { answers } = await executeQuery(
      api(),
      onboardingSetupGet,
      { workspaceId: biz },
      human(dale),
      meta(),
    );
    const save = () =>
      run(
        onboardingSetupSave,
        {
          workspaceId: biz,
          screen: 'business',
          answers,
          business: { website: 'sitelook.example' },
        },
        dale,
      );
    await save();
    expect(await eventCount(biz, 'look.find_requested')).toBe(1);
    const [event] = await rows<{ payload: { url: string } }>(
      admin(),
      sql`select payload from app.events where workspace_id = ${biz} and event_type = 'look.find_requested'`,
    );
    expect(event!.payload.url).toBe(SITE);
    await save();
    expect(await eventCount(biz, 'look.find_requested')).toBe(1);

    // "Look on sitelook.example again" asks whenever someone presses it.
    const found = await run(lookFind, { workspaceId: biz }, dale);
    expect(found.url).toBe(SITE);
    expect(await eventCount(biz, 'look.find_requested')).toBe(2);
  });

  it('keeps the logo found there, and the colour it stands for', async () => {
    const logo = { path: `${biz}/logo/${randomUUID()}.png`, width: 512, height: 512 };
    // About a website it no longer has: nothing kept.
    expect(
      await note({ url: 'https://old.example', logo, color: { hex: '#b42318', from: 'logo' } }),
    ).toEqual({ kept: false });
    expect((await lookIn(biz)).logo).toBeNull();

    expect(
      await note({
        url: SITE,
        logo,
        color: { hex: '#b42318', from: 'logo' },
      }),
    ).toEqual({ kept: true });
    const look = await lookIn(biz);
    expect(look.logo).toMatchObject({ ...logo, from: 'website' });
    expect(look.color).toMatchObject({ hex: '#b42318', from: 'logo' });
    expect(look.searched).toMatchObject({ url: SITE, found: true });
  });

  it('never replaces a logo kept, nor a colour someone picked', async () => {
    const kept = (await lookIn(biz)).logo!;
    expect(
      await note({
        url: SITE,
        logo: { path: `${biz}/logo/${randomUUID()}.png`, width: 64, height: 64 },
        color: { hex: '#008743', from: 'logo' },
      }),
    ).toEqual({ kept: false });
    const look = await lookIn(biz);
    expect(look.logo).toEqual(kept);
    expect(look.color?.hex).toBe('#b42318');

    await run(lookSet, { workspaceId: biz, removeLogo: true, color: '#7c3aed' }, dale);
    await note({
      url: SITE,
      logo: null,
      color: { hex: '#2d69d8', from: 'website' },
    });
    const after = await lookIn(biz);
    expect(after.color).toMatchObject({ hex: '#7c3aed', from: 'person' });
    expect(after.searched).toMatchObject({ found: false });
    // Nothing new, but the screens waiting on the look hear that it's over.
    expect(await eventCount(biz, 'look.searched')).toBe(2);
  });

  it('is looked at again when Settings gives the business a new website, while it has no logo', async () => {
    const other = (
      await run(organizationCreate, { businessName: 'Settings Look', industry: 'hvac' }, dale)
    ).workspaceId;
    const update = (website: string) =>
      run(workspaceUpdate, { workspaceId: other, settings: { website } }, dale);
    await update('https://settingslook.example/');
    expect(await eventCount(other, 'look.find_requested')).toBe(1);
    expect((await lookIn(other)).asked).toMatchObject({ url: 'https://settingslook.example/' });
    // The same address again asks nothing more.
    await run(workspaceUpdate, { workspaceId: other, name: 'Settings Look Co' }, dale);
    expect(await eventCount(other, 'look.find_requested')).toBe(1);
  });

  it('is the worker’s to note, never a person’s', async () => {
    await expectHfos(
      () => run(lookNoteWebsite, { workspaceId: biz, url: SITE, logo: null, color: null }, dale),
      'forbidden',
    );
  });
});

describe('the bigger brand kit: more colours, a heading font and more logos', () => {
  let biz: string;
  let bizOrg: string;
  const sys = (): SystemActor => ({ type: 'system', workspaceId: biz, organizationId: bizOrg });
  const made = () => ({ path: `${biz}/logo/${randomUUID()}.png`, width: 400, height: 400 });
  const begin = (as?: 'logo' | 'more', name = 'mark.png') =>
    run(
      lookBeginUpload,
      { workspaceId: biz, name, mimeType: 'image/png', sizeBytes: 2048, ...(as ? { as } : {}) },
      dale,
    );
  const note = (
    objectPath: string,
    logo: ReturnType<typeof made> | null,
    color: string | null,
    light = false,
  ) =>
    executeCommand(
      worker(),
      lookNoteUpload,
      {
        workspaceId: biz,
        objectPath,
        logo,
        color,
        problem: logo ? null : 'That picture couldn’t be used.',
        ...(light ? { light: true } : {}),
      },
      sys(),
      { ...meta(), channel: 'worker' },
    ).then((r) => r.output);
  /** One logo uploaded and made, start to finish. */
  const upload = async (as?: 'logo' | 'more', color: string | null = '#b42318', light = false) => {
    const begun = await begin(as);
    await putObject(begun.objectPath);
    await run(lookUseUpload, { workspaceId: biz, objectPath: begun.objectPath }, dale);
    const logo = made();
    const out = await note(begun.objectPath, logo, color, light);
    return { logo, kept: out.kept };
  };

  beforeAll(async () => {
    biz = (await run(organizationCreate, { businessName: 'Kit Look', industry: 'hvac' }, dale))
      .workspaceId;
    const [w] = await rows<{ organizationId: string }>(
      admin(),
      sql`select organization_id as "organizationId" from app.workspaces where id = ${biz}`,
    );
    bizOrg = w!.organizationId;
    await rows(
      admin(),
      sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${biz}, ${marco.id}, 'member')`,
    );
  });

  it('keeps more colours once each, never the main colour again, and [] takes them off', async () => {
    await run(lookSet, { workspaceId: biz, color: '#0e7490' }, dale);
    const before = await eventCount(biz, 'look.changed');
    const r = await run(
      lookSet,
      { workspaceId: biz, moreColors: ['#14325C', '#f2c200', '#14325c', '#0e7490'] },
      dale,
    );
    expect(r.changed).toBe(true);
    expect(r.look.moreColors?.list).toEqual(['#14325c', '#f2c200']);
    expect(lookColorsOf(await lookIn(biz))).toEqual(['#0e7490', '#14325c', '#f2c200']);
    expect(await eventCount(biz, 'look.changed')).toBe(before + 1);
    // The same again changes nothing.
    expect(
      (await run(lookSet, { workspaceId: biz, moreColors: ['#14325c', '#f2c200'] }, dale)).changed,
    ).toBe(false);
    // One of them made the main colour, in the same call: it isn't kept twice.
    const swapped = await run(
      lookSet,
      { workspaceId: biz, color: '#f2c200', moreColors: ['#14325c', '#f2c200', '#0e7490'] },
      dale,
    );
    expect(swapped.look.color?.hex).toBe('#f2c200');
    expect(swapped.look.moreColors?.list).toEqual(['#14325c', '#0e7490']);

    await expectHfos(
      () =>
        run(
          lookSet,
          {
            workspaceId: biz,
            moreColors: [
              '#111111',
              '#222222',
              '#333333',
              '#444444',
              '#555555',
              '#666666',
              '#777777',
            ],
          },
          dale,
        ),
      'validation',
    );
    await expectHfos(
      () => run(lookSet, { workspaceId: biz, moreColors: ['#14325c'] }, marco),
      'forbidden',
    );
    const off = await run(lookSet, { workspaceId: biz, moreColors: [] }, dale);
    expect(off.changed).toBe(true);
    expect((await lookIn(biz)).moreColors).toBeNull();
  });

  it('keeps a font for headings, and null goes back to the kit’s font', async () => {
    const r = await run(lookSet, { workspaceId: biz, font: 'Lato', headingFont: 'Oswald' }, dale);
    expect(r).toMatchObject({
      changed: true,
      look: { font: { name: 'Lato' }, headingFont: { name: 'Oswald' } },
    });
    expect((await run(lookSet, { workspaceId: biz, headingFont: 'Oswald' }, dale)).changed).toBe(
      false,
    );
    await expectHfos(
      () => run(lookSet, { workspaceId: biz, headingFont: 'Comic <b>' }, dale),
      'validation',
    );
    const back = await run(lookSet, { workspaceId: biz, headingFont: null }, dale);
    expect(back.changed).toBe(true);
    expect((await lookIn(biz)).headingFont).toBeNull();
    expect((await lookIn(biz)).font?.name).toBe('Lato');
  });

  it('keeps one more logo beside the main one, and leaves the colour as it is', async () => {
    // The main logo comes first.
    const none = await expectHfos(() => begin('more'), 'rule_violation', 'look_needs_main_logo');
    expect(none.message).toContain('Settings → Workspace → Brand kit');
    const main = await upload('logo', '#b42318');
    expect(main.kept).toBe(true);
    const colour = (await lookIn(biz)).color;
    const before = await eventCount(biz, 'look.changed');

    const begun = await begin('more', 'white.png');
    expect((await lookIn(biz)).upload).toMatchObject({ as: 'more', sent: false });
    await putObject(begun.objectPath);
    await run(lookUseUpload, { workspaceId: biz, objectPath: begun.objectPath }, dale);
    const white = made();
    expect(await note(begun.objectPath, white, '#008743')).toEqual({ kept: true });

    const look = await lookIn(biz);
    expect(look.logo?.path).toBe(main.logo.path);
    expect(look.moreLogos?.list).toMatchObject([white]);
    expect(look.color).toEqual(colour);
    expect(look.upload).toBeNull();
    expect(lookLogosOf(look).map((l) => l.path)).toEqual([main.logo.path, white.path]);
    expect(await eventCount(biz, 'look.changed')).toBe(before + 1);
  });

  it('says why one more couldn’t be used beside the others, and keeps the main logo’s own word', async () => {
    const before = await lookIn(biz);
    const begun = await begin('more', 'tiny.gif');
    await putObject(begun.objectPath);
    await run(lookUseUpload, { workspaceId: biz, objectPath: begun.objectPath }, dale);
    expect(await note(begun.objectPath, null, null)).toEqual({ kept: false });
    const look = await lookIn(biz);
    expect(look.moreLogoProblem?.message).toBe('That picture couldn’t be used.');
    expect(look.problem).toEqual(before.problem);
    expect(look.logo).toEqual(before.logo);
    expect(look.moreLogos).toEqual(before.moreLogos);
    // The next one sent clears it.
    const again = await begin('more');
    await putObject(again.objectPath);
    const used = await run(lookUseUpload, { workspaceId: biz, objectPath: again.objectPath }, dale);
    expect(used.look.moreLogoProblem).toBeNull();
    // And a logo of the other kind waits for it, with its name.
    const busy = await expectHfos(
      () => begin('logo', 'new-main.png'),
      'rule_violation',
      'look_upload_busy',
    );
    expect(busy.message).toContain('mark.png');
    expect(await note(again.objectPath, made(), null)).toEqual({ kept: true });
    expect((await lookIn(biz)).moreLogos?.list).toHaveLength(2);
  });

  it('makes one of them the main logo, which takes its place among the others', async () => {
    const before = await lookIn(biz);
    const [first, second] = before.moreLogos!.list;
    const main = before.logo!;
    const r = await run(lookSet, { workspaceId: biz, mainLogo: second!.path }, dale);
    expect(r.changed).toBe(true);
    expect(r.look.logo).toMatchObject({ path: second!.path, from: 'upload' });
    expect(r.look.moreLogos?.list.map((l) => l.path)).toEqual([first!.path, main.path]);
    // The colour is a thing of its own: it stays.
    expect(r.look.color).toEqual(before.color);

    const gone = await expectHfos(
      () => run(lookSet, { workspaceId: biz, mainLogo: made().path }, dale),
      'rule_violation',
      'look_logo_unknown',
    );
    expect(gone.message).toContain('Settings → Workspace → Brand kit');
    await expectHfos(
      () => run(lookSet, { workspaceId: biz, mainLogo: first!.path }, marco),
      'forbidden',
    );
  });

  it('takes one off, and the first of them stands in when the main logo is taken off', async () => {
    const before = await lookIn(biz);
    const [first, second] = before.moreLogos!.list;
    const off = await run(lookSet, { workspaceId: biz, removeMoreLogo: second!.path }, dale);
    expect(off.changed).toBe(true);
    expect(off.look.moreLogos?.list.map((l) => l.path)).toEqual([first!.path]);
    expect(off.look.logo?.path).toBe(before.logo!.path);
    // One that isn't there is no change.
    expect(
      (await run(lookSet, { workspaceId: biz, removeMoreLogo: second!.path }, dale)).changed,
    ).toBe(false);

    const stood = await run(lookSet, { workspaceId: biz, removeLogo: true }, dale);
    expect(stood.look.logo).toMatchObject({ path: first!.path, from: 'upload' });
    expect(stood.look.moreLogos).toBeNull();
    // With none left, taking the logo off leaves the initials.
    expect((await run(lookSet, { workspaceId: biz, removeLogo: true }, dale)).look.logo).toBeNull();
  });

  it('keeps a white one for dark backgrounds, which is never the main logo', async () => {
    expect((await lookIn(biz)).logo).toBeNull();
    const main = await upload('logo');
    const white = await upload('more', null, true);
    const mark = await upload('more');
    expect((await lookIn(biz)).moreLogos?.list).toMatchObject([
      { path: white.logo.path, light: true },
      { path: mark.logo.path },
    ]);
    expect((await lookIn(biz)).moreLogos!.list[1]!.light).toBeUndefined();
    const light = await expectHfos(
      () => run(lookSet, { workspaceId: biz, mainLogo: white.logo.path }, dale),
      'rule_violation',
      'look_logo_light',
    );
    expect(light.message).toContain('too light');
    // The main logo taken off: the first that shows on white stands in, and the white one stays where it was.
    const stood = await run(lookSet, { workspaceId: biz, removeLogo: true }, dale);
    expect(stood.look.logo?.path).toBe(mark.logo.path);
    expect(stood.look.moreLogos?.list.map((l) => l.path)).toEqual([white.logo.path]);
    // Only the white one left: the initials stand in, and it's still kept for dark designs.
    const bare = await run(lookSet, { workspaceId: biz, removeLogo: true }, dale);
    expect(bare.look.logo).toBeNull();
    expect(bare.look.moreLogos?.list.map((l) => l.path)).toEqual([white.logo.path]);
    expect(main.kept).toBe(true);
    await run(lookSet, { workspaceId: biz, removeMoreLogo: white.logo.path }, dale);
    expect((await lookIn(biz)).moreLogos).toBeNull();
  });

  it('holds only so many, and one whose main logo went while it was made is the main logo after all', async () => {
    expect((await lookIn(biz)).logo).toBeNull();
    await upload('logo', '#008743');
    // Sent as one more, and the main logo is taken off before the worker is done.
    const begun = await begin('more');
    await putObject(begun.objectPath);
    await run(lookUseUpload, { workspaceId: biz, objectPath: begun.objectPath }, dale);
    await run(lookSet, { workspaceId: biz, removeLogo: true }, dale);
    const first = made();
    expect(await note(begun.objectPath, first, null)).toEqual({ kept: true });
    const look = await lookIn(biz);
    expect(look.logo).toMatchObject({ path: first.path, from: 'upload' });
    expect(look.moreLogos).toBeNull();

    for (let i = 0; i < LOOK_MORE_LOGOS_MAX; i += 1) expect((await upload('more')).kept).toBe(true);
    expect((await lookIn(biz)).moreLogos?.list).toHaveLength(LOOK_MORE_LOGOS_MAX);
    const full = await expectHfos(() => begin('more'), 'rule_violation', 'look_more_logos_full');
    expect(full.message).toContain(`${LOOK_MORE_LOGOS_MAX} more logos`);
    // A new main logo is still welcome.
    expect((await upload('logo')).kept).toBe(true);
    expect((await lookIn(biz)).moreLogos?.list).toHaveLength(LOOK_MORE_LOGOS_MAX);
  });
});
