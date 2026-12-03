/**
 * Cleaning an HTML email signature (signature.ts): server-only, for the command that keeps it and the worker that
 * sends it. Only what email can carry safely stays:
 *
 * - Text, formatting, tables and lists: sanitize-html's usual tags, with `img`, `font`, `center` and a few more.
 * - Links to web pages, email addresses and phone numbers (http, https, mailto, tel), opening in a new tab.
 * - Pictures from an https:// link only: never a pasted-in picture (`data:`), a plain http one or a file on someone's
 *   computer.
 * - Inline styles, minus anything that could fetch, run or cover the page (`url(…)`, `expression(…)`, `position`).
 *
 * Everything else goes: scripts, style blocks, forms, frames, objects, click actions (`on…`), and any other tag. What
 * went is counted by kind, for "We took out …".
 */
import { convert } from 'html-to-text';
import sanitizeHtml from 'sanitize-html';
import { EMAIL_SIGNATURE_HTML_MAX, type SignatureRemovedKind } from './signature';

const ALLOWED_TAGS = [
  ...sanitizeHtml.defaults.allowedTags,
  'img',
  'font',
  'center',
  'u',
  's',
  'small',
  'big',
  'sup',
  'sub',
  'hr',
  'br',
];

const ALLOWED_ATTRIBUTES: sanitizeHtml.IOptions['allowedAttributes'] = {
  '*': ['style', 'align', 'valign', 'width', 'height', 'bgcolor', 'color', 'dir', 'title'],
  a: ['href', 'name', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height', 'border'],
  td: ['colspan', 'rowspan', 'nowrap'],
  th: ['colspan', 'rowspan', 'nowrap'],
  table: ['border', 'cellpadding', 'cellspacing', 'role'],
  font: ['face', 'size', 'color'],
};

const SCHEMES = ['http', 'https', 'mailto', 'tel'];

/** Tags whose whole content goes with them, not only the tag. */
const DROPPED_WITH_CONTENT = [
  'script',
  'style',
  'textarea',
  'option',
  'noscript',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'template',
  'title',
  'head',
  'svg',
  'math',
];

const KIND_OF_TAG: Readonly<Record<string, SignatureRemovedKind>> = {
  script: 'script',
  noscript: 'script',
  style: 'style',
  link: 'style',
  form: 'form',
  input: 'form',
  button: 'form',
  select: 'form',
  textarea: 'form',
  option: 'form',
  iframe: 'frame',
  frame: 'frame',
  frameset: 'frame',
  object: 'frame',
  embed: 'frame',
  applet: 'frame',
};

/** Tags that mean nothing in a signature and go quietly: a whole page's wrapping. */
const QUIET_TAGS = new Set(['html', 'body', 'head', 'meta', 'title', 'o:p']);

/** Inline style declarations that could fetch something, run something or cover the page. */
const UNSAFE_STYLE =
  /url\s*\(|expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding|@import|position\s*:/i;

function cleanStyle(style: string): string {
  return style
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d && d.includes(':') && !UNSAFE_STYLE.test(d))
    .join('; ');
}

const SAFE_HREF = /^(https?:|mailto:|tel:)/i;

/** What cleaning gave back: the HTML that stays, and how many of each kind of thing went. */
export interface CleanSignature {
  readonly html: string;
  readonly removed: Partial<Record<SignatureRemovedKind, number>>;
}

/** An HTML signature with only what email carries safely. Empty when nothing worth showing is left. */
export function cleanSignatureHtml(pasted: string): CleanSignature {
  const removed: Partial<Record<SignatureRemovedKind, number>> = {};
  const count = (k: SignatureRemovedKind) => {
    removed[k] = (removed[k] ?? 0) + 1;
  };
  const input = pasted.slice(0, EMAIL_SIGNATURE_HTML_MAX).trim();
  if (!input) return { html: '', removed };
  // Inside something dropped whole (an <svg>'s shapes) or a form (its boxes), the parts aren't counted again.
  let dropped = 0;
  let form = 0;
  const html = sanitizeHtml(input, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: SCHEMES,
    allowedSchemesByTag: { img: ['https'] },
    allowedSchemesAppliedToAttributes: ['href', 'src', 'cite'],
    allowProtocolRelative: false,
    nonTextTags: DROPPED_WITH_CONTENT,
    disallowedTagsMode: 'discard',
    // Count what goes, by kind, as the parser meets each tag.
    onOpenTag(name, attribs) {
      const tag = name.toLowerCase();
      if (dropped) {
        if (DROPPED_WITH_CONTENT.includes(tag)) dropped += 1;
        return;
      }
      if (!ALLOWED_TAGS.includes(tag)) {
        const kind = KIND_OF_TAG[tag] ?? 'other';
        if (!QUIET_TAGS.has(tag) && !(form && kind === 'form')) count(kind);
        if (DROPPED_WITH_CONTENT.includes(tag)) dropped += 1;
        if (tag === 'form') form += 1;
        return;
      }
      for (const [attr, value] of Object.entries(attribs)) {
        if (/^on/i.test(attr)) count('action');
        else if (tag === 'a' && attr === 'href' && value.trim() && !SAFE_HREF.test(value.trim()))
          count('link');
        else if (tag === 'img' && attr === 'src' && !/^https:\/\//i.test(value.trim()))
          count('picture');
      }
    },
    onCloseTag(name) {
      const tag = name.toLowerCase();
      if (dropped && DROPPED_WITH_CONTENT.includes(tag)) dropped -= 1;
      else if (form && tag === 'form') form -= 1;
    },
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer' },
      }),
      '*': (tagName, attribs) => {
        if (attribs.style === undefined) return { tagName, attribs };
        const style = cleanStyle(attribs.style);
        const { style: _drop, ...rest } = attribs;
        return { tagName, attribs: style ? { ...rest, style } : rest };
      },
    },
    // A picture whose link went is no picture at all.
    exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
  }).trim();
  return { html: hasSomething(html) ? html : '', removed };
}

/** Whether cleaned HTML shows anything: words, or a picture. */
const hasSomething = (html: string) => /<img\b/i.test(html) || !!signatureTextOfHtml(html).trim();

/** A signature's HTML as plain text, for the plain text part of an email when only the HTML one was given. */
export function signatureTextOfHtml(html: string): string {
  if (!html.trim()) return '';
  // A signature maker lays the phone, email and website out in table cells, with little icons between them: each cell
  // and picture keeps a space, so they don't run together ("719-623-2211blake@…", a customer's, 1 Dec 2026).
  const gap = { format: 'inlineSurround', options: { prefix: ' ', suffix: ' ' } };
  return convert(html, {
    wordwrap: false,
    selectors: [
      { selector: 'img', ...gap },
      { selector: 'a', options: { ignoreHref: true } },
      { selector: 'td', ...gap },
      { selector: 'th', ...gap },
      { selector: 'tr', format: 'block', options: { leadingLineBreaks: 1, trailingLineBreaks: 1 } },
    ],
  })
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
