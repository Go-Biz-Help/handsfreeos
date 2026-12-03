/**
 * Changing a drawing a step at a time (docs/designstudio.md, "The Assistant changes a design"): what the Assistant
 * does in place of dragging things about the page. A change is a short list of steps, done in order, all or none:
 * add words, a shape, a picture, the logo, an icon, a chart, a table, a QR code, a free photo, a frame or a photo grid; put
 * a picture in a frame or take it out; change, copy or remove a thing; group things or take a group apart; add, copy, recolor,
 * move or remove a page. And a design read as a list of what's on each page, each thing with its id, so a step can name one.
 *
 * Pure: it answers a new drawing and what each step did, in words for the card that waits for the person's OK. A
 * step that can't be done refuses the whole change, saying which step and why. Read only by the server: a guess at
 * how tall words come out comes from the ready-made templates' own (./starters/sketch.ts).
 */
import { brandColorOf, brandFontOf, brandHeadingFontOf, wordsStart, type BrandKit } from './brand';
import {
  CHART_DOTS_MOST,
  CHART_KINDS,
  CHART_NAMES,
  chartOneNumber,
  isOneNumber,
  type ChartKind,
  type ChartPoint,
} from './charts';
import { CLIP_PLAYS_LEAST, clipChanged, clipPlays, tidyClip, type DesignClip } from './clips';
import { bendOf, bentTall, curvedTo, curveOf, waveOf, wavesOf, wavyTo, wrapAt } from './curve';
import {
  DESIGN_FONTS,
  DESIGN_LIMITS,
  designColorOf,
  isDesignColor,
  layerName,
  nearestWeight,
  takesThreeD,
  threeDOf,
  tidy,
  type ChartLayer,
  type DesignDoc,
  type DesignLayer,
  type DesignPicture,
  type PictureFrame,
  type TableLayer,
  type TextEffect,
  type ThreeD,
} from './doc';
import { isFontName } from '../../look/fonts';
import {
  frameCutOf,
  frameEmptied,
  frameFilled,
  frameShapeOf,
  frameStarterName,
  gridBoxOn,
  isEmptyFrame,
  isFilledFrame,
  isFrame,
  isFrameStarter,
  newFrame,
  newPhotoGrid,
  photoGrid,
  PHOTO_GRID_KEYS,
} from './frames';
import {
  designGraphic,
  designGraphicName,
  findDesignGraphics,
  graphicColors,
  graphicInks,
} from './graphics';
import { designIcon, designIconName, findDesignIcons } from './icons';
import {
  motionChanged,
  pagePlays,
  secondsShown,
  withPageAnimated,
  withPageTimed,
  withSound,
  withSoundChanged,
  type MotionChange,
} from './film';
import { alignOnPage, turnedAboutMiddle, turnedBox, type PageSize } from './layout';
import { newLookText, wordLook } from './looks';
import { PAGE_SECONDS_MOST, type Motion, type PageTurn } from './motion';
import type { DesignStep } from './schemas';
import type { DrawnShapeKey } from './shapes';
import { pageSizeOf, pageSizeOn, sizeWords } from './sizes';
import {
  BEAT_BPM_LEAST,
  BEAT_BPM_MOST,
  SOUND_START_ROOM,
  tidySound,
  type DesignSound,
  type SoundChange,
} from './sound';
import { wordsLines } from './starters/sketch';
import { STOCK_MEDIA } from './stock';
import {
  canGroup,
  chartSwapped,
  copyOfLayer,
  copyOfPage,
  cropInShape,
  cropped,
  cropShapeRatio,
  graphicSwapped,
  MIN_TEXT_WIDTH,
  newChart,
  newEffect,
  newGraphic,
  newIcon,
  newImage,
  newPage,
  newQr,
  newShape,
  newThreeD,
  newTable,
  newText,
  pageIndexOf,
  qrLinkOf,
  withBackground,
  withGroup,
  withLayer,
  withLayerChanged,
  withLayerMoved,
  withLayerReplaced,
  withoutGroup,
  withoutLayer,
  withoutPage,
  withPage,
  withPageMoved,
} from './things';
import {
  TABLE_SIZE_LEAST,
  TABLE_SIZE_MOST,
  tableHeightAfter,
  tableLook,
  tableSize,
  type TableAlign,
  type TableCells,
  type TableHeader,
  type TableLines,
} from './drawn-tables';
import { DESIGN_STEP_WORDS as W } from './words';

export interface StepsContext {
  /** The design's page. A page that says a size of its own is worked on at that size. */
  readonly page: PageSize;
  readonly kit: BrandKit;
  /** The business's pictures the steps name, by id: looked up by whoever runs them. */
  readonly pictures: ReadonlyMap<string, DesignPicture>;
  /**
   * Which of the files the steps name (`fileIdsIn`) are there, on one of this business's designs: looked up by
   * whoever runs them. A step that brings a video or a song in by a file that isn't among them is refused. Left
   * out: nothing was looked up, and the steps are taken at their word (a drawing's own tests).
   */
  readonly files?: ReadonlySet<string>;
}

/** A step that can't be done: which one, counted from 1, and why in words for the person. */
export class StepRefused extends Error {
  constructor(
    readonly step: number,
    readonly why: string,
  ) {
    super(W.step(step, why));
  }
}

export interface StepsDone {
  readonly doc: DesignDoc;
  /** What each step did, in order, a line each. */
  readonly said: string[];
  /** What the steps put on the design: the step, the new thing's id (null for a page), and the page it's on. */
  readonly added: { step: number; thingId: string | null; page: number }[];
}

/** The picture ids a list of steps names, once each: what to look up before running them. */
export const pictureIdsIn = (steps: readonly DesignStep[]): string[] => [
  ...new Set(
    steps.flatMap((s) => [...(s.pictureId ? [s.pictureId] : []), ...(s.pictureIds ?? [])]),
  ),
];

/**
 * The files a list of steps names, once each: a free video's clip and its still, and a free song (what
 * `design_bring_in_free_media` kept). What to look up before running them.
 */
export const fileIdsIn = (steps: readonly DesignStep[]): string[] => [
  ...new Set(
    steps.flatMap((s) => [
      ...(s.clip ? [s.clip.file, s.clip.poster] : []),
      ...(s.sound ? [s.sound.file] : []),
    ]),
  ),
];

type Patch = Record<string, unknown>;

const NAMED_COLORS: Readonly<Record<string, string>> = { white: '#ffffff', black: '#000000' };

/** A color as a step says it: the brand kit's (followed from then on, once the kit has one), a name, or hex. */
function colorOf(
  said: string,
  kit: BrandKit,
  refuse: (why: string) => never,
): { color: string; from?: 'brand' } {
  const t = said.trim().toLowerCase();
  if (t === 'brand') return { color: brandColorOf(kit), ...(kit.color ? { from: 'brand' } : {}) };
  const hex = NAMED_COLORS[t] ?? designColorOf(t);
  if (!hex || !isDesignColor(hex)) return refuse(W.notAColor(said.trim()));
  // The kit's own color, said as hex, follows the kit too: as the editor's color picker has it.
  return { color: hex, ...(kit.color && hex === kit.color ? { from: 'brand' } : {}) };
}

const isNone = (said: string): boolean =>
  ['none', 'no', 'clear', ''].includes(said.trim().toLowerCase());

/**
 * A font as a step says it: the brand kit's or its heading font (followed, once the kit has one), or one of the list's
 * by name.
 */
function fontOf(
  said: string,
  kit: BrandKit,
  refuse: (why: string) => never,
): { font: string; from?: 'brand' | 'heading' } {
  const t = said.trim();
  if (t.toLowerCase() === 'brand')
    return { font: brandFontOf(kit), ...(kit.font ? { from: 'brand' } : {}) };
  if (t.toLowerCase() === 'heading')
    return {
      font: brandHeadingFontOf(kit),
      ...(kit.headingFont || kit.font ? { from: 'heading' } : {}),
    };
  const own = [kit.font, kit.headingFont].find(
    (f): f is string => !!f && f.toLowerCase() === t.toLowerCase() && isFontName(f),
  );
  const known = DESIGN_FONTS.find((f) => f.toLowerCase() === t.toLowerCase()) ?? own ?? null;
  if (!known) return refuse(W.notAFont(t, DESIGN_FONTS.slice(0, 8)));
  // The kit's own font, said by name, follows the kit too: as the editor's font list has it.
  if (kit.headingFont && known === brandHeadingFontOf(kit)) return { font: known, from: 'heading' };
  return { font: known, ...(kit.font && known === brandFontOf(kit) ? { from: 'brand' } : {}) };
}

/** An icon as a step says it: its own key, or the first the set finds for the word. */
function iconOf(said: string, refuse: (why: string) => never): string {
  const t = said.trim().toLowerCase();
  const found = designIcon(t)?.key ?? findDesignIcons(t)[0]?.key;
  return (
    found ??
    refuse(
      W.noIcon(
        said.trim(),
        ['phone', 'check', 'star', 'house', 'calendar', 'heart'].map(designIconName),
      ),
    )
  );
}

/** A graphic by its key, or by a word for what it shows: the best one that word finds. */
function graphicOf(said: string, refuse: (why: string) => never): string {
  const t = said.trim().toLowerCase();
  const found = designGraphic(t)?.key ?? findDesignGraphics(t)[0]?.key;
  return (
    found ??
    refuse(
      W.noGraphic(
        said.trim(),
        ['seal-burst', 'ribbon', 'wavy-line', 'blob', 'sparkles', 'laurel'].map(designGraphicName),
      ),
    )
  );
}

/** The parts of a step that only a chart has, and the ones only a table has. Both have `ink`. */
const CHART_KEYS = [
  'chart',
  'data',
  'of',
  'many',
  'names',
  'numbers',
  'before',
  'after',
  'scale',
] as const;
const TABLE_KEYS = ['table', 'cells', 'header', 'side', 'stripes', 'lines', 'aligns'] as const;
/** What changes how tall a table's words come out: its words, their size and font, what's bold, and its box. */
const TABLE_TALL_KEYS = ['cells', 'size', 'font', 'header', 'side', 'width', 'height'] as const;

/**
 * A chart's names and numbers as a step may leave them: a list has at least one, a one-number kind exactly one, only
 * a one-number kind is out of anything, and dots count out of a whole number that isn't too many to read. `of` is as
 * a step says it: 0 is out of nothing said, a percent again.
 */
