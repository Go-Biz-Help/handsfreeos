/**
 * Design Studio on the phone, the pure half (packages/core/src/addons/design/phone.ts; docs/designstudio.md, "On the
 * phone"): how big a page is drawn for a phone, what a shared page's file is called, and a page's words as the phone
 * lists them, checks them and turns what was typed into steps. No database and no drawing.
 */
import { describe, expect, it } from 'vitest';
import type { BrandKit } from '../../src/addons/design/brand';
import { blankDoc, DESIGN_LIMITS, type DesignDoc } from '../../src/addons/design/doc';
import { designAddon } from '../../src/addons/design/manifest';
import {
  DesignPageDrawInput,
  PAGE_DRAW_ACTION,
  PHONE_DRAW,
  phoneDrawScale,
  sharedPageName,
  wordsBackSteps,
  wordsBoxes,
  wordsCount,
  wordsProblem,
  wordsSteps,
} from '../../src/addons/design/phone';
import { DesignChangeInput } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf, workerSizeOf } from '../../src/addons/design/sizes';
import { applySteps, type StepsContext } from '../../src/addons/design/steps';
import { newShape, newText } from '../../src/addons/design/things';
import { DESIGN_WORDS } from '../../src/addons/design/words';

const sizeOf = (key: string) => DESIGN_SIZES.find((s) => s.key === key)!;
const FLYER = pageSizeOf(sizeOf('flyer'));
const POST = pageSizeOf(sizeOf('post'));
const KIT: BrandKit = { color: '#e2572b', font: 'Inter', logo: null };
const CTX: StepsContext = { page: FLYER, kit: KIT, pictures: new Map() };

/** The boxes' ids, as a drawing keeps them. */
const HEAD = 'boxhead00001';
const LEFT = 'boxleft00001';
const RIGHT = 'boxright0001';
const FOOT = 'boxfoot00001';
const EMPTY = 'boxempty0001';
const BACK = 'boxback00001';

/** A flyer with a heading, two boxes side by side under it, a locked line at the foot, an empty box and a shape. */
function flyer(): DesignDoc {
  const at = (kind: 'heading' | 'subheading' | 'body', text: string, x: number, y: number) => ({
    ...newText(FLYER, kind, { text, font: 'Inter' }),
    x,
    y,
  });
  const doc = blankDoc();
  const first = doc.pages[0]!;
  return {
    ...doc,
    pages: [
      {
        ...first,
        layers: [
          // Kept back to front, not in reading order.
          { ...at('body', 'License 12345', 60, 900), id: FOOT, locked: true },
          { ...at('body', 'Call 555-0100', 420, 402), id: RIGHT },
          newShape(FLYER, 'rect', '#112233'),
          { ...at('body', 'Free estimates', 60, 400), id: LEFT },
          { ...at('body', '   ', 60, 600), id: EMPTY },
          { ...at('heading', 'Spring sale', 60, 80), id: HEAD },
        ],
      },
      {
        ...first,
        id: 'pagetwo00001',
        layers: [{ ...at('subheading', 'Thank you', 60, 80), id: BACK }],
      },
    ],
  };
}

describe('how big a page is drawn for a phone', () => {
  it('is never bigger than the phone needs, nor than the worker draws a file', () => {
    // A post is 1080 × 1350: to look at, its longer side comes to the screen's.
    const show = phoneDrawScale(POST, 1, 'show');
    expect(show).toBe(1);
    // A flyer at the worker's own scale is far past a phone's screen: it's drawn down to it.
    const worker = workerSizeOf(sizeOf('flyer')).scale;
    const flyerShow = phoneDrawScale(FLYER, worker, 'show');
    expect(Math.round(Math.max(FLYER.width, FLYER.height) * flyerShow)).toBe(PHONE_DRAW.showSide);
    // To share, sharper, and inside the most one answer carries.
    const flyerShare = phoneDrawScale(FLYER, worker, 'share');
    expect(flyerShare).toBeGreaterThan(flyerShow);
    expect(FLYER.width * FLYER.height * flyerShare ** 2).toBeLessThanOrEqual(
      PHONE_DRAW.sharePixels + 1,
    );
    expect(flyerShare).toBeLessThanOrEqual(worker);
  });

  it('asks for the first page to look at unless told otherwise', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(DesignPageDrawInput.parse({ designId: id })).toEqual({
      designId: id,
      page: 1,
      for: 'show',
    });
    expect(DesignPageDrawInput.safeParse({ designId: id, page: 0 }).success).toBe(false);
    expect(
      DesignPageDrawInput.safeParse({ designId: id, page: DESIGN_LIMITS.pages + 1 }).success,
    ).toBe(false);
    expect(DesignPageDrawInput.safeParse({ designId: id, for: 'print' }).success).toBe(false);
  });

  it('names a shared page after its design, with its number when there are more', () => {
    expect(sharedPageName('Spring flyer', 1, 1, 'image/png')).toBe('Spring flyer.png');
    expect(sharedPageName('Proof card', 2, 2, 'image/png')).toBe('Proof card 2.png');
    expect(sharedPageName('Photos: before/after', 1, 3, 'image/jpeg')).toBe(
      'Photos before after 1.jpg',
    );
  });
});

