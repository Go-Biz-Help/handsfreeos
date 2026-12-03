/**
 * The sizes a design can be (docs/designstudio.md, "Sizes"): the ready ones New design offers, a size typed in, the
 * page that makes in the editor's own units, and how big its downloaded picture is. Browser-safe and pure.
 *
 * A design to post is measured in pixels and drawn at exactly that size. A design to print is measured in inches; the
 * editor lays it out at 96 units an inch (so type sizes read like a document's), and a download draws it at up to 300
 * dots an inch.
 */

export const DESIGN_UNITS = ['px', 'in'] as const;
export type DesignUnit = (typeof DESIGN_UNITS)[number];

/** Where a design is going: a screen, or paper. */
export const DESIGN_GROUPS = ['post', 'print'] as const;
export type DesignGroup = (typeof DESIGN_GROUPS)[number];

/** How many of the editor's units make an inch on a design to print. */
export const UNITS_PER_INCH = 96;

export interface DesignSize {
  readonly key: string;
  readonly name: string;
  readonly group: DesignGroup;
  readonly unit: DesignUnit;
  readonly width: number;
  readonly height: number;
}

/** The ready sizes, in the order New design shows them. A key is kept on each design, so it's never reused. */
export const DESIGN_SIZES = [
  { key: 'post', name: 'Post', group: 'post', unit: 'px', width: 1080, height: 1350 },
  { key: 'square', name: 'Square post', group: 'post', unit: 'px', width: 1080, height: 1080 },
  { key: 'story', name: 'Story', group: 'post', unit: 'px', width: 1080, height: 1920 },
  { key: 'wide', name: 'Wide post', group: 'post', unit: 'px', width: 1200, height: 630 },
  // The picture at the top of a campaign email, above its words: twice as sharp as the 600 an email is wide.
  { key: 'email', name: 'Email header', group: 'post', unit: 'px', width: 1200, height: 600 },
  { key: 'flyer', name: 'Flyer', group: 'print', unit: 'in', width: 8.5, height: 11 },
  // A letter page, like the flyer: named for what people look for when they start one each month.
  { key: 'newsletter', name: 'Newsletter', group: 'print', unit: 'in', width: 8.5, height: 11 },
  { key: 'card', name: 'Business card', group: 'print', unit: 'in', width: 3.5, height: 2 },
  { key: 'postcard', name: 'Postcard', group: 'print', unit: 'in', width: 6, height: 4 },
  { key: 'poster', name: 'Poster', group: 'print', unit: 'in', width: 18, height: 24 },
  { key: 'sign', name: 'Yard sign', group: 'print', unit: 'in', width: 24, height: 18 },
] as const satisfies readonly DesignSize[];

export type DesignSizeKey = (typeof DESIGN_SIZES)[number]['key'];
export const DESIGN_SIZE_KEYS = DESIGN_SIZES.map((s) => s.key) as [
  DesignSizeKey,
  ...DesignSizeKey[],
];

export const designSizeOf = (key: string | null | undefined): DesignSize | null =>
  DESIGN_SIZES.find((s) => s.key === key) ?? null;

/** The smallest and biggest a size typed in can be, each way. */
export const OWN_SIZE_LIMITS: Readonly<Record<DesignUnit, { min: number; max: number }>> = {
  px: { min: 100, max: 5000 },
  in: { min: 1, max: 48 },
};

/** A design's size as it's kept: its unit and how big it is in it. */
export interface DesignMeasure {
  readonly unit: DesignUnit;
  readonly width: number;
  readonly height: number;
}

/** Why a size typed in can't be used, in words for the person; null when it can. */
export function ownSizeProblem(size: DesignMeasure): string | null {
  const { min, max } = OWN_SIZE_LIMITS[size.unit];
  const unit = size.unit === 'in' ? 'inches' : 'pixels';
  for (const [label, value] of [
    ['width', size.width],
    ['height', size.height],
  ] as const) {
    if (!Number.isFinite(value) || value < min || value > max)
      return `Type a ${label} from ${min} to ${max.toLocaleString('en-US')} ${unit}.`;
  }
  return null;
}

