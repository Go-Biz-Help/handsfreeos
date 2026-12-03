/**
 * Make it an email (docs/designstudio.md, "A design as an email"): a design's page made into a campaign email's
 * blocks, so its words stay words and its buttons stay buttons rather than one big picture. Browser-safe and pure: the
 * editor measures the page and draws the pictures; this decides what each part of the page becomes.
 *
 * An email can't put things anywhere on a page, so the page is read top to bottom in rows: things whose heights
 * overlap share a row. A row whose things sit apart side by side becomes columns (two or three). Then each part is
 *
 * - **words** for a box of words, in its size (scaled to an email's width), boldness, colour, font and lining up;
 * - **a button** for a filled box with a few words on it, in the box's colour, its link asked for before it's kept;
 * - **a line** for a line, or a thin box;
 * - **a picture** for a picture from Your pictures, as it is;
 * - **a band of colour** behind the rows on a wide filled box, or on the page's own colour;
 * - **a picture of that part of the page** for anything else: words laid over a photo, a turned thing, the logo, a
 *   circle, an icon, a QR code, a free photo, a cropped picture, words with an effect, a shape or words in 3D. Its
 *   words are what a screen reader says for it.
 *
 * Gaps between rows become spaces. What comes out holds no picture of the page itself yet: each such part is a slice
 * (a box on the page), drawn and kept in Your pictures by the editor, then put in its place (`fillEmailSlices`).
 */
import {
  EMAIL_BLOCKS_MAX,
  EMAIL_BUTTON_LABEL_MAX,
  EMAIL_BLOCK_WORDS_MAX,
  EMAIL_COLUMNS_MAX,
  EMAIL_SPACE_MAX,
  EMAIL_TEXT_SIZE_MAX,
  type EmailBlock,
  type EmailCellBlock,
} from '../../campaigns/email-blocks';
import type { ItemAlign } from '../../forms/questions';
import type { PictureRef } from '../../look/pictures';
import { blanksIn, fillWords, wordsForEmail } from './blanks';
import { isBent } from './curve';
import { wordsIn, type DesignDoc, type DesignLayer } from './doc';
import type { Box, PageSize } from './layout';

/** An email's width, in pixels: the page's width is drawn at this. */
export const EMAIL_FROM_DESIGN_WIDTH = 600;
/** The smallest words are made in an email, in pixels: a printed page's small print still reads on a phone. */
export const EMAIL_FROM_DESIGN_TEXT_MIN = 14;
/** How much sharper a picture of part of the page is drawn than it shows, for sharp screens. */
export const EMAIL_SLICE_SCALE = 2;

/** A part of the page to draw as a picture: where it is on the page, and what a screen reader says for it. */
export interface EmailSlice {
  readonly key: string;
  readonly box: Box;
  readonly words: string;
}

/** A picture block still waiting for its slice to be drawn and kept, or one from Your pictures already. */
type Planned<B> = B extends { kind: 'picture' }
  ? Omit<B, 'picture'> & { picture: PictureRef | { readonly slice: string } }
  : B extends { kind: 'columns' }
    ? Omit<B, 'cells'> & { cells: { blocks: Planned<EmailCellBlock>[] }[] }
    : B;
export type PlannedEmailBlock = Planned<EmailBlock>;
export type PlannedCellBlock = Planned<EmailCellBlock>;

/** A button found on the page: its words, for asking where it goes. */
export interface EmailButtonFound {
  readonly id: string;
  readonly label: string;
}

export interface EmailFromDesign {
  readonly blocks: PlannedEmailBlock[];
  readonly slices: EmailSlice[];
  readonly buttons: EmailButtonFound[];
  /** Whether any words or buttons came out as themselves: an email of only pictures often lands in spam. */
  readonly live: boolean;
  /** Whether the design holds a customer's details as blanks (./blanks.ts), for the box to say what becomes of them. */
  readonly blanks: boolean;
}

/** Where a button goes before someone says: a page that starts it off, for the editor to ask about. */
export const EMAIL_BUTTON_UNSET = 'https://';

const WHITE = '#ffffff';
/** Things fainter than this aren't seen, so they aren't in the email. */
const FAINT = 0.05;
/** A box this thin is a line. */
const THIN = 6;

interface Item {
  readonly layer: DesignLayer;
  readonly box: Box;
  /** Its place, bottom to top. */
  readonly z: number;
}

interface Band {
  readonly top: number;
  readonly bottom: number;
  readonly color: string;
  readonly z: number;
}

