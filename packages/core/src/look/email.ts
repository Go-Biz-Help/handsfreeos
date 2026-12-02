/**
 * How a business's emails look (design tools, part 5): the HTML of an email, drawn the same way by the worker that
 * sends it and by Settings → Email's preview. Browser-safe.
 *
 * - **Plain** (an email a person or the AI teammate wrote in a conversation, as people's own emails are): paragraphs,
 *   line breaks and links, nothing else. Its HTML is exactly what it always was.
 * - **Automatic** (a confirmation, a reminder, an invoice, a campaign): the logo at the top and links in the business's
 *   colour, as before; now a line that is only "Some words: https://…" is a real button in the colour (the first
 *   filled, the rest outlined), and what follows a line that is only "--" is the small print (why they get it, how to
 *   stop).
 * - **With a layout** (Settings → Email → How your emails look): a white card on grey, 600 pixels across at most, a
 *   band of the colour across its top if wanted, the logo (or the name, without one) on the left or in the centre, and
 *   a footer with the address, phone, website and social links if wanted. Corners follow the brand kit's.
 * - **A campaign written in blocks** draws its blocks where the paragraphs would be. A block's own look (words' size,
 *   colour and font, a button's colour, a band of colour behind it, columns) is drawn only where it's set, so an email
 *   without one is exactly what it always was. Columns are boxes side by side that wrap one under the other where
 *   there's no room, as on a phone, with a table for Outlook, which can't wrap them.
 *
 * Built from tables and inline styles, which every mail app reads.
 */
import { ITEM_ALIGNS, PICTURE_SIZE_SHARE, type ItemAlign } from '../forms/questions';
import {
  EMAIL_SPACE_PX,
  EMAIL_TEXT_SIZE,
  emailButtonOf,
  flatEmailBlocks,
  type EmailBlock,
  type EmailCellBlock,
} from '../campaigns/email-blocks';
import { contrastRatio } from '../chat/origins';
import { buttonColorFor } from './colour';
import { FORM_FONTS, SANS_FALLBACK, SERIF_FALLBACK } from './fonts';
import {
  LOOK_SOCIAL_NAMES,
  type LookCorners,
  type LookEmailLayout,
  type LookSocialLink,
} from './look';

/** The business's details an email's footer shows, each null or empty when it has none. */
export interface EmailContact {
  readonly address: readonly string[];
  /** As shown, like (512) 555-0134. */
  readonly phone: string | null;
  readonly website: string | null;
  readonly socials: readonly LookSocialLink[];
}

/** A business's look on an email HandsFreeOS sends for it automatically. */
export interface EmailBrand {
  readonly name: string;
  readonly look: {
    readonly logo: { readonly url: string; readonly width: number; readonly height: number } | null;
    /** Its colour as #rrggbb; null for HandsFreeOS's own. */
    readonly color: string | null;
    readonly corners?: LookCorners | null;
  };
  /** How its emails look; null or left out: as they looked before (the logo on the left, no band, no footer). */
  readonly layout?: LookEmailLayout | null;
  readonly contact?: EmailContact | null;
}

