/**
 * A campaign email written in blocks (design tools, part 5): words, a picture, a button, a line, a space and columns,
 * in the order they're in, each lined up on the left, in the centre or on the right, like a form's items. The blocks
 * are kept beside the email's plain words (`campaigns.email_body`), which are worked out from them for mail apps that
 * show text only, for the Assistant and for everything that already reads the body. Browser-safe.
 *
 * Each block may also have its own look (docs/forms.md, "A block's own look"): words their size, boldness,
 * colour and font; a button its colour; a band of colour behind any block, shared by the blocks next to it with the
 * same one; and columns side by side, which stack on a phone. Every one of these is optional, and a block without
 * them looks as it always did, so an email written before them is drawn exactly as it was.
 */
import { z } from 'zod';
import { ITEM_ALIGNS, PICTURE_SIZES } from '../forms/questions';
import { isFontName } from '../look/fonts';
import { PictureRef } from '../look/pictures';

export const EMAIL_BLOCK_KINDS = [
  'words',
  'picture',
  'button',
  'line',
  'space',
  'columns',
] as const;
export type EmailBlockKind = (typeof EMAIL_BLOCK_KINDS)[number];
export const EMAIL_BLOCK_NAMES: Readonly<Record<EmailBlockKind, string>> = {
  words: 'Words',
  picture: 'Picture',
  button: 'Button',
  line: 'Line',
  space: 'Space',
  columns: 'Columns',
};
/** What a column holds: words, a picture, a button or a space. */
export const EMAIL_CELL_BLOCK_KINDS = ['words', 'picture', 'button', 'space'] as const;
export type EmailCellBlockKind = (typeof EMAIL_CELL_BLOCK_KINDS)[number];

/** The most blocks one email has. */
export const EMAIL_BLOCKS_MAX = 40;
/** The most words one block of words has. */
export const EMAIL_BLOCK_WORDS_MAX = 4000;
export const EMAIL_BUTTON_LABEL_MAX = 40;

export const EMAIL_SPACE_SIZES = ['small', 'medium', 'large'] as const;
export type EmailSpaceSize = (typeof EMAIL_SPACE_SIZES)[number];
/** Each space's height in pixels. */
export const EMAIL_SPACE_PX: Readonly<Record<EmailSpaceSize, number>> = {
  small: 8,
  medium: 20,
  large: 40,
};

/** Columns side by side in one block: two or three. */
export const EMAIL_COLUMNS_MIN = 2;
export const EMAIL_COLUMNS_MAX = 3;
/** The most blocks one column holds. */
export const EMAIL_CELL_BLOCKS_MAX = 8;

/** The size words are drawn at when a block doesn't set one, in pixels, and the sizes it can be set to. */
export const EMAIL_TEXT_SIZE = 15;
export const EMAIL_TEXT_SIZE_MIN = 10;
export const EMAIL_TEXT_SIZE_MAX = 64;
/** The sizes the editor offers by name. A block may hold another (one made from a design keeps the design's). */
export const EMAIL_TEXT_SIZES = [
  { name: 'Small', px: 13 },
  { name: 'Normal', px: 15 },
  { name: 'Large', px: 19 },
  { name: 'Heading', px: 24 },
  { name: 'Big heading', px: 32 },
  { name: 'Huge', px: 44 },
] as const;

/** A space set to its own height, in pixels. */
export const EMAIL_SPACE_MIN = 4;
export const EMAIL_SPACE_MAX = 160;
/** The widest a picture can be set to, in pixels: an email's width. */
export const EMAIL_PICTURE_WIDTH_MAX = 600;

const id = z.string().trim().min(1).max(40);
const align = z.enum(ITEM_ALIGNS);
/** A colour as six hex digits, "#e2572b". */
export const EmailColor = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, { error: 'Pick a color like #2d69d8.' });
/** A band of colour behind a block; blocks next to each other with the same one share it. Null or left out: none. */
const band = { background: EmailColor.nullable().optional() };
/** An address a button or picture opens: a web page, an email or a phone number. */
const link = z
  .string()
  .trim()
  .max(500)
  .regex(/^(https?:\/\/[^\s<>"]+|mailto:[^\s<>"]+|tel:\+?[0-9-]+)$/i, {
    error: 'Type a web address that starts with https://.',
  });

const WordsBlock = z.object({
  id,
  kind: z.literal('words'),
  text: z
    .string()
    .trim()
    .min(1, 'Write something in this block, or take it out.')
    .max(EMAIL_BLOCK_WORDS_MAX),
  align: align.default('left'),
  /** In pixels; left out: the email's own size. */
  size: z.int().min(EMAIL_TEXT_SIZE_MIN).max(EMAIL_TEXT_SIZE_MAX).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  /** Null or left out: the email's own ink, or white on a dark band. */
  color: EmailColor.nullable().optional(),
  /**
   * A Google font's name; null or left out: the email's own. Apple Mail and iPhones show it; Gmail and Outlook show
   * a common font of the same kind in its place.
   */
  font: z
    .string()
    .trim()
    .refine(isFontName, { error: 'Pick a font from the list.' })
    .nullable()
    .optional(),
});

