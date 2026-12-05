/**
 * A design from words, and a drawing changed a step at a time (docs/designstudio.md, "A design from words" and "The
 * Assistant changes a design"), with no database: every size comes out a whole, valid design in every look, with the
 * business's logo, color, font and details where they're asked for; a page asked to hold too much says less and says
 * so; and each step does what it says, refuses what it can't with which step and why, and never half-changes a
 * drawing.
 */
import { describe, expect, it } from 'vitest';
import { followsBrand, type BrandKit } from '../../src/addons/design/brand';
import { compose, lookFor, type MadePage } from '../../src/addons/design/compose';
import {
  blankDoc,
  DESIGN_LIMITS,
  DESIGN_LOOKS,
  DESIGN_STEPS_MOST,
  DesignDoc,
  wordsIn,
  type DesignLayer,
  type DesignPicture,
  type ImageLayer,
  type ShapeLayer,
  type TextLayer,
} from '../../src/addons/design/doc';
import {
  DesignChangeInput,
  DesignMakeInput,
  type DesignStep,
} from '../../src/addons/design/schemas';
import { addonAiToolByName, addonPlaces, withScreenId } from '../../src/addons/ai';
import { designAddonServer } from '../../src/addons/design/server';
import { screenPlace } from '../../src/assistant/screen-place';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import type { StarterFill } from '../../src/addons/design/starters/sketch';
import {
  applySteps,
  outlineOf,
  outlineToRead,
  pictureIdsIn,
  StepRefused,
  wordsTall,
  type StepsContext,
} from '../../src/addons/design/steps';
import { newText, withLayer, withPage, newPage } from '../../src/addons/design/things';
import { DESIGN_WORDS } from '../../src/addons/design/words';

const WS = '11111111-1111-4111-8111-111111111111';
const LOGO = {
  path: `${WS}/logo/33333333-3333-4333-8333-333333333333.png`,
  width: 600,
  height: 200,
};
const PHOTO: DesignPicture = {
  from: 'pictures',
  path: `${WS}/22222222-2222-4222-8222-222222222222.webp`,
  width: 1600,
  height: 1200,
};
const PHOTO_ID = '22222222-2222-4222-8222-222222222222';

const fill = (kit: Partial<BrandKit> = {}): StarterFill => ({
  kit: { color: '#e2572b', font: 'Poppins', logo: LOGO, ...kit },
  business: {
    name: 'Bayou Plumbing',
    phone: '(504) 555-0142',
    website: 'bayouplumbing.example',
    address: '12 Canal St, New Orleans, LA 70130',
    license: 'LMP 4821',
  },
  industry: 'plumbing',
});

const FULL: MadePage = {
  kicker: 'This month only',
  headline: 'Spring tune-up special',
  sub: 'Get your water heater flushed and checked before the busy season starts.',
  points: ['Same-day visits', 'Licensed and insured', 'Up-front prices'],
  offer: '$50 off',
  action: 'Call today',
};
const SHORT: MadePage = { headline: 'Now booking for spring' };

const texts = (doc: DesignDoc): TextLayer[] =>
  doc.pages.flatMap((p) => p.layers.filter((l): l is TextLayer => l.kind === 'text'));
const images = (layers: readonly DesignLayer[]): ImageLayer[] =>
  layers.filter((l): l is ImageLayer => l.kind === 'image');
const tall = (l: DesignLayer): number => (l.kind === 'text' ? wordsTall(l) : l.height);