function chartChecked(
  kind: ChartKind,
  data: readonly ChartPoint[],
  of: number | undefined,
  refuse: (why: string) => never,
): void {
  if (!data.length) refuse(W.chartDataNeeded);
  if (isOneNumber(kind) && data.length !== 1) refuse(W.chartOneNumber(CHART_NAMES[kind]));
  if (!isOneNumber(kind) && of !== undefined) refuse(W.chartOfNotHere(CHART_NAMES[kind]));
  if (kind === 'dots' && of && (!Number.isInteger(of) || of > CHART_DOTS_MOST))
    refuse(W.chartDotsOf(CHART_DOTS_MOST));
}

/**
 * A table's words as a step may leave them: every row as long as the first, and a place said for no more columns
 * than it has.
 */
function tableChecked(
  cells: TableCells,
  aligns: readonly TableAlign[] | undefined,
  refuse: (why: string) => never,
): void {
  const first = cells[0]?.length ?? 0;
  if (!first) refuse(W.tableCellsNeeded);
  cells.forEach((row, i) => {
    if (row.length !== first) refuse(W.tableUneven(first, i + 1, row.length));
  });
  if (aligns && aligns.length > first) refuse(W.tableAlignsMany(first, aligns.length));
}

/** The parts of a step that only a video clip has. */
const CLIP_KEYS = ['clipFrom', 'clipTo', 'clipAgain'] as const;

/** About how tall a box of words comes out, in the page's units: a bent one as tall as its arc's frame. */
export function wordsTall(l: Extract<DesignLayer, { kind: 'text' }>): number {
  const bend = bendOf(l.width, l);
  const lines = wordsLines(l.text || ' ', bend ? wrapAt(bend) : l.width, {
    size: l.size,
    font: l.font,
    weight: l.weight,
    spacing: l.spacing,
  });
  const tall = lines * l.size * l.lineHeight;
  return tidy(bend ? bentTall(bend, tall) : tall);
}

const tallOf = (l: DesignLayer): number => (l.kind === 'text' ? wordsTall(l) : l.height);

/** The parts of a step that say a thing's 3D. */
const THREE_D_KEYS = [
  'threeD',
  'threeDDepth',
  'threeDTurn',
  'threeDTilt',
  'threeDColor',
  'threeDShadow',
] as const;

/** The parts of a step that say how words look. */
const TYPE_KEYS = [
  'size',
  'bold',
  'italic',
  'underline',
  'align',
  'lineHeight',
  'spacing',
] as const;

/**
 * What a step asks of one thing, as a change to it, and what that change is called. A part that doesn't belong to
 * its kind of thing refuses the step: a picture has no font.
 */