/** Inches keep two decimals (8.5, 3.25); pixels are whole. */
export const tidyMeasure = (size: DesignMeasure): DesignMeasure => ({
  unit: size.unit,
  width: size.unit === 'in' ? Math.round(size.width * 100) / 100 : Math.round(size.width),
  height: size.unit === 'in' ? Math.round(size.height * 100) / 100 : Math.round(size.height),
});

/** The page in the editor's own units: pixels as they are, inches at 96 an inch. */
export function pageSizeOf(size: DesignMeasure): { width: number; height: number } {
  const k = size.unit === 'in' ? UNITS_PER_INCH : 1;
  return { width: Math.round(size.width * k), height: Math.round(size.height * k) };
}

/**
 * A size as it's kept: the ready one it is by its key (null for one typed in), and its measure. A design's row says
 * one, and so does each page that has a size of its own (docs/designstudio.md, "Pages of different sizes").
 */
export type DesignSizeKept = DesignMeasure & { readonly sizeKey: string | null };

/** A page, as far as its size goes. */
interface SizedPage {
  readonly size?: DesignSizeKept | undefined;
}

/** A size with nothing else of whatever said it: a row has more columns, a page more keys. */
export const sizeKeptOf = (s: DesignSizeKept): DesignSizeKept => ({
  sizeKey: s.sizeKey ?? null,
  unit: s.unit,
  width: s.width,
  height: s.height,
});

/** One page's size: its own, else the design's (a drawing kept before pages had sizes says none). */
export const sizeOnPage = (
  page: SizedPage | null | undefined,
  design: DesignSizeKept,
): DesignSizeKept => sizeKeptOf(page?.size ?? design);

/** One page in the editor's own units: its own size, else the page the design's size makes. */
export const pageSizeOn = (
  page: SizedPage | null | undefined,
  design: { readonly width: number; readonly height: number },
): { width: number; height: number } => (page?.size ? pageSizeOf(page.size) : design);

/** Whether two sizes make the same page, measured the same way. */
export function sameMeasure(a: DesignMeasure, b: DesignMeasure): boolean {
  const pa = pageSizeOf(a);
  const pb = pageSizeOf(b);
  return a.unit === b.unit && pa.width === pb.width && pa.height === pb.height;
}

/** Whether two kept sizes say the same thing: the same page, and the same ready size (or neither one). */
export const sameSizeKept = (a: DesignSizeKept, b: DesignSizeKept): boolean =>
  sameMeasure(a, b) && (a.sizeKey ?? null) === (b.sizeKey ?? null);

/** The sizes a design's pages are, each once, in the order the pages first have them. */
export function sizesOf(pages: readonly SizedPage[], design: DesignSizeKept): DesignSizeKept[] {
  const seen: DesignSizeKept[] = [];
  for (const p of pages) {
    const size = sizeOnPage(p, design);
    if (!seen.some((s) => sameSizeKept(s, size))) seen.push(size);
  }
  return seen;
}

const plain = (n: number) => String(Math.round(n * 100) / 100);

/**
 * A length on the page as a person reads it: whole pixels, or inches to two decimals. What the editor shows as a
 * thing is resized, and in its size and place boxes. `unit` is the page's own (pixels on a design to post, inches on
 * one to print) unless the person picked the other: either way an inch is `UNITS_PER_INCH` of the page's units.
 */
export const shownLength = (units: number, unit: DesignUnit): number =>
  unit === 'in' ? Math.round((units / UNITS_PER_INCH) * 100) / 100 : Math.round(units);

/** A length someone typed, back in the page's own units. */
export const lengthTyped = (shown: number, unit: DesignUnit): number =>
  Math.round((unit === 'in' ? shown * UNITS_PER_INCH : shown) * 100) / 100;