const PictureBlock = z.object({
  id,
  kind: z.literal('picture'),
  /** From Your pictures. */
  picture: PictureRef,
  size: z.enum(PICTURE_SIZES).default('full'),
  /** Its own width in pixels, in place of `size` (one made from a design keeps the design's); never wider than it is. */
  width: z.int().min(16).max(EMAIL_PICTURE_WIDTH_MAX).optional(),
  align: align.default('center'),
  /** The line under it, also read out to people who can't see it; blank for none. */
  words: z.string().trim().max(200).default(''),
  /** What's read out for it in place of the line under it, for a picture whose words are in the picture itself. */
  alt: z.string().trim().max(200).optional(),
  /** What it opens when pressed; blank for nothing. */
  link: z.union([link, z.literal('')]).default(''),
});

const ButtonBlock = z.object({
  id,
  kind: z.literal('button'),
  label: z
    .string()
    .trim()
    .min(1, 'Give the button its words.')
    .max(EMAIL_BUTTON_LABEL_MAX, `Keep a button under ${EMAIL_BUTTON_LABEL_MAX} characters.`),
  url: link,
  align: align.default('left'),
  /** Null or left out: the business's colour. */
  color: EmailColor.nullable().optional(),
  /** Filled or an outline; left out: the email's first button is filled and the rest outlined. */
  look: z.enum(['filled', 'outline']).optional(),
});

const SpaceBlock = z.object({
  id,
  kind: z.literal('space'),
  size: z.enum(EMAIL_SPACE_SIZES).default('medium'),
  /** Its own height in pixels, in place of `size`. */
  height: z.int().min(EMAIL_SPACE_MIN).max(EMAIL_SPACE_MAX).optional(),
});

/** What one column of a Columns block holds, top to bottom. */
export const EmailCellBlock = z.discriminatedUnion('kind', [
  WordsBlock,
  PictureBlock,
  ButtonBlock,
  SpaceBlock,
]);
export type EmailCellBlock = z.infer<typeof EmailCellBlock>;

export const EmailCell = z.object({
  blocks: z
    .array(EmailCellBlock)
    .min(1, 'Put something in each column, or take the column out.')
    .max(EMAIL_CELL_BLOCKS_MAX, `Keep a column to ${EMAIL_CELL_BLOCKS_MAX} blocks.`),
});
export type EmailCell = z.infer<typeof EmailCell>;

export const EmailBlock = z.discriminatedUnion('kind', [
  WordsBlock.extend(band),
  PictureBlock.extend(band),
  ButtonBlock.extend(band),
  z.object({
    id,
    kind: z.literal('line'),
    /** Null or left out: a light grey. */
    color: EmailColor.nullable().optional(),
    ...band,
  }),
  SpaceBlock.extend(band),
  z.object({
    id,
    kind: z.literal('columns'),
    /** Side by side on a computer, left to right; one under the other on a phone. */
    cells: z
      .array(EmailCell)
      .min(EMAIL_COLUMNS_MIN, `Columns need at least ${EMAIL_COLUMNS_MIN}.`)
      .max(EMAIL_COLUMNS_MAX, `Keep to ${EMAIL_COLUMNS_MAX} columns.`),
    ...band,
  }),
]);
export type EmailBlock = z.infer<typeof EmailBlock>;

export const EmailBlocks = z
  .array(EmailBlock)
  .min(1, 'Add something to the email.')
  .max(EMAIL_BLOCKS_MAX, `Keep an email to ${EMAIL_BLOCKS_MAX} blocks.`)
  .refine(
    (blocks) => flatEmailBlocks(blocks).some((b) => b.kind === 'words' || b.kind === 'button'),
    {
      error: 'Add some words or a button: an email of only pictures often lands in spam.',
    },
  );

/** Every block in an email, top to bottom, with each column's blocks in place of its Columns block, left to right. */
export function flatEmailBlocks(blocks: readonly EmailBlock[]): EmailFlatBlock[] {
  const out: EmailFlatBlock[] = [];
  for (const b of blocks)
    if (b.kind === 'columns') for (const c of b.cells) out.push(...c.blocks);
    else out.push(b);
  return out;
}
export type EmailFlatBlock = Exclude<EmailBlock, { kind: 'columns' }> | EmailCellBlock;