function patchFor(
  l: DesignLayer,
  s: DesignStep,
  ctx: StepsContext,
  refuse: (why: string) => never,
): { patch: Patch; parts: string[] } {
  const patch: Patch = {};
  const parts: string[] = [];
  const not = (what: string): never =>
    refuse(
      l.kind === 'text'
        ? W.notForWords(what)
        : isEmptyFrame(l)
          ? W.notForFrame(what)
          : l.kind === 'shape'
            ? W.notForShape(what)
            : l.kind === 'icon'
              ? W.notForIcon(what)
              : l.kind === 'qr'
                ? W.notForQr(what)
                : l.kind === 'graphic'
                  ? W.notForGraphic(what)
                  : l.kind === 'chart'
                    ? W.notForChart(what)
                    : l.kind === 'table'
                      ? W.notForTable(what)
                      : l.kind === 'image' && l.picture.from === 'clip'
                        ? W.notForClip(what)
                        : W.notForPicture(what),
    );

  if (s.text !== undefined) {
    if (l.kind !== 'text') not('words');
    patch.text = s.text;
    parts.push(W.newWords(s.text));
  }
  if (s.font !== undefined) {
    if (l.kind !== 'text' && l.kind !== 'chart' && l.kind !== 'table') not('font');
    const f = fontOf(s.font, ctx.kit, refuse);
    patch.font = f.font;
    patch.fontFrom = f.from;
    parts.push(W.parts.font);
  }
  if (l.kind === 'table' && TYPE_KEYS.some((k) => s[k] !== undefined)) {
    // A table's words have a size, and that's all: its heading and its side are what's bold, and its columns line up.
    if (TYPE_KEYS.some((k) => k !== 'size' && s[k] !== undefined))
      not('bold, italic, underline, spacing or align of its own: aligns lines up its columns');
    patch.size = tidy(Math.min(TABLE_SIZE_MOST, Math.max(TABLE_SIZE_LEAST, s.size!)));
    parts.push(W.parts.type);
  } else if (TYPE_KEYS.some((k) => s[k] !== undefined)) {
    if (l.kind !== 'text') not('words to set in bold, line up or resize');
    if (s.size !== undefined) patch.size = tidy(s.size);
    if (s.italic !== undefined) patch.italic = s.italic;
    if (s.underline !== undefined) patch.underline = s.underline;
    if (s.align !== undefined) patch.align = s.align;
    if (s.lineHeight !== undefined) patch.lineHeight = s.lineHeight;
    if (s.spacing !== undefined) patch.spacing = s.spacing;
    parts.push(W.parts.type);
  }
  if (l.kind === 'text' && (s.bold !== undefined || patch.font !== undefined)) {
    // A font is never left in a weight it lacks.
    const font = (patch.font as string | undefined) ?? l.font;
    patch.weight = nearestWeight(font, s.bold === undefined ? l.weight : s.bold ? 700 : 400);
  }
  // An empty frame is a place for a picture, in the one pale color that says so.
  if (
    isEmptyFrame(l) &&
    [s.color, s.fill, s.outline, s.outlineWidth].some((said) => said !== undefined)
  )
    not('color or outline of its own');
  if (s.color !== undefined) {
    if (l.kind === 'image') not('color');
    const c = colorOf(s.color, ctx.kit, refuse);
    if (
      l.kind === 'text' ||
      l.kind === 'icon' ||
      l.kind === 'qr' ||
      l.kind === 'graphic' ||
      l.kind === 'chart' ||
      l.kind === 'table'
    ) {
      patch.color = c.color;
      patch.colorFrom = c.from;
    } else if (l.kind === 'shape' && l.shape === 'line') {
      patch.stroke = c.color;
      patch.strokeFrom = c.from;
    } else {
      patch.fill = c.color;
      patch.fillFrom = c.from;
    }
    parts.push(W.parts.color);
  }
  if (s.fill !== undefined) {
    if (l.kind !== 'shape' && l.kind !== 'qr') not('fill');
    const c = isNone(s.fill) ? null : colorOf(s.fill, ctx.kit, refuse);
    if (l.kind === 'qr') patch.background = c?.color ?? null;
    else {
      patch.fill = c?.color ?? null;
      patch.fillFrom = c?.from;
    }
    parts.push(W.parts.fill);
  }
  if (s.outline !== undefined || s.outlineWidth !== undefined) {
    if (l.kind !== 'shape') not('outline');
    if (s.outline !== undefined) {
      const c = isNone(s.outline) ? null : colorOf(s.outline, ctx.kit, refuse);
      patch.stroke = c?.color ?? null;
      patch.strokeFrom = c?.from;
      // An outline asked for by its color alone gets a width that shows.
      if (c && s.outlineWidth === undefined && l.kind === 'shape' && l.strokeWidth <= 0)
        patch.strokeWidth = Math.max(
          2,
          Math.round(Math.min(ctx.page.width, ctx.page.height) * 0.006),
        );
      if (!c) patch.strokeWidth = 0;
    }
    if (s.outlineWidth !== undefined) patch.strokeWidth = tidy(s.outlineWidth);
    parts.push(W.parts.outline);
  }
  if (s.radius !== undefined) {
    if (l.kind !== 'shape' && l.kind !== 'image') not('corners');
    patch.radius = tidy(s.radius);
    parts.push(W.parts.corners);
  }
  if (s.pictureId !== undefined) {
    if (l.kind !== 'image') not('picture to swap');
    const picture = ctx.pictures.get(s.pictureId) ?? refuse(W.noPicture);
    // The new picture in the old one's place: as wide, in its own shape. A frame keeps its own box.
    patch.picture = picture;
    patch.pictureFrom = undefined;
    if (s.width === undefined && s.height === undefined && l.kind === 'image' && !l.inFrame)
      patch.height = tidy(Math.max(1, (l.width * picture.height) / picture.width));
    parts.push(W.parts.picture);
  }
  if (s.icon !== undefined) {
    if (l.kind !== 'icon') not('icon to swap');
    patch.icon = iconOf(s.icon, refuse);
    parts.push(W.parts.icon);
  }
  if (s.graphic !== undefined) {
    if (l.kind !== 'graphic') not('graphic to swap');
    // The new one in the old one's place: as wide, in its own shape, its other colors its own again.
    Object.assign(
      patch,
      graphicSwapped(l as Extract<DesignLayer, { kind: 'graphic' }>, graphicOf(s.graphic, refuse)),
    );
    parts.push(W.parts.graphic);
  }
  if (s.color2 !== undefined || s.color3 !== undefined) {
    if (l.kind !== 'graphic') not('second or third color');
    const now = (patch.graphic as string | undefined) ?? (l as { graphic: string }).graphic;
    const has = graphicColors(now);
    const asked = s.color3 !== undefined ? 3 : 2;
    if (asked > has) refuse(W.graphicColors(designGraphicName(now), has));
    // Kept as picked: only a graphic's main color follows the brand kit.
    if (s.color2 !== undefined) patch.color2 = colorOf(s.color2, ctx.kit, refuse).color;
    if (s.color3 !== undefined) patch.color3 = colorOf(s.color3, ctx.kit, refuse).color;
    parts.push(W.parts.colors);
  }
  if (CHART_KEYS.some((k) => s[k] !== undefined) && l.kind !== 'chart')
    not('names, numbers or other parts of a chart');
  if (TABLE_KEYS.some((k) => s[k] !== undefined) && l.kind !== 'table')
    not('cells, heading or other parts of a table');
  if (s.ink !== undefined && l.kind !== 'chart' && l.kind !== 'table')
    not('ink: that’s the color of a chart’s or a table’s words');
  if (l.kind === 'chart' && (s.ink !== undefined || CHART_KEYS.some((k) => s[k] !== undefined))) {
    const chart = l;
    // Another kind first: the names and numbers said with it are the new kind's.
    const swapped = s.chart !== undefined && s.chart !== chart.chart;
    if (swapped) {
      Object.assign(patch, chartSwapped(chart, s.chart!));
      parts.push(W.parts.chart);
    }
    const kind = swapped ? s.chart! : chart.chart;
    if (s.data !== undefined) patch.data = s.data.map((p) => ({ ...p }));
    // Out of 0 is out of nothing said: a bar and a ring say a percent again, and dots are out of ten.
    if (s.of !== undefined) patch.of = s.of || undefined;
    if (swapped || s.data !== undefined || s.of !== undefined) {
      chartChecked(
        kind,
        (patch.data as ChartPoint[] | undefined) ?? chart.data,
        s.of ?? ('of' in patch ? (patch.of as number | undefined) : chart.of),
        refuse,
      );
      if (s.data !== undefined || s.of !== undefined) parts.push(W.parts.numbers);
    }
    if (s.ink !== undefined) {
      // Kept as picked: only a chart's main color follows the brand kit.
      patch.ink = colorOf(s.ink, ctx.kit, refuse).color;
      parts.push(W.parts.colors);
    }
    if (s.many !== undefined) {
      patch.many = s.many || undefined;
      if (s.ink === undefined) parts.push(W.parts.colors);
    }
    if ([s.names, s.numbers, s.before, s.after, s.scale].some((said) => said !== undefined)) {
      if (s.names !== undefined) patch.names = s.names;
      if (s.numbers !== undefined) patch.numbers = s.numbers;
      if (s.before !== undefined) patch.before = s.before || undefined;
      if (s.after !== undefined) patch.after = s.after || undefined;
      if (s.scale !== undefined) patch.scale = s.scale === 1 ? undefined : s.scale;
      parts.push(W.parts.shows);
    }
  }
  if (l.kind === 'table' && (s.ink !== undefined || TABLE_KEYS.some((k) => s[k] !== undefined))) {
    if (s.cells !== undefined) {
      patch.cells = s.cells.map((row) => [...row]);
      parts.push(W.parts.cells);
    }
    const cells = (patch.cells as TableCells | undefined) ?? l.cells;
    if (s.aligns !== undefined) patch.aligns = s.aligns.length ? [...s.aligns] : undefined;
    else if (s.cells !== undefined && l.aligns)
      // Fewer columns: the places said for the ones that went are dropped.
      patch.aligns = l.aligns.slice(0, tableSize(cells).cols);
    if (s.cells !== undefined || s.aligns !== undefined) tableChecked(cells, s.aligns, refuse);
    // A ready-made look first: a part said with it changes that part of it.
    const look = s.table === undefined ? null : tableLook(s.table);
    if (look) {
      patch.header = look.header;
      patch.side = look.side || undefined;
      patch.stripes = look.stripes || undefined;
      patch.lines = look.lines;
    }
    if (s.header !== undefined) patch.header = s.header;
    if (s.side !== undefined) patch.side = s.side || undefined;
    if (s.stripes !== undefined) patch.stripes = s.stripes || undefined;
    if (s.lines !== undefined) patch.lines = s.lines;
    if (
      [s.table, s.header, s.side, s.stripes, s.lines, s.aligns].some((said) => said !== undefined)
    )
      parts.push(W.parts.tableLook);
    if (s.ink !== undefined) {
      // Kept as picked: only a table's own color follows the brand kit.
      patch.ink = colorOf(s.ink, ctx.kit, refuse).color;
      parts.push(W.parts.colors);
    }
  }
  if (s.link !== undefined) {
    if (l.kind !== 'qr') not('link');
    patch.link = qrLinkOf(s.link) || refuse(W.linkNeeded);
    parts.push(W.parts.link);
  }
  if (s.effect !== undefined || s.effectColor !== undefined || s.effectAmount !== undefined) {
    if (l.kind !== 'text') not('effect');
    const text = l as Extract<DesignLayer, { kind: 'text' }>;
    if (s.effect === 'none') patch.effect = undefined;
    else {
      const kind = s.effect ?? text.effect?.kind ?? refuse(W.nothingToChange);
      const words = (patch.color as string | undefined) ?? text.color;
      const was = text.effect?.kind === kind ? text.effect : newEffect(kind, words);
      const c = s.effectColor === undefined ? null : colorOf(s.effectColor, ctx.kit, refuse);
      const { colorFrom: _was, ...plain } = was;
      const effect: TextEffect = {
        ...plain,
        ...(c ? { color: c.color } : was.colorFrom ? { colorFrom: was.colorFrom } : {}),
        ...(c?.from ? { colorFrom: c.from } : {}),
        ...(s.effectAmount === undefined ? {} : { amount: s.effectAmount }),
      };
      patch.effect = effect;
    }
    parts.push(W.parts.effect);
  }
  if (THREE_D_KEYS.some((k) => s[k] !== undefined)) {
    if (!takesThreeD(l)) not('3D: that’s for words, and for any shape but a line or a frame');
    const thing = l as Extract<DesignLayer, { kind: 'text' | 'shape' }>;
    const said = THREE_D_KEYS.filter((k) => k !== 'threeD' && s[k] !== undefined);
    if (s.threeD === false) {
      if (said.length) refuse(W.threeDOff);
      patch.threeD = undefined;
    } else {
      // An effect asked for in the same step would be taken off again by this: one or the other.
      if (l.kind === 'text' && s.effect !== undefined && s.effect !== 'none')
        refuse(W.threeDOrEffect);
      const was = thing.threeD ?? newThreeD();
      const side =
        s.threeDColor === undefined
          ? was.color
          : isNone(s.threeDColor)
            ? undefined
            : colorOf(s.threeDColor, ctx.kit, refuse).color;
      const { color: _was, ...plain } = was;
      const threeD: ThreeD = {
        ...plain,
        ...(s.threeDDepth === undefined ? {} : { depth: s.threeDDepth }),
        ...(s.threeDTurn === undefined ? {} : { turn: s.threeDTurn }),
        ...(s.threeDTilt === undefined ? {} : { tilt: s.threeDTilt }),
        ...(s.threeDShadow === undefined ? {} : { shadow: s.threeDShadow }),
        ...(side ? { color: side } : {}),
      };
      patch.threeD = threeD;
      // Words in 3D show without an effect.
      if (l.kind === 'text' && l.effect) patch.effect = undefined;
    }
    parts.push(W.parts.threeD);
  } else if (l.kind === 'text' && l.threeD && patch.effect) {
    // An effect on words in 3D makes them flat again: one or the other shows.
    patch.threeD = undefined;
  }
  if (s.frame !== undefined) {
    if (isEmptyFrame(l)) {
      // An empty frame is the shape itself; only a box has corners to round.
      patch.shape = frameShapeOf(s.frame);
      if (s.frame !== 'box' && s.radius === undefined) patch.radius = 0;
    } else {
      if (l.kind !== 'image') not('frame');
      patch.frame = s.frame === 'box' ? undefined : s.frame;
    }
    parts.push(W.parts.frame);
  }
  if (s.crop !== undefined) {
    if (l.kind !== 'image') not('part to show');
    const image = l as Extract<DesignLayer, { kind: 'image' }>;
    if (image.inFrame) {
      // A frame shows as much of its picture as fits: only "all of it, from its middle" is left to say.
      if (s.crop !== 'whole') refuse(W.frameCrop);
      patch.crop = undefined;
    } else {
      const picture = (patch.picture as DesignPicture | undefined) ?? image.picture;
      const ratio = s.crop === 'whole' ? null : cropShapeRatio(s.crop, picture);
      // From the picture as it is after a swap: whole, in its own shape.
      const from = patch.picture
        ? { ...image, crop: undefined, height: (patch.height as number) ?? image.height }
        : image;
      Object.assign(patch, cropped(from, ratio === null ? null : cropInShape(picture, ratio)));
    }
    parts.push(W.parts.crop);
  } else if (patch.picture && l.kind === 'image' && l.crop) {
    // A new picture shows whole: the old one's crop was of the old one.
    patch.crop = undefined;
  }
  if (s.width !== undefined || s.height !== undefined) {
    if (l.kind === 'text') {
      if (s.height !== undefined && s.width === undefined)
        not('height to set: it’s as tall as its words need');
      patch.width = tidy(s.width!);
    } else if (l.kind === 'image' && l.inFrame) {
      // A frame is any shape it's made, unless it's told to keep the one it has; then the width decides.
      if (s.lockRatio ?? !!l.lockRatio) {
        const width = s.width ?? (s.height! * l.width) / l.height;
        patch.width = tidy(Math.max(1, width));
        patch.height = tidy(Math.max(1, (width * l.height) / l.width));
      } else {
        if (s.width !== undefined) patch.width = tidy(s.width);
        if (s.height !== undefined) patch.height = tidy(s.height);
      }
    } else if (l.kind === 'image') {
      // A picture keeps the shape of the part that shows: the side given decides, the width when both are.
      const picture = (patch.picture as DesignPicture | undefined) ?? l.picture;
      const shape =
        patch.width !== undefined && patch.height !== undefined && s.crop !== undefined
          ? (patch.width as number) / (patch.height as number)
          : l.crop && !patch.picture
            ? l.width / l.height
            : picture.width / picture.height;
      const width = s.width ?? s.height! * shape;
      patch.width = tidy(Math.max(1, width));
      patch.height = tidy(Math.max(1, width / shape));
    } else if (l.kind === 'icon' || l.kind === 'qr') {
      // Square, whichever side is given.
      const side = tidy(s.width ?? s.height!);
      patch.width = side;
      patch.height = side;
    } else if (l.kind === 'graphic' || l.kind === 'chart' || l.kind === 'table') {
      // One that keeps its shape has its other side worked out, from the graphic or the kind of chart it is by now,
      // or the rows a table has by now; the width decides.
      const keeps = s.lockRatio ?? (patch.graphic ? !!patch.lockRatio : !!l.lockRatio);
      const wide = (patch.width as number | undefined) ?? l.width;
      const tall = (patch.height as number | undefined) ?? l.height;
      if (keeps) {
        const width = s.width ?? (s.height! * wide) / tall;
        patch.width = tidy(Math.max(1, width));
        patch.height = tidy(Math.max(1, (width * tall) / wide));
        if (l.kind === 'table' && s.size === undefined) {
          // A table that keeps its shape is made bigger or smaller words and all, as its corner handle makes it.
          const size = (l.size * (patch.width as number)) / wide;
          patch.size = tidy(Math.min(TABLE_SIZE_MOST, Math.max(TABLE_SIZE_LEAST, size)));
        }
      } else {
        if (s.width !== undefined) patch.width = tidy(s.width);
        if (s.height !== undefined) patch.height = tidy(s.height);
      }
    } else {
      if (s.width !== undefined) patch.width = tidy(s.width);
      if (s.height !== undefined) {
        patch.height = tidy(s.height);
        if (l.shape === 'line') patch.strokeWidth = tidy(s.height);
      }
    }
    parts.push(W.parts.size);
  }
  if (s.curve !== undefined && (s.wave !== undefined || s.waves !== undefined))
    refuse(W.curveOrWave);
  if (s.curve !== undefined) {
    if (l.kind !== 'text') not('words to curve');
    const now = { ...l, ...patch } as Extract<DesignLayer, { kind: 'text' }>;
    // Bent as the editor's slider bends it: its lines keep their room and it keeps its place. A width said in the
    // same step is the bent box's own, so it stands.
    const bent = curvedTo(now, s.curve, MIN_TEXT_WIDTH);
    Object.assign(
      patch,
      s.width === undefined ? bent : { curve: bent.curve, wave: bent.wave, waves: bent.waves },
    );
    parts.push(W.parts.curve);
  }
  if (s.wave !== undefined || s.waves !== undefined) {
    if (l.kind !== 'text') not('words to make wavy');
    const now = { ...l, ...patch } as Extract<DesignLayer, { kind: 'text' }>;
    // How many waves, said alone, is for words that are wavy already.
    const wave = s.wave ?? waveOf(now.wave);
    if (!wave && s.wave === undefined) refuse(W.notWavy);
    const bent = wavyTo(now, wave, s.waves, MIN_TEXT_WIDTH);
    Object.assign(
      patch,
      s.width === undefined ? bent : { curve: bent.curve, wave: bent.wave, waves: bent.waves },
    );
    parts.push(W.parts.wave);
  }
  if (s.rotation !== undefined) {
    // Turned about its middle, as the editor's handle and its Angle box turn it, so it stays where it is on the
    // page. A place given in the same step wins, further down.
    const now = { ...l, ...patch } as DesignLayer;
    const height = now.kind === 'shape' && now.shape === 'line' ? 0 : tallOf(now);
    Object.assign(
      patch,
      turnedAboutMiddle(
        { x: l.x, y: l.y, width: now.width, height, rotation: l.rotation },
        s.rotation,
      ),
    );
    parts.push(W.parts.turn);
  }
  if (s.opacity !== undefined) {
    patch.opacity = s.opacity;
    parts.push(W.parts.opacity);
  }
  if (s.locked !== undefined) {
    patch.locked = s.locked;
    parts.push(W.parts.lock);
  }
  if (s.lockX !== undefined || s.lockY !== undefined || s.lockTurn !== undefined) {
    // Kept only while it's held: a thing let go has no mark of it.
    if (s.lockX !== undefined) patch.lockX = s.lockX || undefined;
    if (s.lockY !== undefined) patch.lockY = s.lockY || undefined;
    if (s.lockTurn !== undefined) patch.lockTurn = s.lockTurn || undefined;
    parts.push(W.parts.held);
  }
  if (s.lockRatio !== undefined) {
    if (
      l.kind !== 'graphic' &&
      l.kind !== 'chart' &&
      l.kind !== 'table' &&
      !isFilledFrame(l) &&
      (l.kind !== 'shape' || l.shape === 'line')
    )
      not(
        'shape to keep or let go: a box, a circle, a graphic, a chart, a table or a frame has, and a picture always keeps its own',
      );
    patch.lockRatio = s.lockRatio || undefined;
    parts.push(W.parts.ratio);
  }
  if (l.kind === 'table' && TABLE_TALL_KEYS.some((k) => k in patch)) {
    // As tall as its words need by now, and as airy as it was: by a guess at how wide words come out, which the
    // editor's own pen says exactly the next time the table is changed there.
    const now = { ...l, ...patch } as TableLayer;
    const height = tableHeightAfter(l, now);
    if (height !== now.height) patch.height = height;
  }
  if (s.x !== undefined) patch.x = tidy(s.x);
  if (s.y !== undefined) patch.y = tidy(s.y);
  if (s.x !== undefined || s.y !== undefined || s.lineUp !== undefined) parts.push(W.parts.place);
  if (
    s.comeIn !== undefined ||
    s.startAt !== undefined ||
    s.whileShown !== undefined ||
    s.goOut !== undefined ||
    s.pace !== undefined ||
    s.comeInFor !== undefined ||
    s.goOutAt !== undefined ||
    s.goOutFor !== undefined ||
    s.ramp !== undefined
  ) {
    const change: MotionChange = {
      ...(s.comeIn !== undefined ? { in: s.comeIn === 'none' ? null : s.comeIn } : {}),
      ...(s.startAt !== undefined ? { at: s.startAt } : {}),
      ...(s.whileShown !== undefined
        ? { loop: s.whileShown === 'none' ? null : s.whileShown }
        : {}),
      ...(s.goOut !== undefined ? { out: s.goOut === 'none' ? null : s.goOut } : {}),
      ...(s.pace !== undefined ? { pace: s.pace } : {}),
      // 0 isn't a time: it puts the way's own back.
      ...(s.comeInFor !== undefined ? { inFor: s.comeInFor || null } : {}),
      ...(s.goOutAt !== undefined ? { outAt: s.goOutAt || null } : {}),
      ...(s.goOutFor !== undefined ? { outFor: s.goOutFor || null } : {}),
      ...(s.ramp !== undefined ? { ramp: s.ramp === 'own' ? null : s.ramp } : {}),
    };
    const motion = motionChanged(l, change);
    // A time, a pace or a ramp with nothing to time says nothing, and would be dropped without a word.
    if (s.startAt !== undefined && !motion?.in) refuse(W.startNeedsIn);
    if (s.pace !== undefined && !motion) refuse(W.paceNeedsMotion);
    if (s.comeInFor && !motion?.in) refuse(W.inForNeedsIn);
    if ((s.goOutAt || s.goOutFor) && !motion?.out)
      refuse(W.outNeedsOut(s.goOutAt ? 'goOutAt' : 'goOutFor'));
    if (s.ramp !== undefined && s.ramp !== 'own' && !(motion?.in || motion?.out))
      refuse(W.rampNeedsWay);
    patch.motion = motion;
    parts.push(W.parts.motion);
  }
  if (CLIP_KEYS.some((k) => s[k] !== undefined)) {
    if (l.kind !== 'image' || l.picture.from !== 'clip')
      return not('part that plays: clipFrom, clipTo and clipAgain are for a video clip');
    // A picture swapped in takes the clip's place, so there's no clip left to cut.
    if (patch.picture) refuse(W.clipSwapped);
    const clip = l.picture;
    const latest = Math.round((clip.seconds - CLIP_PLAYS_LEAST) * 100) / 100;
    if (s.clipFrom !== undefined && s.clipFrom > latest + 1e-9)
      refuse(
        W.clipFromPast(secondsShown(clip.seconds), secondsShown(s.clipFrom), secondsShown(latest)),
      );
    // Where it stops is after where it starts, as that is once this step is done, and inside the clip.
    const from = s.clipFrom ?? clip.start ?? 0;
    const stops = s.clipTo || (s.clipFrom !== undefined ? clip.end : undefined);
    if (stops !== undefined) {
      const soonest = Math.round((from + CLIP_PLAYS_LEAST) * 100) / 100;
      if (stops > clip.seconds + 1e-9 || stops < soonest - 1e-9)
        refuse(
          W.clipToOut(
            secondsShown(clip.seconds),
            secondsShown(from),
            secondsShown(soonest),
            s.clipTo ? 'clipTo' : 'clipFrom',
          ),
        );
    }
    // Set last: a crop or a size said in the same step is worked out from the picture it still is.
    patch.picture = clipChanged(clip, {
      ...(s.clipFrom !== undefined ? { start: s.clipFrom } : {}),
      // 0 isn't somewhere to stop: it puts the clip's own end back.
      ...(s.clipTo !== undefined ? { end: s.clipTo || null } : {}),
      ...(s.clipAgain !== undefined ? { again: s.clipAgain } : {}),
    });
    parts.push(W.parts.clip);
  }
  return { patch, parts };
}

