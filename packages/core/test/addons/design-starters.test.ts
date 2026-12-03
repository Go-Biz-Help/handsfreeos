/**
 * Following the brand kit, and the ready-made templates (docs/designstudio.md), with no database: what each brand
 * color comes out as, how a drawing catches up with a changed kit, which changes in the editor start and stop
 * following, and that every template draws a whole, valid design for any business, in its own colors, font and words.
 */
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../src/chat/origins';
import {
  brandColor,
  brandFontFor,
  brandFontOf,
  brandHeadingFontOf,
  followsBrand,
  followsBrandColor,
  patchWithMarks,
  withBrand,
  wordsStart,
  type BrandKit,
} from '../../src/addons/design/brand';
import {
  blankDoc,
  DESIGN_FONTS,
  DESIGN_LIMITS,
  DesignDoc,
  fontsIn,
  wordsIn,
  type ImageLayer,
  type ShapeLayer,
  type TextLayer,
} from '../../src/addons/design/doc';
import { pageSizeOf } from '../../src/addons/design/sizes';
import {
  starterDoc,
  starterOf,
  STARTERS,
  startersFor,
  starterSize,
  STARTER_KINDS,
  type StarterFill,
} from '../../src/addons/design/starters';
import { lineGroupOf, lineWordsFor } from '../../src/addons/design/starters/lines';
import {
  DESIGN_BLUE,
  DESIGN_INK,
  newImage,
  newShape,
  newText,
  withBackground,
  withLayer,
  withLayerChanged,
} from '../../src/addons/design/things';
import { INDUSTRIES } from '../../src/industries';

const LETTER = { width: 816, height: 1056 };
const WS = '11111111-1111-4111-8111-111111111111';
const WIDE_LOGO = `${WS}/logo/22222222-2222-4222-8222-222222222222.png`;
const SQUARE_LOGO = `${WS}/logo/33333333-3333-4333-8333-333333333333.png`;
const NO_KIT: BrandKit = { color: null, font: null, logo: null };
const ORANGE: BrandKit = {
  color: '#e2572b',
  font: 'Poppins',
  logo: { path: WIDE_LOGO, width: 640, height: 160 },
};
const first = (doc: DesignDoc) => doc.pages[0]!;

describe('the brand kit’s colors', () => {
  it('are the kit’s own color and shades of it, and HandsFreeOS’s blue until there’s one', () => {
    expect(brandColor('brand', ORANGE)).toBe('#e2572b');
    expect(brandColor('brand', NO_KIT)).toBe(DESIGN_BLUE);
    // Not a color at all: never drawn.
    expect(brandColor('brand', { color: 'tomato' })).toBe(DESIGN_BLUE);
    // The soft shade is nearly white, the deep one dark.
    expect(contrastRatio(brandColor('soft', ORANGE), '#ffffff')).toBeLessThan(1.3);
    expect(contrastRatio(brandColor('deep', ORANGE), '#ffffff')).toBeGreaterThan(7);
  });

  it('are always readable: words on white, and words on the color itself', () => {
    for (const color of ['#e2572b', '#f2c200', '#14325c', '#2f9e44', '#ffffff', '#000000']) {
      const kit = { color };
      expect(contrastRatio(brandColor('text', kit), '#ffffff'), color).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(brandColor('onBrand', kit), brandColor('brand', kit)),
        color,
      ).toBeGreaterThanOrEqual(2.8);
      expect(
        contrastRatio(brandColor('onDeep', kit), brandColor('deep', kit)),
        color,
      ).toBeGreaterThanOrEqual(2.8);
    }
    // White words on a strong color, dark ones on a pale one.
    expect(brandColor('onBrand', { color: '#14325c' })).toBe('#ffffff');
    expect(brandColor('onBrand', { color: '#f2c200' })).toBe(DESIGN_INK);
  });
});