/** A campaign's blocks, its words already filled for the person, and where its pictures are. */
export interface EmailBlocksDraw {
  readonly blocks: readonly EmailBlock[];
  readonly pictureUrl: (path: string) => string;
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const PLAIN_LINK = '#2f5bd3';
const INK = '#191d25';
const MUTED = '#6b7280';
const RULE = '#e5e7eb';
/** The card's width, and the words' width inside it. */
export const EMAIL_WIDTH = 600;
const PAD = 28;
export const EMAIL_CONTENT_WIDTH = EMAIL_WIDTH - PAD * 2;

const CARD_RADIUS: Readonly<Record<LookCorners, string>> = {
  square: '0',
  slight: '8px',
  round: '16px',
};
const BUTTON_RADIUS: Readonly<Record<LookCorners, string>> = {
  square: '0',
  slight: '6px',
  round: '22px',
};
const PICTURE_RADIUS: Readonly<Record<LookCorners, string>> = {
  square: '0',
  slight: '6px',
  round: '14px',
};

export const escapeEmailHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const esc = escapeEmailHtml;

/**
 * Words between two pairs of stars, `**like this**`, the way ChatGPT and most AI tools mark bold. Pasted into an email,
 * the stars used to go out as they were (a customer's "**Monthly cost.**", 1 Dec 2026); now they're bold in the HTML,
 * and gone from the plain text (`withoutBoldStars`). Stars hugging the words only, on one line, so "2 ** 3" or a lone
 * star stays as typed.
 */
const BOLD_STARS = /\*\*(?=\S)([^*\n]*?\S)\*\*/g;
const boldStars = (escaped: string) => escaped.replace(BOLD_STARS, '<strong>$1</strong>');

/** An email's plain text with `**bold**` stars taken off: what a mail app that shows only text reads. */
export const withoutBoldStars = (text: string): string => text.replace(BOLD_STARS, '$1');

/**
 * An email's words cut where `**bold**` stars start and stop, the stars taken off: for a screen that draws text runs
 * rather than HTML (the phone's thread), so it shows bold where the HTML that went out did.
 */
export function boldRuns(text: string): { text: string; bold: boolean }[] {
  const runs: { text: string; bold: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(BOLD_STARS)) {
    if (m.index > at) runs.push({ text: text.slice(at, m.index), bold: false });
    runs.push({ text: m[1]!, bold: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) runs.push({ text: text.slice(at), bold: false });
  return runs;
}

const linkify = (escaped: string, color: string) =>
  escaped.replace(
    /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)]/g,
    (url) => `<a href="${url}" style="color:${color}">${url}</a>`,
  );

/** How big a logo is drawn at the top of an email: 48 pixels high, at most 240 across, its shape kept. */
export function emailLogoSize(logo: { readonly width: number; readonly height: number }): {
  width: number;
  height: number;
} {
  const scale = Math.min(48 / logo.height, 240 / logo.width, 1);
  return {
    width: Math.max(1, Math.round(logo.width * scale)),
    height: Math.max(1, Math.round(logo.height * scale)),
  };
}

/** The colour of a business's links and buttons in its emails: its own, deep enough for white words on it. */
export const emailColorOf = (color: string | null | undefined): string | null =>
  color ? buttonColorFor(color) : null;

/** The small print: what follows the last line that is only "--". */
function splitSmallPrint(text: string): { main: string; small: string } {
  const lines = text.split('\n');
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--)
    if (lines[i]!.trim() === '--') {
      at = i;
      break;
    }
  if (at < 0) return { main: text, small: '' };
  return { main: lines.slice(0, at).join('\n'), small: lines.slice(at + 1).join('\n') };
}

interface Drawing {
  readonly color: string;
  readonly corners: LookCorners | null;
  /** Buttons drawn so far: the first is filled, the rest outlined. */
  buttons: number;
}

/** What words are drawn in where a block sits: on the card, or on a band of colour. */
interface Place {
  readonly ink: string;
  readonly link: string;
  readonly muted: string;
  readonly rule: string;
}

const WHITE = '#ffffff';
/** Near-black or white, whichever reads better on a colour. */
const inkOn = (bg: string): string =>
  contrastRatio(bg, INK) >= contrastRatio(bg, WHITE) ? INK : WHITE;

/**
 * A button's words: white, as buttons in the business's colour always are, unless the button is too pale for white to
 * read (3 to 1, the measure for bold words), then near-black.
 */
const buttonInkOn = (bg: string): string => (contrastRatio(bg, WHITE) >= 3 ? WHITE : INK);

/** Where a block without a band sits: the card, its links in the business's colour. */
const onCard = (color: string): Place => ({ ink: INK, link: color, muted: MUTED, rule: RULE });

/** On a band: words in whichever of near-black or white reads, and links in the colour only where it reads too. */
function onBand(bg: string, color: string): Place {
  const ink = inkOn(bg);
  const dark = ink === WHITE;
  return {
    ink,
    link: contrastRatio(bg, color) >= 3 ? color : ink,
    muted: dark ? '#e5e7eb' : '#4b5563',
    rule: dark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.15)',
  };
}

/** A Google font as an email asks for it, and as it writes it: then a common one of its kind, for Gmail and Outlook. */
function emailFontOf(name: string | null | undefined): { stack: string; href: string } | null {
  if (!name) return null;
  const known = FORM_FONTS.find((f) => f.name.toLowerCase() === name.toLowerCase());
  const family = known?.name ?? name;
  const weights = known?.weights ?? '';
  return {
    stack: `'${family}', ${known?.kind === 'serif' ? SERIF_FALLBACK : SANS_FALLBACK}`,
    href: `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}${weights ? `:wght@${weights}` : ''}&display=swap`,
  };
}

