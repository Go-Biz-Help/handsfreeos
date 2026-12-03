/**
 * AI Social Media Content Creator's hands for putting one of the business's own OK'd posts up (docs/socialcontent.md,
 * "Posting"; part 9), in its reading tab (./page.ts, `post`). The background opens the page first (./posting.ts):
 *
 * - **Facebook, the person's profile:** their home feed. It presses the box that starts a post ("What's on your
 *   mind…"), types the words into the box Facebook opens over the page (only while it's empty), adds the pictures,
 *   and presses **Next** when Facebook asks for it before **Post**.
 * - **Facebook, the business's Page:** Meta Business Suite's Create post for the Page (business.facebook.com), so the
 *   person's own profile is never switched to the Page: the words go in its text box, the pictures are added,
 *   Instagram is taken off what it posts to (a tick, or the Instagram account under **Post to**, which Business Suite
 *   picks for a Page with Instagram linked: Instagram has its own post, part 10), and it presses **Publish**. Business
 *   Suite stays on its page a while, publishing, so it's given up to 90 seconds (the owner's Page posts, 14 Nov 2026,
 *   0.139.3: still publishing at 30), and then the background looks on the Page for it (./posting.ts).
 * - **LinkedIn:** their feed's **Start a post**, the same way, with LinkedIn's **Next** or **Done** after the pictures
 *   when it shows its picture editor.
 * - **Instagram (part 10):** **Create** in its side menu (then **Post**, when Instagram asks which kind), the pictures
 *   or the person's video into Create new post's file field, **OK** when Instagram says a video goes up as a reel,
 *   **Original** under cropping's **Select crop** (Instagram starts on a square, which cut a 4:5 picture's bottom
 *   off), **Next** past cropping and editing, then the words in its caption box (only while it's empty), the box left
 *   so Instagram keeps them (it takes a caption only once its box loses the focus), and **Share**.
 * - **Threads and X (decision 41):** their own box, with each post of a chain in a box of its own (./post-short.ts).
 *
 * Pictures and the person's video come in as files from HandsFreeOS (the background fetches them). They're added the
 * ways a person can: the box's own file field (`input[type=file]`), pasting them into the words, the network's photo
 * button with the computer's file picker held back (./tab.ts, `holdPicker`: the button's field takes them instead of
 * a window opening), or dropping them on the box. Each way is tried until the box shows them.
 *
 * Like the readers, it goes by what a person sees (words, labels, roles, page order), never a network's class names.
 * It never presses anything but the box's own controls, and never posts twice: once Post is pressed it says so.
 */
import { clean, labelOf } from '../networks/facebook/dom';
import { pause, waitFor as steadyWaitFor } from '../steady';
import { shown, visible } from '../networks/facebook/fetch';
import { putPostIn } from '../networks/post-text';
import { postShort } from './post-short';

/** A file to add, as the background fetched it. */
export interface PostFileIn {
  readonly name: string;
  readonly type: string;
  readonly base64: string;
}

/**
 * Which composer: Facebook's over its feed, Business Suite's for a Page, LinkedIn's over its feed, Instagram's, or
 * Threads' or X's (decision 41, ./post-short.ts).
 */
export type PostWhere = 'facebook' | 'business' | 'linkedin' | 'instagram' | 'threads' | 'x';

export interface PostAsk {
  readonly where: PostWhere;
  readonly text: string;
  readonly files: readonly PostFileIn[];
  /** On Threads and X: the posts that go under the first, each in a box of its own. */
  readonly chain?: readonly string[];
}

/**
 * How it went: `done` once the post went (the box closed, or Business Suite said so); `none` when there was no box to
 * write in; `no_media` when the box wouldn't take its pictures (nothing was posted); `not_sent` when it was written but
 * the network didn't take it. `pressed` says whether Post was pressed, so it's never tried again on its own.
 */
export interface PostDone {
  readonly result: 'done' | 'none' | 'no_media' | 'not_sent';
  readonly pressed: boolean;
  readonly url: string | null;
  /** What it did, for a problem report: "box", "typed", "media:paste", "next", "post"… */
  readonly steps: readonly string[];
}

/** Where a person writes. */
export const WRITING_BOX = '[role="textbox"], [contenteditable="true"], textarea';
const CONTROLS = 'button, [role="button"], [role="menuitem"], a[role="link"]';
const OVER_THE_PAGE = '[role="dialog"], [role="alertdialog"], dialog';