/** A thing lined up on the page, as it is after its other changes. */
function linedUp(l: DesignLayer, how: NonNullable<DesignStep['lineUp']>, page: PageSize): Patch {
  const box = turnedBox(l.x, l.y, l.width, tallOf(l), l.rotation);
  const { dx, dy } = alignOnPage(box, page, how);
  return { x: tidy(l.x + dx), y: tidy(l.y + dy) };
}

/** What a step says is written before and after a chart's numbers, for the line that says what was added. */
const unitsOf = (s: DesignStep): { before?: string; after?: string } => ({
  ...(s.before ? { before: s.before } : {}),
  ...(s.after ? { after: s.after } : {}),
});

const thingOf = (doc: DesignDoc, id: string): DesignLayer | null => {
  for (const p of doc.pages) for (const l of p.layers) if (l.id === id) return l;
  return null;
};

/**
 * Does the steps in order and answers the drawing they leave, what each did, and what they added. Throws
 * `StepRefused` at the first step that can't be done; the drawing given is never changed.
 */
export function applySteps(
  start: DesignDoc,
  ctx: StepsContext,
  steps: readonly DesignStep[],
): StepsDone {
  let doc = start;
  const said: string[] = [];
  const added: StepsDone['added'] = [];

  steps.forEach((s, i) => {
    const n = i + 1;
    const refuse = (why: string): never => {
      throw new StepRefused(n, why);
    };
    const many = () => doc.pages.length;
    /** What a step works with on one page: `ctx.page` is the design's, and a page may be a size of its own. */
    const on = (index: number): StepsContext => ({
      ...ctx,
      page: pageSizeOn(doc.pages[index], ctx.page),
    });
    /** The page a step is about: the one it names, else the first. */
    const pageAtStep = (fallback = 1): { index: number; no: number } => {
      const no = s.page ?? fallback;
      if (!doc.pages[no - 1]) refuse(W.noPage(no, many()));
      return { index: no - 1, no };
    };
    const thing = (): DesignLayer => {
      if (!s.thingId) refuse(W.thingNeeded);
      return thingOf(doc, s.thingId!) ?? refuse(W.noThing(s.thingId!));
    };
    const roomOn = (index: number): void => {
      if ((doc.pages[index]?.layers.length ?? 0) >= DESIGN_LIMITS.layers)
        refuse(W.pageFull(DESIGN_LIMITS.layers));
    };
    /**
     * Puts a new thing on a page, with whatever else the step says about it, and lines it up when asked. `used` are
     * the parts of the step that made the thing, so they aren't read again as changes to it.
     */
    const putAs = (
      layer: DesignLayer,
      index: number,
      no: number,
      line: string,
      used: Partial<DesignStep>,
    ): void => {
      roomOn(index);
      doc = withLayer(doc, layer, doc.pages[index]!.id);
      const { patch } = patchFor(
        layer,
        { ...s, text: undefined, pictureId: undefined, ...used },
        on(index),
        refuse,
      );
      if (Object.keys(patch).length) doc = withLayerChanged(doc, layer.id, patch);
      if (s.lineUp)
        doc = withLayerChanged(
          doc,
          layer.id,
          linedUp(thingOf(doc, layer.id)!, s.lineUp, on(index).page),
        );
      if (s.order) doc = withLayerMoved(doc, layer.id, s.order);
      said.push(`${line}${W.onPage(no, many())}`);
      added.push({ step: n, thingId: layer.id, page: no });
    };
    const put = (layer: DesignLayer, index: number, no: number, line: string): void =>
      putAs(layer, index, no, line, {});
    /**
     * The video clip a step names, by a thing on this design that holds it (`clipOf`). Whole again: which part of
     * it plays is each thing's own, and the step's to say.
     */
    const clipSaid = (): DesignClip => {
      if (s.clip) {
        if (s.clipOf) refuse(W.clipTwoWays);
        // A free video, as bringing it in answered it: only one whose files are this business's own, on a design.
        if (ctx.files && !(ctx.files.has(s.clip.file) && ctx.files.has(s.clip.poster)))
          refuse(W.notBroughtIn(s.clip.name));
        const { start: _start, end: _end, again: _again, ...whole } = tidyClip(s.clip);
        return whole;
      }
      if (!s.clipOf) refuse(W.clipNeeded);
      const held = thingOf(doc, s.clipOf!);
      if (held?.kind !== 'image' || held.picture.from !== 'clip')
        return refuse(W.noClip(s.clipOf!));
      const { start: _start, end: _end, again: _again, ...whole } = held.picture;
      return whole;
    };
    /** A page too short to show the part of a clip that plays is made as long as it, as the editor does. */
    const roomForClip = (layerId: string, index: number, no: number): void => {
      const put = thingOf(doc, layerId);
      if (put?.kind !== 'image' || put.picture.from !== 'clip') return;
      const part = clipPlays(put.picture).seconds;
      const own = pagePlays(doc, index);
      if (part <= own.seconds + 0.05) return;
      doc = withPageTimed(doc, doc.pages[index]!.id, {
        seconds: Math.min(PAGE_SECONDS_MOST, Math.round((part + own.lead) * 100) / 100),
      });
      said.push(W.pageChange(no, many(), [W.pageParts.seconds]));
    };
    /**
     * The picture a step names for a frame: one of Your pictures by its id, a clip the design holds, or a free photo
     * as the search answered it.
     */
    const pictureSaid = (): DesignPicture | null => {
      if (s.pictureId) return ctx.pictures.get(s.pictureId) ?? refuse(W.noPicture);
      if (s.clipOf || s.clip) return clipSaid();
      if (!s.photo) return null;
      const { alt: _alt, ...kept } = s.photo;
      return { from: 'stock', ...kept };
    };

    switch (s.do) {
      case 'add_words': {
        if (!s.text?.trim()) refuse(W.wordsNeeded);
        const { index, no } = pageAtStep();
        const look = s.look ? wordLook(s.look) : undefined;
        // Words in a look are a headline unless the step says smaller.
        const style = s.style ?? (look ? 'heading' : 'body');
        const count = doc.pages[index]!.layers.length;
        const layer = look
          ? newLookText(on(index).page, look, ctx.kit, { text: s.text!, kind: style, count })
          : newText(on(index).page, style, { text: s.text!, ...wordsStart(style, ctx.kit), count });
        put(layer, index, no, look ? W.addLook(look.name, s.text!) : W.addWords(style, s.text!));
        break;
      }
      case 'add_shape': {
        const { index, no } = pageAtStep();
        const shape = s.shape ?? 'rect';
        const said1 = s.color ?? (shape === 'line' ? s.outline : s.fill);
        const c =
          said1 && !isNone(said1)
            ? colorOf(said1, ctx.kit, refuse)
            : colorOf('brand', ctx.kit, refuse);
        const layer = newShape(
          on(index).page,
          shape,
          c.color,
          doc.pages[index]!.layers.length,
          !!c.from,
        );
        put(layer, index, no, W.addShape(shape));
        break;
      }
      case 'add_picture': {
        if (!s.pictureId) refuse(W.pictureNeeded);
        const picture = ctx.pictures.get(s.pictureId!) ?? refuse(W.noPicture);
        const { index, no } = pageAtStep();
        put(newImage(on(index).page, picture), index, no, W.addPicture);
        break;
      }
      case 'add_clip': {
        const clip = clipSaid();
        const { index, no } = pageAtStep();
        const layer = newImage(on(index).page, clip);
        putAs(layer, index, no, W.addClip(clip.name), { clipOf: undefined, clip: undefined });
        roomForClip(layer.id, index, no);
        break;
      }
      case 'add_icon': {
        if (!s.icon) refuse(W.iconNeeded);
        const icon = iconOf(s.icon!, refuse);
        const { index, no } = pageAtStep();
        const c = colorOf(s.color ?? 'brand', ctx.kit, refuse);
        const layer = newIcon(
          on(index).page,
          icon,
          c.color,
          doc.pages[index]!.layers.length,
          !!c.from,
        );
        putAs(layer, index, no, W.addIcon(designIconName(icon)), {
          icon: undefined,
          color: undefined,
        });
        break;
      }
      case 'add_graphic': {
        if (!s.graphic) refuse(W.graphicNeeded);
        const key = graphicOf(s.graphic!, refuse);
        const { index, no } = pageAtStep();
        const c = colorOf(s.color ?? 'brand', ctx.kit, refuse);
        const layer = newGraphic(
          on(index).page,
          key,
          c.color,
          doc.pages[index]!.layers.length,
          !!c.from,
        );
        putAs(layer, index, no, W.addGraphic(designGraphicName(key)), {
          graphic: undefined,
          color: undefined,
        });
        break;
      }
      case 'add_chart': {
        const kind = s.chart ?? refuse(W.chartNeeded(CHART_KINDS));
        // Its numbers are the person's own: a chart is never put down with ours standing in.
        const data = s.data ?? refuse(W.chartDataNeeded);
        chartChecked(kind, data, s.of, refuse);
        const { index, no } = pageAtStep();
        const c = colorOf(s.color ?? 'brand', ctx.kit, refuse);
        const f = fontOf(s.font ?? 'brand', ctx.kit, refuse);
        const layer: ChartLayer = {
          ...newChart(on(index).page, kind, {
            color: c.color,
            font: f.font,
            count: doc.pages[index]!.layers.length,
            data,
            of: s.of || undefined,
          }),
          ...(c.from ? { colorFrom: c.from } : {}),
          ...(f.from ? { fontFrom: f.from } : {}),
        };
        const one = isOneNumber(kind) ? chartOneNumber({ ...layer, ...unitsOf(s) }) : null;
        putAs(
          layer,
          index,
          no,
          W.addChart(
            CHART_NAMES[kind],
            data.length,
            one && `${one.number}${one.of ? ` ${one.of}` : ''}`,
          ),
          { chart: undefined, data: undefined, of: undefined, color: undefined, font: undefined },
        );
        break;
      }
      case 'add_table': {
        // Its words are the person's own: a table is never put down with ours standing in.
        const cells = s.cells ?? refuse(W.tableCellsNeeded);
        tableChecked(cells, s.aligns, refuse);
        const { index, no } = pageAtStep();
        const c = colorOf(s.color ?? 'brand', ctx.kit, refuse);
        const f = fontOf(s.font ?? 'brand', ctx.kit, refuse);
        const layer: TableLayer = {
          ...newTable(on(index).page, s.table ?? 'band', {
            color: c.color,
            font: f.font,
            count: doc.pages[index]!.layers.length,
            cells,
            ...(s.aligns?.length ? { aligns: s.aligns } : {}),
          }),
          ...(c.from ? { colorFrom: c.from } : {}),
          ...(f.from ? { fontFrom: f.from } : {}),
        };
        const { rows, cols } = tableSize(layer.cells);
        putAs(layer, index, no, W.addTable(rows, cols), {
          table: undefined,
          cells: undefined,
          aligns: undefined,
          color: undefined,
          font: undefined,
        });
        break;
      }
      case 'add_qr': {
        const link = qrLinkOf(s.link ?? '') || refuse(W.linkNeeded);
        const { index, no } = pageAtStep();
        const layer = newQr(on(index).page, link, doc.pages[index]!.layers.length);
        putAs(layer, index, no, W.addQr(link), { link: undefined });
        break;
      }
      case 'add_photo': {
        const photo = s.photo ?? refuse(W.photoNeeded);
        const { index, no } = pageAtStep();
        const { alt: _alt, ...kept } = photo;
        put(newImage(on(index).page, { from: 'stock', ...kept }), index, no, W.addPhoto(photo.by));
        break;
      }
      case 'add_frame': {
        const shape = s.shape ?? 'rect';
        if (!isFrameStarter(shape)) return refuse(W.frameNotLine);
        const { index, no } = pageAtStep();
        const picture = pictureSaid();
        const empty = newFrame(on(index).page, shape, doc.pages[index]!.layers.length);
        const frame = picture ? frameFilled(empty, picture) : empty;
        putAs(frame, index, no, W.addFrame(frameStarterName(shape), !!picture), {
          shape: undefined,
        });
        roomForClip(frame.id, index, no);
        break;
      }
      case 'add_grid': {
        const grid = (s.grid ? photoGrid(s.grid) : null) ?? refuse(W.gridNeeded(PHOTO_GRID_KEYS));
        const { index, no } = pageAtStep();
        const page = on(index).page;
        // Where it goes: the page, a little in from its edges, unless the step says. A corner said alone leaves the
        // grid running to the far edges.
        const fit = gridBoxOn(page);
        const x = s.x ?? fit.x;
        const y = s.y ?? fit.y;
        const cells = newPhotoGrid(page, grid.key, {
          x,
          y,
          width: s.width ?? Math.max(8, page.width - fit.x - x),
          height: s.height ?? Math.max(8, page.height - fit.y - y),
        });
        if (doc.pages[index]!.layers.length + cells.length > DESIGN_LIMITS.layers)
          refuse(W.pageFull(DESIGN_LIMITS.layers));
        // Its pictures, in reading order: Your pictures first, then free photos. Frames left over wait for theirs.
        const pictures: DesignPicture[] = [
          ...(s.pictureIds ?? []).map((id) => ctx.pictures.get(id) ?? refuse(W.noPicture)),
          ...(s.photos ?? []).map(({ alt: _alt, ...kept }) => ({
            from: 'stock' as const,
            ...kept,
          })),
        ];
        if (pictures.length > cells.length)
          refuse(W.gridTooMany(grid.name, cells.length, pictures.length));
        // What a step says about a grid is said of every frame in it: the rest of a step is for one thing.
        const each: DesignStep = {
          do: 'change',
          radius: s.radius,
          opacity: s.opacity,
          locked: s.locked,
        };
        const made = cells.map((cell, at) => {
          const layer = pictures[at] ? frameFilled(cell, pictures[at]) : cell;
          doc = withLayer(doc, layer, doc.pages[index]!.id);
          const { patch } = patchFor(layer, each, on(index), refuse);
          if (Object.keys(patch).length) doc = withLayerChanged(doc, layer.id, patch);
          added.push({ step: n, thingId: layer.id, page: no });
          return layer.id;
        });
        // Behind the rest, as one: its frames stay in the order they were made.
        if (s.order === 'back') for (const id of made) doc = withLayerMoved(doc, id, 'back');
        if (s.order === 'toBack')
          for (const id of [...made].reverse()) doc = withLayerMoved(doc, id, 'toBack');
        said.push(`${W.addGrid(grid.name, pictures.length)}${W.onPage(no, many())}`);
        break;
      }
      case 'group': {
        const ids = [...new Set(s.thingIds ?? [])];
        if (ids.length < 2) refuse(W.thingsNeeded);
        for (const id of ids) if (!thingOf(doc, id)) refuse(W.noThing(id));
        if (!canGroup(doc, ids)) refuse(W.cantGroup);
        const no = pageIndexOf(doc, ids[0]!) + 1;
        doc = withGroup(doc, ids);
        said.push(`${W.group(ids.length)}${W.onPage(no, many())}`);
        break;
      }
      case 'ungroup': {
        const ids = [...new Set([...(s.thingIds ?? []), ...(s.thingId ? [s.thingId] : [])])];
        if (!ids.length) refuse(W.thingsNeeded);
        for (const id of ids) if (!thingOf(doc, id)) refuse(W.noThing(id));
        const next = withoutGroup(doc, ids);
        if (next === doc) refuse(W.notGrouped);
        const freed = doc.pages
          .flatMap((p) => p.layers)
          .filter((l) => l.group && !thingOf(next, l.id)!.group).length;
        const no = pageIndexOf(doc, ids[0]!) + 1;
        doc = next;
        said.push(`${W.ungroup(freed)}${W.onPage(no, many())}`);
        break;
      }
      case 'add_logo': {
        // The main logo, or one of the kit's others by its place: only the main one is followed.
        const which = s.logo ?? 1;
        const others = ctx.kit.moreLogos ?? [];
        const logo =
          which === 1
            ? (ctx.kit.logo ?? refuse(W.noLogo))
            : (others[which - 2] ?? refuse(W.noMoreLogo(which, others.length)));
        const { index, no } = pageAtStep();
        put(
          newImage(
            on(index).page,
            { from: 'logo', path: logo.path, width: logo.width, height: logo.height },
            which === 1,
          ),
          index,
          no,
          which === 1 ? W.addLogo : W.addMoreLogo(which),
        );
        break;
      }
      case 'change': {
        const was = thing();
        const no = pageIndexOf(doc, was.id) + 1;
        // A frame filled or emptied is another kind of thing in the same place: done first, and the rest of the
        // step is said of what it is by then.
        let l = was;
        let ask = s;
        const first: string[] = [];
        // A clip the design holds goes in a frame. On anything else, add_clip puts it on the page.
        if ((s.clipOf || s.clip) && !isFrame(was)) refuse(W.clipOfFrame);
        const picture = isFrame(was) ? pictureSaid() : null;
        if (picture && isFrame(was)) {
          l = frameFilled(was, picture);
          ask = { ...s, pictureId: undefined };
          first.push(W.parts.picture);
        } else if (s.takeOut) {
          if (!isFilledFrame(was)) return refuse(isEmptyFrame(was) ? W.frameEmpty : W.notAFrame);
          l = frameEmptied(was);
          first.push(W.parts.takeOut);
        }
        if (l !== was) doc = withLayerReplaced(doc, was.id, l);
        const { patch, parts: rest } = patchFor(l, ask, on(no - 1), refuse);
        const parts = [...first, ...rest];
        if (!parts.length && !s.order) refuse(W.nothingToChange);
        if (Object.keys(patch).length) doc = withLayerChanged(doc, l.id, patch);
        if (s.lineUp)
          doc = withLayerChanged(
            doc,
            l.id,
            linedUp(thingOf(doc, l.id)!, s.lineUp, on(no - 1).page),
          );
        if (s.order) {
          doc = withLayerMoved(doc, l.id, s.order);
          parts.push(W.parts.order);
        }
        said.push(`${W.change(layerName(was), parts)}${W.onPage(no, many())}`);
        if (picture?.from === 'clip') roomForClip(l.id, no - 1, no);
        break;
      }
      case 'copy': {
        const l = thing();
        const index = pageIndexOf(doc, l.id);
        roomOn(index);
        let copy = copyOfLayer(l, on(index).page);
        // A copy of a frame with a picture said: the copy holds that one.
        const picture = isFrame(copy) ? pictureSaid() : null;
        if (picture && isFrame(copy)) copy = frameFilled(copy, picture);
        doc = withLayer(doc, copy, doc.pages[index]!.id);
        const { patch } = patchFor(
          copy,
          { ...s, thingId: undefined, ...(picture ? { pictureId: undefined } : {}) },
          on(index),
          refuse,
        );
        if (Object.keys(patch).length) doc = withLayerChanged(doc, copy.id, patch);
        said.push(`${W.copy(layerName(l))}${W.onPage(index + 1, many())}`);
        added.push({ step: n, thingId: copy.id, page: index + 1 });
        if (picture?.from === 'clip') roomForClip(copy.id, index, index + 1);
        break;
      }
      case 'remove': {
        const l = thing();
        const no = pageIndexOf(doc, l.id) + 1;
        doc = withoutLayer(doc, l.id);
        said.push(`${W.remove(layerName(l))}${W.onPage(no, many())}`);
        break;
      }
      case 'add_page': {
        if (many() >= DESIGN_LIMITS.pages) refuse(W.pagesFull(DESIGN_LIMITS.pages));
        const { index } = pageAtStep(many());
        const after = doc.pages[index]!;
        let page = newPage(after);
        if (s.background !== undefined) {
          const c = colorOf(s.background, ctx.kit, refuse);
          const { backgroundFrom: _was, ...plain } = page;
          page = { ...plain, background: c.color, ...(c.from ? { backgroundFrom: c.from } : {}) };
        }
        doc = withPage(doc, page, after.id);
        said.push(W.addPage);
        added.push({ step: n, thingId: null, page: index + 2 });
        break;
      }
      case 'copy_page': {
        if (s.page === undefined) refuse(W.pageNeeded);
        if (many() >= DESIGN_LIMITS.pages) refuse(W.pagesFull(DESIGN_LIMITS.pages));
        const { index, no } = pageAtStep();
        const from = doc.pages[index]!;
        doc = withPage(doc, copyOfPage(from), from.id);
        said.push(W.copyPage(no));
        added.push({ step: n, thingId: null, page: no + 1 });
        break;
      }
      case 'change_page': {
        const said1 = s.background ?? s.color;
        const timed = s.seconds !== undefined || s.turn !== undefined;
        if (said1 === undefined && !timed && s.comeIn === undefined) refuse(W.pageChangeNeeded);
        const { index, no } = pageAtStep();
        const id = doc.pages[index]!.id;
        const what: string[] = [];
        if (said1 !== undefined) {
          const c = colorOf(said1, ctx.kit, refuse);
          doc = withBackground(doc, c.color, !!c.from, id);
          what.push(W.pageParts.color);
        }
        if (timed) {
          if (s.turn !== undefined && s.turn !== 'none' && index === many() - 1)
            refuse(W.lastPageTurn(no));
          doc = withPageTimed(doc, id, {
            ...(s.seconds !== undefined ? { seconds: s.seconds } : {}),
            ...(s.turn !== undefined ? { turn: s.turn === 'none' ? null : s.turn } : {}),
          });
          if (s.seconds !== undefined) what.push(W.pageParts.seconds);
          if (s.turn !== undefined) what.push(W.pageParts.turn);
        }
        if (s.comeIn !== undefined) {
          if (!doc.pages[index]!.layers.length) refuse(W.pageEmpty(no, many()));
          doc = withPageAnimated(doc, id, s.comeIn === 'none' ? null : s.comeIn, on(index).page);
          what.push(W.pageParts.comeIn);
        }
        said.push(
          what.length === 1 && said1 !== undefined
            ? W.pageColor(no, many())
            : W.pageChange(no, many(), what),
        );
        break;
      }
      case 'move_page': {
        if (s.page === undefined) refuse(W.pageNeeded);
        if (!s.to) refuse(W.toNeeded);
        const { index, no } = pageAtStep();
        const by = s.to === 'earlier' ? -1 : 1;
        if (!doc.pages[index + by]) refuse(W.cantMove(no, s.to!));
        doc = withPageMoved(doc, doc.pages[index]!.id, by);
        said.push(W.movePage(no, s.to!));
        break;
      }
      case 'remove_page': {
        if (s.page === undefined) refuse(W.pageNeeded);
        const { index, no } = pageAtStep();
        if (many() < 2) refuse(W.lastPage);
        doc = withoutPage(doc, doc.pages[index]!.id);
        said.push(W.removePage(no));
        break;
      }
      case 'add_sound': {
        const brought = s.sound ?? refuse(W.soundNeeded);
        if (ctx.files && !ctx.files.has(brought.file)) refuse(W.notBroughtIn(brought.name));
        const was = doc.sound;
        // As it was brought in, played the usual way: how it's played is change_sound's to say, in a later step.
        const sound: DesignSound = tidySound({
          file: brought.file,
          name: brought.name,
          seconds: brought.seconds,
          ...(brought.stock ? { stock: brought.stock } : {}),
        });
        doc = withSound(doc, sound);
        said.push(was ? W.swapSound(was.name, sound.name) : W.addSound(sound.name));
        break;
      }
      case 'change_sound': {
        const sound = doc.sound ?? refuse(W.noSound);
        const change: SoundChange = {
          ...(s.volume !== undefined ? { volume: s.volume / 100 } : {}),
          ...(s.soundFrom !== undefined ? { from: s.soundFrom } : {}),
          // 0 isn't somewhere to stop: it puts the sound's own end back.
          ...(s.soundTo !== undefined ? { to: s.soundTo || null } : {}),
          ...(s.soundAt !== undefined ? { at: s.soundAt } : {}),
          ...(s.fadeOut !== undefined ? { fade: s.fadeOut } : {}),
          ...(s.fadeInSeconds !== undefined ? { fadeIn: s.fadeInSeconds } : {}),
          ...(s.fadeOutSeconds !== undefined ? { fadeOut: s.fadeOutSeconds } : {}),
          ...(s.playAgain !== undefined ? { again: s.playAgain } : {}),
          // Its beat: how many a minute (0 takes it off), and where the first falls, each kept when left out.
          ...(s.bpm === 0
            ? { beat: null }
            : s.bpm !== undefined || s.firstBeat !== undefined
              ? {
                  beat: {
                    bpm: s.bpm ?? sound.beat?.bpm ?? 0,
                    first: s.firstBeat ?? sound.beat?.first ?? 0,
                  },
                }
              : {}),
        };
        if (s.bpm === 0) {
          if (s.firstBeat !== undefined) refuse(W.firstBeatOff);
          if (!sound.beat) refuse(W.beatAlreadyOff);
        } else if (s.bpm !== undefined && s.bpm < BEAT_BPM_LEAST) {
          refuse(W.bpmOut(BEAT_BPM_LEAST, BEAT_BPM_MOST));
        }
        if (s.firstBeat !== undefined) {
          if (s.bpm === undefined && !sound.beat) refuse(W.firstBeatNoBeat);
          if (s.firstBeat > sound.seconds + 1e-9)
            refuse(W.firstBeatPast(secondsShown(sound.seconds), secondsShown(s.firstBeat)));
        }
        const what = [
          ...new Set((Object.keys(change) as (keyof SoundChange)[]).map((k) => W.soundParts[k])),
        ];
        if (!what.length) refuse(W.soundChangeNeeded);
        // Whether it fades out is said one way: true with no time for it, or false with a time, is two answers.
        if (s.fadeOut !== undefined && s.fadeOutSeconds !== undefined)
          if (s.fadeOut !== s.fadeOutSeconds > 0) refuse(W.fadeTwoWays);
        const latest = Math.max(0, sound.seconds - SOUND_START_ROOM);
        if (s.soundFrom !== undefined && s.soundFrom > latest + 1e-9)
          refuse(
            W.soundFromPast(
              secondsShown(sound.seconds),
              secondsShown(s.soundFrom),
              secondsShown(latest),
            ),
          );
        // Where it stops is after where it starts, as that is once this step is done, and inside the sound.
        const from = s.soundFrom ?? sound.from ?? 0;
        const stops = s.soundTo || (s.soundFrom !== undefined ? sound.to : undefined);
        if (stops !== undefined) {
          const soonest = Math.round((from + SOUND_START_ROOM) * 100) / 100;
          if (stops > sound.seconds + 1e-9 || stops < soonest - 1e-9)
            refuse(
              W.soundToOut(
                secondsShown(sound.seconds),
                secondsShown(from),
                secondsShown(soonest),
                s.soundTo ? 'soundTo' : 'soundFrom',
              ),
            );
        }
        doc = withSoundChanged(doc, change);
        said.push(W.changeSound(sound.name, what));
        break;
      }
      case 'remove_sound': {
        const sound = doc.sound ?? refuse(W.noSound);
        doc = withSound(doc, null);
        said.push(W.removeSound(sound.name));
        break;
      }
    }
  });
  return { doc, said, added };
}