const bottomOf = (b: Box) => b.y + b.height;
const rightOf = (b: Box) => b.x + b.width;
const turned = (l: DesignLayer) => Math.abs(l.rotation % 360) > 0.5;
const solid = (l: DesignLayer) => l.opacity >= 0.95;

function unionOf(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map(rightOf)) - x,
    height: Math.max(...boxes.map(bottomOf)) - y,
  };
}

/** A box kept to the page, in whole units. */
function onPage(b: Box, page: PageSize): Box {
  const x = Math.max(0, Math.floor(b.x));
  const y = Math.max(0, Math.floor(b.y));
  return {
    x,
    y,
    width: Math.max(1, Math.min(page.width, Math.ceil(rightOf(b))) - x),
    height: Math.max(1, Math.min(page.height, Math.ceil(bottomOf(b))) - y),
  };
}

/** Things whose heights (or widths) overlap, in groups, top to bottom (or left to right). */
function groupsAlong(items: readonly Item[], along: 'y' | 'x'): Item[][] {
  const start = (i: Item) => (along === 'y' ? i.box.y : i.box.x);
  const end = (i: Item) => (along === 'y' ? bottomOf(i.box) : rightOf(i.box));
  const sorted = [...items].sort((a, b) => start(a) - start(b));
  const groups: Item[][] = [];
  let reach = -Infinity;
  for (const it of sorted) {
    // A unit's touch isn't an overlap: two lines of words set one under the other stay two rows.
    if (groups.length && start(it) < reach - 1) {
      groups.at(-1)!.push(it);
      reach = Math.max(reach, end(it));
    } else {
      groups.push([it]);
      reach = end(it);
    }
  }
  return groups;
}

/** Whether a box of words is meant for a button: a few words on one line. */
const buttonWords = (text: string) =>
  !!text.trim() && !text.includes('\n') && text.trim().length <= EMAIL_BUTTON_LABEL_MAX;

/** Whether `inner` sits inside `outer`, give or take a little. */
const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x - 2 &&
  inner.y >= outer.y - 2 &&
  rightOf(inner) <= rightOf(outer) + 2 &&
  bottomOf(inner) <= bottomOf(outer) + 2;

/**
 * Makes a design's first page into an email's blocks. `boxes` is each thing's straight box on the page as it's drawn
 * (a box of words as tall as its words really are, a turned thing as far as it reaches); a thing without one is left
 * out. `workspaceId` says which pictures are the business's own, so they're used as they are.
 */