function buttonHtml(
  d: Drawing,
  label: string,
  url: string,
  align: ItemAlign = 'left',
  own?: { readonly color?: string | null; readonly look?: 'filled' | 'outline' },
): string {
  const radius = BUTTON_RADIUS[d.corners ?? 'slight'];
  const first = d.buttons++ === 0;
  const filled = own?.look ? own.look === 'filled' : first;
  // A colour of its own is kept as picked, its words white unless white won't read on it.
  const color = own?.color ?? d.color;
  const margin = align === 'center' ? '0 auto' : align === 'right' ? '0 0 0 auto' : '0';
  const cell = filled
    ? `border-radius:${radius};background:${color}" bgcolor="${color}`
    : `border-radius:${radius};border:2px solid ${color}`;
  const words = filled ? (own?.color ? buttonInkOn(own.color) : WHITE) : color;
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${align}" style="margin:${margin};border-collapse:separate">` +
    `<tr><td style="${cell}"><a href="${esc(url)}" style="display:inline-block;padding:${filled ? '12px 22px' : '10px 20px'};` +
    `font-family:${FONT};font-size:15px;font-weight:600;line-height:1.2;color:${words};text-decoration:none;border-radius:${radius}">` +
    `${esc(label)}</a></td></tr></table>`
  );
}

/** A button on its own row, with room around it. */
const buttonRow = (
  d: Drawing,
  label: string,
  url: string,
  align: ItemAlign = 'left',
  own?: { readonly color?: string | null; readonly look?: 'filled' | 'outline' },
) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 16px"><tr><td align="${align}">${buttonHtml(d, label, url, align, own)}</td></tr></table>`;

const paragraph = (lines: readonly string[], color: string, align?: ItemAlign) =>
  `<p style="margin:0 0 12px${align && align !== 'left' ? `;text-align:${align}` : ''}">${linkify(
    boldStars(esc(lines.join('\n'))),
    color,
  ).replace(/\n/g, '<br>')}</p>`;

/** Words as paragraphs, with a line that's only "Words: address" drawn as a button when `d` is given. */
function wordsHtml(text: string, color: string, d: Drawing | null, align?: ItemAlign): string {
  return (
    text
      .trim()
      .split(/\n{2,}/)
      // A plain email keeps every paragraph, as it always has.
      .filter((p) => (!d && !align) || p.trim())
      .map((p) => {
        if (!d) return paragraph([p], color, align);
        let out = '';
        let run: string[] = [];
        for (const line of p.split('\n')) {
          const button = emailButtonOf(line);
          if (!button) {
            run.push(line);
            continue;
          }
          if (run.length) out += paragraph(run, color, align);
          run = [];
          out += buttonRow(d, button.label, button.url, align);
        }
        if (run.length) out += paragraph(run, color, align);
        return out;
      })
      .join('')
  );
}

type WordsBlock = Extract<EmailCellBlock, { kind: 'words' }>;

