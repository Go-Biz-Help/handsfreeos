/**
 * More to add in Design Studio (docs/designstudio.md, "More to add"), with no database: icons, QR codes, cropping a
 * picture, a picture cut to a circle, grouping, word effects and free photos, and the Assistant's steps for each.
 * What's checked is what a person would notice: a crop never moves or zooms the picture, a group goes together, an
 * effect follows the brand kit, and a free photo is only ever one of the library's own.
 */
import { describe, expect, it } from 'vitest';
import {
  followsBrand,
  patchWithMarks,
  withBrand,
  type BrandKit,
} from '../../src/addons/design/brand';
import {
  blankDoc,
  DesignDoc,
  layerName,
  QR_LINK_MOST,
  stockPhotosIn,
  TEXT_EFFECTS,
  type DesignLayer,
  type DesignPicture,
  type IconLayer,
  type ImageLayer,
  type QrLayer,
  type TextLayer,
} from '../../src/addons/design/doc';
import {
  DESIGN_ICON_GROUPS,
  DESIGN_ICONS,
  designIcon,
  designIconName,
  findDesignIcons,
  ICON_GRID,
  iconStrokes,
  isDesignIcon,
} from '../../src/addons/design/icons';
import {
  classOf,
  dressNode,
  makeNode,
  type DrawnNode,
  type NodeKit,
} from '../../src/addons/design/nodes';
import {
  DesignPhotosSearchInput,
  PHOTO_REFUSALS,
  STOCK_LIBRARY,
  STOCK_PHOTO_URL,
  stockPhotoByHref,
  stockPhotoCredit,
  stockPhotoFrom,
  stockPhotoMark,
  stockPhotoSrc,
  stockPhotoUsedAt,
  stockShapeAsked,
} from '../../src/addons/design/photos';
import type { DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  canGroup,
  canUngroup,
  copiesOfLayers,
  copyOfLayer,
  copyOfPage,
  CROP_SHAPES,
  cropInShape,
  cropOf,
  cropped,
  cropShapeRatio,
  newEffect,
  newIcon,
  newImage,
  newQr,
  newShape,
  newText,
  qrLinkOf,
  withGroup,
  withItsGroup,
  withLayer,
  withLayers,
  withLayersChanged,
  withoutGroup,
  withoutLayer,
  withoutLayers,
  withTheirGroups,
} from '../../src/addons/design/things';
import { DESIGN_WORDS } from '../../src/addons/design/words';

const WS = '11111111-1111-4111-8111-111111111111';
const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const KIT: BrandKit = { color: '#e2572b', font: 'Poppins', logo: null };
const OWN: DesignPicture = {
  from: 'pictures',
  path: `${WS}/22222222-2222-4222-8222-222222222222.webp`,
  width: 1600,
  height: 1200,
};
const OWN_ID = '22222222-2222-4222-8222-222222222222';
const STOCK = {
  id: 'abc_DEF-123',
  url: 'https://images.unsplash.com/photo-1500000000000-abcdef012345?ixid=M3wxMjA3fDB8MXxzZWFyY2h8MXx8&ixlib=rb-4.1.0',
  width: 4000,
  height: 3000,
  by: 'Ana Lima',
  byLink: 'https://unsplash.com/@analima',
};

const thing = (doc: DesignDoc, id: string): DesignLayer =>
  doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.02);

// ------------------------------------------------------------------------------------------------ icons

describe('icons', () => {
  it('are a set of a couple of hundred, each with a name, a group and a drawing inside the grid', () => {
    expect(DESIGN_ICONS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(DESIGN_ICONS.map((i) => i.key)).size).toBe(DESIGN_ICONS.length);
    for (const g of DESIGN_ICON_GROUPS)
      expect(
        DESIGN_ICONS.some((i) => i.group === g),
        g,
      ).toBe(true);
    for (const icon of DESIGN_ICONS) {
      expect(icon.name.trim(), icon.key).not.toBe('');
      const strokes = iconStrokes(icon.key);
      expect(strokes.length, icon.key).toBeGreaterThan(1);
      expect(strokes[0]![0], icon.key).toBe('M');
      for (const s of strokes)
        for (const n of s.slice(1) as number[]) {
          expect(Number.isFinite(n), icon.key).toBe(true);
          // A curve's handles may reach a little past the grid; nothing is drawn far outside it.
          expect(n, icon.key).toBeGreaterThan(-ICON_GRID);
          expect(n, icon.key).toBeLessThan(2 * ICON_GRID);
        }
    }
  });

  it('are found by name first, then by the other words for them', () => {
    expect(isDesignIcon('phone')).toBe(true);
    expect(isDesignIcon('not-an-icon')).toBe(false);
    expect(isDesignIcon(7)).toBe(false);
    expect(designIcon('phone')?.name).toBe(designIconName('phone'));
    expect(designIconName('not-an-icon')).toBe('Icon');
    expect(iconStrokes('not-an-icon')).toEqual([]);
    const found = findDesignIcons('phone');
    expect(found[0]!.name.toLowerCase().startsWith('phone')).toBe(true);
    expect(findDesignIcons('zzzz')).toEqual([]);
    // Nothing typed: the whole group.
    const trades = findDesignIcons('', 'trades');
    expect(trades.length).toBeGreaterThan(5);
    expect(trades.every((i) => i.group === 'trades')).toBe(true);
    expect(findDesignIcons('  ').length).toBe(DESIGN_ICONS.length);
  });

  it('start square in the middle of the page, in the color given, following the brand kit when told', () => {
    const icon = newIcon(PAGE, 'phone', '#e2572b', 0, true);
    expect(icon).toMatchObject({
      kind: 'icon',
      icon: 'phone',
      color: '#e2572b',
      colorFrom: 'brand',
    });
    expect(icon.width).toBe(icon.height);
    expect(Math.abs(icon.x + icon.width / 2 - PAGE.width / 2)).toBeLessThan(1);
    expect(newIcon(PAGE, 'phone', '#1a1d23').colorFrom).toBeUndefined();
    expect(layerName(icon)).toBe(`${designIconName('phone')} icon`);
    const doc = withLayer(blankDoc(), icon);
    expect(DesignDoc.safeParse(doc).success).toBe(true);
    expect(
      DesignDoc.safeParse(withLayer(blankDoc(), { ...icon, icon: 'not-an-icon' })).success,
    ).toBe(false);
    // Its color follows the kit when the kit's color changes.
    expect(followsBrand(doc)).toBe(true);
    const after = withBrand(doc, { ...KIT, color: '#1c7ed6' }, PAGE);
    expect((thing(after, icon.id) as IconLayer).color).toBe('#1c7ed6');
  });
});

