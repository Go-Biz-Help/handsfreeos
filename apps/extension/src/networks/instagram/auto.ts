/**
 * The presses Instagram's runner makes on its own (src/auto/instagram.ts; the Instagram and Alignable plan's part 14),
 * once the person lets it, each only on the page it's for, in the runner's tab (../looking/kit.ts):
 *
 * - **Their latest posts**, read off their account's grid, each by its link with what Instagram says it shows.
 * - **Like** on one of their posts, on that post's own page: only a post whose own link names them, or one they made
 *   with its author (from 0.140.2), only its own Like (in the bar with its Comment, never a comment's, which sits by its
 *   Reply), and only while it says Like. It's liked once it says Unlike.
 * - **Like** on their comment (decision 116, from 0.108.0), the warm-up for someone found by their comment on a good
 *   post: on that post's own page, the first comment its own link (/p/<code>/c/<id>/) says they wrote, and only its
 *   own small Like beside it, never the post's; only while it says Like, and it's liked once it says Unlike.
 * - **Their story** (decision 111, from 0.103.0), on its own page (/stories/<name>/): View story pressed where Instagram
 *   asks first, watched a few seconds, then the viewer's own Like (beside its box to reply in) pressed while it says
 *   Like, and the viewer closed with its own Close. Only while the page is their story; liked once it says Unlike.
 * - **Follow** (or Follow Back) on their account's own page, under their name, only while it says so; followed once it
 *   says Following, or Requested for a private account.
 * - **Message** under their name, which opens a chat with them: over the page, or on its own page.
 * - **A message** in their chat: typed only into its own box (Message), on its page with them or over their account,
 *   while the box is empty, and sent with the box's own Send. It went once the box empties.
 * - **A comment** on a good post of theirs (decision 92, from 0.95.0), once the person OK'd it or the comment hold is
 *   past: only on that post's own page, whose own link names them; only in the post's own box (never one drawn to
 *   reply under someone's comment), only while it's empty, typed as a person types, and sent with that box's own
 *   form's Post. It went once the box empties.
 *
 * Nothing else is pressed, and nothing is written anywhere else. Like the readers, it goes by Instagram's own words,
 * labels, roles and link addresses, never class names.
 */
import type { CommentLiked, TheirComment } from '../../messages';
import type { AutoResult, TheirPost } from '../facebook/auto';
import { clean } from '../facebook/dom';
import { visible } from '../facebook/fetch';
import type { ProfileRef } from '../facebook/types';
import {
  boxesSaying,
  controlsSaying,
  mainOf,
  nameOf,
  pause,
  pressEnter,
  waitFor,
  writeIn,
  writingIn,
} from '../looking/looks';
import type { CommentOn } from '../looking/site';
import {
  authorOf,
  chatOn,
  commentPartsIn,
  linksIn,
  madeWithOf,
  ownOf,
  postRootOf,
  profileOn,
  says,
} from './read';
import {
  instagramUrl,
  isCommentLink,
  kindOf,
  partsOf,
  postAuthorOf,
  postOf,
  profileOf,
  storyOf,
} from './urls';

const FOLLOW = /^(follow|follow back)$/i;
const FOLLOWED = /^(following|requested)$/i;
const LIKE = /^like$/i;
const LIKED = /^unlike$/i;
const COMMENT = /^comment$/i;
const REPLY = /^reply$/i;
const MESSAGE = /^message$/i;
const SEND = /^send$/i;
/** A post's own box to comment in, as its label says, and its form's Post. */
const COMMENT_BOX = /^add a comment/i;
const POST = /^post$/i;
/** A chat's box to write in, as its label says. */
const CHAT_BOX = /^(message|write a message)/i;
/** How long a like, a follow and a message are waited on to show they went. */
const WENT_MS = 6_000;
const SENT_MS = 8_000;
/** How long a reel's comments are waited on to show their box: they load beside the player after its Comment. */
const REEL_BOX_MS = 15_000;

/** Whether an account is the one asked for: the same name in its address, whatever its case. */
const isThem = (username: string | null | undefined, them: ProfileRef): boolean =>
  !!username && !!them.username && username.toLowerCase() === them.username.toLowerCase();