/** A thing's size as it's shown while it's resized: "320 × 180", or "2.5 × 1.25 in". A line has only a length. */
export const sizeShown = (width: number, height: number | null, unit: DesignUnit): string =>
  `${shownLength(width, unit)}${height === null ? '' : ` × ${shownLength(height, unit)}`}${
    unit === 'in' ? ' in' : ''
  }`;

/** "8.5 × 11 in", "1080 × 1350". */
export const measureWords = (size: DesignMeasure): string =>
  `${plain(size.width)} × ${plain(size.height)}${size.unit === 'in' ? ' in' : ''}`;

/** "Flyer · 8.5 × 11 in", or "Your own size · 5 × 7 in". */
export const sizeWords = (size: DesignMeasure & { readonly sizeKey: string | null }): string =>
  `${designSizeOf(size.sizeKey)?.name ?? 'Your own size'} · ${measureWords(size)}`;

/** Whether a design is going on a screen or on paper: its ready size's group, else by its unit. */
export const groupOf = (size: DesignMeasure & { readonly sizeKey: string | null }): DesignGroup =>
  designSizeOf(size.sizeKey)?.group ?? (size.unit === 'in' ? 'print' : 'post');

/** The sharpest a printed design's download is drawn. */
export const DOWNLOAD_DPI = 300;
/** The most pixels a downloaded picture has: what every browser can draw at once, phones' too. */
export const DOWNLOAD_MAX_PIXELS = 16_000_000;

/**
 * How a download is drawn: `scale` times the editor's page. A design to post comes out at exactly its pixels. One to
 * print comes out at 300 dots an inch, or as many as fit under the most pixels a browser can draw (a poster: 192).
 */
export function downloadSizeOf(size: DesignMeasure): {
  scale: number;
  dpi: number | null;
  width: number;
  height: number;
} {
  const page = pageSizeOf(size);
  if (size.unit === 'px') return { scale: 1, dpi: null, width: page.width, height: page.height };
  const most = Math.floor(Math.sqrt(DOWNLOAD_MAX_PIXELS / (size.width * size.height)));
  const dpi = Math.max(UNITS_PER_INCH, Math.min(DOWNLOAD_DPI, most));
  const scale = dpi / UNITS_PER_INCH;
  return {
    scale,
    dpi,
    width: Math.round(page.width * scale),
    height: Math.round(page.height * scale),
  };
}

// ------------------------------------------------------------------------------------------------ a PDF of it

/** A PDF is measured in points: 72 to an inch. */
export const POINTS_PER_INCH = 72;
/** A print shop's edges: how far the picture runs past the cut on every side, and how long the cut marks are. */
export const PRINT_BLEED_IN = 0.125;
export const PRINT_MARK_IN = 0.25;

/** A design's page in a PDF, in points: inches as they are, pixels at 96 an inch. */
export function pdfPageOf(size: DesignMeasure): { width: number; height: number } {
  const k = size.unit === 'in' ? POINTS_PER_INCH : POINTS_PER_INCH / UNITS_PER_INCH;
  return { width: size.width * k, height: size.height * k };
}

/** How far the picture runs past the cut, in the editor's own units (12 on a design to print). */
export const BLEED_UNITS = PRINT_BLEED_IN * UNITS_PER_INCH;

/**
 * How a file the worker draws comes out (docs/designstudio.md, "A design on a customer"): like a download, held to
 * fewer pixels, since the worker draws beside everything else it's doing.
 */
export const WORKER_MAX_PIXELS = 8_000_000;
export function workerSizeOf(size: DesignMeasure): { scale: number; width: number; height: number } {
  const page = pageSizeOf(size);
  const most = Math.sqrt(WORKER_MAX_PIXELS / (page.width * page.height));
  const scale = Math.min(downloadSizeOf(size).scale, most);
  return {
    scale,
    width: Math.round(page.width * scale),
    height: Math.round(page.height * scale),
  };
}