// ------------------------------------------------------------------------------------------------ QR codes

describe('a QR code', () => {
  it('keeps a link a phone can open: a bare address gets https, and other kinds of link stay', () => {
    expect(qrLinkOf('  bayouplumbing.example/book ')).toBe('https://bayouplumbing.example/book');
    expect(qrLinkOf('https://bayouplumbing.example')).toBe('https://bayouplumbing.example');
    expect(qrLinkOf('tel:+15045550142')).toBe('tel:+15045550142');
    expect(qrLinkOf('mailto:hi@bayouplumbing.example')).toBe('mailto:hi@bayouplumbing.example');
    expect(qrLinkOf('   ')).toBe('');
  });

  it('starts square near the bottom right, dark on white, and refuses no link or one too long', () => {
    const qr = newQr(PAGE, ' https://bayouplumbing.example ');
    expect(qr).toMatchObject({
      kind: 'qr',
      link: 'https://bayouplumbing.example',
      background: '#ffffff',
    });
    expect(qr.width).toBe(qr.height);
    expect(qr.x + qr.width).toBeLessThan(PAGE.width);
    expect(qr.y).toBeGreaterThan(PAGE.height / 2);
    expect(layerName(qr)).toContain('QR');
    const ok = withLayer(blankDoc(), qr);
    expect(DesignDoc.safeParse(ok).success).toBe(true);
    expect(DesignDoc.safeParse(withLayer(blankDoc(), { ...qr, link: '  ' })).success).toBe(false);
    expect(
      DesignDoc.safeParse(
        withLayer(blankDoc(), { ...qr, link: `https://x.example/${'a'.repeat(QR_LINK_MOST)}` }),
      ).success,
    ).toBe(false);
    // The page can show through, for a pale page.
    expect(DesignDoc.safeParse(withLayer(blankDoc(), { ...qr, background: null })).success).toBe(
      true,
    );
  });
});

// ------------------------------------------------------------------------------------------------ cropping