describe('a design from words', () => {
  it('comes out whole and valid in every size and every look, with everything on the page', () => {
    for (const size of DESIGN_SIZES)
      for (const look of DESIGN_LOOKS)
        for (const says of [SHORT, FULL, { ...FULL, picture: PHOTO }]) {
          const page = pageSizeOf(size);
          const made = compose(page, fill(), {
            look,
            pages: [says],
            logo: true,
            details: true,
            paper: size.unit === 'in',
          });
          const what = `${size.key} ${look}`;
          const read = DesignDoc.safeParse(made.doc);
          expect(read.success, what).toBe(true);
          expect(made.doc.pages, what).toHaveLength(1);
          // The headline is always said, whatever else had to go.
          expect(wordsIn(made.doc), what).toContain(says.headline);
          // No words or picture run off the page: across it to the letter, down it within the guess words are
          // placed by. (A shape may: a look's own color runs past the edge on purpose.)
          for (const l of made.doc.pages[0]!.layers) {
            if (l.kind === 'shape') {
              expect(l.x < page.width && l.x + l.width > 0, `${what} ${l.id} across`).toBe(true);
              expect(l.y < page.height && l.y + l.height > 0, `${what} ${l.id} down`).toBe(true);
              continue;
            }
            expect(l.x, `${what} ${l.id} left`).toBeGreaterThanOrEqual(-0.5);
            expect(l.x + l.width, `${what} ${l.id} right`).toBeLessThanOrEqual(page.width + 0.5);
            expect(l.y, `${what} ${l.id} top`).toBeGreaterThanOrEqual(-0.5);
            expect(l.y + tall(l), `${what} ${l.id} bottom`).toBeLessThanOrEqual(
              page.height * 1.02 + 1,
            );
          }
          // And no words come out too small to read.
          for (const t of texts(made.doc)) expect(t.size, what).toBeGreaterThanOrEqual(8);
        }
  });

  it('wears the brand kit: its logo, color and font, each followed from then on', () => {
    const page = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'flyer')!);
    for (const look of DESIGN_LOOKS) {
      const { doc } = compose(page, fill(), {
        look,
        pages: [FULL],
        logo: true,
        details: true,
        paper: true,
      });
      expect(followsBrand(doc), look).toBe(true);
      const [logo] = images(doc.pages[0]!.layers);
      expect(logo, look).toMatchObject({ picture: { from: 'logo', path: LOGO.path } });
      expect(logo!.pictureFrom, look).toBe('brand');
      // The logo keeps its own shape.
      expect(logo!.width / logo!.height).toBeCloseTo(LOGO.width / LOGO.height, 1);
      for (const t of texts(doc)) {
        expect(t.font, look).toBe('Poppins');
        // Bold words are headings, which take up a heading font the day the kit has one.
        expect(t.fontFrom, look).toBe(t.weight >= 700 ? 'heading' : 'brand');
      }
      // The details are at the foot, the address and license with them on paper.
      const said = wordsIn(doc).join('\n');
      expect(said).toContain('(504) 555-0142');
      expect(said).toContain('bayouplumbing.example');
      expect(said).toContain('12 Canal St');
    }
  });

  it('says the business’s name where it has no logo, and leaves out what isn’t asked for', () => {
    const page = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
    const named = compose(page, fill({ logo: null }), {
      look: 'bold',
      pages: [FULL],
      logo: true,
      details: true,
      paper: false,
    }).doc;
    expect(images(named.pages[0]!.layers)).toHaveLength(0);
    expect(wordsIn(named)).toContain('Bayou Plumbing');
    // On a screen the foot is the phone and website only.
    expect(wordsIn(named).join('\n')).not.toContain('12 Canal St');

    const bare = compose(page, fill(), {
      look: 'bold',
      pages: [FULL],
      logo: false,
      details: false,
      paper: false,
    }).doc;
    expect(images(bare.pages[0]!.layers)).toHaveLength(0);
    expect(wordsIn(bare)).not.toContain('Bayou Plumbing');
    expect(wordsIn(bare).join('\n')).not.toContain('(504) 555-0142');
  });

  it('shows a picture of the business’s whole, in its own shape', () => {
    const page = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'flyer')!);
    for (const look of DESIGN_LOOKS) {
      const { doc } = compose(page, fill(), {
        look,
        pages: [{ ...FULL, picture: PHOTO }],
        logo: false,
        details: false,
        paper: true,
      });
      const [photo] = images(doc.pages[0]!.layers);
      expect(photo, look).toMatchObject({ picture: PHOTO });
      expect(photo!.width / photo!.height).toBeCloseTo(PHOTO.width / PHOTO.height, 1);
    }
  });

  it('makes a page for each, the logo on every one and the details on the last', () => {
    const page = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'post')!);
    const pages = [SHORT, FULL, { headline: 'Book online' }];
    const { doc } = compose(page, fill(), {
      look: 'clean',
      pages,
      logo: true,
      details: true,
      paper: false,
    });
    expect(DesignDoc.safeParse(doc).success).toBe(true);
    expect(doc.pages).toHaveLength(3);
    for (const p of doc.pages) expect(images(p.layers)).toHaveLength(1);
    const phoneOn = doc.pages.map((p) =>
      p.layers.some((l) => l.kind === 'text' && l.text.includes('(504) 555-0142')),
    );
    expect(phoneOn).toEqual([false, false, true]);
    // Every id is its own across the pages (the drawing's own rule), and they come out the same each time.
    expect(
      compose(page, fill(), { look: 'clean', pages, logo: true, details: true, paper: false }).doc,
    ).toEqual(doc);
  });

  it('says a little large, a lot small, and less when a page can’t hold it all', () => {
    const flyer = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'flyer')!);
    const card = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'card')!);
    const ask = { look: 'band' as const, logo: true, details: true, paper: true };
    const few = compose(flyer, fill(), { ...ask, pages: [SHORT] });
    const lots = compose(flyer, fill(), { ...ask, pages: [FULL] });
    expect(few).toMatchObject({ small: false, leftOut: false });
    expect(lots).toMatchObject({ leftOut: false });
    const headline = (doc: DesignDoc, text: string) => texts(doc).find((t) => t.text === text)!;
    expect(headline(few.doc, SHORT.headline).size).toBeGreaterThan(
      headline(lots.doc, FULL.headline).size * 0.99,
    );

    // A business card asked to carry a flyer's worth: the points go first, and it says so.
    const crowded: MadePage = {
      ...FULL,
      sub: 'Get your water heater flushed, your drains cleared and every tap in the house checked before the busy season starts, by a plumber who has done it for twenty years.',
      points: [
        'Same-day visits across the whole city, seven days a week',
        'Licensed and insured, with every job guaranteed for a year',
        'Up-front prices you agree to before any work starts',
        'Emergency call-outs day and night',
        'Senior and veteran discounts on every visit',
        'Free estimates on water heaters and repipes',
      ],
    };
    const tight = compose(card, fill(), { ...ask, pages: [crowded] });
    expect(DesignDoc.safeParse(tight.doc).success).toBe(true);
    expect(tight.leftOut).toBe(true);
    expect(wordsIn(tight.doc)).toContain(crowded.headline);
    expect(wordsIn(tight.doc).join('\n')).not.toContain('Emergency call-outs');
    // Its picture goes too, when the page still can't hold it; a flyer keeps everything, and reads fine.
    const pictured = compose(card, fill(), { ...ask, pages: [{ ...crowded, picture: PHOTO }] });
    expect(DesignDoc.safeParse(pictured.doc).success).toBe(true);
    expect(pictured.leftOut).toBe(true);
    expect(wordsIn(pictured.doc)).toContain(crowded.headline);
    const roomy = compose(flyer, fill(), { ...ask, pages: [{ ...FULL, picture: PHOTO }] });
    expect(roomy).toMatchObject({ small: false, leftOut: false });
    expect(images(roomy.doc.pages[0]!.layers).some((l) => l.picture.from === 'pictures')).toBe(
      true,
    );
  });

  it('says on the Assistant’s card where it’s made: Design Studio, or the design that’s open', () => {
    const make = (designAddonServer.commands ?? []).find((c) => c.name === 'design.design.make')!;
    const card = make.ai!.card!(
      { name: 'We use our CRM', size: 'Post · 1080 × 1350', look: 'bold' },
      { sizeKey: 'post', pages: [{ headline: 'Most business owners don’t use their CRM' }] },
    )!;
    expect(card.lines.slice(0, 2)).toEqual([
      { label: DESIGN_WORDS.make.where, value: DESIGN_WORDS.make.whereValue },
      { label: DESIGN_WORDS.make.size, value: 'Post · 1080 × 1350' },
    ]);
    expect(DESIGN_WORDS.make.whereValue).toContain('Design Studio');
    expect(make.ai!.description).toContain('Design Studio');

    // Six pages: still nine lines at most, the last saying how many more.
    const many = make.ai!.card!(
      { name: 'Tips', size: 'Post · 1080 × 1350', look: 'bold' },
      {
        sizeKey: 'post',
        pages: Array.from({ length: 6 }, (_, n) => ({ headline: `Tip ${n + 1}` })),
      },
    )!;
    expect(many.lines.length).toBeLessThanOrEqual(9);
    expect(many.lines.at(-1)!.value).toBe(DESIGN_WORDS.make.more(2));

    // On the design that's open: its name, where it is, and a warning when what's on it goes.
    const onOpen = make.ai!.card!(
      { name: 'Post', size: 'Post · 1080 × 1350', look: 'bold', onOpen: true, replaced: true },
      { designId: '33333333-3333-4333-8333-333333333333', pages: [{ headline: 'We do' }] },
    )!;
    expect(onOpen.title).toBe(DESIGN_WORDS.make.cardTitleOn('Post'));
    expect(onOpen.lines[0]).toEqual({
      label: DESIGN_WORDS.make.where,
      value: DESIGN_WORDS.make.whereOn('Post'),
    });
    expect(onOpen.warning).toBe(DESIGN_WORDS.make.replaces);
    const what = make.ai!.what as (input: unknown) => string;
    expect(what({ designId: '33333333-3333-4333-8333-333333333333' })).toBe(
      DESIGN_WORDS.make.whatOn,
    );
    expect(make.ai!.description).toContain('newDesign');
    expect(what({ designId: '33333333-3333-4333-8333-333333333333', newDesign: true })).not.toBe(
      DESIGN_WORDS.make.whatOn,
    );
    // A blank one asks no warning, and says so when done.
    const blankOpen = make.ai!.card!(
      { name: 'Post', size: 'Post · 1080 × 1350', look: 'bold', onOpen: true, replaced: false },
      { pages: [{ headline: 'We do' }] },
    )!;
    expect(blankOpen.warning).toBeUndefined();
    expect(make.ai!.outcome!({ name: 'Post', onOpen: true, replaced: false }, {})!.words).toBe(
      DESIGN_WORDS.make.doneOn('Post', false),
    );
  });

  it('works on the design open beside the Assistant, unless they ask for a new one', () => {
    const designId = '33333333-3333-4333-8333-333333333333';
    const modules = [designAddonServer];
    const places = addonPlaces(modules, ['design'], ['design.use']);
    // The editor's address names the design that's open; Designs has none.
    const screen = screenPlace(`/a/design/${designId}`, places)!;
    expect(screen.ids).toEqual([{ name: 'design', id: designId }]);
    expect(screenPlace('/a/design', places)!.ids).toEqual([]);
    // Whichever way the model writes a call to make one, or to start one from a template, it gets the open design.
    for (const name of ['design.design.make', 'design.starter.use', 'design.template.use']) {
      const op = (designAddonServer.commands ?? []).find((c) => c.name === name)!;
      const tool = addonAiToolByName(modules, op.ai!.tool)!;
      expect(withScreenId(tool, { sizeKey: 'flyer' }, screen.ids)).toEqual({
        sizeKey: 'flyer',
        designId,
      });
      expect(withScreenId(tool, { newDesign: true }, screen.ids)).toEqual({ newDesign: true });
      expect(op.ai!.description).toContain('newDesign');
    }
    // Starting a blank one is told not to, while one is open.
    const start = (designAddonServer.commands ?? []).find(
      (c) => c.name === 'design.design.create',
    )!;
    expect(start.ai!.description).toContain('don’t start another');
  });

  it('says on the card when a template goes on the design that’s open', () => {
    const designId = '33333333-3333-4333-8333-333333333333';
    for (const name of ['design.starter.use', 'design.template.use']) {
      const op = (designAddonServer.commands ?? []).find((c) => c.name === name)!;
      const card = op.ai!.card!(
        {
          designId,
          name: 'Post',
          template: false,
          size: 'Post · 1080 × 1350',
          onOpen: true,
          replaced: true,
        },
        { designId, starterKey: 'flyer-special' },
      )!;
      expect(card.title).toBe(DESIGN_WORDS.templates.cardTitleOn('Post'));
      expect(card.lines).toEqual([
        { label: DESIGN_WORDS.make.where, value: DESIGN_WORDS.make.whereOn('Post') },
        { label: DESIGN_WORDS.make.size, value: 'Post · 1080 × 1350' },
      ]);
      expect(card.warning).toBe(DESIGN_WORDS.make.replaces);
      // Blank: no warning. A new design: the usual lines.
      expect(
        op.ai!.card!({ designId, name: 'Post', size: 'Post', onOpen: true, replaced: false }, {})!
          .warning,
      ).toBeUndefined();
      expect(op.ai!.card!({ designId, name: 'Flyer', onOpen: false }, {})).toBeNull();
      const what = op.ai!.what as (input: unknown) => string;
      expect(what({ designId, starterKey: 'flyer-special' })).toMatch(/design that’s open$/);
      expect(what({ designId, newDesign: true, starterKey: 'flyer-special' })).toMatch(/^Start/);
      expect(
        op.ai!.outcome!({ designId, name: 'Post', onOpen: true, replaced: true }, {})!.words,
      ).toBe(DESIGN_WORDS.make.doneOn('Post', true));
    }
  });

  it('picks a look for where it’s going when none is asked for', () => {
    expect(lookFor('px')).toBe('bold');
    expect(lookFor('in')).toBe('band');
  });

  it('takes a size, a look and up to twelve pages, each with a headline', () => {
    const ok = DesignMakeInput.safeParse({
      workspaceId: WS,
      sizeKey: 'flyer',
      pages: [{ headline: 'Spring special', points: ['One', 'Two'], pictureId: PHOTO_ID }],
    });
    expect(ok.success).toBe(true);
    expect(ok.data).toMatchObject({ logo: true, details: true });
    expect(
      DesignMakeInput.safeParse({ workspaceId: WS, sizeKey: 'flyer', pages: [] }).success,
    ).toBe(false);
    expect(
      DesignMakeInput.safeParse({
        workspaceId: WS,
        sizeKey: 'flyer',
        pages: [{ sub: 'No headline' }],
      }).success,
    ).toBe(false);
    expect(
      DesignMakeInput.safeParse({
        workspaceId: WS,
        sizeKey: 'flyer',
        pages: Array.from({ length: 13 }, () => ({ headline: 'One more' })),
      }).success,
    ).toBe(false);
    const long = DesignMakeInput.safeParse({
      workspaceId: WS,
      sizeKey: 'flyer',
      pages: [{ headline: 'x'.repeat(141) }],
    });
    expect(long.success).toBe(false);
    expect(long.error?.issues[0]?.message).toContain('headline');
  });
});