/** Their account's own page in the tab: its address and its header both theirs. */
function theirAccount(doc: Document, href: string, them: ProfileRef) {
  const page = instagramUrl(href);
  if (!page || kindOf(page) !== 'profile' || !isThem(profileOf(page)?.username, them)) return null;
  const profile = profileOn(doc, href);
  const header = mainOf(doc).querySelector('header');
  return profile && header && isThem(profile.username, them) ? { profile, header } : null;
}

// ------------------------------------------------------------------------------------------------ likes

/** Their latest posts, off their account's grid: each by its link, with what Instagram says it shows. */
export function theirPosts(doc: Document, href: string, them: ProfileRef): TheirPost[] {
  const account = theirAccount(doc, href, them);
  if (!account) return [];
  return account.profile.posts.map((url, i) => ({
    url,
    when: null,
    text: account.profile.pictures[i] ?? '',
    pictures: [],
    liked: false,
  }));
}

/**
 * Whether a part holds a post's Comment: by its name, or by its icon's label where its count names it, as the reels
 * player's does ("2" beside the icon, in the same button).
 */
function holdsComment(part: Element): boolean {
  if (says(part, COMMENT)) return true;
  return [...part.querySelectorAll('svg[aria-label]')].some(
    (icon) =>
      COMMENT.test(clean(icon.getAttribute('aria-label'))) &&
      !!icon.closest('button, [role="button"]') &&
      part.contains(icon.closest('button, [role="button"]')),
  );
}

/** The bar a post's own Like sits in, with its Comment, a part or three out; null for a comment's, by its Reply. */
function postLikeBar(control: Element): Element | null {
  let bar: Element | null = control.parentElement;
  for (let n = 0; bar && n < 3 && !holdsComment(bar); n++) bar = bar.parentElement;
  return bar && holdsComment(bar) && !says(bar, REPLY) ? bar : null;
}

/** The post's own Like (or Unlike): in the bar with its Comment, never a comment's, which has its Reply beside it. */
export function postLikeOf(root: Element): HTMLElement | null {
  return controlsSaying(root, /^(like|unlike)$/i, true).find((c) => postLikeBar(c)) ?? null;
}

/**
 * The reel the reels player opened on (/reels/<code>/): Instagram draws reels there one under another, with no article
 * around each and no link to the reel itself in it, the one in the address first and the next after it (the owner's
 * problem reports of 12 Nov 2026: no like on a reel ever went, as no post's author was found, and its Comment, named
 * by its count, didn't say Comment). Each reel's part holds its video, its account's links (to /<name>/reels/) over it
 * and the bar with its Like and Comment beside it: the first post Like's part, out to where it holds an account's link,
 * while that holds no other Like. Null anywhere else.
 */
export function openedReelOf(doc: Document, href: string): Element | null {
  const page = instagramUrl(href);
  if (!page || partsOf(page)[0]?.toLowerCase() !== 'reels' || kindOf(page) !== 'post') return null;
  const main = mainOf(doc);
  if (main.querySelector('article')) return null;
  const like = postLikeOf(main);
  for (let up = like?.parentElement ?? null; up && main.contains(up); up = up.parentElement) {
    if (!linksIn(up, href).some(({ url }) => profileOf(url))) continue;
    return reelLikes(up) === 1 ? up : null;
  }
  return null;
}

/** How many reels' own Likes a part holds: each by the bar it shares with a Comment. */
function reelLikes(part: Element): number {
  return controlsSaying(part, /^(like|unlike)$/i, true).filter((control) => {
    const bar = postLikeBar(control);
    return !!bar && part.contains(bar);
  }).length;
}

/** Who posted the reel: the first account its part links to, over its video, before any name in its words. */
function reelAuthorOf(reel: Element, href: string): string | null {
  for (const { url } of linksIn(reel, href)) {
    const account = profileOf(url);
    if (account) return account.username;
  }
  return null;
}

/**
 * Whether they made the post with its author (`madeWithOf`, from 0.140.2): named beside them, or among the others
 * behind its button ("and 2 others"), which only a post picked as theirs, by its own address, is taken to be.
 */
function madeWithThem(
  root: Element,
  href: string,
  author: string | null,
  them: ProfileRef,
  picked: boolean,
): boolean {
  if (!author) return false;
  const made = madeWithOf(root, href, author);
  return made.names.some((name) => isThem(name, them)) || (made.hidden && picked);
}

