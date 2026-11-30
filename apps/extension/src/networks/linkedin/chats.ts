/**
 * The list of conversations in LinkedIn messaging (/messaging/): who each one is with, the last thing said and when.
 * Each conversation is found by its link (/messaging/thread/<id>/), wherever on the page the list is; the names in it
 * are the people in the conversation, in words ("Dana Reyes", "Dana Reyes, Sam Lee"). LinkedIn's newer list links to
 * none of them (`listedRows`).
 */
import { clean } from '../facebook/dom';
import { collectLinked, inTopBar, namesOn, shownLines, shownText } from './dom';
import { bestName } from './people';
import type { ChatSummary } from './types';
import { threadFromUrl } from './urls';
import { isLinkedInText, isWhen, UI_WORDS } from './vocabulary';

/** The label of LinkedIn's list of conversations, on the list and its heading. */
const CHAT_LIST = /^conversation list$/i;

/**
 * Whether a part of the page is in LinkedIn's list of conversations: the list its newer look labels Conversation List,
 * whose rows link to none of them. Each row ends with LinkedIn's line for screen readers: ". Press return to go to
 * conversation details". Until 0.160.3 the open conversation's reader (./chat.ts) took this list, the longest on the
 * page, for the conversation's messages, so every row in it, a sponsored one too, went in as a message in each chat it
 * read (the owner's screenshot, 30 Nov 2026).
 */
export function inChatList(element: Element): boolean {
  for (let at: Element | null = element; at; at = at.parentElement)
    if (CHAT_LIST.test(clean(at.getAttribute('aria-label')))) return true;
  return false;
}

/** LinkedIn's line for screen readers at the foot of each row of its list of conversations. */
export const CHAT_LIST_LINE = /\bpress return to go to\b/i;

/** What LinkedIn says about a conversation that isn't the last thing in it: "1 new notification", "Sponsored". */
const ABOUT_IT =
  /^(\d+ new (notifications?|messages?)|sponsored|inmail|active now|status is \w+)$/i;

export function readChats(root: Element, base: string): ChatSummary[] {
  const linked = collectLinked(
    root,
    base,
    (url) => {
      const thread = threadFromUrl(url);
      return thread ? { key: thread.id, value: thread } : null;
    },
    inTopBar,
  );
  const chats: ChatSummary[] = [];
  for (const entry of linked) {
    const lines = shownLines(entry.card, { max: 12 });
    // Its name is its heading, else the first line, else the picture's label.
    const heading = entry.card.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]');
    const name = bestName([
      ...(heading ? [shownText(heading)] : []),
      ...lines.slice(0, 1),
      ...namesOn(entry.anchors),
    ]);
    if (!name) continue;
    let preview: string | null = null;
    let when: string | null = null;
    for (const line of lines) {
      if (line === name || ABOUT_IT.test(line) || UI_WORDS.has(line.toLowerCase())) continue;
      // The time is a line of its own ("Oct 3", "2:15 PM") or at the end of the words: "You: see you then · Oct 3".
      const parts = line.split(/(?:^|\s+)·\s*/);
      const last = parts[parts.length - 1];
      if (last && isWhen(last)) {
        when ??= last;
        parts.pop();
      }
      const words = parts.join(' · ').trim();
      if (!words || preview !== null || isLinkedInText(words)) continue;
      preview = words;
    }
    chats.push({ name, thread: entry.value, preview, when });
  }
  return chats;
}

/** A conversation in the list by what its row shows: no link, so no id. */
export interface ListedRow {
  readonly name: string;
  readonly preview: string | null;
  readonly when: string | null;
}

/**
 * The conversations in LinkedIn's newer list, whose rows link to none of them (the owner's Check LinkedIn of 29 Oct
 * 2026: a list labelled Conversation List, each row its name in a heading, its time, and its last line in a paragraph,
 * opened by pressing it). Only the rows without a link: those with one are read by it (`readChats`). Its last line is
 * as shown, its label kept ("InMail • …"), so a reader can tell it apart.
 */
export function listedRows(root: Element): ListedRow[] {
  return rowsIn(root).flatMap(({ row, name }) => {
    const said = row.querySelector('p');
    const preview = (said && shownText(said)) || null;
    // An ad in the list ("Sponsored • …") is nobody's conversation: never opened, read or taken for a reply.
    if (preview && SPONSORED.test(preview)) return [];
    return [{ name, preview, when: clean(row.querySelector('time')?.textContent) || null }];
  });
}

/** The line of an ad in the list of conversations: "Sponsored • We honor your service…". */
const SPONSORED = /^sponsored\b/i;

/** The rows of the newer list that link to no conversation, each with its heading and the name it shows. */
function rowsIn(root: Element): { row: Element; heading: Element; name: string }[] {
  const rows: { row: Element; heading: Element; name: string }[] = [];
  for (const list of root.querySelectorAll('ul[aria-label]')) {
    if (!/^conversation list$/i.test(clean(list.getAttribute('aria-label')))) continue;
    for (const row of list.querySelectorAll('li')) {
      if (row.parentElement?.closest('li') && list.contains(row.parentElement.closest('li')))
        continue;
      if (row.querySelector('a[href*="/messaging/thread/"]')) continue;
      const heading = row.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]');
      const name = heading ? shownText(heading) : '';
      if (heading && name) rows.push({ row, heading, name });
    }
  }
  return rows;
}

const sameRowName = (a: string, b: string) =>
  clean(a).toLowerCase().replace(/\s+/g, ' ') === clean(b).toLowerCase().replace(/\s+/g, ' ');

/**
 * Opens the conversation a row of the newer list shows by `name`, as a person does: a press of the row, on the part
 * around its name that's pressed (a button, or what takes the keyboard), else its name, which the row hears (decision
 * 150, answer 4a: Read my chats goes through LinkedIn's conversations again). Whether there was such a row.
 */
export function pressRow(root: Element, name: string): boolean {
  const found = rowsIn(root).find((r) => sameRowName(r.name, name));
  if (!found) return false;
  let press: Element = found.heading;
  for (
    let up = found.heading.parentElement;
    up && up !== found.row.parentElement;
    up = up.parentElement
  )
    if (up.matches('button, a[href], [role="button"], [tabindex]')) {
      press = up;
      break;
    }
  (press as HTMLElement).click();
  return true;
}

/** The last row of the newer list, to scroll from for more. */
export function lastRow(root: Element): Element | null {
  return rowsIn(root).at(-1)?.row ?? null;
}