export function emailFromDesign(input: {
  readonly doc: DesignDoc;
  readonly page: PageSize;
  readonly boxes: Readonly<Record<string, Box>>;
  readonly workspaceId: string;
}): EmailFromDesign {
  const { page, workspaceId } = input;
  const first = input.doc.pages[0]!;
  const k = EMAIL_FROM_DESIGN_WIDTH / page.width;
  const px = (units: number) => Math.round(units * k);
  const pageColor = first.background.toLowerCase() === WHITE ? null : first.background;

  let ids = 0;
  const nextId = () => `d${++ids}`;
  const slices: EmailSlice[] = [];
  const buttons: EmailButtonFound[] = [];

  // What's on the page and can be seen.
  const items: Item[] = [];
  first.layers.forEach((layer, z) => {
    const box = input.boxes[layer.id];
    if (!box || layer.opacity < FAINT) return;
    if (rightOf(box) <= 0 || bottomOf(box) <= 0 || box.x >= page.width || box.y >= page.height)
      return;
    // Words that are only blanks a campaign can't fill have nothing left to say in an email.
    if (layer.kind === 'text' && !wordsForEmail(layer.text).trim()) return;
    if (layer.kind === 'shape' && !layer.fill && !(layer.stroke && layer.strokeWidth > 0)) return;
    items.push({ layer, box, z });
  });

  // Wide filled boxes are bands of colour behind the rows they reach; everything else is laid out in rows.
  const bands: Band[] = [];
  const things: Item[] = [];
  for (const it of items) {
    const l = it.layer;
    if (
      l.kind === 'shape' &&
      l.shape === 'rect' &&
      // An empty frame is a place for a picture, never a band of the page's colour.
      !l.forPicture &&
      l.fill &&
      // A box in 3D is a picture of itself, sides, shadow and all.
      !l.threeD &&
      solid(l) &&
      !turned(l) &&
      it.box.width >= page.width * 0.5 &&
      it.box.height > THIN
    ) {
      bands.push({ top: it.box.y, bottom: bottomOf(it.box), color: l.fill, z: it.z });
    } else things.push(it);
  }
  const colorAt = (top: number, bottom: number): string | null => {
    const mid = (top + bottom) / 2;
    const over = bands.filter((b) => b.top <= mid && mid <= b.bottom).sort((a, b) => b.z - a.z)[0];
    return over?.color ?? pageColor;
  };

  /** Lined up as it sits on the page: in the middle, or on the left or right. */
  const placeOf = (b: Box, area: { x: number; width: number }): ItemAlign => {
    const mid = b.x + b.width / 2 - area.x;
    if (Math.abs(mid - area.width / 2) <= area.width * 0.08) return 'center';
    return mid < area.width / 2 ? 'left' : 'right';
  };

  const slice = (box: Box, words: string): PlannedCellBlock => {
    const key = `s${slices.length + 1}`;
    const kept = onPage(box, page);
    slices.push({ key, box: kept, words });
    return {
      id: nextId(),
      kind: 'picture',
      picture: { slice: key },
      size: 'full',
      width: Math.max(16, Math.min(EMAIL_FROM_DESIGN_WIDTH, px(kept.width))),
      align: 'center',
      // Its words are in the picture already: read out, not said again under it.
      words: '',
      ...(words.trim() ? { alt: words.trim().slice(0, 200) } : {}),
      link: '',
    };
  };

  /** One part of a row, things that overlap each other: what it becomes. */
  const unit = (group: Item[], area: { x: number; width: number }): PlannedCellBlock => {
    const box = unionOf(group.map((g) => g.box));
    // What a picture of them is read out as: a picture can't say a customer's name, so a blank says its default.
    const words = fillWords(
      wordsIn({ v: 1, pages: [{ ...first, layers: group.map((g) => g.layer) }] }).join(' '),
      {},
    ).text;
    const place = placeOf(box, area);
    if (group.length === 1) {
      const l = group[0]!.layer;
      // Words with an effect, in 3D or bent are kept as a picture: an email's own words can't be any of them.
      if (
        l.kind === 'text' &&
        !turned(l) &&
        !l.effect &&
        !l.threeD &&
        !isBent(l) &&
        l.text.length <= EMAIL_BLOCK_WORDS_MAX
      ) {
        // Words as wide as most of their space keep their own lining up; a narrow box goes by where it sits.
        const align = group[0]!.box.width >= area.width * 0.6 ? l.align : place;
        return {
          id: nextId(),
          kind: 'words',
          // A campaign fills core's own blanks for each person; any other is left out.
          text: wordsForEmail(l.text).trim(),
          align,
          size: Math.min(EMAIL_TEXT_SIZE_MAX, Math.max(EMAIL_FROM_DESIGN_TEXT_MIN, px(l.size))),
          ...(l.weight >= 600 ? { bold: true } : {}),
          ...(l.italic ? { italic: true } : {}),
          color: l.color,
          font: l.font,
        };
      }
      if (
        l.kind === 'image' &&
        l.picture.from === 'pictures' &&
        l.picture.path.startsWith(`${workspaceId}/`) &&
        !turned(l) &&
        solid(l) &&
        l.radius <= 1 &&
        // A cropped picture, one cut to a circle or a shape, or one in a frame, is a picture of what the page shows.
        !l.crop &&
        (!l.frame || l.frame === 'box') &&
        !l.inFrame
      )
        return {
          id: nextId(),
          kind: 'picture',
          picture: { path: l.picture.path, width: l.picture.width, height: l.picture.height },
          size: 'full',
          width: Math.max(16, Math.min(EMAIL_FROM_DESIGN_WIDTH, px(group[0]!.box.width))),
          align: place,
          words: '',
          link: '',
        };
    }
    // A filled box with a few words on it, and nothing else: a button in the box's colour.
    if (group.length === 2) {
      const [a, b] = [...group].sort((x, y) => x.z - y.z);
      const box0 = a!.layer;
      const text = b!.layer;
      if (
        box0.kind === 'shape' &&
        box0.shape === 'rect' &&
        !box0.forPicture &&
        box0.fill &&
        !box0.threeD &&
        !turned(box0) &&
        text.kind === 'text' &&
        !turned(text) &&
        !text.effect &&
        !text.threeD &&
        !isBent(text) &&
        buttonWords(wordsForEmail(text.text)) &&
        inside(b!.box, a!.box)
      ) {
        const id = nextId();
        const label = wordsForEmail(text.text).trim();
        buttons.push({ id, label });
        return {
          id,
          kind: 'button',
          label,
          url: EMAIL_BUTTON_UNSET,
          align: place,
          color: box0.fill,
          look: 'filled',
        };
      }
    }
    return slice(box, words);
  };

  /** A line: a line, or a thin box. */
  const lineOf = (it: Item): string | null => {
    const l = it.layer;
    if (l.kind !== 'shape' || turned(l)) return null;
    if (l.shape === 'line') return l.stroke ?? l.fill ?? '#000000';
    if (l.shape === 'rect' && it.box.height <= THIN && it.box.width >= page.width * 0.3)
      return l.fill ?? l.stroke;
    return null;
  };

  /**
   * The spaces a gap on the page makes, less what blocks already leave under them: split where a band starts or
   * ends, so a band keeps the room it has above and below its words.
   */
  const spacesFor = (from: number, to: number): PlannedEmailBlock[] => {
    const cuts = [
      from,
      ...bands.flatMap((b) => [b.top, b.bottom]).filter((y) => y > from && y < to),
      to,
    ].sort((a, b) => a - b);
    const out: PlannedEmailBlock[] = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const h = px(cuts[i + 1]! - cuts[i]!) - 12;
      if (h < 8) continue;
      const background = colorAt(cuts[i]!, cuts[i + 1]!);
      out.push({
        id: nextId(),
        kind: 'space',
        size: 'medium',
        height: Math.min(EMAIL_SPACE_MAX, h),
        ...(background ? { background } : {}),
      });
    }
    return out;
  };

  /** A column: its parts top to bottom, with the gaps between them. */
  const cellOf = (group: Item[], area: { x: number; width: number }): PlannedCellBlock[] => {
    const out: PlannedCellBlock[] = [];
    let last: number | null = null;
    for (const part of groupsAlong(group, 'y')) {
      const box = unionOf(part.map((p) => p.box));
      if (last !== null) {
        const h = px(box.y - last) - 12;
        if (h >= 8)
          out.push({
            id: nextId(),
            kind: 'space',
            size: 'medium',
            height: Math.min(EMAIL_SPACE_MAX, h),
          });
      }
      out.push(unit(part, area));
      last = bottomOf(box);
    }
    return out;
  };

  // Rows top to bottom, and the bands with nothing on them, which are spaces of their colour.
  type Row = { top: number; bottom: number; items: Item[] };
  const rows: Row[] = groupsAlong(things, 'y').map((g) => {
    const box = unionOf(g.map((i) => i.box));
    return { top: box.y, bottom: bottomOf(box), items: g };
  });
  for (const b of bands)
    if (!rows.some((r) => r.top < b.bottom && r.bottom > b.top))
      rows.push({ top: b.top, bottom: b.bottom, items: [] });
  rows.sort((a, b) => a.top - b.top);

  const blocks: PlannedEmailBlock[] = [];
  const full = { x: 0, width: page.width };
  let prev: number | null = null;
  for (const row of rows) {
    const background = colorAt(row.top, row.bottom);
    const band = background ? { background } : {};
    if (prev !== null) blocks.push(...spacesFor(prev, row.top));
    prev = row.bottom;
    if (!row.items.length) {
      blocks.push({
        id: nextId(),
        kind: 'space',
        size: 'medium',
        height: Math.min(EMAIL_SPACE_MAX, Math.max(4, px(row.bottom - row.top))),
        ...band,
      });
      continue;
    }
    const line = row.items.length === 1 ? lineOf(row.items[0]!) : null;
    if (line) {
      blocks.push({ id: nextId(), kind: 'line', color: line, ...band });
      continue;
    }
    const cols = groupsAlong(row.items, 'x');
    if (cols.length >= 2 && cols.length <= EMAIL_COLUMNS_MAX) {
      const width = page.width / cols.length;
      blocks.push({
        id: nextId(),
        kind: 'columns',
        cells: cols.map((c, i) => ({ blocks: cellOf(c, { x: width * i, width }) })),
        ...band,
      });
      continue;
    }
    if (cols.length > EMAIL_COLUMNS_MAX) {
      const box = unionOf(row.items.map((i) => i.box));
      blocks.push({
        ...(slice(box, wordsOf(row.items, first)) as PlannedEmailBlock),
        ...band,
      });
      continue;
    }
    for (const b of cellOf(row.items, full)) blocks.push({ ...(b as PlannedEmailBlock), ...band });
  }

  // A band that goes on under the last row keeps its room.
  if (prev !== null) {
    const under = Math.max(prev, ...bands.filter((b) => b.top < prev!).map((b) => b.bottom));
    if (under > prev) blocks.push(...spacesFor(prev, under));
  }

  // An email holds so many blocks: spaces go first, then the last rows become one picture.
  let kept = blocks;
  if (kept.length > EMAIL_BLOCKS_MAX) kept = kept.filter((b) => b.kind !== 'space');
  if (kept.length > EMAIL_BLOCKS_MAX) {
    const tail = rows.slice(EMAIL_BLOCKS_MAX - 1);
    kept = kept.slice(0, EMAIL_BLOCKS_MAX - 1);
    const items2 = tail.flatMap((r) => r.items);
    if (items2.length) {
      const box = {
        x: 0,
        y: tail[0]!.top,
        width: page.width,
        height: tail.at(-1)!.bottom - tail[0]!.top,
      };
      kept.push(slice(box, wordsOf(items2, first)) as PlannedEmailBlock);
    }
    const used = new Set(
      flatPlanned(kept).flatMap((b) =>
        b.kind === 'picture' && 'slice' in b.picture ? [b.picture.slice] : [],
      ),
    );
    for (let i = slices.length - 1; i >= 0; i--) if (!used.has(slices[i]!.key)) slices.splice(i, 1);
  }
  const flat = flatPlanned(kept);
  return {
    blocks: kept,
    slices,
    buttons: buttons.filter((b) => flat.some((x) => x.id === b.id)),
    live: flat.some((b) => b.kind === 'words' || b.kind === 'button'),
    blanks: blanksIn({ v: 1, pages: [first] }).length > 0,
  };
}