/**
 * Likes the post the tab shows, when it's theirs (its own link names them, or they made it with its author) and the
 * one picked: `done` once it says Unlike, `already` when it did, `none` when it isn't theirs or has no Like, `not_sent`
 * when Instagram didn't take it. In the reels player, it's the reel it opened on, and its account's links over it name
 * them (`openedReelOf`).
 */
export async function likeTheirPost(
  doc: Document,
  href: string,
  them: ProfileRef,
  pick: { readonly index: number; readonly url: string | null },
): Promise<{ readonly result: AutoResult; readonly postUrl: string | null }> {
  const page = instagramUrl(href);
  const url = page && kindOf(page) === 'post' ? postOf(page) : null;
  if (!url || (pick.url && postOf(new URL(pick.url)) !== url))
    return { result: 'none', postUrl: pick.url };
  const reel = openedReelOf(doc, href);
  const root = reel ?? postRootOf(doc);
  const author = reel
    ? reelAuthorOf(reel, href)
    : (authorOf(root, href, partsOf(new URL(url))[1]!)?.username ?? null);
  if (!isThem(author, them) && !madeWithThem(root, href, author, them, !!pick.url))
    return { result: 'none', postUrl: url };
  const like = postLikeOf(root);
  if (!like) return { result: 'none', postUrl: url };
  if (LIKED.test(nameOf(like))) return { result: 'already', postUrl: url };
  if (!LIKE.test(nameOf(like))) return { result: 'none', postUrl: url };
  like.click();
  // Instagram may draw the bar again: its Like is found again each look.
  const went = await waitFor(() => {
    const now = postLikeOf((reel ? openedReelOf(doc, href) : null) ?? postRootOf(doc));
    return now && LIKED.test(nameOf(now)) ? true : null;
  }, WENT_MS);
  return { result: went ? 'done' : 'not_sent', postUrl: url };
}

// ------------------------------------------------------------------------------------------------ comments

/** How far out from a comment's part its own Like is looked for: Instagram puts it beside the words, not under them. */
const COMMENT_LIKE_STEPS = 3;

/**
 * Their comment on the post the tab shows (decision 116): the first of its comments they wrote, by its own link, with
 * its own Like (or Unlike), the small one beside it: in the comment's part, or a part or two out from it while that
 * holds no other comment and isn't the post's own bar. Null when the page shows no comment of theirs.
 */
export function theirCommentOn(
  doc: Document,
  href: string,
  them: ProfileRef,
): { readonly url: string; readonly text: string; readonly like: HTMLElement | null } | null {
  const root = postRootOf(doc);
  const { found } = commentPartsIn(root, href, Number.POSITIVE_INFINITY);
  const theirs = found.find((f) => isThem(f.comment.username, them));
  if (!theirs) return null;
  const others = found.filter((f) => f !== theirs).map((f) => f.part);
  const postLike = postLikeOf(root);
  let like: HTMLElement | null = null;
  for (
    let up: Element | null = theirs.part, steps = 0;
    up && up !== root && steps <= COMMENT_LIKE_STEPS && !like;
    up = up.parentElement, steps++
  ) {
    const around = up;
    if (others.some((part) => around.contains(part)) || (postLike && around.contains(postLike)))
      break;
    like = controlsSaying(around, /^(like|unlike)$/i, true)[0] ?? null;
  }
  return { url: theirs.url, text: theirs.comment.text, like };
}

/** Whether the tab shows the post asked for: the same post's code, however each link was written. */
function onPost(href: string, postUrl: string): boolean {
  const page = instagramUrl(href);
  const asked = instagramUrl(postUrl);
  const url = page && kindOf(page) === 'post' ? postOf(page) : null;
  return !!url && !!asked && postOf(asked) === url;
}

/**
 * Their comment on the post asked for, as the tab shows it (decision 116): what it says, its own link, and whether the
 * person's like is on it (null with no Like to press). Null when the page isn't that post or shows no comment of theirs.
 */
export function theirComment(
  doc: Document,
  href: string,
  them: ProfileRef,
  postUrl: string,
): TheirComment | null {
  const theirs = onPost(href, postUrl) ? theirCommentOn(doc, href, them) : null;
  if (!theirs) return null;
  return {
    text: theirs.text || null,
    commentUrl: theirs.url,
    liked: theirs.like ? LIKED.test(nameOf(theirs.like)) : null,
  };
}