describe('a drawing that follows the brand kit', () => {
  const heading: TextLayer = {
    ...newText(LETTER, 'heading', { text: 'Fall special', font: 'Poppins', brandFont: true }),
    id: 'aaaaaaaaaaaa',
    weight: 600,
    color: '#e2572b',
    colorFrom: 'brand',
  };
  const plain: TextLayer = {
    ...newText(LETTER, 'body', { text: 'Call today', font: 'Lato' }),
    id: 'bbbbbbbbbbbb',
  };
  const band: ShapeLayer = { ...newShape(LETTER, 'rect', '#e2572b', 0, true), id: 'cccccccccccc' };
  const logo: ImageLayer = {
    ...newImage(LETTER, { from: 'logo', ...ORANGE.logo! }),
    id: 'dddddddddddd',
  };
  const doc = [heading, plain, band, logo].reduce(
    (d, l) => withLayer(d, l),
    withBackground(blankDoc(), '#e2572b', true),
  );

  it('is marked where a thing is the kit’s own: a new shape, new words, the logo, the page', () => {
    expect(band.fillFrom).toBe('brand');
    expect(heading.fontFrom).toBe('brand');
    expect(logo.pictureFrom).toBe('brand');
    expect(first(doc).backgroundFrom).toBe('brand');
    expect(followsBrand(doc)).toBe(true);
    // Left alone, nothing follows.
    expect(newShape(LETTER, 'line', '#e2572b').strokeFrom).toBeUndefined();
    expect(newShape(LETTER, 'line', '#e2572b', 0, true).strokeFrom).toBe('brand');
    expect(newText(LETTER, 'body', { text: 'x', font: 'Lato' }).fontFrom).toBeUndefined();
    expect(followsBrand(withLayer(blankDoc(), plain))).toBe(false);
    expect(DesignDoc.safeParse(doc).success).toBe(true);
  });

  it('is the very same drawing while the kit hasn’t changed, so nothing is saved again', () => {
    expect(withBrand(doc, ORANGE, LETTER)).toBe(doc);
    const unmarked = withLayer(blankDoc(), plain);
    expect(withBrand(unmarked, { ...ORANGE, color: '#2f9e44', font: 'Oswald' }, LETTER)).toBe(
      unmarked,
    );
  });

  it('catches up with a new color and font, and leaves what doesn’t follow alone', () => {
    const next = withBrand(doc, { ...ORANGE, color: '#2f9e44', font: 'Oswald' }, LETTER);
    expect(next).not.toBe(doc);
    const [h, p, b] = first(next).layers as [TextLayer, TextLayer, ShapeLayer];
    expect(h).toMatchObject({ color: '#2f9e44', font: 'Oswald', colorFrom: 'brand' });
    // Its weight is one the new font has.
    expect([400, 500, 600, 700]).toContain(h.weight);
    expect(p).toBe(plain);
    expect(b.fill).toBe('#2f9e44');
    expect(first(next).background).toBe('#2f9e44');
    // The drawing handed in is as it was: the catch-up is a new one.
    expect(first(doc).background).toBe('#e2572b');
    // A kit with its color taken away goes back to HandsFreeOS's own, still following.
    const bare = withBrand(doc, NO_KIT, LETTER);
    expect((first(bare).layers[2] as ShapeLayer).fill).toBe(DESIGN_BLUE);
    expect((first(bare).layers[0] as TextLayer).font).toBe(brandFontOf(NO_KIT));
    expect(followsBrand(bare)).toBe(true);
  });

  it('swaps a new logo in at the same size on the page, lined up where the old one was', () => {
    const centered = { ...logo, x: (LETTER.width - logo.width) / 2 };
    const square = { path: SQUARE_LOGO, width: 300, height: 300 };
    const next = withBrand(withLayer(blankDoc(), centered), { ...ORANGE, logo: square }, LETTER);
    const l = first(next).layers[0] as ImageLayer;
    expect(l.picture).toEqual({ from: 'logo', ...square });
    expect(l.width).toBeCloseTo(l.height, 0);
    expect(l.width * l.height).toBeCloseTo(centered.width * centered.height, -3);
    expect(l.x + l.width / 2).toBeCloseTo(LETTER.width / 2, 0);
    expect(l.y + l.height / 2).toBeCloseTo(centered.y + centered.height / 2, 0);
    // No logo in the kit any more: the one on the design stays.
    const kept = withLayer(blankDoc(), centered);
    expect(withBrand(kept, { ...ORANGE, logo: null }, LETTER)).toBe(kept);
  });

  it('starts following when a thing is set to the kit’s own color or font, and stops at any other', () => {
    expect(patchWithMarks({ color: '#e2572b' }, ORANGE)).toEqual({
      color: '#e2572b',
      colorFrom: 'brand',
    });
    expect(patchWithMarks({ fill: '#111111', x: 4 }, ORANGE)).toEqual({
      fill: '#111111',
      fillFrom: undefined,
      x: 4,
    });
    expect(patchWithMarks({ font: 'Poppins', weight: 700 }, ORANGE)).toMatchObject({
      fontFrom: 'brand',
    });
    expect(patchWithMarks({ font: 'Lato' }, ORANGE)).toEqual({ font: 'Lato', fontFrom: undefined });
    // A change to anything else leaves the marks as they are.
    expect(patchWithMarks({ size: 40 }, ORANGE)).toEqual({ size: 40 });
    // Nothing to follow yet.
    expect(patchWithMarks({ color: DESIGN_BLUE, font: brandFontOf(NO_KIT) }, NO_KIT)).toEqual({
      color: DESIGN_BLUE,
      colorFrom: undefined,
      font: brandFontOf(NO_KIT),
      fontFrom: undefined,
    });
    expect(followsBrandColor('#e2572b', ORANGE)).toBe(true);
    expect(followsBrandColor('#e2572c', ORANGE)).toBe(false);
    expect(followsBrandColor(DESIGN_BLUE, NO_KIT)).toBe(false);

    // Through the drawing: the mark is taken off for good, not left as an empty one.
    const off = withLayerChanged(doc, band.id, patchWithMarks({ fill: '#111111' }, ORANGE));
    expect('fillFrom' in first(off).layers[2]!).toBe(false);
    expect(DesignDoc.safeParse(off).success).toBe(true);
    const on = withLayerChanged(off, band.id, patchWithMarks({ fill: '#e2572b' }, ORANGE));
    expect((first(on).layers[2] as ShapeLayer).fillFrom).toBe('brand');
    expect(first(withBackground(doc, '#101010')).backgroundFrom).toBeUndefined();
    expect('backgroundFrom' in first(withBackground(doc, '#101010'))).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ the bigger brand kit

describe('the brand kit’s heading font, more colors and more logos', () => {
  const TWO: BrandKit = { ...ORANGE, headingFont: 'Oswald' };
  const title: TextLayer = {
    ...newText(LETTER, 'heading', { text: 'Fall special', ...wordsStart('heading', TWO) }),
    id: 'eeeeeeeeeeee',
  };
  const para: TextLayer = {
    ...newText(LETTER, 'body', { text: 'Call today', ...wordsStart('body', TWO) }),
    id: 'ffffffffffff',
  };
  const doc = [title, para].reduce((d, l) => withLayer(d, l), blankDoc());

  it('starts a heading and a subheading in the heading font, and the rest in the kit’s font', () => {
    expect(wordsStart('heading', TWO)).toEqual({ font: 'Oswald', brandFont: 'heading' });
    expect(wordsStart('subheading', TWO)).toEqual({ font: 'Oswald', brandFont: 'heading' });
    expect(wordsStart('body', TWO)).toEqual({ font: 'Poppins', brandFont: true });
    expect(title).toMatchObject({ font: 'Oswald', fontFrom: 'heading' });
    expect(para).toMatchObject({ font: 'Poppins', fontFrom: 'brand' });
    // No heading font yet: a heading is in the kit's font, and takes up a heading font the day one is picked.
    expect(brandHeadingFontOf(ORANGE)).toBe('Poppins');
    expect(wordsStart('heading', ORANGE)).toEqual({ font: 'Poppins', brandFont: 'heading' });
    expect(brandFontFor('heading', ORANGE)).toBe(brandFontOf(ORANGE));
    expect(brandFontFor('brand', TWO)).toBe('Poppins');
    // Nothing set at all: nothing to follow.
    expect(wordsStart('heading', NO_KIT)).toEqual({ font: brandFontOf(NO_KIT), brandFont: false });
    expect(wordsStart('body', NO_KIT).brandFont).toBe(false);
    expect(DesignDoc.safeParse(doc).success).toBe(true);
  });

  it('catches headings up with a new heading font, and leaves the other words in the kit’s font', () => {
    expect(withBrand(doc, TWO, LETTER)).toBe(doc);
    const next = withBrand(doc, { ...TWO, headingFont: 'Playfair Display' }, LETTER);
    const [h, p] = first(next).layers as [TextLayer, TextLayer];
    expect(h).toMatchObject({ font: 'Playfair Display', fontFrom: 'heading' });
    expect(p).toBe(para);
    // The heading font taken away: headings go back to the kit's font, still following.
    const [back] = first(withBrand(doc, ORANGE, LETTER)).layers as [TextLayer];
    expect(back).toMatchObject({ font: 'Poppins', fontFrom: 'heading' });
    // A new font for the kit reaches the other words, and headings only while they have no font of their own.
    const [h2, p2] = first(withBrand(doc, { ...TWO, font: 'Lato' }, LETTER)).layers as [
      TextLayer,
      TextLayer,
    ];
    expect(h2.font).toBe('Oswald');
    expect(p2.font).toBe('Lato');
  });

  it('follows the heading font when words are set to it, the kit’s font when set to that', () => {
    expect(patchWithMarks({ font: 'Oswald' }, TWO)).toEqual({
      font: 'Oswald',
      fontFrom: 'heading',
    });
    expect(patchWithMarks({ font: 'Poppins' }, TWO)).toEqual({
      font: 'Poppins',
      fontFrom: 'brand',
    });
    expect(patchWithMarks({ font: 'Lato' }, TWO)).toEqual({ font: 'Lato', fontFrom: undefined });
    // "Use the heading font" says which it follows, and is taken at its word.
    expect(patchWithMarks({ font: 'Poppins', fontFrom: 'heading' }, ORANGE)).toEqual({
      font: 'Poppins',
      fontFrom: 'heading',
    });
  });

  it('draws a template’s bold words in the heading font, and the same design after catching up', () => {
    const fill = FILLS['a plumber with a whole brand kit']!;
    const two = { ...fill, kit: TWO };
    let headings = 0;
    for (const s of STARTERS) {
      const page = pageSizeOf(starterSize(s));
      const made = starterDoc(s, two);
      expect(DesignDoc.safeParse(made).success, s.key).toBe(true);
      for (const l of first(made).layers) {
        if (l.kind !== 'text' || !l.fontFrom) continue;
        expect(l.font, `${s.key}: “${l.text}”`).toBe(brandFontFor(l.fontFrom, TWO));
        if (l.fontFrom === 'heading') {
          headings += 1;
          expect(l.weight, `${s.key}: “${l.text}”`).toBeGreaterThanOrEqual(600);
        }
      }
      expect(withBrand(made, TWO, page), s.key).toBe(made);
      // Where each box of words sits was worked out in the font it was first drawn in, so catching up is checked by
      // its fonts: every heading in the new one, everything else as it was.
      const caught = withBrand(starterDoc(s, fill), TWO, page);
      const fresh = first(made).layers;
      first(caught).layers.forEach((l, i) => {
        if (l.kind !== 'text') return;
        expect(l.font, `${s.key}: “${l.text}”`).toBe((fresh[i] as TextLayer).font);
      });
    }
    // Every template has a headline.
    expect(headings).toBeGreaterThanOrEqual(STARTERS.length);
  });

  it('keeps one of the kit’s other logos as it is: only the main logo is followed', () => {
    const other = { path: SQUARE_LOGO, width: 300, height: 300 };
    const more = newImage(LETTER, { from: 'logo', ...other }, false);
    expect(more.pictureFrom).toBeUndefined();
    expect(more.picture).toEqual({ from: 'logo', ...other });
    const kept = withLayer(blankDoc(), more);
    expect(DesignDoc.safeParse(kept).success).toBe(true);
    expect(followsBrand(kept)).toBe(false);
    expect(withBrand(kept, { ...ORANGE, moreLogos: [other] }, LETTER)).toBe(kept);
    // A color picked from the kit's other colors is a color like any other.
    const many: BrandKit = { ...ORANGE, moreColors: ['#14325c'] };
    expect(patchWithMarks({ fill: '#14325c' }, many)).toEqual({
      fill: '#14325c',
      fillFrom: undefined,
    });
    expect(followsBrandColor('#14325c', many)).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ ready-made templates

const business = {
  name: 'Bayou Plumbing Co.',
  phone: '(504) 555-0142',
  website: 'bayouplumbing.example',
  address: '218 Canal St, New Orleans, LA 70130',
  license: 'LMP 4471',
};
const FILLS: Readonly<Record<string, StarterFill>> = {
  'a plumber with a whole brand kit': { business, kit: ORANGE, industry: 'plumbing' },
  'a new business with nothing set': {
    business: {
      name: 'Sunny Day Cleaning',
      phone: null,
      website: null,
      address: null,
      license: null,
    },
    kit: NO_KIT,
    industry: 'house_cleaning',
  },
  'a pale color, a square logo and a very long name': {
    business: {
      name: 'Golden Retriever Grooming & Boarding of Greater Minneapolis',
      phone: '(612) 555-0188',
      website: 'goldengroomingandboardingmpls.example',
      address: '4410 West Lake Calhoun Parkway, Suite 200, Minneapolis, MN 55410',
      license: null,
    },
    kit: {
      color: '#f2c200',
      font: 'Playfair Display',
      logo: { path: SQUARE_LOGO, width: 300, height: 300 },
    },
    industry: 'pet_grooming',
  },
  'a line of work nobody picked': {
    business: { ...business, name: '' },
    kit: { color: '#14325c', font: 'Oswald', logo: null },
    industry: null,
  },
};

/** Every key ever shipped. A key is kept on the event of each design started from it: never renamed, never reused. */
const KEYS = [
  'flyer-special',
  'flyer-new-service',
  'flyer-hiring',
  'flyer-referral',
  'flyer-prices',
  'flyer-event',
  'flyer-checklist',
  'flyer-announcement',
  'newsletter-monthly',
  'newsletter-columns',
  'newsletter-letter',
  'email-news',
  'email-offer',
  'email-holiday',
  'email-welcome',
  'post-tip',
  'post-special',
  'post-review',
  'post-booking',
  'post-three-things',
  'square-checklist',
  'square-thanks',
  'square-hours',
  'square-review-ask',
  'square-hiring',
  'square-offer',
  'story-announcement',
  'story-special',
  'story-hiring',
  'story-review',
  'wide-cover',
  'wide-special',
  'wide-event',
  'card-clean',
  'card-bold',
  'card-split',
  'postcard-miss-you',
  'postcard-neighbor',
  'postcard-thanks',
  'poster-event',
  'sign-job-site',
  'sign-bold',
];

describe('the ready-made templates', () => {
  it('are about forty, a few of every kind, each with a key of its own in a ready size', () => {
    expect(STARTERS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(STARTERS.map((s) => s.key)).size).toBe(STARTERS.length);
    expect(new Set(STARTERS.map((s) => s.name)).size).toBe(STARTERS.length);
    for (const s of STARTERS) {
      expect(s.key, s.key).toMatch(/^[a-z]+(-[a-z]+)+$/);
      expect(s.name.length, s.key).toBeLessThanOrEqual(40);
      expect(starterSize(s), s.key).toBeTruthy();
      expect(starterOf(s.key)).toBe(s);
    }
    for (const kind of STARTER_KINDS)
      expect(STARTERS.filter((s) => s.kind === kind).length, kind).toBeGreaterThanOrEqual(3);
    expect(starterOf('nothing-like-this')).toBeNull();
    for (const key of KEYS) expect(starterOf(key), key).not.toBeNull();
  });

  for (const [who, fill] of Object.entries(FILLS))
    it(`each draws a whole design for ${who}`, () => {
      let withLogo = 0;
      for (const s of STARTERS) {
        const page = pageSizeOf(starterSize(s));
        const doc = starterDoc(s, fill);
        const parsed = DesignDoc.safeParse(doc);
        expect(parsed.success, `${s.key}: ${JSON.stringify(parsed.error?.issues[0])}`).toBe(true);
        // What the server keeps is what was drawn: nothing the drawing's rules would add or take away.
        expect(parsed.data, s.key).toEqual(doc);
        const layers = first(doc).layers;
        expect(layers.length, s.key).toBeGreaterThanOrEqual(4);
        expect(layers.length, s.key).toBeLessThanOrEqual(DESIGN_LIMITS.layers / 2);
        expect(new Set(layers.map((l) => l.id)).size, s.key).toBe(layers.length);
        expect(JSON.stringify(doc).length, s.key).toBeLessThan(DESIGN_LIMITS.docBytes / 4);

        // In the business's font, but for a box of words that names a font of its own (a holiday's script).
        for (const l of layers) {
          if (l.kind !== 'text') continue;
          if (l.fontFrom) expect(l.font, `${s.key}: “${l.text}”`).toBe(brandFontOf(fill.kit));
          else expect(DESIGN_FONTS, `${s.key}: “${l.text}”`).toContain(l.font);
        }
        expect(
          layers.filter((l) => l.kind === 'text' && !l.fontFrom).length,
          s.key,
        ).toBeLessThanOrEqual(2);
        expect(followsBrand(doc), s.key).toBe(true);
        // Drawn as the kit is now: reading it back changes nothing.
        expect(withBrand(doc, fill.kit, page), s.key).toBe(doc);

        const words = wordsIn(doc);
        expect(words.length, s.key).toBeGreaterThanOrEqual(2);
        for (const w of words) {
          expect(w.trim(), s.key).not.toBe('');
          expect(w, s.key).not.toMatch(/undefined|null|NaN|\[object/);
        }
        // It says whose it is: by the logo, or by name where there's no logo (and on a masthead in small capitals).
        const hasLogo = layers.some((l) => l.kind === 'image' && l.picture.from === 'logo');
        const name = (fill.business.name.trim() || 'Your business name').toLowerCase();
        const named = words.some((w) => w.toLowerCase().includes(name));
        expect(hasLogo || named, s.key).toBe(true);
        if (!fill.kit.logo) expect(hasLogo, s.key).toBe(false);
        else if (hasLogo) withLogo += 1;

        // Words start on the page and stay between its sides.
        for (const l of layers) {
          if (l.kind !== 'text') continue;
          expect(l.x, `${s.key}: “${l.text}”`).toBeGreaterThanOrEqual(-1);
          expect(l.x + l.width, `${s.key}: “${l.text}”`).toBeLessThanOrEqual(page.width + 1);
          expect(l.y, `${s.key}: “${l.text}”`).toBeGreaterThanOrEqual(0);
          expect(l.y + l.size, `${s.key}: “${l.text}”`).toBeLessThanOrEqual(page.height);
        }
      }
      // Nearly every one wears the logo once the business has one.
      if (fill.kit.logo) expect(withLogo).toBeGreaterThanOrEqual(STARTERS.length - 4);
    });

  it('follow the brand kit everywhere a color is the brand’s: a new color changes all of it', () => {
    const fill = FILLS['a plumber with a whole brand kit']!;
    for (const color of ['#2f9e44', '#f2c200', '#14325c']) {
      const kit = { ...fill.kit, color };
      for (const s of STARTERS) {
        const page = pageSizeOf(starterSize(s));
        // The design started yesterday, caught up today, is the design started today.
        expect(withBrand(starterDoc(s, fill), kit, page), `${s.key} in ${color}`).toEqual(
          starterDoc(s, { ...fill, kit }),
        );
      }
    }
    // And a new font reaches every box of words.
    for (const s of STARTERS) {
      const next = withBrand(
        starterDoc(s, fill),
        { ...fill.kit, font: 'Oswald' },
        pageSizeOf(starterSize(s)),
      );
      for (const l of first(next).layers)
        if (l.kind === 'text' && l.fontFrom) expect(l.font, s.key).toBe('Oswald');
      expect(fontsIn(next).map((f) => f.font)).toContain('Oswald');
    }
  });

  it('say something for every line of work, in its own words where it has them', () => {
    const said = (id: string | null) => JSON.stringify(lineWordsFor(id));
    for (const i of INDUSTRIES) {
      const w = lineWordsFor(i.id);
      const all: string[] = [];
      JSON.stringify(w, (_k, v) => {
        if (typeof v === 'string') all.push(v);
        return v;
      });
      // Only the small heading may be empty (a line of work with no short name).
      expect(all.filter((v) => v.trim() === '').length, i.id).toBeLessThanOrEqual(1);
      expect(w.prices, i.id).toHaveLength(5);
      expect(w.special.points, i.id).toHaveLength(3);
      expect(w.tip.steps, i.id).toHaveLength(3);
      // Typed apostrophes are the curly kind.
      expect(said(i.id), i.id).not.toMatch(/[a-z]'[a-z]/);
    }
    expect(lineWordsFor('plumbing').special).not.toEqual(lineWordsFor('hair_salon').special);
    expect(said('not_a_line_of_work')).toBe(said(null));
    // A plumber's flyer and a salon's say different things, on the same drawing.
    const flyer = starterOf('flyer-special')!;
    const words = (industry: string) =>
      wordsIn(starterDoc(flyer, { ...FILLS['a plumber with a whole brand kit']!, industry }));
    expect(words('plumbing')).not.toEqual(words('hair_salon'));
    expect(words('plumbing')).toHaveLength(words('hair_salon').length);
  });

  it('come the business’s own first, then everyone’s, then the rest, in one order within each', () => {
    const forPlumber = startersFor('plumbing');
    expect(forPlumber).toHaveLength(STARTERS.length);
    const group = lineGroupOf('plumbing')!;
    const mine = forPlumber.filter((s) => s.forYou);
    expect(mine.length).toBeGreaterThanOrEqual(1);
    for (const s of mine) expect(s.lines, s.key).toContain(group);
    expect(forPlumber.slice(0, mine.length)).toEqual(mine);
    expect(forPlumber.find((s) => s.key === 'sign-job-site')?.forYou).toBe(true);

    // Someone else's line of work: none marked, and the trades' yard sign after the ones for everyone.
    const forSalon = startersFor('hair_salon');
    expect(forSalon.some((s) => s.forYou && s.key === 'sign-job-site')).toBe(false);
    expect(forSalon.at(-1)?.lines).toBeDefined();
    expect(startersFor(null).some((s) => s.forYou)).toBe(false);
    expect(
      startersFor(null)
        .filter((s) => !s.lines)
        .map((s) => s.key),
    ).toEqual(STARTERS.filter((s) => !s.lines).map((s) => s.key));

    // One kind at a time.
    for (const kind of STARTER_KINDS) {
      const of = startersFor('plumbing', kind);
      expect(of.length, kind).toBe(STARTERS.filter((s) => s.kind === kind).length);
      expect(
        of.every((s) => s.kind === kind),
        kind,
      ).toBe(true);
    }
  });
});