describe('cropping a picture', () => {
  const whole = (): ImageLayer => ({
    ...newImage(PAGE, OWN),
    x: 100,
    y: 200,
    width: 800,
    height: 600,
  });

  it('shows another part without moving or zooming the picture', () => {
    const l = whole();
    expect(cropOf(l)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    // The middle half across, the bottom half down.
    const to = cropped(l, { x: 0.25, y: 0.5, width: 0.5, height: 0.5 });
    expect(to).toEqual({
      x: 300,
      y: 500,
      width: 400,
      height: 300,
      crop: { x: 0.25, y: 0.5, width: 0.5, height: 0.5 },
    });
    // Cropped again from there, the whole picture is still 800 by 600 on the page.
    const again = cropped({ ...l, ...to }, { x: 0, y: 0, width: 0.5, height: 1 });
    expect(again).toMatchObject({ x: 100, y: 200, width: 400, height: 600 });
    // And all of it again puts the box back where it started.
    const back = cropped({ ...l, ...again }, null);
    expect(back).toEqual({ x: 100, y: 200, width: 800, height: 600, crop: undefined });
  });

  it('keeps a turned picture’s part exactly where it was drawn', () => {
    const l: ImageLayer = { ...whole(), rotation: 90 };
    const to = cropped(l, { x: 0.5, y: 0, width: 0.5, height: 1 });
    // Turned a quarter, "400 to the right in the picture" is 400 down the page.
    close(to.x, 100);
    close(to.y, 600);
    expect(to).toMatchObject({ width: 400, height: 600 });
  });

  it('stays inside the picture, and counts almost all of it as all of it', () => {
    const l = whole();
    const past = cropped(l, { x: 0.8, y: -1, width: 0.9, height: 3 });
    expect(past.crop!.x + past.crop!.width).toBeLessThanOrEqual(1);
    expect(past.crop!.y).toBe(0);
    expect(past.crop!.height).toBe(1);
    expect(cropped(l, { x: 0.0001, y: 0, width: 0.9999, height: 1 }).crop).toBeUndefined();
    expect(DesignDoc.safeParse(withLayer(blankDoc(), { ...l, ...past })).success).toBe(true);
    expect(
      DesignDoc.safeParse(
        withLayer(blankDoc(), { ...l, crop: { x: 0.6, y: 0, width: 0.6, height: 1 } }),
      ).success,
    ).toBe(false);
  });

  it('offers shapes to hold a crop to: the biggest part in that shape, around what shows now', () => {
    expect(CROP_SHAPES).toContain('square');
    expect(cropShapeRatio('free', OWN)).toBeNull();
    close(cropShapeRatio('own', OWN)!, 4 / 3);
    expect(cropShapeRatio('square', OWN)).toBe(1);
    // A square from a 4:3 picture: full height, three quarters of the width, in the middle.
    const square = cropInShape(OWN, 1);
    close(square.width, 0.75);
    close(square.height, 1);
    close(square.x, 0.125);
    // A story from the same picture is narrow, and stays around the part that showed.
    const story = cropInShape(OWN, 9 / 16, { x: 0.6, y: 0, width: 0.4, height: 1 });
    close((story.width * OWN.width) / (story.height * OWN.height), 9 / 16);
    expect(story.x + story.width).toBeLessThanOrEqual(1.0001);
    expect(story.x).toBeGreaterThan(0.4);
    // Wide from a tall picture: full width.
    const tall = { width: 1000, height: 2000 };
    const wide = cropInShape(tall, 16 / 9);
    close(wide.width, 1);
    close((wide.width * tall.width) / (wide.height * tall.height), 16 / 9);
  });
});

// ------------------------------------------------------------------------------------------------ groups

describe('grouping', () => {
  function three() {
    const a = newText(PAGE, 'heading', { text: 'Spring special', font: 'Poppins' });
    const b = newShape(PAGE, 'rect', '#e2572b', 1);
    const c = newIcon(PAGE, 'phone', '#1a1d23', 2);
    return { doc: withLayers(blankDoc(), [a, b, c]), a: a.id, b: b.id, c: c.id };
  }

  it('makes things one group, picked together, and takes it apart again', () => {
    const { doc, a, b, c } = three();
    expect(canGroup(doc, [a])).toBe(false);
    expect(canGroup(doc, [a, 'nothingwiththisid'])).toBe(false);
    expect(canGroup(doc, [a, b])).toBe(true);
    expect(canUngroup(doc, [a, b])).toBe(false);
    const grouped = withGroup(doc, [a, b]);
    expect(thing(grouped, a).group).toBe(thing(grouped, b).group);
    expect(thing(grouped, a).group).toBeTruthy();
    expect(thing(grouped, c).group).toBeUndefined();
    expect(DesignDoc.safeParse(grouped).success).toBe(true);
    // One of them brings the other; the third comes alone.
    expect(withItsGroup(grouped, b)).toEqual([a, b]);
    expect(withItsGroup(grouped, c)).toEqual([c]);
    expect(withItsGroup(grouped, 'nothingwiththisid')).toEqual([]);
    expect(withTheirGroups(grouped, [c, b])).toEqual([a, b, c]);
    // Already one group: nothing more to group, unless something joins.
    expect(canGroup(grouped, [a, b])).toBe(false);
    expect(withGroup(grouped, [a, b])).toBe(grouped);
    expect(canGroup(grouped, [a, b, c])).toBe(true);
    const all = withGroup(grouped, [a, b, c]);
    expect(new Set([a, b, c].map((id) => thing(all, id).group)).size).toBe(1);
    // Apart again: naming one of them is enough.
    expect(canUngroup(grouped, [b])).toBe(true);
    const apart = withoutGroup(grouped, [b]);
    expect(thing(apart, a).group).toBeUndefined();
    expect(thing(apart, b).group).toBeUndefined();
    expect(withoutGroup(doc, [a, b])).toBe(doc);
    // The drawing handed in is never changed.
    expect(thing(doc, a).group).toBeUndefined();
  });

  it('keeps what’s left of a group together when things are removed, unless one thing is left', () => {
    const { doc, a, b, c } = three();
    const all = withGroup(doc, [a, b, c]);
    const two = withoutLayer(all, c);
    expect(thing(two, a).group).toBe(thing(all, a).group);
    expect(thing(two, b).group).toBe(thing(all, a).group);
    // One thing is no group: it stands alone again, however the others went.
    const one = withoutLayer(two, b);
    expect(thing(one, a).group).toBeUndefined();
    expect(canUngroup(one, [a])).toBe(false);
    expect(thing(withoutLayers(all, [b, c]), a).group).toBeUndefined();
    expect(DesignDoc.safeParse(one).success).toBe(true);
  });

  it('refuses a group across two pages', () => {
    const { doc, a } = three();
    const other = newShape(PAGE, 'ellipse', '#1c7ed6');
    const two: DesignDoc = {
      ...doc,
      pages: [...doc.pages, { id: 'pagetwo12345', background: '#ffffff', layers: [other] }],
    };
    expect(canGroup(two, [a, other.id])).toBe(false);
  });

  it('copies a group as a group of its own, and one thing copied leaves its group', () => {
    const { doc, a, b, c } = three();
    const grouped = withGroup(doc, [a, b]);
    const layers = grouped.pages[0]!.layers;
    const copies = copiesOfLayers(layers, PAGE);
    expect(copies).toHaveLength(3);
    expect(new Set([...copies.map((l) => l.id), a, b, c]).size).toBe(6);
    expect(copies[0]!.group).toBe(copies[1]!.group);
    expect(copies[0]!.group).not.toBe(thing(grouped, a).group);
    expect(copies[2]!.group).toBeUndefined();
    expect(copies[0]!.x).toBeGreaterThan(layers[0]!.x);
    expect(copyOfLayer(layers[0]!, PAGE).group).toBeUndefined();
    // A copied page's groups are its own too.
    const page = copyOfPage(grouped.pages[0]!);
    expect(page.layers[0]!.group).toBe(page.layers[1]!.group);
    expect(page.layers[0]!.group).not.toBe(thing(grouped, a).group);
  });

  it('changes and removes several things in one go', () => {
    const { doc, a, b, c } = three();
    const moved = withLayersChanged(doc, { [a]: { x: 5 }, [c]: { x: 9, y: 9 } });
    expect(thing(moved, a).x).toBe(5);
    expect(thing(moved, c)).toMatchObject({ x: 9, y: 9 });
    expect(thing(moved, b)).toEqual(thing(doc, b));
    const fewer = withoutLayers(doc, [a, c]);
    expect(fewer.pages[0]!.layers.map((l) => l.id)).toEqual([b]);
  });
});

// ------------------------------------------------------------------------------------------------ word effects

describe('word effects', () => {
  const words = (color = '#1a1d23'): TextLayer =>
    newText(PAGE, 'heading', { text: 'Spring special', font: 'Poppins', color });

  it('start with a look that shows on the words they’re put on', () => {
    for (const kind of TEXT_EFFECTS) {
      const fx = newEffect(kind, '#1a1d23');
      expect(fx.kind).toBe(kind);
      expect(fx.amount).toBeGreaterThan(0);
      const doc = withLayer(blankDoc(), { ...words(), effect: fx });
      expect(DesignDoc.safeParse(doc).success, kind).toBe(true);
    }
    // An outline around dark words is pale, and around pale words dark.
    expect(newEffect('outline', '#1a1d23').color).toBe('#ffffff');
    expect(newEffect('outline', '#ffffff').color).toBe('#1a1d23');
    expect(
      DesignDoc.safeParse(
        withLayer(blankDoc(), {
          ...words(),
          effect: { kind: 'sparkle', color: '#ffffff', amount: 1 },
        } as never),
      ).success,
    ).toBe(false);
  });

  it('follow the brand kit when set to its color, and stop when set to another', () => {
    const brand = patchWithMarks({ effect: { kind: 'glow', color: '#e2572b', amount: 0.5 } }, KIT);
    expect(brand.effect).toMatchObject({ colorFrom: 'brand' });
    const other = patchWithMarks(
      { effect: { kind: 'glow', color: '#1c7ed6', amount: 0.5, colorFrom: 'brand' } },
      KIT,
    );
    expect((other.effect as { colorFrom?: string }).colorFrom).toBeUndefined();
    // Taking the effect off is passed on as it is.
    expect('effect' in patchWithMarks({ effect: undefined }, KIT)).toBe(true);
    const l = { ...words(), effect: brand.effect as TextLayer['effect'] };
    const doc = withLayer(blankDoc(), l);
    expect(followsBrand(doc)).toBe(true);
    const after = withBrand(doc, { ...KIT, color: '#2f9e44' }, PAGE);
    expect((thing(after, l.id) as TextLayer).effect).toMatchObject({
      kind: 'glow',
      color: '#2f9e44',
      colorFrom: 'brand',
    });
  });
});

// ------------------------------------------------------------------------------------------------ drawing them

/** A stand-in for the drawing engine's shape: it only remembers what it was told. */
class FakeNode implements DrawnNode {
  readonly attrs: Record<string, unknown>;
  constructor(
    private readonly kind: string,
    config: Record<string, unknown>,
  ) {
    this.attrs = { ...config };
  }
  setAttrs(attrs: Record<string, unknown>) {
    Object.assign(this.attrs, attrs);
  }
  getAttr(name: string) {
    return this.attrs[name];
  }
  getClassName() {
    return this.kind;
  }
  private n(name: string) {
    return Number(this.attrs[name] ?? 0);
  }
  x = () => this.n('x');
  y = () => this.n('y');
  width = () => this.n('width');
  height = () => this.n('height');
  scaleX = () => 1;
  scaleY = () => 1;
  rotation = () => this.n('rotation');
}
const kindOf = (kind: string) =>
  class extends FakeNode {
    constructor(config: Record<string, unknown>) {
      super(kind, config);
    }
  };
const FAKE: NodeKit = {
  Text: kindOf('Text'),
  Image: kindOf('Image'),
  Rect: kindOf('Rect'),
  Ellipse: kindOf('Ellipse'),
  Line: kindOf('Line'),
};

describe('how the new things are drawn', () => {
  const pictures = {
    srcOf: (p: DesignPicture) =>
      p.from === 'stock' ? p.url : p.from === 'clip' ? `clip:${p.poster}` : p.path,
    have: () => ({ naturalWidth: 1600, naturalHeight: 1200 }),
    load: () => Promise.resolve({}),
    qr: (link: string) => (link.includes('bad') ? null : { size: 2, data: [1, 0, 0, 1] }),
  };
  const drawn = (l: DesignLayer) => {
    const node = makeNode(FAKE, l) as FakeNode;
    dressNode(node, l, pictures, () => undefined);
    return node;
  };

  it('draws an icon and a QR code with the engine’s plain box, by hand, picked anywhere inside', () => {
    const icon = newIcon(PAGE, 'phone', '#e2572b');
    expect(classOf(icon)).toBe('Rect');
    const i = drawn(icon);
    expect(i.attrs).toMatchObject({ icon: 'phone', ink: '#e2572b', width: icon.width });
    expect(typeof i.attrs.sceneFunc).toBe('function');
    expect(typeof i.attrs.hitFunc).toBe('function');
    const qr = newQr(PAGE, 'https://bayouplumbing.example');
    expect(classOf(qr)).toBe('Rect');
    const q = drawn(qr);
    expect(q.attrs).toMatchObject({ ink: qr.color, paper: '#ffffff', squares: { size: 2 } });
    // A link no code can hold is drawn as an empty box, never a wrong code.
    expect(drawn({ ...qr, link: 'bad' }).attrs.squares).toBeNull();
  });

  it('shows only the cropped part of a picture, in the picture’s own pixels, and cuts a circle when asked', () => {
    const l: ImageLayer = {
      ...newImage(PAGE, OWN),
      crop: { x: 0.25, y: 0.5, width: 0.5, height: 0.5 },
    };
    const node = drawn(l);
    expect(node.attrs).toMatchObject({ cropX: 400, cropY: 600, cropWidth: 800, cropHeight: 600 });
    expect(node.attrs.sceneFunc).toBeUndefined();
    // Whole again: nothing of the crop is left on it.
    dressNode(node, { ...l, crop: undefined }, pictures, () => undefined);
    expect(node.attrs.cropWidth).toBeUndefined();
    const oval = drawn({ ...l, frame: 'oval', radius: 40 });
    expect(typeof oval.attrs.sceneFunc).toBe('function');
    expect(oval.attrs.cornerRadius).toBe(0);
  });

  it('puts each effect on words, and leaves nothing of it once it’s taken off', () => {
    const l = newText(PAGE, 'heading', {
      text: 'Spring special',
      font: 'Poppins',
      color: '#1a1d23',
    });
    const node = drawn({ ...l, effect: newEffect('shadow', l.color) });
    expect(node.attrs).toMatchObject({ shadowEnabled: true, fill: '#1a1d23' });
    expect(Number(node.attrs.shadowBlur)).toBeGreaterThan(0);
    dressNode(node, { ...l, effect: newEffect('outline', l.color) }, pictures, () => undefined);
    expect(node.attrs).toMatchObject({
      shadowEnabled: false,
      stroke: '#ffffff',
      fillAfterStrokeEnabled: true,
    });
    dressNode(node, { ...l, effect: newEffect('hollow', l.color) }, pictures, () => undefined);
    // Hollow letters are the outline alone, in the words' own color, and still picked by clicking them.
    expect(node.attrs).toMatchObject({ stroke: '#1a1d23', fill: 'rgba(0,0,0,0)' });
    dressNode(node, { ...l, effect: newEffect('highlight', l.color) }, pictures, () => undefined);
    expect(typeof node.attrs.sceneFunc).toBe('function');
    expect(node.attrs.band).toBe('#f2c200');
    dressNode(node, l, pictures, () => undefined);
    expect(node.attrs).toMatchObject({
      fill: '#1a1d23',
      strokeWidth: 0,
      shadowEnabled: false,
      sceneFunc: undefined,
      band: undefined,
    });
  });
});

// ------------------------------------------------------------------------------------------------ free photos

describe('free photos', () => {
  it('are only ever the library’s own free photos, at its own address', () => {
    expect(STOCK_PHOTO_URL.test(STOCK.url)).toBe(true);
    for (const bad of [
      'https://plus.unsplash.com/premium_photo-1500000000000-abcdef012345',
      'http://images.unsplash.com/photo-1500000000000-abcdef012345',
      'https://images.unsplash.com.evil.example/photo-1',
      'https://evil.example/https://images.unsplash.com/photo-1',
      'https://images.unsplash.com/photo-1?x=<script>',
      `https://images.unsplash.com/${'a'.repeat(300)}`,
    ])
      expect(STOCK_PHOTO_URL.test(bad), bad).toBe(false);
    const picture: DesignPicture = { from: 'stock', ...STOCK };
    const l = newImage(PAGE, picture);
    const doc = withLayer(blankDoc(), l);
    expect(DesignDoc.safeParse(doc).success).toBe(true);
    for (const wrong of [
      { url: 'https://plus.unsplash.com/premium_photo-1' },
      { byLink: 'https://evil.example/@analima' },
      { id: 'no spaces allowed' },
      { by: '   ' },
    ])
      expect(
        DesignDoc.safeParse(withLayer(blankDoc(), { ...l, picture: { ...picture, ...wrong } }))
          .success,
        JSON.stringify(wrong),
      ).toBe(false);
    // It isn't the brand kit's, so it follows nothing; and a design knows which it holds, once each.
    expect(l.pictureFrom).toBeUndefined();
    expect(layerName(l)).toBeTruthy();
    const twice = withLayer(doc, { ...l, id: 'anotherone123' });
    expect(stockPhotosIn(twice)).toEqual([picture]);
    expect(stockPhotosIn(withLayer(blankDoc(), newImage(PAGE, OWN)))).toEqual([]);
  });

  it('are shown no wider than asked, keeping what the address came with', () => {
    const src = stockPhotoSrc(`${STOCK.url}&w=9000&q=10&fit=crop`, 400);
    expect(src.startsWith('https://images.unsplash.com/photo-1500000000000-abcdef012345?')).toBe(
      true,
    );
    expect(src).toContain('ixid=M3wxMjA3fDB8MXxzZWFyY2h8MXx8');
    expect(src).toContain('ixlib=rb-4.1.0');
    expect(src).toContain('w=400');
    expect(src).not.toContain('w=9000');
    expect(src).not.toContain('q=10');
    expect(stockPhotoSrc(STOCK.url, 1)).toContain('w=64');
    expect(stockPhotoSrc(STOCK.url, 99_999)).toContain('w=4000');
    // An address with nothing after it still works.
    expect(stockPhotoSrc('https://images.unsplash.com/photo-1', 300)).toBe(
      'https://images.unsplash.com/photo-1?w=300&fit=max&q=80&fm=jpg',
    );
  });

  it('say who took them, with links that say where the visitor came from, and tell the library one was chosen', () => {
    expect(stockPhotoCredit('Ana Lima')).toBe(`Photo by Ana Lima on ${STOCK_LIBRARY}`);
    expect(stockPhotoByHref(STOCK.byLink)).toBe(
      'https://unsplash.com/@analima?utm_source=handsfreeos&utm_medium=referral',
    );
    expect(stockPhotoMark(STOCK.url)).toBe('M3wxMjA3fDB8MXxzZWFyY2h8MXx8');
    expect(stockPhotoMark('https://images.unsplash.com/photo-1')).toBe('');
    expect(stockPhotoUsedAt(STOCK.id, STOCK.url)).toBe(
      'https://api.unsplash.com/photos/abc_DEF-123/download?ixid=M3wxMjA3fDB8MXxzZWFyY2h8MXx8',
    );
    expect(stockPhotoUsedAt(STOCK.id, 'https://images.unsplash.com/photo-1')).toBe(
      'https://api.unsplash.com/photos/abc_DEF-123/download',
    );
  });

  it('reads the library’s own answer, and leaves out what isn’t a free photo', () => {
    const answer = {
      id: STOCK.id,
      width: 4000,
      height: 3000,
      alt_description: ' a plumber fixing a sink ',
      urls: { raw: STOCK.url, regular: 'https://images.unsplash.com/other' },
      user: { name: ' Ana Lima ', links: { html: STOCK.byLink } },
    };
    expect(stockPhotoFrom(answer)).toEqual({ ...STOCK, alt: 'a plumber fixing a sink' });
    expect(stockPhotoFrom({ ...answer, alt_description: null, description: 'Kitchen' })?.alt).toBe(
      'Kitchen',
    );
    expect(stockPhotoFrom({ ...answer, alt_description: null })?.alt).toBe('');
    // One of the library's paid photos is kept at another address.
    expect(
      stockPhotoFrom({ ...answer, urls: { raw: 'https://plus.unsplash.com/premium_photo-1' } }),
    ).toBeNull();
    expect(stockPhotoFrom({ ...answer, user: { name: 'Ana' } })).toBeNull();
    expect(stockPhotoFrom(null)).toBeNull();
    expect(stockPhotoFrom('photo')).toBeNull();
  });

  it('search by a few words and a shape, a page at a time', () => {
    expect(DesignPhotosSearchInput.parse({})).toEqual({ query: '', shape: 'any', page: 1 });
    expect(DesignPhotosSearchInput.parse({ query: '  kitchen ', shape: 'wide', page: 2 })).toEqual({
      query: 'kitchen',
      shape: 'wide',
      page: 2,
    });
    expect(DesignPhotosSearchInput.safeParse({ query: 'x'.repeat(81) }).success).toBe(false);
    expect(DesignPhotosSearchInput.safeParse({ page: 0 }).success).toBe(false);
    expect(DesignPhotosSearchInput.safeParse({ shape: 'round' }).success).toBe(false);
    expect(stockShapeAsked('any')).toBeNull();
    expect(stockShapeAsked('wide')).toBe('landscape');
    expect(stockShapeAsked('tall')).toBe('portrait');
    expect(stockShapeAsked('square')).toBe('squarish');
    // Each refusal says what to do next.
    expect(PHOTO_REFUSALS.busy).toContain('Try again');
    expect(PHOTO_REFUSALS.failed).toContain('Try again');
    expect(PHOTO_REFUSALS.off).toContain('Your pictures');
  });

  it('never carries the library’s name in a name of ours', () => {
    const names = [
      DESIGN_WORDS.editor.rail,
      DESIGN_WORDS.editor.pictures.free,
      DESIGN_WORDS.editor.panel.photo,
    ];
    expect(JSON.stringify(names)).not.toContain(STOCK_LIBRARY);
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant's steps

const ctx = (over: Partial<StepsContext> = {}): StepsContext => ({
  page: PAGE,
  kit: KIT,
  pictures: new Map([[OWN_ID, OWN]]),
  ...over,
});
const step = (s: DesignStep): DesignStep => s;
const refusal = (fn: () => unknown): StepRefused => {
  try {
    fn();
  } catch (e) {
    if (e instanceof StepRefused) return e;
    throw e;
  }
  throw new Error('it went through');
};

describe('the Assistant’s steps for them', () => {
  function post() {
    const heading = newText(PAGE, 'heading', { text: 'Spring special', font: 'Poppins' });
    const photo: ImageLayer = { ...newImage(PAGE, OWN), x: 100, y: 200, width: 800, height: 600 };
    return { doc: withLayers(blankDoc(), [photo, heading]), heading: heading.id, photo: photo.id };
  }

  it('adds an icon, a QR code and a free photo, and says what each is', () => {
    const { doc } = post();
    const done = applySteps(doc, ctx(), [
      step({ do: 'add_icon', icon: 'phone' }),
      step({ do: 'add_qr', link: 'bayouplumbing.example/book' }),
      step({ do: 'add_photo', photo: { ...STOCK, alt: 'A plumber fixing a sink' } }),
    ]);
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
    expect(done.added).toHaveLength(3);
    const [icon, qr, photo] = done.added.map((a) => thing(done.doc, a.thingId!));
    // An icon takes the brand color unless told another, and follows it.
    expect(icon).toMatchObject({
      kind: 'icon',
      icon: 'phone',
      color: '#e2572b',
      colorFrom: 'brand',
    });
    expect(qr).toMatchObject({ kind: 'qr', link: 'https://bayouplumbing.example/book' });
    expect((photo as ImageLayer).picture).toEqual({ from: 'stock', ...STOCK });
    expect(done.said[0]).toContain(designIconName('phone'));
    expect(done.said[1]).toContain('bayouplumbing.example/book');
    expect(done.said[2]).toContain('Ana Lima');
    // What the Assistant reads back names each for what it is.
    const read = outlineOf(done.doc)[0]!.things;
    expect(read.find((t) => t.id === icon!.id)).toMatchObject({
      is: 'icon',
      icon: designIconName('phone'),
    });
    expect(read.find((t) => t.id === qr!.id)).toMatchObject({
      is: 'qr',
      link: 'https://bayouplumbing.example/book',
    });
    expect(read.find((t) => t.id === photo!.id)).toMatchObject({ is: 'photo', by: 'Ana Lima' });
  });

  it('refuses an icon it doesn’t have, a code with no link and a photo with nothing given, saying which step', () => {
    const { doc } = post();
    const noIcon = refusal(() =>
      applySteps(doc, ctx(), [
        step({ do: 'add_qr', link: 'x.example' }),
        step({ do: 'add_icon', icon: 'unicorn' }),
      ]),
    );
    expect(noIcon.step).toBe(2);
    expect(noIcon.message).toContain('unicorn');
    expect(refusal(() => applySteps(doc, ctx(), [step({ do: 'add_icon' })])).step).toBe(1);
    expect(refusal(() => applySteps(doc, ctx(), [step({ do: 'add_qr', link: '  ' })])).step).toBe(
      1,
    );
    expect(refusal(() => applySteps(doc, ctx(), [step({ do: 'add_photo' })])).step).toBe(1);
    // The drawing handed in is as it was.
    expect(doc.pages[0]!.layers).toHaveLength(2);
  });

  it('groups things and takes a group apart', () => {
    const { doc, heading, photo } = post();
    const grouped = applySteps(doc, ctx(), [step({ do: 'group', thingIds: [heading, photo] })]);
    expect(thing(grouped.doc, heading).group).toBe(thing(grouped.doc, photo).group);
    expect(outlineOf(grouped.doc)[0]!.things.every((t) => !!t.group)).toBe(true);
    const apart = applySteps(grouped.doc, ctx(), [step({ do: 'ungroup', thingId: photo })]);
    expect(thing(apart.doc, heading).group).toBeUndefined();
    expect(
      refusal(() => applySteps(doc, ctx(), [step({ do: 'group', thingIds: [heading] })])).step,
    ).toBe(1);
    expect(
      refusal(() =>
        applySteps(doc, ctx(), [step({ do: 'group', thingIds: [heading, 'nothingwiththisid'] })]),
      ).message,
    ).toContain('nothingwiththisid');
    expect(
      refusal(() =>
        applySteps(grouped.doc, ctx(), [step({ do: 'group', thingIds: [heading, photo] })]),
      ).step,
    ).toBe(1);
    expect(
      refusal(() => applySteps(doc, ctx(), [step({ do: 'ungroup', thingId: photo })])).step,
    ).toBe(1);
  });

  it('puts an effect on words, tunes it, and takes it off', () => {
    const { doc, heading, photo } = post();
    const on = applySteps(doc, ctx(), [
      step({
        do: 'change',
        thingId: heading,
        effect: 'outline',
        effectColor: 'brand',
        effectAmount: 0.8,
      }),
    ]);
    expect((thing(on.doc, heading) as TextLayer).effect).toEqual({
      kind: 'outline',
      color: '#e2572b',
      colorFrom: 'brand',
      amount: 0.8,
    });
    // Only how much: the kind and the color stay.
    const more = applySteps(on.doc, ctx(), [
      step({ do: 'change', thingId: heading, effectAmount: 0.2 }),
    ]);
    expect((thing(more.doc, heading) as TextLayer).effect).toMatchObject({
      kind: 'outline',
      color: '#e2572b',
      amount: 0.2,
    });
    const off = applySteps(more.doc, ctx(), [
      step({ do: 'change', thingId: heading, effect: 'none' }),
    ]);
    expect((thing(off.doc, heading) as TextLayer).effect).toBeUndefined();
    expect(DesignDoc.safeParse(off.doc).success).toBe(true);
    // A picture has no effect to set.
    expect(
      refusal(() =>
        applySteps(doc, ctx(), [step({ do: 'change', thingId: photo, effect: 'glow' })]),
      ).step,
    ).toBe(1);
  });

  it('crops a picture to a shape without moving it, shows it whole again, and cuts it to a circle', () => {
    const { doc, photo, heading } = post();
    const square = applySteps(doc, ctx(), [step({ do: 'change', thingId: photo, crop: 'square' })]);
    const cut = thing(square.doc, photo) as ImageLayer;
    // 800 by 600 on the page: the square is its middle 600.
    expect(cut).toMatchObject({ x: 200, y: 200, width: 600, height: 600 });
    close(cut.crop!.width, 0.75);
    const whole = applySteps(square.doc, ctx(), [
      step({ do: 'change', thingId: photo, crop: 'whole' }),
    ]);
    expect(thing(whole.doc, photo)).toMatchObject({ x: 100, y: 200, width: 800, height: 600 });
    expect((thing(whole.doc, photo) as ImageLayer).crop).toBeUndefined();
    const round = applySteps(square.doc, ctx(), [
      step({ do: 'change', thingId: photo, frame: 'oval' }),
    ]);
    expect((thing(round.doc, photo) as ImageLayer).frame).toBe('oval');
    const box = applySteps(round.doc, ctx(), [
      step({ do: 'change', thingId: photo, frame: 'box' }),
    ]);
    expect((thing(box.doc, photo) as ImageLayer).frame).toBeUndefined();
    expect(DesignDoc.safeParse(round.doc).success).toBe(true);
    // Words have no part to show.
    expect(
      refusal(() =>
        applySteps(doc, ctx(), [step({ do: 'change', thingId: heading, crop: 'square' })]),
      ).step,
    ).toBe(1);
  });

  it('changes an icon’s drawing and color and a code’s link and colors, and keeps both square', () => {
    const { doc } = post();
    const made = applySteps(doc, ctx(), [
      step({ do: 'add_icon', icon: 'phone', color: '#1c7ed6' }),
      step({ do: 'add_qr', link: 'https://bayouplumbing.example' }),
    ]);
    const [iconId, qrId] = made.added.map((a) => a.thingId!);
    const done = applySteps(made.doc, ctx(), [
      step({ do: 'change', thingId: iconId, icon: 'star', color: 'brand', width: 300 }),
      step({
        do: 'change',
        thingId: qrId,
        link: 'tel:+15045550142',
        color: '#1a1d23',
        fill: 'none',
        width: 240,
      }),
    ]);
    const icon = thing(done.doc, iconId!) as IconLayer;
    expect(icon).toMatchObject({
      icon: 'star',
      color: '#e2572b',
      colorFrom: 'brand',
      width: 300,
      height: 300,
    });
    const qr = thing(done.doc, qrId!) as QrLayer;
    expect(qr).toMatchObject({
      link: 'tel:+15045550142',
      background: null,
      width: 240,
      height: 240,
    });
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
    expect(
      refusal(() =>
        applySteps(made.doc, ctx(), [step({ do: 'change', thingId: iconId, icon: 'unicorn' })]),
      ).message,
    ).toContain('unicorn');
    expect(
      refusal(() => applySteps(made.doc, ctx(), [step({ do: 'change', thingId: qrId, link: ' ' })]))
        .step,
    ).toBe(1);
    // Rounded corners are for boxes and pictures.
    expect(
      refusal(() =>
        applySteps(made.doc, ctx(), [step({ do: 'change', thingId: iconId, radius: 10 })]),
      ).step,
    ).toBe(1);
  });
});