/**
 * Likes their comment on the post the tab shows (decision 116: the warm-up for someone found by their comment on a
 * good post), when it's the post asked for: its own Like, beside it, pressed while it says Like. `done` once it says
 * Unlike, `already` when it did, `none` when the page isn't that post, shows no comment of theirs or no Like on it,
 * `not_sent` when Instagram didn't take it; with the comment's own link and what it says.
 */
export async function likeTheirComment(
  doc: Document,
  href: string,
  them: ProfileRef,
  postUrl: string,
): Promise<CommentLiked> {
  if (!onPost(href, postUrl)) return { result: 'none', commentUrl: null, text: null };
  const theirs = theirCommentOn(doc, href, them);
  const said = { commentUrl: theirs?.url ?? null, text: theirs?.text || null };
  if (!theirs?.like) return { result: 'none', ...said };
  if (LIKED.test(nameOf(theirs.like))) return { result: 'already', ...said };
  if (!LIKE.test(nameOf(theirs.like))) return { result: 'none', ...said };
  theirs.like.click();
  // Instagram may draw the comments again: its Like is found again each look.
  const went = await waitFor(() => {
    const now = theirCommentOn(doc, href, them)?.like;
    return now && LIKED.test(nameOf(now)) ? true : null;
  }, WENT_MS);
  return { result: went ? 'done' : 'not_sent', ...said };
}

// ------------------------------------------------------------------------------------------------ stories

/** What Instagram asks first on a story's own page, and the viewer's own Close. */
const VIEW_STORY = /^view story$/i;
const CLOSE = /^close$/i;
/** The viewer's box to reply in: "Reply to dana.reyes…". */
const REPLY_TO = /^reply to\b/i;
/** How long the viewer is waited on, and how long a story is watched before its Like, as a person watches. */
const VIEWER_MS = 8_000;
const WATCH_MS = { least: 3_000, most: 5_000 } as const;

/** The story the tab shows, when it's theirs (/stories/<name>/…, by the name in it): its address, else null. */
function theirStoryAt(doc: Document, href: string, them: ProfileRef): string | null {
  const at = instagramUrl(doc.defaultView?.location.href ?? href);
  return at && kindOf(at) === 'story' && isThem(storyOf(at), them) ? at.href : null;
}

/** The viewer's own Like (or Unlike): the only one on the page, or else the one nearest its box to reply in. */
export function storyLikeOf(doc: Document): HTMLElement | null {
  const likes = controlsSaying(doc.body, /^(like|unlike)$/i, true);
  if (likes.length <= 1) return likes[0] ?? null;
  const box = boxesSaying(doc, REPLY_TO)[0];
  for (let up = box?.parentElement ?? null, n = 0; up && n < 8; up = up.parentElement, n++) {
    const around = up;
    const near = likes.find((like) => around.contains(like));
    if (near) return near;
  }
  return null;
}

/**
 * Likes their story on its own page (decision 111): View story pressed where Instagram asks first, watched a few
 * seconds, then the viewer's own Like pressed while it says Like, and the viewer closed with its own Close. `done` once
 * it says Unlike, `already` when it did, `none` when the page isn't their story or shows no Like, `not_sent` when
 * Instagram didn't take it; with the address of the story it liked.
 */
export async function likeTheirStory(
  doc: Document,
  href: string,
  them: ProfileRef,
): Promise<{ readonly result: AutoResult; readonly storyUrl: string | null }> {
  if (!theirStoryAt(doc, href, them)) return { result: 'none', storyUrl: null };
  controlsSaying(doc.body, VIEW_STORY)[0]?.click();
  const shown = await waitFor(
    () => (theirStoryAt(doc, href, them) ? storyLikeOf(doc) : null),
    VIEWER_MS,
  );
  if (!shown) return { result: 'none', storyUrl: theirStoryAt(doc, href, them) };
  await pause(WATCH_MS.least + Math.random() * (WATCH_MS.most - WATCH_MS.least));
  // Found again after the watch: the viewer may have gone on to their next story, or past their last.
  const storyUrl = theirStoryAt(doc, href, them);
  const like = storyUrl ? storyLikeOf(doc) : null;
  if (!storyUrl || !like) return { result: 'none', storyUrl };
  let result: AutoResult = 'none';
  if (LIKED.test(nameOf(like))) result = 'already';
  else if (LIKE.test(nameOf(like))) {
    like.click();
    const went = await waitFor(() => {
      const now = storyLikeOf(doc);
      return now && LIKED.test(nameOf(now)) ? true : null;
    }, WENT_MS);
    result = went ? 'done' : 'not_sent';
  }
  controlsSaying(doc.body, CLOSE, true)[0]?.click();
  return { result, storyUrl };
}