describe('a page’s words on the phone', () => {
  it('lists the boxes in the order they’re read, without the empty ones', () => {
    const boxes = wordsBoxes(flyer(), 0, FLYER);
    expect(boxes.map((b) => b.id)).toEqual([HEAD, LEFT, RIGHT, FOOT]);
    expect(boxes.map((b) => b.kind)).toEqual(['heading', 'body', 'body', 'body']);
    expect(boxes.find((b) => b.id === FOOT)?.locked).toBe(true);
    expect(wordsBoxes(flyer(), 1, FLYER).map((b) => b.text)).toEqual(['Thank you']);
    // A page that isn't there has none.
    expect(wordsBoxes(flyer(), 5, FLYER)).toEqual([]);
    expect(wordsCount(flyer())).toBe(5);
  });

  it('turns what was typed into a step for each box that changed', () => {
    const boxes = wordsBoxes(flyer(), 0, FLYER);
    const typed = {
      [HEAD]: 'Summer sale',
      [LEFT]: 'Free estimates',
      [RIGHT]: 'Call 555-0199',
      // A locked box is left as it is, whatever was typed.
      [FOOT]: 'License 99999',
      // And so is a box the page no longer lists.
      boxgone00001: 'Hello',
    };
    const steps = wordsSteps(boxes, typed);
    expect(steps).toEqual([
      { do: 'change', thingId: HEAD, text: 'Summer sale' },
      { do: 'change', thingId: RIGHT, text: 'Call 555-0199' },
    ]);
    expect(wordsSteps(boxes, {})).toEqual([]);
    // They're steps the change command takes.
    expect(
      DesignChangeInput.safeParse({
        workspaceId: '00000000-0000-4000-8000-000000000001',
        designId: '00000000-0000-4000-8000-000000000002',
        steps,
      }).success,
    ).toBe(true);
    // Undo sends the same boxes back to what they said.
    expect(wordsBackSteps(boxes, typed)).toEqual([
      { do: 'change', thingId: HEAD, text: 'Spring sale' },
      { do: 'change', thingId: RIGHT, text: 'Call 555-0100' },
    ]);
  });

  it('changes the words and nothing else when its steps are run, and Undo puts them back', () => {
    const doc = flyer();
    const boxes = wordsBoxes(doc, 0, FLYER);
    const typed = { [HEAD]: 'Summer sale', [RIGHT]: 'Call 555-0199' };
    const changed = applySteps(doc, CTX, wordsSteps(boxes, typed)).doc;
    const words = (d: DesignDoc) =>
      Object.fromEntries(
        d.pages[0]!.layers.flatMap((l) => (l.kind === 'text' ? [[l.id, l.text]] : [])),
      );
    expect(words(changed)).toMatchObject({
      [HEAD]: 'Summer sale',
      [RIGHT]: 'Call 555-0199',
      [LEFT]: 'Free estimates',
      [FOOT]: 'License 12345',
    });
    const place = (d: DesignDoc) =>
      d.pages[0]!.layers.map((l) => [l.id, l.x, l.y, l.kind === 'text' ? l.size : null]);
    expect(place(changed)).toEqual(place(doc));
    const back = applySteps(changed, CTX, wordsBackSteps(boxes, typed)).doc;
    expect(words(back)).toEqual(words(doc));
  });

  it('says what’s wrong with what was typed, in words', () => {
    const boxes = wordsBoxes(flyer(), 0, FLYER);
    expect(wordsProblem(boxes, { [HEAD]: 'Summer sale' })).toBeNull();
    expect(wordsProblem(boxes, { [HEAD]: '  ' })).toBe(DESIGN_WORDS.phone.words.empty);
    expect(wordsProblem(boxes, { [HEAD]: 'x'.repeat(DESIGN_LIMITS.text + 1) })).toContain('2,000');
    // A locked box isn't changed, so what's typed in it isn't checked.
    expect(wordsProblem(boxes, { [FOOT]: '' })).toBeNull();
  });
});

describe('what the add-on says the phone draws', () => {
  it('declares Designs and one design, and the worker action that draws a page', () => {
    expect(designAddon.ui?.phone).toEqual([
      { path: '', query: ['q'] },
      { path: ':designId', query: ['page'] },
    ]);
    expect(PAGE_DRAW_ACTION).toBe('design.page.draw');
  });
});