// ------------------------------------------------------------------------------------------------ reading one

/** A thing as the Assistant reads it: what it is, its id, where it sits and how big it is, in the page's units. */
export interface OutlineThing {
  readonly id: string;
  /** A drawn shape is said by its key: "star", "arrow", "speech-bubble". */
  readonly is:
    | 'words'
    | 'picture'
    | 'logo'
    | 'photo'
    | 'video'
    | 'icon'
    | 'graphic'
    | 'chart'
    | 'table'
    | 'qr'
    | 'frame'
    | 'box'
    | 'circle'
    | 'line'
    | DrawnShapeKey;
  readonly words?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  /** For words, a guess: they're as tall as they need. */
  readonly height: number;
  readonly font?: string;
  readonly size?: number;
  readonly bold?: boolean;
  readonly align?: string;
  readonly color?: string | null;
  readonly outline?: string;
  /** Set when its color, font or logo follows the brand kit. */
  readonly followsBrand?: true;
  readonly turned?: number;
  readonly opacity?: number;
  readonly locked?: true;
  /** The ways it's held in the editor: "x" (not left or right), "y" (not up or down), "turn", and "ratio" (it keeps its shape). */
  readonly held?: readonly ('x' | 'y' | 'turn' | 'ratio')[];
  /** The effect on words, by its key: shadow, glow, outline, block, neon and the rest (`TEXT_EFFECTS`). */
  readonly effect?: string;
  /** A shape's or words' 3D: how deep, how far turned and tipped (degrees), its shadow, and its sides' color when one was picked. */
  readonly threeD?: {
    readonly depth: number;
    readonly turn: number;
    readonly tilt: number;
    readonly shadow: number;
    readonly color?: string;
  };
  /** Which icon, by what it shows. */
  readonly icon?: string;
  /** Which graphic, by its key: seal-burst, ribbon, wavy-line and the rest. */
  readonly graphic?: string;
  /** A graphic's second and third colors, when it has them. */
  readonly color2?: string;
  readonly color3?: string;
  /** Which kind of chart, by its key: column, bar, line, area, pie, donut, funnel, progress, ring or dots. */
  readonly chart?: ChartKind;
  /** A chart's names and numbers, in the order they're drawn. */
  readonly data?: readonly ChartPoint[];
  /** What a progress bar's, ring's or dots' number is out of, when it's said. */
  readonly of?: number;
  /** A chart whose columns, bars, slices or steps each have a color of their own. */
  readonly many?: true;
  /** The color of a chart's names and numbers, or of a table's words. */
  readonly ink?: string;
  /** What a chart hides: its names, its numbers. */
  readonly hides?: readonly ('names' | 'numbers')[];
  /** What's written before and after a chart's numbers. */
  readonly before?: string;
  readonly after?: string;
  /** A table's words: its rows, top to bottom, each a list of its cells, left to right. */
  readonly cells?: TableCells;
  /** How a table's first row stands out: none (it's a row like the rest), bold, or fill (a band of the table's color). */
  readonly header?: TableHeader;
  /** A table whose first column is in bold: the names down its side. */
  readonly side?: true;
  /** A table with every other row tinted. */
  readonly stripes?: true;
  /** A table's lines: none, rows (between the rows), grid (round every cell) or box (rows, and a frame round it). */
  readonly lines?: TableLines;
  /** How each of a table's columns lines up, left to right, when one says: left, center or right. */
  readonly aligns?: readonly TableAlign[];
  /** The link a QR code opens. */
  readonly link?: string;
  /** Who took a free photo. */
  readonly by?: string;
  /**
   * A video clip (`is: 'video'`): its file's name, how long the file is in seconds, and the part of it that plays
   * when the design plays, in seconds from the clip's own start (`clipFrom` to `clipTo`; `clipTo` left out is its
   * own end). It starts with its page. `clipAgain`: it starts again when it runs out before its page does, where
   * otherwise it holds its last picture. `fileGone`: its file was deleted, so its still shows and nothing plays.
   * `freeFrom`: it's a free video, and this is the library it came from.
   */
  readonly clip?: string;
  readonly clipSeconds?: number;
  readonly clipFrom?: number;
  readonly clipTo?: number;
  readonly clipAgain?: true;
  readonly fileGone?: true;
  readonly freeFrom?: string;
  /**
   * The shape a picture is cut to, when it isn't its plain box: oval, or a drawn shape's key. A frame, empty or
   * filled, always says its own: box, oval or a key.
   */
  readonly frame?: PictureFrame;
  /** Set on a picture that sits in a frame: the frame keeps its box, and as much of the picture as fits shows. */
  readonly inFrame?: true;
  /** Set on a frame with no picture in it yet (`is: 'frame'`). */
  readonly empty?: true;
  /** Set on a picture that shows only part of itself. */
  readonly cropped?: true;
  /** Things with the same one are grouped: the editor picks and moves them as one. */
  readonly group?: string;
  /**
   * How it moves when the design plays: how it comes in (`in`), when (`at`, in seconds after its page starts) and
   * for how long (`inFor`), what it does while it shows (`loop`), how it goes out (`out`), when (`outAt`) and for
   * how long (`outFor`), how fast (`pace`) and how its speed changes on the way (`ramp`). A time left out is the
   * way's own. Left out: it's simply there.
   */
  readonly motion?: Motion;
}