// ------------------------------------------------------------------------------------------------ follow

/**
 * Presses Follow (or Follow Back) under their name on their account's own page, while it says so: `done` once it says
 * Following or Requested, `already` when it did, `none` when it isn't their page or has no Follow, `not_sent` when
 * Instagram didn't take it.
 */
export async function followThem(
  doc: Document,
  href: string,
  them: ProfileRef,
): Promise<AutoResult> {
  const account = theirAccount(doc, href, them);
  if (!account) return 'none';
  if (controlsSaying(account.header, FOLLOWED, true).length) return 'already';
  const follow = controlsSaying(account.header, FOLLOW)[0];
  if (!follow) return 'none';
  follow.click();
  const went = await waitFor(() => {
    const header = mainOf(doc).querySelector('header');
    return header && controlsSaying(header, FOLLOWED, true).length ? true : null;
  }, WENT_MS);
  return went ? 'done' : 'not_sent';
}

// ------------------------------------------------------------------------------------------------ messages

/** Presses Message under their name on their account's own page, which opens a chat with them. Whether it could. */
export function openTheirChat(doc: Document, href: string, them: ProfileRef): boolean {
  const account = theirAccount(doc, href, them);
  const message = account ? controlsSaying(account.header, MESSAGE)[0] : null;
  if (!message) return false;
  message.click();
  return true;
}

/** Where a chat's messages are: who they link to (a shared post's author, an account sent) isn't who it's with. */
const MESSAGES = '[role="row"], [role="article"], [role="grid"], [role="log"]';
/** The label Instagram puts on a chat's messages: "Messages in conversation with Dana Reyes". */
const CONVERSATION = /^(messages in )?conversation (with|titled)\b/i;
/** Where a person writes. */
const WRITING = 'textarea, input[type="text"], [role="textbox"], [contenteditable="true"]';

const isConversation = (element: Element) =>
  CONVERSATION.test(element.getAttribute('aria-label')?.trim() ?? '');

/**
 * Whether a link sits in a chat's messages, within a part of the page: in a message, the list labelled as them, or
 * anything around messages short of the box to write in, as Instagram's list and each message's group are, whose
 * pictures link to whoever wrote them (in a group chat, any of its people).
 */
function inMessages(link: Element, part: Element, box: Element): boolean {
  for (let up: Element | null = link; up && up !== part; up = up.parentElement)
    if (
      up.matches(MESSAGES) ||
      isConversation(up) ||
      (!up.contains(box) && up.querySelector('[role="article"]'))
    )
      return true;
  return false;
}

/**
 * The account a chat opened over a page is with: the one other than the person's own that the nearest part around its
 * box links to outside the chat's messages, as its header does. Never the main column or past it, a part with a
 * second box to write in or a second chat's messages, or past the chat's own dialog: past those, the links are the
 * page's or another chat's. Null when it links to nobody there, or to more than one.
 */
function withAround(box: Element, doc: Document, href: string): string | null {
  const own = ownOf(doc, href)?.toLowerCase();
  const main = mainOf(doc);
  for (let up = box.parentElement; up && !up.contains(main); up = up.parentElement) {
    if (
      up.querySelectorAll(WRITING).length > 1 ||
      [...up.querySelectorAll('[aria-label]')].filter(isConversation).length > 1
    )
      return null;
    const part = up;
    const accounts = new Set(
      linksIn(part, href)
        .filter(({ a }) => !inMessages(a, part, box))
        .map(({ url }) => profileOf(url)?.username.toLowerCase())
        .filter((u): u is string => !!u && u !== own),
    );
    if (accounts.size > 1) return null;
    if (accounts.size === 1) return [...accounts][0]!;
    if (part.matches('[role="dialog"], dialog')) return null;
  }
  return null;
}

/**
 * The box to write to them in: on their chat's own page (/direct/t/<id>/), when it's with them, its own box; else, in
 * a chat opened over their account, outside the page's main column, the one box whose chat is with them. A chat left
 * open from someone else is never theirs.
 */
