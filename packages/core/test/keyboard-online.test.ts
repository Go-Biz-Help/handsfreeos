/**
 * The phone keyboard's own look-ups, on the local database (docs/phone-keyboard.md, "Going online"): `keyboard.search`
 * is Search everything as the same person, answered as rows with details a tap can type; `keyboard.business` is a
 * business's templates and links for the keyboard's copy of a business the phone hasn't opened.
 */
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildKeyboardBusiness } from '../src/keyboard/data';
import { keyboardBusiness, keyboardSearch, permissionSetMember } from '../src/server';
import { admin, ask, expectHfos, run, searchWorld, type World } from './search/helpers';

let w: World;
beforeAll(async () => {
  w = await searchWorld('keyboard-online');
});
afterAll(closeTestDbs);

const search = (q: string, as = w.owner) => ask(keyboardSearch, { workspaceId: w.wsId, q }, as);

describe('keyboard.search', () => {
  it('finds a contact, with the phone, email and whole address ready to type', async () => {
    const out = await search('dana smith');
    const dana = out.rows.find((r) => r.key === `contacts:${w.ids.dana}`)!;
    expect(dana).toMatchObject({ kind: 'contacts', icon: 'person', what: 'Contact' });
    expect(dana.title).toBe('Dana Smith');
    expect(dana.line).toContain('(504) 555-0142');
    const byLabel = Object.fromEntries(dana.details.map((d) => [d.label, d]));
    expect(byLabel['Name']!.value).toBe('Dana Smith');
    expect(byLabel['Phone']!.value).toBe('(504) 555-0142');
    expect(byLabel['Email']!.value).toBe('dana.smith@gmail.com');
    // The hit itself carries only the street and the city.
    expect(byLabel['Address']!.value).toBe('1042 Oak St, Metairie, LA 70001');
    // Its page in HandsFreeOS is a web path, last, with nothing to type until the keyboard adds the address.
    const page = dana.details[dana.details.length - 1]!;
    expect(page).toMatchObject({ label: 'HandsFreeOS link', value: null, link: null });
    expect(page.path).toContain(`/customers/people/${w.ids.dana}`);
    expect(out.note).toBeNull();
  });

  it('offers a sent invoice’s pay link to fetch, and never a draft’s', async () => {
    const sent = (await search('2026-1042')).rows.find((r) => r.key === `money:${w.ids.inv1042}`)!;
    expect(sent).toMatchObject({ what: 'Invoice', icon: 'money' });
    expect(sent.details[0]).toEqual({
      label: 'Pay link',
      shown: 'Their own link to see and pay it',
      value: null,
      link: { kind: 'invoice', id: w.ids.inv1042 },
      path: null,
    });
    expect(sent.details.find((d) => d.label === 'Amount')!.value).toBe('$1,280');
    expect(sent.details.find((d) => d.label === 'Customer')!.value).toBe('Marcus Smith');

    const draft = (await search('water heater flush')).rows.find(
      (r) => r.key === `money:${w.ids.invDraft}`,
    )!;
    expect(draft.details.some((d) => d.link)).toBe(false);

    const estimate = (await search('LS-0042')).rows.find((r) => r.key === `money:${w.ids.est}`)!;
    expect(estimate.what).toBe('Estimate');
    expect(estimate.details[0]).toMatchObject({
      label: 'Estimate link',
      link: { kind: 'estimate', id: w.ids.est },
    });
  });

  it('shows a company’s website, and a business’s own kinds by their name', async () => {
    const gulf = (await search('gulf coast')).rows.find(
      (r) => r.key === `companies:${w.ids.gulf}`,
    )!;
    expect(gulf.details.find((d) => d.label === 'Website')!.value).toBe(
      'https://www.gulfcoastrealty.com/',
    );
    const rex = (await search('rex smith')).rows.find((r) => r.key.endsWith(`:${w.ids.rex}`))!;
    expect(rex).toMatchObject({ what: 'Pets', icon: 'record', title: 'Rex Smith' });
  });

  it('holds a strip, not a page: a few of each kind, never the archived or the bin', async () => {
    const out = await search('smith');
    expect(out.rows.length).toBeGreaterThan(3);
    expect(out.rows.length).toBeLessThanOrEqual(12);
    expect(new Set(out.rows.map((r) => r.key)).size).toBe(out.rows.length);
    expect((await search('tom becnel')).rows.some((r) => r.key.endsWith(`:${w.ids.tom}`))).toBe(
      false,
    );
  });

  it('says so in words when there is too little to search, or nothing', async () => {
    expect(await search('d')).toMatchObject({ rows: [], note: 'Keep typing to search.' });
    const none = await search('zzyzx quuxly');
    expect(none.rows).toEqual([]);
    expect(none.note).toMatch(/^Nothing in .+ matches “zzyzx quuxly”\.$/);
  });

  it('is refused for someone who isn’t in the business', async () => {
    const stranger = await createTestUser('keyboard-online-stranger');
    await expectHfos(() => search('dana', stranger), 'not_found', 404);
  });
});

describe('keyboard.business', () => {
  it('gives the rows the phone builds the keyboard’s copy from, the same as for a business it has open', async () => {
    await rows(
      admin(),
      sql`insert into app.message_templates (workspace_id, name, channel, body, folder, used_count)
          values (${w.wsId}, 'On my way', 'sms', 'Hi {{person.first_name}}, {{business.name}} is on the way.', 'Jobs', 3),
                 (${w.wsId}, 'Old one', 'sms', 'Gone', null, 9)`,
    );
    await rows(
      admin(),
      sql`update app.message_templates set archived_at = now() where workspace_id = ${w.wsId} and name = 'Old one'`,
    );
    await rows(
      admin(),
      sql`update app.workspaces set settings = settings || '{"website":"https://bayou.example"}'::jsonb
          where id = ${w.wsId}`,
    );
    const out = await ask(keyboardBusiness, { workspaceId: w.wsId }, w.owner);
    expect(out.id).toBe(w.wsId);
    expect(out.domain).toBeNull();
    expect(out.templates!.map((t) => t.name)).toEqual(['On my way']);
    const built = buildKeyboardBusiness({
      ...out,
      origin: 'https://app.handsfreeos.com',
      now: '2026-12-01T00:00:00.000Z',
    });
    expect(built.templates[0]).toMatchObject({ name: 'On my way', folder: 'Jobs', asks: true });
    expect(built.links.some((l) => l.kind === 'website' && l.url === 'https://bayou.example')).toBe(
      true,
    );
  });

  it('leaves the templates out for someone who can’t use the Inbox there', async () => {
    await run(
      permissionSetMember,
      { workspaceId: w.wsId, userId: w.marco.id, permission: 'inbox.use', allowed: false },
      w.owner,
    );
    const out = await ask(keyboardBusiness, { workspaceId: w.wsId }, w.marco);
    expect(out.templates).toBeNull();
    expect(out.name).toBeTruthy();
  });

  it('is refused for someone who isn’t in the business', async () => {
    const stranger = await createTestUser('keyboard-business-stranger');
    await expectHfos(
      () => ask(keyboardBusiness, { workspaceId: w.wsId }, stranger),
      'not_found',
      404,
    );
  });
});