const wordsOf = (items: readonly Item[], page: DesignDoc['pages'][number]) =>
  wordsIn({ v: 1, pages: [{ ...page, layers: items.map((i) => i.layer) }] }).join(' ');

function flatPlanned(
  blocks: readonly PlannedEmailBlock[],
): (PlannedEmailBlock | PlannedCellBlock)[] {
  const out: (PlannedEmailBlock | PlannedCellBlock)[] = [];
  for (const b of blocks)
    if (b.kind === 'columns') for (const c of b.cells) out.push(...c.blocks);
    else out.push(b);
  return out;
}

/**
 * The email's blocks once its slices are drawn and kept in Your pictures: each slice's picture in its place, and each
 * button going where it was said to (`links`, by the button's id). A slice with no picture is left out.
 */
export function fillEmailSlices(
  blocks: readonly PlannedEmailBlock[],
  made: Readonly<Record<string, PictureRef>>,
  links: Readonly<Record<string, string>> = {},
): EmailBlock[] {
  const one = <B extends PlannedEmailBlock | PlannedCellBlock>(
    b: B,
  ): EmailBlock | EmailCellBlock | null => {
    if (b.kind === 'picture') {
      const picture = 'slice' in b.picture ? made[b.picture.slice] : b.picture;
      return picture ? ({ ...b, picture } as EmailBlock) : null;
    }
    if (b.kind === 'button') return { ...b, url: links[b.id]?.trim() || b.url } as EmailBlock;
    return b as EmailBlock;
  };
  const out: EmailBlock[] = [];
  for (const b of blocks) {
    if (b.kind === 'columns') {
      const cells = b.cells
        .map((c) => ({
          blocks: c.blocks.map(one).filter((x): x is EmailCellBlock => !!x),
        }))
        .filter((c) => c.blocks.length);
      if (cells.length >= 2) out.push({ ...b, cells } as EmailBlock);
      else if (cells.length === 1)
        out.push(
          ...cells[0]!.blocks.map(
            (x) => ({ ...x, ...(b.background ? { background: b.background } : {}) }) as EmailBlock,
          ),
        );
      continue;
    }
    const x = one(b);
    if (x) out.push(x as EmailBlock);
  }
  return out;
}

/** What a button's words suggest it opens: a phone number to call, an email to write, else the business's website. */
export function emailButtonLinkGuess(label: string, website: string | null | undefined): string {
  const phone = /(\+?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/.exec(label);
  if (phone) return `tel:${phone[1]!.replace(/[^\d+]/g, '')}`;
  const email = /[\w.+-]+@[\w-]+\.[\w.-]+/.exec(label);
  if (email) return `mailto:${email[0]}`;
  const site = website?.trim();
  return site && /^https?:\/\//i.test(site) ? site : EMAIL_BUTTON_UNSET;
}