export function chatBoxFor(doc: Document, href: string, them: ProfileRef): HTMLElement | null {
  const page = instagramUrl(href);
  if (page && kindOf(page) === 'chat') {
    const chat = chatOn(doc, href, ownOf(doc, href));
    if (!isThem(chat?.with?.username, them)) return null;
    const boxes = boxesSaying(mainOf(doc), CHAT_BOX);
    return boxes.length === 1 ? boxes[0]! : null;
  }
  const main = mainOf(doc);
  const theirs = boxesSaying(doc, CHAT_BOX).filter(
    (box) => !main.contains(box) && isThem(withAround(box, doc, href), them),
  );
  return theirs.length === 1 ? theirs[0]! : null;
}

/**
 * Whether a box found as theirs still is, by what's around it rather than its label, which Instagram may change once
 * something is written: on their chat's own page, still in the chat with them and the only box there to write a
 * message in; over the page, outside the main column, its chat still with them, and no other box's chat with them.
 */
function stillTheirs(doc: Document, href: string, them: ProfileRef, box: HTMLElement): boolean {
  if (!box.isConnected || !visible(box)) return false;
  const main = mainOf(doc);
  const page = instagramUrl(href);
  if (page && kindOf(page) === 'chat')
    return (
      isThem(chatOn(doc, href, ownOf(doc, href))?.with?.username, them) &&
      main.contains(box) &&
      boxesSaying(main, CHAT_BOX).every((other) => other === box)
    );
  return (
    !main.contains(box) &&
    isThem(withAround(box, doc, href), them) &&
    boxesSaying(doc, CHAT_BOX).every(
      (other) =>
        other === box || main.contains(other) || !isThem(withAround(other, doc, href), them),
    )
  );
}

/** The box's own Send: the nearest part around it that holds one, never past one with another box to write in. */
function sendFor(box: Element): HTMLElement | null {
  for (let up = box.parentElement, n = 0; up && n < 6; up = up.parentElement, n++) {
    if (up.querySelectorAll(WRITING).length > 1) return null;
    const send = controlsSaying(up, SEND).find((c) => visible(c));
    if (send) return send;
  }
  return null;
}

/** Whether the focus is in a box: on it, or on something inside it. */
const focusIn = (box: Element) => {
  const focused = box.ownerDocument.activeElement;
  return focused !== null && box.contains(focused);
};

/** Takes what was typed out of a box that was empty before, only with the focus in it. */
function takeOut(box: HTMLElement): void {
  box.focus();
  if (!focusIn(box)) return;
  if (box instanceof box.ownerDocument.defaultView!.HTMLTextAreaElement) box.select();
  else box.ownerDocument.getSelection()?.selectAllChildren(box);
  box.ownerDocument.execCommand('delete', false);
}

/**
 * Writes a message to them in their chat and sends it, waiting a little for its box to show. Nothing is typed unless
 * the focus is in their box, and nothing is sent unless, once typed and again just before Send is pressed, it's still
 * their chat's box; else what was typed is taken out again (`not_theirs`).
 */
export async function writeMessage(
  doc: Document,
  href: string,
  text: string,
  them: ProfileRef,
): Promise<AutoResult> {
  // A chat opened over the page moves the tab nowhere; one on its own page has its own address.
  const here = () => doc.location?.href ?? href;
  const box = await waitFor(() => chatBoxFor(doc, here(), them), WENT_MS);
  if (!box) return 'none';
  // Something written there already is the person's: left alone.
  if (writingIn(box)) return 'not_sent';
  box.focus();
  box.click();
  await pause(300);
  if (!focusIn(box)) return 'not_theirs';
  doc.execCommand('insertText', false, text);
  await pause(800);
  const theirs = () => stillTheirs(doc, here(), them, box);
  if (writingIn(box) && !theirs()) {
    takeOut(box);
    return 'not_theirs';
  }
  if (!writingIn(box)) return 'not_sent';
  // Instagram shows Send once something's written: it's checked again just before it's pressed.
  const send = await waitFor(() => sendFor(box), 2_000);
  if (!send) return 'none';
  if (!writingIn(box)) return 'not_sent';
  if (!theirs()) {
    takeOut(box);
    return 'not_theirs';
  }
  send.click();
  return (await waitFor(() => (writingIn(box) ? null : true), SENT_MS)) ? 'done' : 'not_sent';
}