// ------------------------------------------------------------------------------------------------ steps

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const KIT: BrandKit = { color: '#e2572b', font: 'Poppins', logo: LOGO };
const ctx = (over: Partial<StepsContext> = {}): StepsContext => ({
  page: PAGE,
  kit: KIT,
  pictures: new Map([[PHOTO_ID, PHOTO]]),
  ...over,
});
const step = (s: DesignStep): DesignStep => s;

/** A post with a heading and a line under it. */
function post(): { doc: DesignDoc; heading: string; line: string } {
  const heading = newText(PAGE, 'heading', { text: 'Spring special', font: 'Poppins' });
  const line = newText(PAGE, 'body', { text: 'Call today', font: 'Poppins', count: 1 });
  return {
    doc: withLayer(withLayer(blankDoc(), heading), line),
    heading: heading.id,
    line: line.id,
  };
}
const thing = (doc: DesignDoc, id: string): DesignLayer =>
  doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;
const refusal = (fn: () => unknown): StepRefused => {
  try {
    fn();
  } catch (e) {
    if (e instanceof StepRefused) return e;
    throw e;
  }
  throw new Error('it went through');
};

describe('changing a drawing a step at a time', () => {
  it('adds words, a shape, a picture and the logo, each where and how the step says', () => {
    const { doc } = post();
    const done = applySteps(doc, ctx(), [
      step({ do: 'add_words', text: 'Book online', style: 'subheading', color: 'brand', y: 700 }),
      step({
        do: 'add_shape',
        shape: 'rounded',
        fill: '#1c7ed6',
        width: 400,
        height: 120,
        lineUp: 'center',
      }),
      step({ do: 'add_picture', pictureId: PHOTO_ID, width: 540, x: 0, y: 0, order: 'toBack' }),
      step({ do: 'add_logo', lineUp: 'right' }),
    ]);
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
    expect(done.said).toEqual([
      'Add a subheading: “Book online”',
      'Add a rounded box',
      'Add a picture',
      'Add the logo',
    ]);
    expect(done.added.map((a) => [a.step, a.page])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
    const [words, box, photo, logo] = done.added.map((a) => thing(done.doc, a.thingId!));
    // Words in the brand's color follow it, in the brand's font: a subheading follows the font for headings.
    expect(words).toMatchObject({
      kind: 'text',
      text: 'Book online',
      y: 700,
      color: '#e2572b',
      colorFrom: 'brand',
      font: 'Poppins',
      fontFrom: 'heading',
    });
    expect(box).toMatchObject({
      kind: 'shape',
      shape: 'rect',
      fill: '#1c7ed6',
      width: 400,
      height: 120,
    });
    expect((box as ShapeLayer).radius).toBeGreaterThan(0);
    expect(box!.x).toBe((PAGE.width - 400) / 2);
    // A picture keeps its own shape from the side given, and goes behind everything when asked.
    expect(photo).toMatchObject({
      kind: 'image',
      picture: PHOTO,
      x: 0,
      y: 0,
      width: 540,
      height: 405,
    });
    expect(done.doc.pages[0]!.layers[0]!.id).toBe(photo!.id);
    expect(logo).toMatchObject({ kind: 'image', picture: { from: 'logo', path: LOGO.path } });
    expect(logo!.x + logo!.width).toBeCloseTo(PAGE.width, 0);
    // The drawing given is never changed.
    expect(doc.pages[0]!.layers).toHaveLength(2);
  });

  it('changes a thing: its words, how they look, its color, its place and what it’s in front of', () => {
    const { doc, heading, line } = post();
    const done = applySteps(doc, ctx(), [
      step({
        do: 'change',
        thingId: heading,
        text: 'Fall special',
        color: 'white',
        bold: false,
        size: 120,
      }),
      step({ do: 'change', thingId: line, font: 'Lora', align: 'left', x: 60, y: 900, width: 500 }),
      step({
        do: 'change',
        thingId: heading,
        order: 'toBack',
        opacity: 0.5,
        rotation: 10,
        locked: true,
      }),
    ]);
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
    expect(thing(done.doc, heading)).toMatchObject({
      text: 'Fall special',
      color: '#ffffff',
      weight: 400,
      size: 120,
      opacity: 0.5,
      rotation: 10,
      locked: true,
    });
    expect(thing(done.doc, heading)).not.toHaveProperty('colorFrom', 'brand');
    // A font named leaves the brand's; the brand's own, named, follows it.
    expect(thing(done.doc, line)).toMatchObject({
      font: 'Lora',
      align: 'left',
      x: 60,
      y: 900,
      width: 500,
    });
    expect((thing(done.doc, line) as TextLayer).fontFrom).toBeUndefined();
    expect(done.said[0]).toBe(
      'Change “Spring special”: its words, to “Fall special”, how its words look and its color',
    );
    expect(done.said[2]).toContain('what it’s in front of');
    expect(done.doc.pages[0]!.layers.map((l) => l.id)).toEqual([heading, line]);
    const followed = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: line, font: 'poppins', color: '#E2572B' }),
    ]);
    expect(thing(followed.doc, line)).toMatchObject({ fontFrom: 'brand', colorFrom: 'brand' });
  });

  it('adds one of the kit’s other logos by its place, which stays as it is', () => {
    const { doc } = post();
    const mark = {
      path: `${WS}/logo/44444444-4444-4444-8444-444444444444.png`,
      width: 300,
      height: 300,
    };
    const two = ctx({ kit: { ...KIT, moreLogos: [mark] } });
    const done = applySteps(doc, two, [
      step({ do: 'add_logo' }),
      step({ do: 'add_logo', logo: 2 }),
    ]);
    expect(done.said).toEqual(['Add the logo', 'Add logo 2 from the brand kit']);
    const [main, other] = done.added.map((a) => thing(done.doc, a.thingId!)) as ImageLayer[];
    expect(main).toMatchObject({
      picture: { from: 'logo', path: LOGO.path },
      pictureFrom: 'brand',
    });
    expect(other!.picture).toEqual({ from: 'logo', ...mark });
    expect(other!.pictureFrom).toBeUndefined();
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
    // One the kit doesn't have says how many it has, and where more are added.
    expect(
      refusal(() => applySteps(doc, two, [step({ do: 'add_logo', logo: 3 })])).message,
    ).toMatch(/no logo 3.*1 more.*More logos/);
    expect(
      refusal(() => applySteps(doc, ctx(), [step({ do: 'add_logo', logo: 2 })])).message,
    ).toMatch(/only its main logo/);
  });

  it('sets words in the kit’s heading font, by “heading” or by its name, and follows it', () => {
    const { doc, heading, line } = post();
    const two = ctx({ kit: { ...KIT, headingFont: 'Oswald' } });
    const done = applySteps(doc, two, [
      step({ do: 'change', thingId: line, font: 'heading' }),
      step({ do: 'change', thingId: heading, font: 'oswald' }),
      step({ do: 'add_words', page: 1, text: 'Open late', style: 'heading' }),
      step({ do: 'add_words', page: 1, text: 'Every weekday until eight.' }),
    ]);
    expect(thing(done.doc, line)).toMatchObject({ font: 'Oswald', fontFrom: 'heading' });
    expect(thing(done.doc, heading)).toMatchObject({ font: 'Oswald', fontFrom: 'heading' });
    const [title, para] = done.added.map((a) => thing(done.doc, a.thingId!));
    expect(title).toMatchObject({ font: 'Oswald', fontFrom: 'heading' });
    expect(para).toMatchObject({ font: 'Poppins', fontFrom: 'brand' });
    // No heading font in the kit: “heading” is the kit’s font, and takes up a heading font once there is one.
    const plain = applySteps(doc, ctx(), [step({ do: 'change', thingId: line, font: 'heading' })]);
    expect(thing(plain.doc, line)).toMatchObject({ font: 'Poppins', fontFrom: 'heading' });
  });

  it('copies and removes things, and adds, copies, recolors, moves and removes pages', () => {
    const { doc, heading, line } = post();
    const done = applySteps(doc, ctx(), [
      step({ do: 'copy', thingId: heading, y: 600 }),
      step({ do: 'remove', thingId: line }),
      step({ do: 'add_page', background: 'brand' }),
      step({ do: 'add_words', page: 2, text: 'Page two', style: 'heading' }),
      step({ do: 'copy_page', page: 1 }),
      step({ do: 'change_page', page: 1, background: '#1a1d23' }),
      step({ do: 'move_page', page: 3, to: 'earlier' }),
      step({ do: 'remove_page', page: 3 }),
    ]);
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
    // Page 1 recolored with the heading and its copy; then what was page 3 (the brand-colored one) moved up to 2,
    // and the copy of page 1, now last, removed.
    expect(done.doc.pages).toHaveLength(2);
    expect(done.doc.pages[0]).toMatchObject({ background: '#1a1d23' });
    expect(done.doc.pages[0]!.layers.map((l) => (l as TextLayer).text)).toEqual([
      'Spring special',
      'Spring special',
    ]);
    expect(done.doc.pages[0]!.layers[1]).toMatchObject({ y: 600 });
    expect(done.doc.pages[1]).toMatchObject({ background: '#e2572b', backgroundFrom: 'brand' });
    expect(wordsIn(done.doc)).toContain('Page two');
    expect(done.said).toEqual([
      'Copy “Spring special”',
      'Remove “Call today”',
      'Add a page',
      'Add a heading: “Page two” on page 2',
      'Copy page 1',
      'Change page 1’s color',
      'Move page 3 earlier',
      'Remove page 3 and everything on it',
    ]);
    expect(done.added).toEqual([
      { step: 1, thingId: expect.any(String), page: 1 },
      { step: 3, thingId: null, page: 2 },
      { step: 4, thingId: expect.any(String), page: 2 },
      { step: 5, thingId: null, page: 2 },
    ]);
  });

  it('refuses a step it can’t do, saying which and why, and does none of them', () => {
    const { doc, heading } = post();
    const two = withPage(doc, newPage());
    const cases: [DesignStep[], RegExp][] = [
      [
        [step({ do: 'change', thingId: 'nothere12345', text: 'x' })],
        /Nothing on this design has the id/,
      ],
      [[step({ do: 'change', text: 'x' })], /Say which thing/],
      [[step({ do: 'change', thingId: heading })], /Say what to change/],
      [[step({ do: 'change', thingId: heading, color: 'sparkly' })], /isn’t a color here/],
      [[step({ do: 'change', thingId: heading, font: 'Wingdings' })], /isn’t one of the fonts/],
      [
        [step({ do: 'change', thingId: heading, fill: '#ffffff' })],
        /box of words, so it has no fill/,
      ],
      [[step({ do: 'change', thingId: heading, height: 50 })], /as tall as its words need/],
      [[step({ do: 'add_words', text: '  ' })], /Say the words/],
      [[step({ do: 'add_words', text: 'Hi', page: 4 })], /2 pages, so there’s no page 4/],
      [[step({ do: 'add_picture' })], /Say which picture/],
      [
        [step({ do: 'add_picture', pictureId: '44444444-4444-4444-8444-444444444444' })],
        /isn’t in Your pictures/,
      ],
      [[step({ do: 'change_page', page: 1 })], /Say what to change about the page/],
      [[step({ do: 'move_page', page: 1, to: 'earlier' })], /already the first/],
      [[step({ do: 'move_page', page: 2 })], /earlier or later/],
      [[step({ do: 'remove_page' })], /Say which page/],
    ];
    for (const [steps, why] of cases) {
      const e = refusal(() => applySteps(two, ctx(), steps));
      expect(e.step, String(why)).toBe(1);
      expect(e.message, String(why)).toMatch(why);
      expect(e.message.startsWith('Step 1: ')).toBe(true);
    }
    // The step that fails is named by its place, and the ones before it aren't kept.
    const e = refusal(() =>
      applySteps(doc, ctx(), [
        step({ do: 'change', thingId: heading, text: 'Changed' }),
        step({ do: 'remove_page', page: 1 }),
      ]),
    );
    expect(e.step).toBe(2);
    expect(e.message).toMatch(/keeps at least one page/);
    expect((thing(doc, heading) as TextLayer).text).toBe('Spring special');
    // No logo in the kit, a full page and a full design each say what to do.
    expect(
      refusal(() =>
        applySteps(doc, ctx({ kit: { ...KIT, logo: null } }), [step({ do: 'add_logo' })]),
      ).message,
    ).toMatch(/brand kit has no logo/);
    let full = blankDoc();
    for (let i = 0; i < DESIGN_LIMITS.pages - 1; i++) full = withPage(full, newPage());
    expect(refusal(() => applySteps(full, ctx(), [step({ do: 'add_page' })])).message).toMatch(
      /up to 12 pages/,
    );
  });

  it('takes one to forty steps, each a kind it knows', () => {
    const one = { workspaceId: WS, designId: WS, steps: [{ do: 'add_logo' }] };
    expect(DesignChangeInput.safeParse(one).success).toBe(true);
    expect(DesignChangeInput.safeParse({ ...one, steps: [] }).success).toBe(false);
    expect(DesignChangeInput.safeParse({ ...one, steps: [{ do: 'explode' }] }).success).toBe(false);
    expect(
      DesignChangeInput.safeParse({
        ...one,
        steps: Array.from({ length: DESIGN_STEPS_MOST + 1 }, () => ({ do: 'add_logo' })),
      }).success,
    ).toBe(false);
    expect(
      pictureIdsIn([
        step({ do: 'add_picture', pictureId: PHOTO_ID }),
        step({ do: 'change', thingId: 'abc12345', pictureId: PHOTO_ID }),
        step({ do: 'add_logo' }),
      ]),
    ).toEqual([PHOTO_ID]);
  });
});