export interface OutlinePage {
  readonly page: number;
  /** Said by a page with a size of its own: "Story · 1080 × 1920", and that page in its own units. */
  readonly size?: string;
  readonly width?: number;
  readonly height?: number;
  readonly color: string;
  /** How long it shows when the design plays, in seconds, when it says: a page that doesn't shows for the usual. */
  readonly seconds?: number;
  /** How it gives way to the page after it when the design plays, when it says. */
  readonly turn?: PageTurn;
  /** Back to front: the last is on top. */
  readonly things: OutlineThing[];
}

const whole = (n: number) => Math.round(n);

/** A video clip as the Assistant reads it: what `change` takes for one, in its own words. */
const clipToRead = (
  clip: DesignClip,
  gone?: ReadonlySet<string>,
): Pick<
  OutlineThing,
  'clip' | 'clipSeconds' | 'clipFrom' | 'clipTo' | 'clipAgain' | 'fileGone' | 'freeFrom'
> => {
  const plays = clipPlays(clip);
  return {
    clip: clip.name,
    clipSeconds: clip.seconds,
    clipFrom: plays.from,
    ...(plays.to < clip.seconds ? { clipTo: plays.to } : {}),
    ...(clip.again ? { clipAgain: true as const } : {}),
    ...(gone?.has(clip.file) ? { fileGone: true as const } : {}),
    ...(clip.stock ? { freeFrom: STOCK_MEDIA } : {}),
  };
};

