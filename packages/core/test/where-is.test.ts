/**
 * Where things are, looked up (30 Nov 2026). The Assistant's instructions hold a short list of every place, and
 * `where_is` hands back the rest of a place word for word as the instructions used to say it, so moving the maps out of
 * the instructions changes what the Assistant reads, never what it's told.
 */
import { describe, expect, it } from 'vitest';
import {
  answerParts,
  APP_PLACES,
  CUSTOMER_PAGES,
  EVERY_PAGE,
  LOOK_ALIKES,
  NOT_ANYWHERE,
  PHONE_APP,
  placeLine,
  placesIndexText,
  placesText,
  placeWay,
  settingsAreaLine,
  settingsAreas,
  settingsIndexText,
  settingsMapText,
  whereIs,
  whereIsNames,
} from '../src';

describe('the short list in the instructions', () => {
  it('names every place with its whole way there and what it is for', () => {
    const setup = settingsIndexText();
    for (const a of settingsAreas())
      expect(setup).toContain(`- ${a.label} (${a.area}) is at ${a.where.join(' → ')}: ${a.what}.`);
    const work = placesIndexText();
    for (const p of APP_PLACES)
      expect(work).toContain(`- ${p.label} is at ${placeWay(p)}: ${p.what}.`);
    expect(work).toContain('- The phone app:');
    expect(work).toContain('- What customers see:');
  });

  it('keeps whole what sends people to the wrong screen', () => {
    const work = placesIndexText();
    for (const l of [...EVERY_PAGE, ...LOOK_ALIKES]) expect(work).toContain(l);
    expect(work).toContain(`Not anywhere in HandsFreeOS: ${NOT_ANYWHERE.join('; ')}.`);
    expect(work).toContain('Settings → Calendars → Territories');
  });

  it('leaves what is on each screen to where_is, at a fraction of the size', () => {
    const work = placesIndexText();
    expect(work).not.toContain(APP_PLACES[0]!.onScreen[0]!);
    expect(work).not.toContain(PHONE_APP[0]!);
    const short = settingsIndexText().length + work.length;
    const whole = settingsMapText().length + placesText().length;
    expect(short).toBeLessThan(whole / 4);
  });
});

describe('where_is', () => {
  it('gives each place word for word as the instructions used to say it', () => {
    for (const a of settingsAreas())
      expect(whereIs({ places: [a.label] }).places).toEqual([settingsAreaLine(a)]);
    for (const p of APP_PLACES)
      expect(whereIs({ places: [p.label] }).places).toEqual([placeLine(p)]);
    expect(settingsMapText()).toBe(settingsAreas().map(settingsAreaLine).join('\n'));
    const phone = whereIs({ places: ['The phone app'] }).places[0]!;
    for (const l of PHONE_APP) expect(phone).toContain(l);
    const customers = whereIs({ places: ['What customers see'] }).places[0]!;
    for (const l of CUSTOMER_PAGES) expect(customers).toContain(l);
  });

  it('knows every name the short list gives, however it is written', () => {
    const names = whereIsNames();
    expect(new Set(names).size).toBe(names.length);
    expect(whereIs({ places: ['territories'] }).places[0]).toMatch(
      /^- Territories \(territories\)/,
    );
    expect(whereIs({ places: ["a customer's page"] }).places[0]).toMatch(
      /^- A customer’s page is at/,
    );
    expect(whereIs({ places: ['the Phone App'] }).places[0]).toMatch(/^The phone app:/);
  });

  it('answers several places at once, each once, in the order asked', () => {
    const found = whereIs({ places: ['Calendars', 'My calendar', 'calendars'] });
    expect(found.places).toHaveLength(2);
    expect(found.places[0]).toMatch(/^- Calendars \(calendars\)/);
    expect(found.places[1]).toMatch(/^- My calendar \(my_calendar\)/);
    expect(found.notAPlace).toEqual([]);
  });

  it('finds a place by the words people use when no name was given', () => {
    const first = (words: string) => whereIs({ words }).places[0] ?? '';
    expect(first('quiet hours for texts')).toMatch(/^- Texting & calls/);
    expect(first('refund a payment')).toMatch(/^- Payments/);
    expect(first('change my password')).toMatch(/^- Account/);
    expect(first('Face ID')).toMatch(/^The phone app:/);
    expect(whereIs({ words: 'route bookings by zip code' }).places.join('\n')).toContain(
      '- Territories (territories)',
    );
    expect(whereIs({ words: 'how do I send an estimate' }).places.length).toBeLessThanOrEqual(3);
  });

  it('says which names were not places, and looks for them as words', () => {
    const found = whereIs({ places: ['Quiet hours'] });
    expect(found.notAPlace).toEqual(['Quiet hours']);
    expect(found.places).toHaveLength(1);
    expect(whereIs({ places: [], words: 'the of and' }).places).toEqual([]);
  });
});

describe('where_is’s links to the screens (1 Dec 2026)', () => {
  const WS = '0b6a8d2e-4c1f-4e7a-9d3b-2f5c8a1e7b90';

  it('links each place with a screen of its own, in the business asked from', () => {
    const found = whereIs({
      places: ['Calendar', 'Account', 'Members', 'Home', 'Billing & Usage'],
      workspaceId: WS,
    });
    expect(found.links).toEqual([
      { place: 'Calendar', link: `/app/w/${WS}/calendar` },
      { place: 'Account', link: `/app/w/${WS}/settings` },
      { place: 'Members', link: `/app/w/${WS}/members` },
      { place: 'Home', link: `/app/w/${WS}` },
      { place: 'Billing & Usage', link: `/app/w/${WS}/settings/usage` },
    ]);
    // Found by words, linked the same.
    expect(whereIs({ words: 'route bookings by zip code', workspaceId: WS }).links).toContainEqual({
      place: 'Territories',
      link: `/app/w/${WS}/settings/calendars/territories`,
    });
  });

  it('gives no link for one thing of many, or a page outside the business’s own', () => {
    const found = whereIs({
      places: ['An invoice', 'A lead', 'Agency area', 'Set up your business', 'The phone app'],
      workspaceId: WS,
    });
    expect(found.places).toHaveLength(5);
    expect(found.links).toEqual([]);
    // Without a business, no link at all.
    expect(whereIs({ places: ['Calendar'] }).links).toEqual([]);
  });

  it('gives only links an answer opens in the app', () => {
    const every = whereIs({ places: [...whereIsNames()], workspaceId: WS }).links;
    expect(every.length).toBeGreaterThan(40);
    for (const { place, link } of every)
      expect(answerParts(`[${place}](${link})`), place).toEqual([
        { text: place, href: link, inApp: true },
      ]);
  });
});