/** The box at the top of a feed that starts a post. */
export const START = /^(what['’]s on your mind|create (a )?post|write something|start a post)\b/i;
/** What puts the post up, and what comes before it in the newer boxes. */
export const POST = /^(post|publish|share now|share)$/i;
export const NEXT = /^(next|done)$/i;
/** The network's photo button in the box: it opens a place for pictures (Facebook) or the file picker. */
export const MEDIA =
  /^(photo\/video|photo|photos|add (a )?photos?(\/videos?)?|add media|add photos? or videos?|media|add photo)\b/i;
/** LinkedIn's link to the post once it's up. */
const VIEW_POST = /^view post$/i;
/** Facebook's, Business Suite's and LinkedIn's words once a post is up. */
const PUBLISHED =
  /\b(your post (is|was|has been) (now )?(published|shared|live)|post published|post shared)\b/i;
/** A box to tick for Instagram in Business Suite's "Post to". */
const INSTAGRAM = /\binstagram\b/i;
/** The Instagram badge on an account's picture, in Business Suite's Post to and its list of accounts. */
const IG_BADGE = 'img[alt="Instagram" i]';
/** A row in an open list of accounts to post to. */
const ACCOUNT_ROWS =
  '[role="option"], [role="menuitemcheckbox"], [role="checkbox"], input[type="checkbox"]';
/** Instagram's Create in its side menu, and Post in the small menu it opens to ask which kind. */
export const IG_CREATE = /^(create|new post)$/i;
const IG_KIND = /^post$/i;
/** Create new post's button that opens the computer's file picker. */
const IG_PICK = /^select (from (your )?computer|photos( and videos)?)$/i;
/**
 * What Instagram asks over its page with nothing of a post in it (Turn on Notifications, Save your login info), and the
 * answer that closes it without changing anything: Not Now.
 */
const IG_NOT_NOW = /^not now$/i;
/** Instagram's note that a video goes up as a reel, and its OK. */
const IG_OK = /^ok$/i;
/**
 * Cropping's button that shows the shapes, and the shape picked: the picture as it was made, else 4:5. Instagram starts
 * on a square, so a 4:5 picture went up with its top and bottom cut off, its words with them (the owner, 14 Nov 2026).
 */
const IG_CROP = /^select crop$/i;
const IG_SHAPES: readonly { readonly words: RegExp; readonly step: string }[] = [
  { words: /^original$/i, step: 'crop:original' },
  { words: /^4\s*:\s*5$/, step: 'crop:4:5' },
];
/** Instagram's words once a post or reel is up, and when it didn't take it. */
export const IG_SHARED =
  /\b(your (post|reel) (has been|was) shared|(post|reel) shared|shared to your (profile|feed))\b/i;
const IG_NOT_SHARED = /\b(could ?n[o’']?t be shared|could ?n[o’']?t share)\b/i;
/** The longest Instagram takes to put a video up after Share. */
const IG_VIDEO_MS = 170_000;

const WAIT_MS = 8_000;
const POSTING_MS = 30_000;
/** Business Suite publishes a Page's post with its page still up, for longer (with Instagram ticked, over 30 s). */
const BUSINESS_POSTING_MS = 90_000;
const LOOK_MS = 400;

/** Waits by the clock, so a window Chrome hides behind the person's never stretches it (../steady.ts). */
const waitFor = <T>(find: () => T | null, ms = WAIT_MS): Promise<T | null> =>
  steadyWaitFor(find, ms, LOOK_MS);

/**
 * What a control says: its label, else the words a person sees in it. An icon's hidden title counts only when the
 * control has nothing else: Instagram draws its icons with one (Create's menu says "Post" beside an icon titled
 * "Post", which read "PostPost" and was never picked; the owner's first Instagram post, 13 Nov 2026, 0.139.0).
 */
function wordsOf(e: Element): string {
  if (clean(e.getAttribute('aria-label'))) return labelOf(e);
  let words = '';
  const walker = e.ownerDocument.createTreeWalker(e, 4 /* text */);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (!node.parentElement?.closest('svg')) words += node.nodeValue ?? '';
  return clean(words) || labelOf(e);
}
const says = (e: Element, pattern: RegExp) => pattern.test(wordsOf(e));

/** The main part of the page, where a feed's box is. */
function mainOf(doc: Document): Element {
  return doc.querySelector('[role="main"]') ?? doc.body;
}

/** The box over the page to write a post in, while it's open: one to write in, with Post or Next of its own. */
export function composerIn(doc: Document): Element | null {
  return (
    [...doc.querySelectorAll(OVER_THE_PAGE)]
      .filter(shown)
      .reverse()
      .find(
        (box) =>
          [...box.querySelectorAll(WRITING_BOX)].some(shown) &&
          [...box.querySelectorAll(CONTROLS)].some((c) => says(c, POST) || says(c, NEXT)),
      ) ?? null
  );
}

/** Business Suite's Create post: the page itself, once it has a box to write in and its Publish. */
export function businessComposer(doc: Document): Element | null {
  const box = composerIn(doc);
  if (box) return box;
  const main = mainOf(doc);
  return [...main.querySelectorAll(WRITING_BOX)].some(shown) &&
    [...main.querySelectorAll(CONTROLS)].some((c) => says(c, POST))
    ? main
    : null;
}

/** The feed's box that starts a post. */
export function startIn(doc: Document): HTMLElement | null {
  return (
    [...mainOf(doc).querySelectorAll<HTMLElement>(`${CONTROLS}, ${WRITING_BOX}`)].find(
      (c) => shown(c) && !c.closest(OVER_THE_PAGE) && says(c, START),
    ) ?? null
  );
}

/** The box's control that says this, turned on. */
function controlIn(box: Element, pattern: RegExp): HTMLElement | null {
  return (
    [...box.querySelectorAll<HTMLElement>(CONTROLS)].find(
      (c) => shown(c) && c.getAttribute('aria-disabled') !== 'true' && says(c, pattern),
    ) ?? null
  );
}

/** What's in the box: its pictures and videos as the person sees them, to know when the files went in. */
export function mediaCount(box: Element): number {
  return box.querySelectorAll(
    'img[src^="blob:"], img[src^="data:"], video, [role="img"][style*="blob:"], img[src*="scontent"], [aria-label^="Remove" i], [aria-label*="remove photo" i], [aria-label*="edit photo" i]',
  ).length;
}

/** The page's own window, whose kinds of events and files the page hears. */
type PageWindow = Window &
  typeof globalThis & {
    DataTransfer?: typeof DataTransfer;
    ClipboardEvent?: typeof ClipboardEvent;
    DragEvent?: typeof DragEvent;
  };
const windowOf = (doc: Document) => (doc.defaultView ?? globalThis) as PageWindow;

/** The files, made from what the background fetched. */
export function filesOf(doc: Document, files: readonly PostFileIn[]): File[] {
  const FileOf = windowOf(doc).File ?? File;
  return files.map((f) => {
    const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
    return new FileOf([bytes], f.name, { type: f.type });
  });
}

function transferOf(doc: Document, files: readonly File[]): DataTransfer | null {
  const Transfer = windowOf(doc).DataTransfer;
  if (!Transfer) return null;
  const dt = new Transfer();
  for (const f of files) dt.items.add(f);
  return dt;
}

/** A file field that takes pictures or videos. */
function takesMedia(input: HTMLInputElement): boolean {
  const accept = (input.getAttribute('accept') ?? '').toLowerCase();
  return !accept || accept.includes('image') || accept.includes('video');
}

/** Puts the files in a file field as a person picking them would, and says it changed. */
export function giveFiles(input: HTMLInputElement, files: readonly File[]): void {
  const doc = input.ownerDocument;
  const dt = transferOf(doc, files);
  try {
    if (dt) input.files = dt.files;
  } catch {
    // A page that won't take them this way: the change below still tells it, and the next way follows.
  }
  const win = windowOf(doc);
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
  input.dispatchEvent(new win.Event('change', { bubbles: true }));
}

/** The file fields there: the box's own, else the page's (Business Suite keeps its outside the box). */
function fileFields(box: Element, doc: Document): HTMLInputElement[] {
  const inBox = [...box.querySelectorAll<HTMLInputElement>('input[type="file"]')].filter(
    takesMedia,
  );
  return inBox.length
    ? inBox
    : [...doc.querySelectorAll<HTMLInputElement>('input[type="file"]')].filter(takesMedia);
}

/** Whether the box shows more pictures than before, or the network's picture editor opened over it. */
async function tookThem(doc: Document, box: Element, before: number): Promise<boolean> {
  return !!(await waitFor(
    () =>
      mediaCount(box) > before || pictureEditor(doc, box) || (!box.isConnected && composerIn(doc))
        ? true
        : null,
    6_000,
  ));
}

/** LinkedIn's picture editor (or Facebook's) over the box after the files went in: it has Next or Done. */
function pictureEditor(doc: Document, box: Element): Element | null {
  return (
    [...doc.querySelectorAll(OVER_THE_PAGE)]
      .filter(shown)
      .reverse()
      .find(
        (d) =>
          d !== box &&
          !d.contains(box) &&
          mediaCount(d) > 0 &&
          [...d.querySelectorAll(CONTROLS)].some((c) => says(c, NEXT)),
      ) ?? null
  );
}

/**
 * Adds the files to the box, each way in turn, until it shows them: its file field, pasting into the words, its
 * photo button (with the file picker held back, so the button's field takes them), or dropping them on it.
 */
async function addFiles(
  doc: Document,
  box: Element,
  writing: HTMLElement,
  files: readonly File[],
  steps: string[],
): Promise<boolean> {
  const before = mediaCount(box);
  const field = fileFields(box, doc)[0];
  if (field) {
    giveFiles(field, files);
    steps.push('media:field');
    if (await tookThem(doc, box, before)) return true;
  }
  const win = windowOf(doc);
  const pasted = transferOf(doc, files);
  if (win.ClipboardEvent && pasted) {
    writing.focus();
    writing.dispatchEvent(
      new win.ClipboardEvent('paste', { clipboardData: pasted, bubbles: true, cancelable: true }),
    );
    steps.push('media:paste');
    if (await tookThem(doc, box, before)) return true;
  }
  const button = controlIn(box, MEDIA);
  if (button) {
    const fields = new Set(fileFields(box, doc));
    // What showed over the page before: a window the button opens may have been there all along, hidden.
    const opened = new Set([...doc.querySelectorAll(OVER_THE_PAGE)].filter(shown));
    button.click();
    steps.push('media:button');
    // The field the button asked for (held back from opening the picker: ./tab.ts), or one it made.
    const asked = await waitFor(
      () =>
        doc.querySelector<HTMLInputElement>('input[type="file"][data-hfos-picked]') ??
        fileFields(box, doc).find((f) => !fields.has(f)) ??
        null,
      3_000,
    );
    const into = asked ?? fileFields(box, doc)[0];
    if (into) {
      into.removeAttribute('data-hfos-picked');
      giveFiles(into, files);
      steps.push(asked ? 'media:asked' : 'media:field2');
      if (await tookThem(doc, box, before)) return true;
    }
    // LinkedIn's newer box opens a window of its own for pictures, with Upload from computer and a place to drop
    // them, then Next back to the box (the owner's first LinkedIn post, 13 Nov 2026, 0.139.0).
    const media = [...doc.querySelectorAll(OVER_THE_PAGE)]
      .filter((d) => !opened.has(d) && d !== box && !d.contains(box) && shown(d))
      .at(-1);
    if (media && (await addInMediaWindow(doc, media, files, steps))) {
      const closed = await waitFor(() => (media.isConnected && shown(media) ? null : true), 6_000);
      return !!closed || mediaCount(box) > before || !!pictureEditor(doc, box);
    }
  }
  const dropped = transferOf(doc, files);
  if (!win.DragEvent || !dropped) return false;
  const target = box.querySelector('[role="presentation"]') ?? box;
  for (const type of ['dragenter', 'dragover', 'drop']) {
    target.dispatchEvent(
      new win.DragEvent(type, { dataTransfer: dropped, bubbles: true, cancelable: true }),
    );
    await pause(150);
  }
  steps.push('media:drop');
  return tookThem(doc, box, before);
}

/** A window's button that opens the computer's file picker for its pictures. */
const UPLOAD =
  /^(upload from (your )?(computer|device)|select (files?|from (your )?computer)|choose files?|browse( files)?|upload( (files?|media|photos?))?)$/i;
/** The place in a window to drop pictures on. */
const DROP_ZONE = '[data-testid="add-media-drop-zone"], [data-testid*="drop-zone" i]';

/**
 * Puts the files in a window that's only for pictures (LinkedIn's): its own file field, else its upload button (with
 * the file picker held back, so the field it asks for takes them), else dropped on its drop place; then its Next,
 * once it shows them. Whether it took them.
 */
async function addInMediaWindow(
  doc: Document,
  media: Element,
  files: readonly File[],
  steps: string[],
): Promise<boolean> {
  const showsThem = () =>
    mediaCount(media) > 0 || (!media.querySelector(DROP_ZONE) && !!controlIn(media, NEXT));
  let field: HTMLInputElement | null | undefined = [
    ...media.querySelectorAll<HTMLInputElement>('input[type="file"]'),
  ].find(takesMedia);
  if (!field) {
    const upload = controlIn(media, UPLOAD);
    if (upload) {
      upload.click();
      steps.push('window:upload');
      field = await waitFor(
        () =>
          doc.querySelector<HTMLInputElement>('input[type="file"][data-hfos-picked]') ??
          [...media.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(takesMedia) ??
          null,
        3_000,
      );
    }
  }
  let took = false;
  if (field) {
    field.removeAttribute('data-hfos-picked');
    giveFiles(field, files);
    steps.push('window:field');
    took = !!(await waitFor(() => (showsThem() ? true : null), 8_000));
  }
  const win = windowOf(doc);
  const zone = media.querySelector(DROP_ZONE);
  const dropped = !took && zone ? transferOf(doc, files) : null;
  if (zone && dropped && win.DragEvent) {
    for (const type of ['dragenter', 'dragover', 'drop']) {
      zone.dispatchEvent(
        new win.DragEvent(type, { dataTransfer: dropped, bubbles: true, cancelable: true }),
      );
      await pause(150);
    }
    steps.push('window:drop');
    took = !!(await waitFor(() => (showsThem() ? true : null), 8_000));
  }
  if (!took) return false;
  const next = await waitFor(() => controlIn(media, NEXT), 20_000);
  if (!next) return false;
  next.click();
  steps.push('window:next');
  return true;
}

/** Turns off a tick for Instagram that's on in Business Suite's "Post to": the Page's post goes to the Page only. */
async function instagramOff(doc: Document, box: Element, steps: string[]): Promise<void> {
  for (const tick of box.querySelectorAll<HTMLElement>(
    'input[type="checkbox"], [role="checkbox"], [role="switch"]',
  )) {
    const label =
      clean(tick.getAttribute('aria-label')) ||
      clean(tick.closest('label')?.textContent) ||
      clean(tick.parentElement?.textContent);
    if (isOn(tick) && INSTAGRAM.test(label)) {
      tick.click();
      steps.push('instagram:off');
    }
  }
  // Business Suite's Post to (2026): the accounts it posts to, each picture with its network's badge. With
  // Instagram linked, Instagram's is there from the start (the owner's Page posts, 14 Nov 2026, 0.139.3).
  const postTo = [...box.querySelectorAll<HTMLElement>('[role="combobox"]')].find(
    (c) => c.getAttribute('contenteditable') !== 'true' && !!c.querySelector(IG_BADGE),
  );
  if (!postTo) return;
  postTo.click();
  steps.push('instagram:list');
  const rows = await waitFor(() => {
    const found = instagramRows(doc, postTo);
    return found.length ? found : null;
  }, 3_000);
  for (const row of rows ?? []) {
    row.click();
    steps.push('instagram:off');
    await pause(300);
  }
  // The list closes as it opened.
  if (postTo.isConnected && postTo.getAttribute('aria-expanded') === 'true') postTo.click();
  await pause(300);
  if (postTo.isConnected && postTo.querySelector(IG_BADGE)) steps.push('instagram:kept');
}

/** On: a tick ticked, a switch on, or an account picked in a list. */
function isOn(e: Element): boolean {
  return (
    (e as HTMLInputElement).checked === true ||
    e.getAttribute('aria-checked') === 'true' ||
    e.getAttribute('aria-selected') === 'true' ||
    !!e.querySelector('input[type="checkbox"]:checked, [aria-checked="true"]')
  );
}

/** The Instagram accounts picked in Post to's open list: each row once, never the Post to box itself. */
function instagramRows(doc: Document, postTo: Element): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (const e of doc.querySelectorAll<HTMLElement>(ACCOUNT_ROWS)) {
    if (postTo.contains(e) || !visible(e)) continue;
    const row = e.closest<HTMLElement>('[role="option"], [role="menuitemcheckbox"], label') ?? e;
    if (found.some((f) => f === row || f.contains(row) || row.contains(f))) continue;
    const label = clean(row.getAttribute('aria-label')) || clean(row.textContent);
    if ((row.querySelector(IG_BADGE) || INSTAGRAM.test(label)) && isOn(row)) found.push(row);
  }
  return found;
}

/** The link to the post just put up, when the network shows one (LinkedIn's View post). */
function linkShown(doc: Document): string | null {
  for (const anchor of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (!says(anchor, VIEW_POST)) continue;
    try {
      const url = new URL(anchor.getAttribute('href') ?? '', doc.URL);
      if (url.protocol === 'https:') return url.href;
    } catch {
      // Not a link it can use.
    }
  }
  return null;
}

/** What an element says, each piece of words apart, as a person reads it ("Post shared" then "Your post has…"). */
function wordsIn(element: Element): string {
  const parts: string[] = [];
  const walker = element.ownerDocument.createTreeWalker(element, 4 /* text */);
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    parts.push(node.nodeValue ?? '');
  return clean(parts.join(' '));
}

/** The dialog over Instagram's page now: its newest, the one a person sees on top. */
function igDialog(doc: Document): Element | null {
  return [...doc.querySelectorAll(OVER_THE_PAGE)].filter(shown).at(-1) ?? null;
}

/**
 * Closes what Instagram asks over its page before Create can be pressed under it, by its Not Now: the owner's post of
 * 21 Nov 2026 found the page hidden under Turn on Notifications, Create with it, and nothing went up. Never a dialog
 * holding a file field or words (a post someone started), and never anything but Not Now, so nothing is turned on.
 */
async function igCloseAsks(doc: Document, steps: string[]): Promise<void> {
  for (let round = 0; round < 3; round++) {
    const asked = igDialog(doc);
    if (
      !asked ||
      asked.querySelector('input[type="file"]') ||
      [...asked.querySelectorAll(WRITING_BOX)].some(shown)
    )
      return;
    const notNow = controlIn(asked, IG_NOT_NOW);
    if (!notNow) return;
    notNow.click();
    steps.push('ask:not_now');
    await waitFor(() => (asked.isConnected && shown(asked) ? null : true), 3_000);
  }
}

/** Whether Instagram took the files: it moved on to cropping (Next), asked about reels (OK), or shows them. */
function igTook(doc: Document): boolean {
  const box = igDialog(doc);
  return (
    !!box &&
    (!!controlIn(box, NEXT) ||
      !!controlIn(box, IG_OK) ||
      mediaCount(box) > 0 ||
      !!box.querySelector('[style*="blob:"]'))
  );
}

async function igTookThem(doc: Document): Promise<boolean> {
  return !!(await waitFor(() => (igTook(doc) ? true : null), 10_000));
}

/** The signed-in person's Instagram name, from their Profile link in the side menu: where their own posts are. */
export function instagramMe(doc: Document): string | null {
  for (const link of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (link.closest(OVER_THE_PAGE)) continue;
    const isProfile =
      /^profile$/i.test(wordsOf(link)) ||
      !!link.querySelector('img[alt$="profile picture" i]') ||
      /^profile$/i.test(clean(link.querySelector('span')?.textContent));
    if (!isProfile) continue;
    const m = /^\/([\w.]{1,30})\/?$/.exec(link.getAttribute('href') ?? '');
    if (m && !['explore', 'reels', 'direct', 'accounts'].includes(m[1]!)) return m[1]!;
  }
  return null;
}

/**
 * Cropping's Select crop, when this step of Create new post shows it: pressed, then the picture's own shape picked
 * (`IG_SHAPES`). Says whether the button was there, so it's pressed once; a shape that never shows leaves Instagram's.
 */
async function igKeepShape(doc: Document, box: Element, steps: string[]): Promise<boolean> {
  const button =
    box.querySelector('svg[aria-label="Select crop" i]')?.closest<HTMLElement>(CONTROLS) ??
    controlIn(box, IG_CROP);
  if (!button || !shown(button)) return false;
  button.click();
  const shape = await waitFor(() => {
    const here = igDialog(doc) ?? box;
    for (const s of IG_SHAPES) {
      const option = controlIn(here, s.words);
      if (option) return { option, step: s.step };
    }
    return null;
  }, 3_000);
  if (!shape) {
    steps.push('crop:none');
    return true;
  }
  shape.option.click();
  steps.push(shape.step);
  await pause(400);
  return true;
}

/**
 * Leaves Instagram's caption box, as a person does on the way to Share, so Instagram keeps the words. Its caption box
 * (Lexical) hands its words to the post only when it loses the focus: a person's press on Share moves the focus there
 * first, but a script's click doesn't. So every post went up with no caption and no hashtags, though the box showed
 * them all and its count said so (the owner, 2 Dec 2026; #622 blamed the hashtags, which wasn't it). Tried in
 * Instagram's own Create new post that day: the words it would share stayed empty until the box was left, and were
 * all there after, whether the box was left or only told it was.
 *
 * The box is left (`blur`). A window behind the person's may not say so, so then the box is told it was left, as its
 * page would tell it. Whether it was left or told goes in the steps.
 */
function igLeaveCaption(win: PageWindow, writing: HTMLElement, steps: string[]): void {
  let left = false;
  const heard = () => {
    left = true;
  };
  writing.addEventListener('blur', heard);
  writing.blur();
  writing.removeEventListener('blur', heard);
  if (!left) writing.dispatchEvent(new win.FocusEvent('blur'));
  steps.push(left ? 'caption:left' : 'caption:told');
}

/**
 * Puts the post up on Instagram: Create (then Post), the files into Create new post, OK for a reel, the picture's own
 * shape under cropping's Select crop, Next past cropping and editing, the words in the caption box, then Share. The
 * words go in last, as Instagram asks for them, and the box is left before Share so Instagram keeps them
 * (`igLeaveCaption`).
 */
async function instagramPost(
  doc: Document,
  ask: PostAsk,
  steps: string[],
  end: (result: PostDone['result'], pressed?: boolean) => PostDone,
): Promise<PostDone> {
  await igCloseAsks(doc, steps);
  let box = igDialog(doc);
  const hasField = (d: Element | null) =>
    !!d && [...d.querySelectorAll<HTMLInputElement>('input[type="file"]')].some(takesMedia);
  if (!hasField(box)) {
    const create = [...doc.querySelectorAll<HTMLElement>(`${CONTROLS}, a[href]`)].find(
      (c) =>
        shown(c) &&
        !c.closest(OVER_THE_PAGE) &&
        (says(c, IG_CREATE) || !!c.querySelector('svg[aria-label="New post" i]')),
    );
    if (!create) return end('none');
    // Anything showing Post before Create was pressed (a comment's) is never the kind to pick. Create's own menu is
    // on the page already, hidden until it's pressed, so only what showed counts.
    const before = new Set(
      [...doc.querySelectorAll<HTMLElement>(`${CONTROLS}, a[href]`)].filter(
        (c) => shown(c) && says(c, IG_KIND),
      ),
    );
    create.click();
    steps.push('start');
    let picked = false;
    box = await waitFor(() => {
      const d = igDialog(doc);
      if (hasField(d)) return d;
      const kind = picked
        ? null
        : [...doc.querySelectorAll<HTMLElement>(`${CONTROLS}, a[href]`)].find(
            (c) => shown(c) && !before.has(c) && says(c, IG_KIND),
          );
      if (kind) {
        kind.click();
        picked = true;
        steps.push('kind');
      }
      return null;
    });
  }
  if (!box) return end('none');
  steps.push('box');
  if (!ask.files.length) return end('no_media');
  const files = filesOf(doc, ask.files);
  let took = false;
  const field = [...box.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(takesMedia);
  if (field) {
    giveFiles(field, files);
    steps.push('media:field');
    took = await igTookThem(doc);
  }
  const pick = !took ? controlIn(box, IG_PICK) : null;
  if (pick) {
    pick.click();
    steps.push('media:button');
    const asked = await waitFor(
      () => doc.querySelector<HTMLInputElement>('input[type="file"][data-hfos-picked]'),
      3_000,
    );
    if (asked) {
      asked.removeAttribute('data-hfos-picked');
      giveFiles(asked, files);
      steps.push('media:asked');
      took = await igTookThem(doc);
    }
  }
  const win = windowOf(doc);
  const dropped = !took ? transferOf(doc, files) : null;
  if (dropped && win.DragEvent) {
    const target = box.querySelector('[role="presentation"]') ?? box;
    for (const type of ['dragenter', 'dragover', 'drop']) {
      target.dispatchEvent(
        new win.DragEvent(type, { dataTransfer: dropped, bubbles: true, cancelable: true }),
      );
      await pause(150);
    }
    steps.push('media:drop');
    took = await igTookThem(doc);
  }
  if (!took) return end('no_media');
  steps.push('media');
  // OK for a reel, the picture's own shape, then Next past cropping and editing, until the caption box and Share show.
  let caption: { box: Element; writing: HTMLElement; share: HTMLElement } | null = null;
  let shaped = false;
  for (let round = 0; round < 8 && !caption; round++) {
    const now = igDialog(doc);
    if (!now) return end('not_sent');
    const writing = [...now.querySelectorAll<HTMLElement>(WRITING_BOX)].find(shown);
    const share = controlIn(now, POST);
    if (writing && share) {
      caption = { box: now, writing, share };
      break;
    }
    const ok = controlIn(now, IG_OK);
    if (!ok && !shaped) shaped = await igKeepShape(doc, now, steps);
    // Next is in the same box as cropping's shapes, which may show over it in a box of their own.
    const next = ok ? null : controlIn(now.isConnected ? now : (igDialog(doc) ?? now), NEXT);
    if (ok) {
      ok.click();
      steps.push('reel:ok');
    } else if (next) {
      next.click();
      steps.push('next');
    }
    // Waits for the step to change: the control pressed goes, or the caption box shows.
    const pressed = ok ?? next;
    await waitFor(
      () =>
        (pressed && !pressed.isConnected) ||
        (pressed && !shown(pressed)) ||
        [...(igDialog(doc)?.querySelectorAll(WRITING_BOX) ?? [])].some(shown)
          ? true
          : null,
      pressed ? 6_000 : 2_000,
    );
    await pause(600);
  }
  if (!caption) return end('not_sent');
  const { writing } = caption;
  // Something written there already is the person's: left alone.
  if (clean(writing.textContent) || (writing as HTMLTextAreaElement).value) return end('not_sent');
  writing.focus();
  writing.click();
  await pause(300);
  if (writing.tagName === 'TEXTAREA') {
    (writing as HTMLTextAreaElement).value = ask.text;
    writing.dispatchEvent(new win.Event('input', { bubbles: true }));
  } else await putPostIn(doc, writing, ask.text, (b) => !!clean(b.textContent));
  await pause(800);
  if (!clean(writing.textContent) && !(writing as HTMLTextAreaElement).value)
    return end('not_sent');
  steps.push('typed');
  igLeaveCaption(win, writing, steps);
  await pause(300);
  const share = controlIn(caption.box, POST) ?? caption.share;
  share.click();
  steps.push('post');
  const video = ask.files.some((f) => f.type.startsWith('video/'));
  const went = await waitFor(
    () => {
      // What Instagram's boxes over the page say, never a post in the feed behind them.
      const words = [...doc.querySelectorAll(OVER_THE_PAGE)].map(wordsIn).join(' ');
      if (IG_NOT_SHARED.test(words)) return 'no';
      return IG_SHARED.test(words) ? 'yes' : null;
    },
    video ? IG_VIDEO_MS : POSTING_MS * 2,
  );
  if (went !== 'yes') return end('not_sent', true);
  // Closes Instagram's "shared" box, as a person would.
  const close = [...doc.querySelectorAll<HTMLElement>(CONTROLS)].find(
    (c) =>
      shown(c) && (/^close$/i.test(wordsOf(c)) || !!c.querySelector('svg[aria-label="Close" i]')),
  );
  close?.click();
  return end('done', true);
}

/** Puts the post up in the composer the page shows. */
export async function postHere(doc: Document, ask: PostAsk): Promise<PostDone> {
  const steps: string[] = [];
  const end = (
    result: PostDone['result'],
    pressed = false,
    url: string | null = null,
  ): PostDone => ({
    result,
    pressed,
    url,
    steps,
  });
  if (ask.where === 'instagram') return instagramPost(doc, ask, steps, end);
  if (ask.where === 'threads' || ask.where === 'x')
    return postShort(
      doc,
      { where: ask.where, text: ask.text, chain: ask.chain ?? [], files: ask.files },
      {
        addFiles: (box, writing, files) => addFiles(doc, box, writing, files, steps),
        filesOf: (files) => filesOf(doc, files),
        end,
        steps,
      },
    );
  const find = ask.where === 'business' ? businessComposer : composerIn;
  let box = find(doc);
  if (!box && ask.where !== 'business') {
    const start = startIn(doc);
    if (!start) return end('none');
    start.click();
    steps.push('start');
    box = await waitFor(() => composerIn(doc));
  } else if (!box) box = await waitFor(() => businessComposer(doc), 15_000);
  if (!box) return end('none');
  steps.push('box');
  const writing = [...box.querySelectorAll<HTMLElement>(WRITING_BOX)].find(shown);
  if (!writing) return end('none');
  // Something written there already is the person's: left alone.
  if (clean(writing.textContent) || (writing as HTMLTextAreaElement).value) return end('not_sent');
  writing.focus();
  writing.click();
  await pause(300);
  if (writing.tagName === 'TEXTAREA') {
    (writing as HTMLTextAreaElement).value = ask.text;
    writing.dispatchEvent(new (windowOf(doc).Event)('input', { bubbles: true }));
  } else await putPostIn(doc, writing, ask.text, (b) => !!clean(b.textContent));
  await pause(800);
  if (!clean(writing.textContent) && !(writing as HTMLTextAreaElement).value)
    return end('not_sent');
  steps.push('typed');
  if (ask.files.length) {
    const files = filesOf(doc, ask.files);
    if (!(await addFiles(doc, box, writing, files, steps))) return end('no_media');
    steps.push('media');
    // LinkedIn's picture editor: Next (or Done) takes it back to the box with the pictures.
    const editor = pictureEditor(doc, box);
    if (editor) {
      const next = controlIn(editor, NEXT);
      if (next) {
        next.click();
        steps.push('editor:next');
        await waitFor(() => (pictureEditor(doc, box!) ? null : true), 6_000);
      }
    }
    // Facebook uploads the pictures before Post turns on: it's waited on below.
    if (!box.isConnected) box = find(doc) ?? box;
  }
  if (ask.where === 'business') await instagramOff(doc, box, steps);
  let post = await waitFor(() => controlIn(box!, POST), ask.files.length ? 20_000 : 4_000);
  if (!post) {
    // The newer Facebook box asks for Next first, then shows its own Post.
    const next = controlIn(box, NEXT);
    if (!next) return end('not_sent');
    next.click();
    steps.push('next');
    post = await waitFor(() => {
      const now = composerIn(doc) ?? box!;
      return controlIn(now, POST);
    }, 8_000);
    if (!post) return end('not_sent');
  }
  const posted = box;
  post.click();
  steps.push('post');
  const business = ask.where === 'business';
  const went = await waitFor(
    () =>
      !posted.isConnected ||
      !shown(posted) ||
      (business && (PUBLISHED.test(wordsIn(doc.body)) || !businessComposer(doc))) ||
      linkShown(doc)
        ? true
        : null,
    business ? BUSINESS_POSTING_MS : POSTING_MS,
  );
  if (!went) return end('not_sent', true);
  return end('done', true, await waitFor(() => linkShown(doc), 4_000));
}

/**
 * The numbers Business Suite might open the Page by, likeliest first, from its own page. A Page on Facebook's newer
 * kind has two: the one in its link (`profile.php?id=…`), which Business Suite says isn't available, and its Page's
 * own (`delegate_page`), which it opens (the owner's first Page post, 13 Nov 2026, 0.139.0). Facebook says them in
 * the data the page came with and in its app links (`fb://page/?id=…`, `fb://profile/…`).
 */
export function pageIdsHere(doc: Document, href: string): string[] {
  const found: { id: string; rank: number }[] = [];
  const add = (id: string | null | undefined, rank: number) => {
    if (id && /^\d{5,20}$/.test(id)) found.push({ id, rank });
  };
  for (const script of doc.querySelectorAll('script')) {
    const text = script.textContent ?? '';
    if (text.length > 2_000_000) continue;
    add(/"delegate_page":\{[^{}]{0,400}?"id":"(\d{5,20})"/.exec(text)?.[1], 0);
    add(/"delegate_page_id":"(\d{5,20})"/.exec(text)?.[1], 0);
    add(/"pageID":"(\d{5,20})"/.exec(text)?.[1], 1);
    add(/"page_id":"(\d{5,20})"/.exec(text)?.[1], 5);
  }
  for (const meta of doc.querySelectorAll('meta[property^="al:"], meta[content^="fb://"]')) {
    const content = meta.getAttribute('content') ?? '';
    add(/fb:\/\/page\/(?:\?id=)?(\d{5,20})/.exec(content)?.[1], 2);
    add(/fb:\/\/profile\/(\d{5,20})/.exec(content)?.[1], 4);
  }
  try {
    add(new URL(href).searchParams.get('id'), 3);
  } catch {
    // Not a link with its number in it.
  }
  return [...new Set(found.sort((a, b) => a.rank - b.rank).map((f) => f.id))];
}