/**
 * A design as the Assistant reads it: each page's color and the things on it, back to front, each with its id, so
 * a step can name one. Numbers are in the page's own units, rounded.
 */
export function outlineOf(doc: DesignDoc, clipsGone?: ReadonlySet<string>): OutlinePage[] {
  return doc.pages.map((p, i) => ({
    page: i + 1,
    ...(p.size ? { size: sizeWords(p.size), ...pageSizeOf(p.size) } : {}),
    color: p.background,
    ...(p.seconds ? { seconds: p.seconds } : {}),
    ...(p.turn ? { turn: p.turn } : {}),
    things: p.layers.map((l): OutlineThing => {
      const held = [
        ...(l.lockX ? (['x'] as const) : []),
        ...(l.lockY ? (['y'] as const) : []),
        ...(l.lockTurn ? (['turn'] as const) : []),
        ...((l.kind === 'shape' ||
          l.kind === 'graphic' ||
          l.kind === 'chart' ||
          l.kind === 'table' ||
          isFilledFrame(l)) &&
        l.lockRatio
          ? (['ratio'] as const)
          : []),
      ];
      const rest = {
        ...(l.rotation ? { turned: whole(l.rotation) } : {}),
        ...(l.opacity < 1 ? { opacity: l.opacity } : {}),
        ...(l.locked ? { locked: true as const } : {}),
        ...(held.length ? { held } : {}),
        ...(l.group ? { group: l.group } : {}),
        ...(l.motion ? { motion: l.motion } : {}),
      };
      const at = { id: l.id, x: whole(l.x), y: whole(l.y), width: whole(l.width) };
      if (l.kind === 'text')
        return {
          ...at,
          is: 'words',
          words: l.text,
          height: whole(wordsTall(l)),
          font: l.font,
          size: whole(l.size),
          ...(l.weight >= 600 ? { bold: true } : {}),
          align: l.align,
          color: l.color,
          ...(l.effect && !l.threeD ? { effect: l.effect.kind } : {}),
          ...threeDRead(l),
          ...(curveOf(l.curve)
            ? { curve: curveOf(l.curve) }
            : waveOf(l.wave)
              ? { wave: waveOf(l.wave), waves: wavesOf(l.waves) }
              : {}),
          ...(l.colorFrom || l.fontFrom ? { followsBrand: true as const } : {}),
          ...rest,
        };
      if (l.kind === 'image')
        return {
          ...at,
          is:
            l.picture.from === 'logo'
              ? 'logo'
              : l.picture.from === 'stock'
                ? 'photo'
                : l.picture.from === 'clip'
                  ? 'video'
                  : 'picture',
          height: whole(l.height),
          ...(l.picture.from === 'stock' ? { by: l.picture.by } : {}),
          ...(l.picture.from === 'clip' ? clipToRead(l.picture, clipsGone) : {}),
          ...(l.inFrame
            ? { inFrame: true as const, frame: frameCutOf(l) }
            : l.frame && l.frame !== 'box'
              ? { frame: l.frame }
              : {}),
          ...(l.crop ? { cropped: true as const } : {}),
          ...(l.pictureFrom ? { followsBrand: true as const } : {}),
          ...rest,
        };
      if (l.kind === 'icon')
        return {
          ...at,
          is: 'icon',
          icon: designIconName(l.icon),
          height: whole(l.height),
          color: l.color,
          ...(l.colorFrom ? { followsBrand: true as const } : {}),
          ...rest,
        };
      if (l.kind === 'graphic') {
        const inks = graphicInks(l.graphic, l.color, l.color2, l.color3);
        const has = graphicColors(l.graphic);
        return {
          ...at,
          is: 'graphic',
          graphic: l.graphic,
          height: whole(l.height),
          color: l.color,
          ...(has > 1 ? { color2: inks[1] } : {}),
          ...(has > 2 ? { color3: inks[2] } : {}),
          ...(l.colorFrom ? { followsBrand: true as const } : {}),
          ...rest,
        };
      }
      if (l.kind === 'chart') {
        const hides = [
          ...(l.names ? [] : (['names'] as const)),
          ...(l.numbers ? [] : (['numbers'] as const)),
        ];
        return {
          ...at,
          is: 'chart',
          chart: l.chart,
          data: l.data,
          ...(l.of ? { of: l.of } : {}),
          height: whole(l.height),
          color: l.color,
          ...(l.many ? { many: true as const } : {}),
          ink: l.ink,
          font: l.font,
          ...(hides.length ? { hides } : {}),
          ...(l.before ? { before: l.before } : {}),
          ...(l.after ? { after: l.after } : {}),
          ...(l.colorFrom || l.fontFrom ? { followsBrand: true as const } : {}),
          ...rest,
        };
      }
      if (l.kind === 'table')
        return {
          ...at,
          is: 'table',
          cells: l.cells,
          header: l.header,
          ...(l.side ? { side: true as const } : {}),
          ...(l.stripes ? { stripes: true as const } : {}),
          lines: l.lines,
          ...(l.aligns?.length ? { aligns: l.aligns } : {}),
          height: whole(l.height),
          color: l.color,
          ink: l.ink,
          font: l.font,
          size: whole(l.size),
          ...(l.colorFrom || l.fontFrom ? { followsBrand: true as const } : {}),
          ...rest,
        };
      if (l.kind === 'qr')
        return {
          ...at,
          is: 'qr',
          link: l.link,
          height: whole(l.height),
          color: l.color,
          ...(l.colorFrom ? { followsBrand: true as const } : {}),
          ...rest,
        };
      if (isEmptyFrame(l))
        return {
          ...at,
          is: 'frame',
          frame: frameCutOf(l),
          empty: true,
          height: whole(l.height),
          ...rest,
        };
      return {
        ...at,
        is:
          l.shape === 'rect'
            ? 'box'
            : l.shape === 'ellipse'
              ? 'circle'
              : l.shape === 'line'
                ? 'line'
                : l.shape,
        height: whole(l.height),
        color: l.shape === 'line' ? l.stroke : l.fill,
        ...(l.shape !== 'line' && l.stroke && l.strokeWidth > 0 ? { outline: l.stroke } : {}),
        ...threeDRead(l),
        ...(l.fillFrom || l.strokeFrom ? { followsBrand: true as const } : {}),
        ...rest,
      };
    }),
  }));
}