// ------------------------------------------------------------------------------------------------ comments

/** Who a post's own link names (/<name>/p/<code>/): never the account beside it, which may be someone it tags. */
function namedByItsLink(root: Element, href: string, code: string): string | null {
  for (const { url } of linksIn(root, href)) {
    const name = postAuthorOf(url);
    if (name && partsOf(url)[2] === code) return name;
  }
  return null;
}

/**
 * Whether a box sits among the post's comments, drawn to reply under one: the nearest part around it that holds a
 * comment (its own link, or its Reply) doesn't hold the post's own Like too, as the part around the post's own box
 * does.
 */
function amongComments(box: Element, root: Element, href: string): boolean {
  for (let up = box.parentElement; up; up = up.parentElement) {
    const comment = linksIn(up, href).some(({ url }) => isCommentLink(url)) || says(up, REPLY);
    if (comment) return postLikeOf(up) === null;
    if (up === root) break;
  }
  return false;
}

/**
 * The post's own box to comment in, on its page: the one box saying "Add a comment…" in the post's part of the page,
 * never one among its comments. Null with none, or with more than one, as which is the post's can't be told.
 */
export function postCommentBoxOf(doc: Document, href: string): HTMLElement | null {
  const root = postRootOf(doc);
  const boxes = boxesSaying(root, COMMENT_BOX).filter((box) => !amongComments(box, root, href));
  return boxes.length === 1 ? boxes[0]! : null;
}

/**
 * A reel's own Comment in the reels player: the button in its bar whose icon says Comment, named by its count beside
 * it. Pressing it opens the reel's comments, with their box to comment in (the owner's problem report of 15 Nov 2026:
 * a comment on a reel found no box, as the player shows none till its comments are open).
 */
function reelCommentOf(reel: Element): HTMLElement | null {
  const like = postLikeOf(reel);
  const bar = like ? postLikeBar(like) : null;
  const icon = bar
    ? [...bar.querySelectorAll('svg[aria-label]')].find((i) =>
        COMMENT.test(clean(i.getAttribute('aria-label'))),
      )
    : undefined;
  return icon?.closest<HTMLElement>('button, [role="button"]') ?? null;
}

/** The box to comment on the reel in, once its comments are open: the only one on the page that says so. */
function reelCommentBoxOf(doc: Document): HTMLElement | null {
  const boxes = boxesSaying(doc, COMMENT_BOX);
  return boxes.length === 1 ? boxes[0]! : null;
}

/**
 * The post's own part of its page, for a look at its picture or video before its comment is drafted (decision 166,
 * ../post-look.ts, from 0.140.0): given only on the post asked for, on its own page, when its own link names them, as
 * a comment goes (`writeTheirComment`). What's there but isn't the post's is ruled out: anything inside a link to
 * another post (the tiles under "More posts from"). In the reels player it's the reel it opened on, theirs by its
 * account's links over it or made with them, as a comment goes there, and never the next reel under it (from 0.141.3:
 * till then a reel's comment was written from its words alone, which for a reel are mostly in its video).
 */
export function theirPostPart(
  doc: Document,
  href: string,
  on: CommentOn,
): { readonly root: Element; readonly skip: (el: Element) => boolean } | null {
  const page = instagramUrl(href);
  const url = page && kindOf(page) === 'post' ? postOf(page) : null;
  const asked = instagramUrl(on.postUrl);
  if (!url || !asked || postOf(asked) !== url) return null;
  const code = partsOf(new URL(url))[1]!;
  const reel = openedReelOf(doc, href);
  const root = reel ?? postRootOf(doc);
  if (reel) {
    const author = reelAuthorOf(reel, href);
    if (!isThem(author, on.profile) && !madeWithThem(reel, href, author, on.profile, true))
      return null;
  } else if (!isThem(namedByItsLink(root, href, code), on.profile)) return null;
  const skip = (el: Element): boolean => {
    const link = el.closest('a[href]');
    const to = link ? instagramUrl(link.getAttribute('href') ?? '', href) : null;
    const other = to ? postOf(to) : null;
    return other !== null && other !== url;
  };
  return { root, skip };
}

/**
 * The box's own form's Post, while it's on: in its form, else the nearest part around it that holds one, else the one
 * Post in the box over the page it's in (a reel's comments, beside the player).
 */