describe('a design read as a list of what’s on it', () => {
  it('lists each page’s things back to front, each with its id, place and size', () => {
    const { doc, heading, line } = post();
    const done = applySteps(doc, ctx(), [
      step({ do: 'add_shape', shape: 'ellipse', color: 'brand', order: 'toBack' }),
      step({ do: 'add_logo' }),
      step({ do: 'add_shape', shape: 'line', color: '#000000' }),
      step({ do: 'add_page', background: '#1a1d23' }),
    ]);
    const [one, two] = outlineOf(done.doc);
    expect(two).toEqual({ page: 2, color: '#1a1d23', things: [] });
    expect(one!.color).toBe('#ffffff');
    expect(one!.things.map((t) => t.is)).toEqual(['circle', 'words', 'words', 'logo', 'line']);
    expect(one!.things[1]).toMatchObject({
      id: heading,
      is: 'words',
      words: 'Spring special',
      font: 'Poppins',
      bold: true,
      align: 'center',
    });
    expect(one!.things[2]).toMatchObject({ id: line, words: 'Call today' });
    expect(one!.things[2]).not.toHaveProperty('bold');
    expect(one!.things[0]).toMatchObject({ color: '#e2572b', followsBrand: true });
    expect(one!.things[3]).toMatchObject({ followsBrand: true });
    expect(one!.things[4]).toMatchObject({ color: '#000000' });
    for (const t of one!.things) {
      expect(Number.isInteger(t.x) && Number.isInteger(t.y)).toBe(true);
      expect(t.width).toBeGreaterThan(0);
      expect(t.height).toBeGreaterThan(0);
    }
  });

  it('is cut to what can be read at once, and says so', () => {
    const { doc } = post();
    expect(outlineToRead(doc)).toEqual({ on: outlineOf(doc) });
    // A page of long boxes of words: the words are cut short first.
    let wordy = blankDoc();
    for (let i = 0; i < 40; i++)
      wordy = withLayer(
        wordy,
        newText(PAGE, 'body', {
          text: `Box ${i}. ${'word '.repeat(60)}`,
          font: 'Poppins',
          count: i,
        }),
      );
    const cut = outlineToRead(wordy);
    expect(cut.note).toMatch(/cut short/);
    expect(cut.on[0]!.things).toHaveLength(40);
    expect(JSON.stringify(cut.on).length).toBeLessThanOrEqual(11_000);
    // A page with as much on it as a page holds: what doesn't fit is left off, and how many is said.
    let crowded = blankDoc();
    for (let i = 0; i < DESIGN_LIMITS.layers; i++)
      crowded = withLayer(
        crowded,
        newText(PAGE, 'body', {
          text: `Box ${i}. ${'word '.repeat(60)}`,
          font: 'Poppins',
          count: i,
        }),
      );
    const most = outlineToRead(crowded);
    const listed = most.on[0]!.things.length;
    expect(listed).toBeLessThan(DESIGN_LIMITS.layers);
    expect(listed).toBeGreaterThan(20);
    expect(most.note).toContain(`${DESIGN_LIMITS.layers - listed} more things aren’t listed`);
    expect(JSON.stringify(most.on).length).toBeLessThanOrEqual(11_500);
  });
});