/** A thing's 3D as a design read out says it: nothing for a flat thing. */
function threeDRead(l: DesignLayer): Pick<OutlineThing, 'threeD'> {
  const threeD = threeDOf(l);
  if (!threeD) return {};
  return {
    threeD: {
      depth: threeD.depth,
      turn: threeD.turn,
      tilt: threeD.tilt,
      shadow: threeD.shadow,
      ...(threeD.color ? { color: threeD.color } : {}),
    },
  };
}

/** The most of an outline read at once, in letters as it's written out: well under what one answer holds. */
export const OUTLINE_MOST = 11_000;

const lettersOf = (v: unknown): number => JSON.stringify(v).length;

/** A design's sound as the Assistant reads it: what change_sound takes, in its own words. */
export interface SoundRead {
  readonly name: string;
  /** How long the file is, in seconds. */
  readonly seconds: number;
  /** From 0 to 100. */
  readonly volume: number;
  /** When in the design it starts, in seconds from the design's start. */
  readonly soundAt: number;
  /** Where in the sound it starts, in seconds. */
  readonly soundFrom: number;
  /** Where in the sound it stops, in seconds, when that's before its own end. */
  readonly soundTo?: number;
  readonly fadeOut: boolean;
  /** How long it takes to fade in, in seconds: 0 is none. */
  readonly fadeInSeconds: number;
  /** How long it takes to fade out, when someone said: left out, a second where it's cut short. */
  readonly fadeOutSeconds?: number;
  readonly playAgain: boolean;
  /** Its beat, when one is marked: how many a minute, and where in the sound the first falls, in seconds. */
  readonly bpm?: number;
  readonly firstBeat?: number;
  /** Its file was deleted: nothing is heard until a person adds it again, or it's taken off. */
  readonly fileGone?: true;
  /** It's a free song, and this is the library it came from. */
  readonly freeFrom?: string;
}

export const soundToRead = (sound: DesignSound, fileGone = false): SoundRead => ({
  name: sound.name,
  seconds: sound.seconds,
  volume: Math.round((sound.volume ?? 1) * 100),
  soundAt: sound.at ?? 0,
  soundFrom: sound.from ?? 0,
  ...(sound.to !== undefined ? { soundTo: sound.to } : {}),
  fadeOut: sound.fade !== false,
  fadeInSeconds: sound.fadeIn ?? 0,
  ...(sound.fade !== false && sound.fadeOut !== undefined ? { fadeOutSeconds: sound.fadeOut } : {}),
  playAgain: sound.again === true,
  ...(sound.beat ? { bpm: sound.beat.bpm, firstBeat: sound.beat.first } : {}),
  ...(fileGone ? { fileGone: true as const } : {}),
  ...(sound.stock ? { freeFrom: STOCK_MEDIA } : {}),
});

/**
 * The outline, short enough to read at once. A design with a great deal on it has its long words cut short first;
 * then the things that still don't fit are left off the end, and how many is said.
 */
export function outlineToRead(
  doc: DesignDoc,
  most = OUTLINE_MOST,
  clipsGone?: ReadonlySet<string>,
): { on: OutlinePage[]; note?: string } {
  const all = outlineOf(doc, clipsGone);
  if (lettersOf(all) <= most) return { on: all };
  const short = all.map((p) => ({
    ...p,
    things: p.things.map((t) =>
      t.words && t.words.length > 80 ? { ...t, words: `${t.words.slice(0, 79)}…` } : t,
    ),
  }));
  if (lettersOf(short) <= most) return { on: short, note: W.outlineWordsCut };
  const on: OutlinePage[] = [];
  let used = 0;
  let left = 0;
  for (const p of short) {
    const things: OutlineThing[] = [];
    for (const t of p.things) {
      const n = lettersOf(t) + 1;
      if (used + n > most) left += 1;
      else {
        things.push(t);
        used += n;
      }
    }
    on.push({ ...p, things });
  }
  return { on, note: W.outlineCut(left) };
}