/** Words with a look of their own: their size, boldness, colour and font on each paragraph. */
function styledWordsHtml(b: WordsBlock, place: Place): string {
  const size = b.size ?? EMAIL_TEXT_SIZE;
  const font = emailFontOf(b.font)?.stack;
  const style = [
    `margin:0 0 ${Math.max(12, Math.round(size * 0.45))}px`,
    `font-size:${size}px`,
    `line-height:${size >= 22 ? 1.25 : 1.5}`,
    b.bold ? 'font-weight:700' : '',
    b.italic ? 'font-style:italic' : '',
    `color:${b.color ?? place.ink}`,
    font ? `font-family:${font}` : '',
    b.align !== 'left' ? `text-align:${b.align}` : '',
  ]
    .filter(Boolean)
    .join(';');
  return b.text
    .trim()
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p style="${style}">${linkify(esc(p), place.link).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/** Whether words have a look of their own, or sit where the email's own look doesn't read. */
const hasOwnLook = (b: WordsBlock, place: Place) =>
  b.size !== undefined || !!b.bold || !!b.italic || !!b.color || !!b.font || place.ink !== INK;

/** Columns' gap between them, split either side of each, in pixels. */
const COLUMN_GAP = 16;

function columnsHtml(
  b: Extract<EmailBlock, { kind: 'columns' }>,
  d: Drawing,
  draw: EmailBlocksDraw,
  width: number,
  place: Place,
): string {
  const n = b.cells.length;
  const col = Math.floor(width / n);
  const inner = col - COLUMN_GAP;
  const pad = COLUMN_GAP / 2;
  let out =
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 4px"><tr><td style="font-size:0;line-height:0;text-align:left">' +
    `<!--[if mso]><table role="presentation" width="${col * n}" cellpadding="0" cellspacing="0" border="0"><tr><![endif]-->`;
  for (const cell of b.cells) {
    out +=
      `<!--[if mso]><td width="${col}" valign="top"><![endif]-->` +
      `<div class="hfos-col" style="display:inline-block;vertical-align:top;width:100%;max-width:${col}px;text-align:left">` +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
      `<td style="padding:0 ${pad}px;font-family:${FONT};font-size:15px;line-height:1.5;color:${place.ink}">` +
      cell.blocks.map((x) => blockHtml(x, d, draw, inner, place)).join('') +
      '</td></tr></table></div><!--[if mso]></td><![endif]-->';
  }
  return `${out}<!--[if mso]></tr></table><![endif]--></td></tr></table>`;
}

function blockHtml(
  b: EmailBlock | EmailCellBlock,
  d: Drawing,
  draw: EmailBlocksDraw,
  width: number,
  place: Place = onCard(d.color),
): string {
  switch (b.kind) {
    case 'words':
      return hasOwnLook(b, place)
        ? styledWordsHtml(b, place)
        : wordsHtml(b.text, place.link, null, b.align);
    case 'button':
      return b.color || b.look
        ? buttonRow(d, b.label, b.url, b.align, { color: b.color, look: b.look })
        : buttonRow(d, b.label, b.url, b.align);
    case 'line':
      return `<hr style="border:0;border-top:1px solid ${b.color ?? place.rule};margin:20px 0">`;
    case 'space': {
      const px = b.height ?? EMAIL_SPACE_PX[b.size];
      return `<div style="height:${px}px;line-height:${px}px;font-size:0">&nbsp;</div>`;
    }
    case 'columns':
      return columnsHtml(b, d, draw, width, place);
    case 'picture': {
      const want = b.width ?? Math.round(width * PICTURE_SIZE_SHARE[b.size]);
      const w = Math.min(b.picture.width, width, want);
      const h = Math.max(1, Math.round((w * b.picture.height) / b.picture.width));
      const radius = PICTURE_RADIUS[d.corners ?? 'slight'];
      const img =
        `<img src="${esc(draw.pictureUrl(b.picture.path))}" alt="${esc(b.alt || b.words)}" width="${w}" height="${h}" ` +
        `style="display:inline-block;width:${w}px;max-width:100%;height:auto;border:0;border-radius:${radius}">`;
      const align = ITEM_ALIGNS.includes(b.align) ? b.align : 'center';
      return (
        `<div style="margin:0 0 16px;text-align:${align}">` +
        (b.link ? `<a href="${esc(b.link)}" style="text-decoration:none">${img}</a>` : img) +
        (b.words
          ? `<div style="margin:6px 0 0;font-size:13px;line-height:1.4;color:${place.muted}">${esc(b.words)}</div>`
          : '') +
        '</div>'
      );
    }
  }
}

/** Blocks next to each other with the same band of colour (or none), in order: each run is drawn as one. */
function runsOf(blocks: readonly EmailBlock[]): { bg: string | null; blocks: EmailBlock[] }[] {
  const runs: { bg: string | null; blocks: EmailBlock[] }[] = [];
  for (const b of blocks) {
    const bg = b.background ?? null;
    const last = runs.at(-1);
    if (last && last.bg === bg) last.blocks.push(b);
    else runs.push({ bg, blocks: [b] });
  }
  return runs;
}

/**
 * What an email's head needs for its blocks' own look: each Google font, for the mail apps that load one, and the
 * rule that lets columns fill a phone's width once they've wrapped. Empty when nothing needs it.
 */
function blocksHead(blocks: readonly EmailBlock[] | undefined): string {
  if (!blocks?.length) return '';
  const fonts = new Set<string>();
  for (const b of flatEmailBlocks(blocks)) if (b.kind === 'words' && b.font) fonts.add(b.font);
  const links = [...fonts]
    .map((f) => emailFontOf(f)?.href)
    .filter((h): h is string => !!h)
    .map((h) => `<link rel="stylesheet" href="${esc(h)}">`)
    .join('');
  const columns = blocks.some((b) => b.kind === 'columns')
    ? '<style>@media (max-width:480px){.hfos-col{max-width:100%!important}}</style>'
    : '';
  return links + columns;
}

const smallPrintHtml = (lines: readonly string[], color: string) =>
  lines.join('\n').trim()
    ? lines
        .join('\n')
        .trim()
        .split(/\n{2,}/)
        .filter((p) => p.trim())
        .map(
          (p) =>
            `<p style="margin:0 0 8px">${linkify(esc(p.trim()), color).replace(/\n/g, '<br>')}</p>`,
        )
        .join('')
    : '';

function logoHtml(brand: EmailBrand, inline: boolean): string {
  const logo = brand.look.logo;
  if (!logo) return '';
  const size = emailLogoSize(logo);
  return (
    `<img src="${esc(logo.url)}" alt="${esc(brand.name)}" width="${size.width}" height="${size.height}" ` +
    `style="display:${inline ? 'inline-block' : 'block'};border:0;width:${size.width}px;height:${size.height}px">`
  );
}

function footerLines(brand: EmailBrand, color: string): string[] {
  const c = brand.contact;
  const lines = [`<strong style="color:${INK}">${esc(brand.name)}</strong>`];
  if (c?.address.length) lines.push(c.address.map(esc).join(', '));
  const reach = [
    c?.phone ? esc(c.phone) : '',
    c?.website
      ? `<a href="${esc(c.website)}" style="color:${color}">${esc(c.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>`
      : '',
  ].filter(Boolean);
  if (reach.length) lines.push(reach.join(' &nbsp;·&nbsp; '));
  if (c?.socials.length)
    lines.push(
      c.socials
        .map(
          (s) =>
            `<a href="${esc(s.url)}" style="color:${color};text-decoration:none">${LOOK_SOCIAL_NAMES[s.kind]}</a>`,
        )
        .join(' &nbsp;·&nbsp; '),
    );
  return lines;
}

/**
 * A person's signature as it goes under their email (messaging/signature.ts): their HTML one as it was cleaned, else
 * their plain text one with its line breaks and its web links made clickable. Empty without one.
 */
export function emailSignatureHtml(
  signature: { readonly text: string; readonly html: string | null } | null | undefined,
): string {
  if (!signature) return '';
  const inner = signature.html?.trim()
    ? signature.html.trim()
    : signature.text.trim()
      ? linkify(esc(signature.text.trim()), PLAIN_LINK).replace(/\n/g, '<br>')
      : '';
  return inner
    ? `<div class="hfos-signature" style="margin:20px 0 0;font-size:14px;line-height:1.5;color:${INK}">${inner}</div>`
    : '';
}

/**
 * An email a person or the AI teammate wrote, as it was delivered: plain, its words with the signature it kept under
 * them. The worker sends these with no brand and no blocks (`emailBrandFor` is null for them), so this is the same
 * HTML, and the inbox shows a sent email this way (a customer, 1 Dec 2026: "How do I see how the email was actually
 * delivered? How do I make sure that it looked right?").
 */
export function writtenEmailHtml(
  text: string,
  signature: { readonly text: string; readonly html?: string | null } | null | undefined,
): string {
  return emailHtml(
    text,
    null,
    null,
    emailSignatureHtml(signature ? { text: signature.text, html: signature.html ?? null } : null),
  );
}

/**
 * An email's HTML: plain without a brand, the business's look with one. `blocks`, for a campaign written in blocks,
 * replace the words above the small print; the plain words still give the small print. `signature`, the HTML of the
 * person's signature (`emailSignatureHtml`), goes under the words.
 */
export function emailHtml(
  text: string,
  brand?: EmailBrand | null,
  blocks?: EmailBlocksDraw | null,
  signature?: string | null,
): string {
  const sig = signature ?? '';
  if (!brand) {
    const paragraphs = wordsHtml(text, PLAIN_LINK, null);
    return (
      '<!doctype html><html><body style="margin:0;padding:16px;font-family:-apple-system,BlinkMacSystemFont,' +
      `'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:${INK}">${paragraphs}${sig}</body></html>`
    );
  }
  const color = emailColorOf(brand.look.color) ?? PLAIN_LINK;
  const corners = brand.look.corners ?? null;
  const d: Drawing = { color, corners, buttons: 0 };
  const { main, small } = splitSmallPrint(text);
  const layout = brand.layout ?? null;
  const width = layout ? EMAIL_CONTENT_WIDTH : EMAIL_WIDTH - 32;
  // Blocks with a band of colour are drawn run by run, each band across the card; without one, as they always were.
  const runs =
    blocks?.blocks.length && blocks.blocks.some((b) => b.background) ? runsOf(blocks.blocks) : null;
  const drawRun = (r: { bg: string | null; blocks: EmailBlock[] }, w: number) =>
    r.blocks
      .map((b) => blockHtml(b, d, blocks!, w, r.bg ? onBand(r.bg, color) : onCard(color)))
      .join('');
  const content = blocks?.blocks.length
    ? blocks.blocks.map((b) => blockHtml(b, d, blocks, width)).join('')
    : wordsHtml(main, color, d);
  const extraHead = blocksHead(blocks?.blocks);
  let smallLines = small.split('\n');

  if (!layout) {
    const logo = logoHtml(brand, false);
    const header = logo ? `<div style="margin:0 0 20px">${logo}</div>` : '';
    const print = smallPrintHtml(smallLines, color);
    const body = runs
      ? runs
          .map((r) =>
            r.bg
              ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px"><tr>` +
                `<td bgcolor="${r.bg}" style="padding:20px 16px 8px;background:${r.bg};color:${inkOn(r.bg)}">${drawRun(r, width - 32)}</td></tr></table>`
              : drawRun(r, width),
          )
          .join('')
      : content;
    return (
      `<!doctype html><html>${extraHead ? `<head><meta charset="utf-8">${extraHead}</head>` : ''}<body style="margin:0;padding:16px;font-family:${FONT};font-size:15px;line-height:1.5;color:${INK}">` +
      header +
      body +
      sig +
      (print
        ? `<div style="margin:24px 0 0;padding:16px 0 0;border-top:1px solid ${RULE};font-size:12px;line-height:1.5;color:${MUTED}">${print}</div>`
        : '') +
      '</body></html>'
    );
  }

  const align = layout.logo === 'center' ? 'center' : 'left';
  const band = brand.look.color ?? color;
  const logo = logoHtml(brand, true);
  const head = logo
    ? logo
    : `<div style="font-family:${FONT};font-size:19px;font-weight:700;line-height:1.3;color:${INK}">${esc(brand.name)}</div>`;
  let foot = '';
  if (layout.footer) {
    // What the footer already shows isn't said twice in the small print (a campaign's name and address).
    const shown = new Set(
      [brand.name, ...(brand.contact?.address ?? [])].map((l) => l.trim().toLowerCase()),
    );
    smallLines = smallLines.filter((l) => !shown.has(l.trim().toLowerCase()));
    foot = footerLines(brand, color).join('<br>');
  }
  const print = smallPrintHtml(smallLines, color);
  const footer =
    foot || print
      ? `<tr><td align="${align}" style="padding:18px ${PAD}px 24px;border-top:1px solid ${RULE};font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED}">` +
        (foot ? `<div>${foot}</div>` : '') +
        (print ? `<div style="${foot ? 'margin:12px 0 0' : ''}">${print}</div>` : '') +
        '</td></tr>'
      : '';
  const cell = `font-family:${FONT};font-size:15px;line-height:1.5;color:${INK}`;
  let rows = `<tr><td style="padding:20px ${PAD}px 12px;${cell}">${content}${sig}</td></tr>`;
  if (runs) {
    rows = runs
      .map((r, i) => {
        const first = i === 0;
        const last = i === runs.length - 1;
        if (!r.bg)
          return `<tr><td style="padding:${first ? 20 : 0}px ${PAD}px ${last ? 12 : 0}px;${cell}">${drawRun(r, width)}${last ? sig : ''}</td></tr>`;
        return (
          // Room under the logo before a band that starts the email.
          (first
            ? '<tr><td height="20" style="height:20px;line-height:20px;font-size:0">&nbsp;</td></tr>'
            : '') +
          `<tr><td bgcolor="${r.bg}" style="padding:24px ${PAD}px 10px;background:${r.bg};${cell};color:${inkOn(r.bg)}">${drawRun(r, width)}</td></tr>` +
          (last && sig ? `<tr><td style="padding:20px ${PAD}px 12px;${cell}">${sig}</td></tr>` : '')
        );
      })
      .join('');
  }
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<meta name="color-scheme" content="light only">${extraHead}</head>` +
    '<body style="margin:0;padding:0;background:#f3f4f6">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f4f6"><tr><td align="center" style="padding:24px 12px">' +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:${EMAIL_WIDTH}px;background:#ffffff;border-radius:${CARD_RADIUS[corners ?? 'slight']};border-collapse:separate;overflow:hidden">` +
    (layout.band
      ? `<tr><td height="6" style="height:6px;line-height:6px;font-size:0;background:${band}" bgcolor="${band}">&nbsp;</td></tr>`
      : '') +
    `<tr><td align="${align}" style="padding:24px ${PAD}px 0">${head}</td></tr>` +
    rows +
    footer +
    '</table></td></tr></table></body></html>'
  );
}