function postFor(box: Element): HTMLElement | null {
  const form = box.closest('form');
  if (form) return controlsSaying(form, POST)[0] ?? null;
  for (let up = box.parentElement, n = 0; up && n < 3; up = up.parentElement, n++) {
    const post = controlsSaying(up, POST);
    if (post.length) return post.length === 1 ? post[0]! : null;
  }
  const over = box.closest('[role="dialog"]');
  const post = over ? controlsSaying(over, POST) : [];
  return post.length === 1 ? post[0]! : null;
}

/** What's written in a box, as one line: a plain box's value, or the words in one drawn to write in. */
const writtenIn = (box: Element): string =>
  clean('value' in box && typeof box.value === 'string' ? box.value : box.textContent);

/**
 * Comments on their post and posts it (decision 92), once the person OK'd it or the comment hold is past: only on the
 * post asked for, on its own page, when its own link names them (`on`); only in the post's own box, never one among its
 * comments, and only while that box is empty; typed as a person types (`writeIn`), then sent with that box's own Post.
 * `done` once the box empties; `none` with no such page or box, or no Post by it (what was typed is taken out again);
 * `not_sent` when the box had writing in it already, what was typed didn't take, or Instagram didn't take it. In the
 * reels player, the reel it opened on, theirs by its account's links (`openedReelOf`), its comments opened by its own
 * Comment for their box (from 0.141.1), waited on longer, and sent with Enter where no Post shows (from 0.162.0).
 */
export async function writeTheirComment(
  doc: Document,
  href: string,
  on: CommentOn,
  text: string,
): Promise<AutoResult> {
  const page = instagramUrl(href);
  const url = page && kindOf(page) === 'post' ? postOf(page) : null;
  const asked = instagramUrl(on.postUrl);
  if (!url || !asked || postOf(asked) !== url || !text.trim()) return 'none';
  const code = partsOf(new URL(url))[1]!;
  // In the reels player, the reel it opened on, theirs by its account's links over it (as a like goes), with its
  // comments opened by its own Comment to show its box.
  const reel = openedReelOf(doc, href);
  if (reel) {
    const author = reelAuthorOf(reel, href);
    if (!isThem(author, on.profile) && !madeWithThem(reel, href, author, on.profile, true))
      return 'none';
    const opener = reelCommentOf(reel);
    if (!opener) return 'none';
    if (opener.getAttribute('aria-expanded') !== 'true') opener.click();
  } else if (!isThem(namedByItsLink(postRootOf(doc), href, code), on.profile)) return 'none';
  // Instagram draws the form again once its box has the focus (Post shows), so the box is found again each look.
  const now = () => (reel ? reelCommentBoxOf(doc) : postCommentBoxOf(doc, href));
  const box = await waitFor(now, reel ? REEL_BOX_MS : WENT_MS);
  if (!box) return 'none';
  // Something written there already is the person's: left alone.
  if (writingIn(box)) return 'not_sent';
  box.focus();
  box.click();
  await pause(400);
  const live = now();
  if (!live) return 'none';
  if (writingIn(live)) return 'not_sent';
  writeIn(doc, live, text);
  const typed = await waitFor(() => {
    const b = now();
    return b && writtenIn(b) === clean(text) ? b : null;
  }, 1_500);
  const takeOut = () => {
    const b = now();
    if (b && writingIn(b)) writeIn(doc, b, '');
  };
  if (!typed) {
    takeOut();
    return 'not_sent';
  }
  const post = await waitFor(() => {
    const b = now();
    return b ? postFor(b) : null;
  }, 3_000);
  const emptied = () =>
    waitFor(() => {
      const b = now();
      return b && !writingIn(b) ? true : null;
    }, SENT_MS);
  if (!post) {
    // A reel's comments' box is a bare input with no form (the owner's problem report of 29 Nov 2026: the comment
    // typed, no Post was found by it, and it was taken out again with nothing sent). A person sends it with Enter.
    const b = now();
    if (reel && b && !b.closest('form') && writtenIn(b) === clean(text)) {
      pressEnter(doc, b);
      if (await emptied()) return 'done';
      takeOut();
      return 'not_sent';
    }
    takeOut();
    return 'none';
  }
  post.click();
  return (await emptied()) ? 'done' : 'not_sent';
}