/** Every picture an email shows, with where it is, for checking each is the business's own. */
export function emailBlockPictures(
  blocks: readonly EmailBlock[],
): { path: string; picture: PictureRef }[] {
  const out: { path: string; picture: PictureRef }[] = [];
  blocks.forEach((b, i) => {
    if (b.kind === 'picture') out.push({ path: `blocks.${i}.picture`, picture: b.picture });
    if (b.kind === 'columns')
      b.cells.forEach((c, j) =>
        c.blocks.forEach((cb, k) => {
          if (cb.kind === 'picture')
            out.push({ path: `blocks.${i}.cells.${j}.blocks.${k}.picture`, picture: cb.picture });
        }),
      );
  });
  return out;
}

/** The blocks kept on a campaign, read forgivingly: ones that don't parse are left out, none is null. */
export function emailBlocksOf(v: unknown): EmailBlock[] | null {
  if (!Array.isArray(v)) return null;
  const out: EmailBlock[] = [];
  for (const b of v.slice(0, EMAIL_BLOCKS_MAX)) {
    const r = EmailBlock.safeParse(b);
    if (r.success) out.push(r.data);
  }
  return out.length ? out : null;
}

/** A line the plain words draw for a Line block: never "--", which starts an email's small print. */
const LINE_TEXT = '———';

/**
 * The email's plain words from its blocks: what a mail app that shows text only shows, and what's kept as the body. A
 * button is "Its words: its address", which an automatic email draws as a button again.
 */
export function emailBlocksText(blocks: readonly EmailBlock[]): string {
  const parts: string[] = [];
  for (const b of flatEmailBlocks(blocks)) {
    if (b.kind === 'words') parts.push(b.text);
    else if (b.kind === 'button') parts.push(`${b.label}: ${b.url}`);
    else if (b.kind === 'picture') {
      const lines = [b.words || b.alt, b.link].filter(Boolean);
      if (lines.length) parts.push(lines.join('\n'));
    } else if (b.kind === 'line') parts.push(LINE_TEXT);
  }
  return parts.join('\n\n');
}

/** The blocks with each piece of words changed by `fill` (the person's first name, for one email). */
export function fillEmailBlocks(
  blocks: readonly EmailBlock[],
  fill: (text: string) => string,
): EmailBlock[] {
  const one = <B extends EmailBlock | EmailCellBlock>(b: B): B =>
    b.kind === 'words'
      ? { ...b, text: fill(b.text) }
      : b.kind === 'button'
        ? { ...b, label: fill(b.label) }
        : b.kind === 'picture'
          ? { ...b, words: fill(b.words) }
          : b;
  return blocks.map((b) =>
    b.kind === 'columns'
      ? { ...b, cells: b.cells.map((c) => ({ blocks: c.blocks.map(one) })) }
      : one(b),
  );
}

/** A line an automatic email draws as a button: a few words, a colon, and a web address, alone on the line. */
export const EMAIL_BUTTON_LINE = /^([^:\n]*[\p{L}\p{N}][^:\n]*):\s+(https?:\/\/\S+)$/u;

/** The button a line of an automatic email stands for ("Pay your invoice: https://…"), or null when it isn't one. */
export function emailButtonOf(line: string): { label: string; url: string } | null {
  const m = EMAIL_BUTTON_LINE.exec(line.trim());
  if (!m || m[1]!.trim().length > EMAIL_BUTTON_LABEL_MAX) return null;
  return { label: m[1]!.trim(), url: m[2]! };
}

/**
 * Plain words made into blocks, to go on designing them: a block of words for each run of paragraphs, and a button
 * for each line that's one.
 */
export function emailBlocksFromText(text: string): EmailBlock[] {
  const out: EmailBlock[] = [];
  let words: string[] = [];
  const flush = () => {
    const t = words.join('\n').trim();
    if (t) out.push({ id: newEmailBlockId(out), kind: 'words', text: t, align: 'left' });
    words = [];
  };
  for (const line of text.trim().split('\n')) {
    const button = emailButtonOf(line);
    if (!button || button.url.length > 500) {
      words.push(line);
      continue;
    }
    flush();
    out.push({ id: newEmailBlockId(out), kind: 'button', ...button, align: 'left' });
  }
  flush();
  return out.slice(0, EMAIL_BLOCKS_MAX);
}

/** A new block's id: short, and different from the others in the email, the columns' blocks too. */
export function newEmailBlockId(
  blocks: readonly {
    readonly id: string;
    readonly cells?: readonly { readonly blocks: readonly { readonly id: string }[] }[];
  }[],
): string {
  const taken = new Set(
    blocks.flatMap((b) => [b.id, ...(b.cells ?? []).flatMap((c) => c.blocks.map((x) => x.id))]),
  );
  for (let n = blocks.length + 1; ; n++) if (!taken.has(`b${n}`)) return `b${n}`;
}
