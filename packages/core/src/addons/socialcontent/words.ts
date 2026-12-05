/**
 * What AI Social Media Content Creator's pages say (docs/socialcontent.md): the web and the phone read these, and the
 * Assistant's places (./ai-places.ts) name the screens in them. Plain words, short sentences, curly apostrophes.
 * Browser-safe and pure.
 */
import { addDays, localDateOf, zonedParts } from '../../calendar/engine/zoned';
import { fmtDateLong, fmtDateShort, fmtTime } from '../../calendar/when';
import { EXTENSION_DOWNLOAD_WORDS } from '../../extension-download';
import type { PostedTo, PostPlace } from './calendar';
import { repliesWithLink } from './links';
import { networkName, type ContentNetwork } from './networks';
import { hasNumbers, OWN, type DoneWell, type OwnNumbers, type OwnNumbersRead } from './own';
import { SOCIALCONTENT_PAGES } from './pages';
import { DONE_WELL, STANDOUT } from './standouts';

// Its pages' names are in ./pages.ts, which the manifest reads alone: every signed-in page loads the manifest.
export { SOCIALCONTENT_PAGES };

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** "3 days ago", "today": how long ago a moment was, in days. */
export function daysAgo(at: Date | string | null, now: Date | number = Date.now()): string | null {
  if (!at) return null;
  const then = at instanceof Date ? at.getTime() : new Date(at).getTime();
  const days = Math.floor(((now instanceof Date ? now.getTime() : now) - then) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months < 24 ? `${months} months ago` : `${Math.round(days / 365)} years ago`;
}

/** "2 minutes ago", "3 hours ago", "yesterday": how long ago a moment was, for what's happening now. */
export function momentAgo(
  at: Date | string | null,
  now: Date | number = Date.now(),
): string | null {
  if (!at) return null;
  const then = at instanceof Date ? at.getTime() : new Date(at).getTime();
  const minutes = Math.floor(((now instanceof Date ? now.getTime() : now) - then) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${count(minutes, 'minute')} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${count(hours, 'hour')} ago`;
  return daysAgo(at, now);
}

/** "9:00 AM" from "09:00". */
export function clockShown(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const hour = ((h! + 11) % 12) + 1;
  return `${hour}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
}

/** "Wed, Nov 12, 9:00 AM" (or just "9:00 AM") in the business's time zone, by core's calendar words. */
export function timeShown(at: string, timeZone: string, withDay = false): string {
  const clock = fmtTime(at, timeZone);
  return withDay ? `${fmtDateShort(localDateOf(Date.parse(at), timeZone))}, ${clock}` : clock;
}

/** A moment's time of day in the business's zone, "HH:MM", as a post's time is picked. */
export function clockOf(at: string, timeZone: string): string {
  const p = zonedParts(Date.parse(at), timeZone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** A day on the Calendar: "Today", "Tomorrow", else "Wednesday, November 12". */
export function dayShown(date: string, today: string): string {
  const C = SOCIALCONTENT_WORDS.calendar;
  if (date === today) return C.today;
  if (date === addDays(today, 1)) return C.tomorrow;
  return fmtDateLong(date);
}

/** "in 6 days", "tomorrow", "today". */
export function daysUntil(at: string, now: number = Date.now()): string {
  const days = Math.ceil((Date.parse(at) - now) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

/** When the Calendar was filled and fills again, how to fill it the first time, or that filling on its own is off. */
export function filledLine(
  c: {
    readonly filledAt: string | null;
    readonly nextFillAt: string | null;
    readonly autoFill?: boolean;
  },
  now: number = Date.now(),
): string {
  const C = SOCIALCONTENT_WORDS.calendar;
  if (c.autoFill === false) return C.fillOffLine(c.filledAt ? daysAgo(c.filledAt, now) : null);
  return c.filledAt
    ? C.filled(daysAgo(c.filledAt, now), c.nextFillAt ? daysUntil(c.nextFillAt, now) : null)
    : C.neverFilled;
}

/** One network's plan as the pages read it; an older API's had only `perWeek` and `time`. */
export interface PlanForWords {
  readonly perWeek: number;
  readonly time: string;
  readonly mode?: 'ai' | 'mine';
  readonly perDay?: number | null;
  readonly week?: readonly (readonly string[])[];
}

/**
 * The plan in a line: "Your plan: Instagram: 3 posts a week at the times the AI picks · Facebook: 2 posts a week at
 * your times · … Change the plan in Settings."
 */
export function planShown(
  plan: Readonly<Record<string, PlanForWords>>,
  networks: readonly string[],
  networkNameOf: (network: string) => string,
): string {
  const C = SOCIALCONTENT_WORDS.calendar;
  const lines = networks
    .filter((n) => plan[n])
    .map((n) => {
      const p = plan[n]!;
      const name = networkNameOf(n);
      if (p.mode === 'mine') return C.planMine(name, (p.week ?? []).flat().length);
      if (p.mode === 'ai') return C.planAi(name, p.perWeek, p.perDay ?? null);
      return C.planLine(name, p.perWeek, clockShown(p.time));
    });
  return `${C.plan}: ${lines.join(' · ')}. ${C.planEdit}`;
}

/** "9:00 AM, 12:00 PM and 6:00 PM". */
export const listShown = (items: readonly string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? '');

/**
 * What AI picks learned on one network, in a line (decisions 25 and 26): its best hours so far and what from, or that
 * it hasn't learned any yet and starts near the plan's time.
 */
export function learnedLine(
  l: {
    readonly best: readonly string[];
    readonly from: 'own' | 'both' | 'creators' | 'none';
    readonly own: number;
    readonly creators: number;
  },
  startsNear: string,
): string {
  const S = SOCIALCONTENT_WORDS.settings;
  if (!l.best.length || l.from === 'none') return S.learnedNone(clockShown(startsNear));
  const from =
    l.from === 'creators'
      ? S.learnedFrom.creators(l.creators)
      : l.from === 'both'
        ? S.learnedFrom.both(l.own, l.creators)
        : S.learnedFrom.own(l.own);
  return `${S.learnedBest(listShown(l.best.map(clockShown)), from)} ${S.learnedTrying}`;
}

/** The reading computer counts as there when it asked for work in the last few minutes (it asks each minute). */
export const READER_THERE_MS = 10 * 60_000;

/**
 * What the Calendar says about putting OK'd posts up (part 9): how many wait, whose computer puts them up, and
 * whether it's checked in lately; with a warning when nobody's computer posts or it's been quiet. The web and the phone
 * both show these.
 */
export function postingLines(
  c: {
    readonly ready: number;
    readonly poster: {
      readonly name: string | null;
      readonly mine: boolean;
      readonly seenAt: string | null;
    } | null;
    readonly postsOn: readonly string[];
    readonly posts: readonly { readonly network: string; readonly state: string }[];
  },
  networkNameOf: (network: string) => string,
  now: number = Date.now(),
): { readonly text: string; readonly warn: boolean }[] {
  const out: { text: string; warn: boolean }[] = [];
  const ready = SOCIALCONTENT_WORDS.calendar.ready(c.ready);
  if (ready) out.push({ text: ready, warn: false });
  const later = [
    ...new Set(
      c.posts
        .filter((p) => !c.postsOn.includes(p.network) && p.state !== 'skipped')
        .map((p) => networkNameOf(p.network)),
    ),
  ];
  if (!c.ready && !later.length) return out;
  if (c.ready) {
    if (!c.poster) out.push({ text: SOCIALCONTENT_WORDS.calendar.posterNone, warn: true });
    else {
      out.push({
        text: SOCIALCONTENT_WORDS.calendar.poster(c.poster.name, c.poster.mine),
        warn: false,
      });
      const seen = c.poster.seenAt ? new Date(c.poster.seenAt).getTime() : null;
      if (seen === null) out.push({ text: SOCIALCONTENT_WORDS.calendar.posterNever, warn: true });
      else if (now - seen >= READER_THERE_MS)
        out.push({
          text: SOCIALCONTENT_WORDS.calendar.posterQuiet(momentAgo(c.poster.seenAt, now) ?? ''),
          warn: true,
        });
    }
  }
  if (later.length)
    out.push({ text: SOCIALCONTENT_WORDS.calendar.laterOn(later.join(' and ')), warn: false });
  return out;
}

/** A read's numbers in a line: "1,240 views · 86 likes · 9 comments", only those the network showed. */
export function numbersLine(r: OwnNumbersRead): string {
  if (!hasNumbers(r)) return SOCIALCONTENT_WORDS.post.numbers.couldnt(r.failure);
  const parts = [
    r.views !== null ? count(r.views, 'view') : null,
    r.likes !== null ? count(r.likes, 'like') : null,
    r.comments !== null ? count(r.comments, 'comment') : null,
    r.shares !== null ? count(r.shares, 'share') : null,
  ].filter((p): p is string => p !== null);
  return parts.length ? parts.join(' · ') : SOCIALCONTENT_WORDS.post.numbers.noneShown;
}

/**
 * How one of the business's own posts did (part 11), in lines to show: each place it went up, its numbers after about
 * 2 days and about 7, and whether it did well against the business's own others (`well`). Before its first read it
 * says when they're read; nothing for a post that hasn't gone up. The web and the phone both show these.
 */
export function numbersLines(
  c: {
    readonly network: string;
    readonly postedTo: readonly PostedTo[];
    readonly numbers: OwnNumbers;
    readonly doneWell: DoneWell | null;
  },
  networkNameOf: (network: string) => string,
): { text: string; well: boolean }[] {
  const W = SOCIALCONTENT_WORDS.post;
  if (!c.postedTo.length) return [];
  const several = c.postedTo.length > 1;
  const where = (place: PostPlace) =>
    place === 'feed' ? W.wentUp.feed(networkNameOf(c.network)) : W.wentUp[place];
  const out: { text: string; well: boolean }[] = [];
  for (const p of c.postedTo) {
    const reads = c.numbers[p.place] ?? {};
    for (const r of [reads.d2, reads.d7]) {
      if (!r) continue;
      const line = `${W.numbers.after(r.days)}: ${numbersLine(r)}`;
      out.push({
        text: several ? `${where(p.place)}, ${line.charAt(0).toLowerCase()}${line.slice(1)}` : line,
        well: false,
      });
    }
  }
  if (!out.length) return [{ text: W.numbers.soon, well: false }];
  if (c.doneWell)
    out.push({
      text: W.numbers.doneWell(
        c.doneWell.times,
        c.doneWell.on,
        several ? where(c.doneWell.place) : null,
      ),
      well: true,
    });
  return out;
}

/**
 * What a piece of work did, or is doing, in short facts: "Searched 3 of 8: #crm, #saas, #automation", "Looked at 24
 * accounts", "Read 6 profiles", "6 suggested, 14 didn't fit". Only what it has.
 */
export function progressFacts(
  p: {
    searched?: readonly string[];
    searches?: number;
    accounts?: number;
    profiles?: number;
    posts?: number;
    notOpened?: number;
    suggested?: number;
    didntFit?: number;
  } | null,
): string[] {
  if (!p) return [];
  const facts: string[] = [];
  if (p.searched?.length) {
    const of = p.searches && p.searches > p.searched.length ? ` of ${p.searches}` : '';
    facts.push(`Searched ${p.searched.length}${of}: ${p.searched.join(', ')}`);
  }
  if (p.accounts) facts.push(`Looked at ${count(p.accounts, 'account')}`);
  if (p.profiles) facts.push(`Read ${count(p.profiles, 'profile')}`);
  if (p.posts) facts.push(`Read ${count(p.posts, 'post')}`);
  if (p.notOpened) facts.push(`Couldn’t open ${count(p.notOpened, 'profile')}`);
  if (p.suggested || p.didntFit)
    facts.push(
      [
        p.suggested ? `${p.suggested.toLocaleString('en-US')} suggested` : null,
        p.didntFit ? `${p.didntFit.toLocaleString('en-US')} didn’t fit` : null,
      ]
        .filter(Boolean)
        .join(', '),
    );
  return facts;
}

/** "3.1 times their normal": how far past the posts around it a post did. */
export const timesWords = (t: number) => `${t.toFixed(1)} times their normal`;

export const SOCIALCONTENT_WORDS = {
  title: 'AI Social Media Content Creator',
  count,
  /**
   * The main offer isn't live (the owner's pick 7b, 11 Nov 2026): like Social Outreach, the AI writes no posts and no
   * ideas until it is. The research goes on.
   */
  offer: {
    notLive:
      'Your main offer isn’t live yet, so the AI doesn’t write posts or ideas. Put it live in Settings → Main offer, and fill in For your posts and messages there too: every post is written from them.',
    open: 'Open Main offer',
  },
  needsReader:
    'No computer reads the networks yet. An owner or admin picks one in Settings, with the HandsFreeOS Social extension in Chrome.',
  niches: {
    title: 'Niches',
    intro:
      'What your content is about, and niches like it. Creators are looked for in the ones ticked.',
    own: 'Your niche',
    similar: 'Similar niches',
    suggest: 'Suggest niches',
    suggesting: 'Suggesting…',
    suggested: (n: number) =>
      n ? `Suggested ${count(n, 'niche')} like yours.` : 'No new niches this time.',
    add: 'Add a niche',
    addPlaceholder: 'Like “Small business marketing”',
    added: (name: string) => `Added “${name}”. Creators are looked for in it next time.`,
    pick: 'Search it',
    skip: 'Skip',
    picked: 'Searched',
    skipped: 'Skipped',
    none: 'No niches yet. Suggest niches to have the AI find yours and ones like it, or add one.',
    nameTaken: (name: string) => `There’s already a niche called “${name}”.`,
  },
  creators: {
    title: 'Creators',
    intro: `Creators in your niche and niches like it. Tick the ones to study: their posts are read back 12 months, and the ones that beat their normal show under Standouts.`,
    find: 'Find creators now',
    finding: (networks: string, niches: number) =>
      `Looking for creators on ${networks} in ${count(niches, 'niche')}. Your reading computer works on it while Chrome is open.`,
    add: 'Add a creator',
    addPlaceholder: 'Paste a link to their page',
    added: (who: string) => `Studying ${who}. Their posts are read next.`,
    tabs: { suggested: 'Suggested', studying: 'Studying', skipped: 'Skipped' },
    study: 'Study',
    skip: 'Skip',
    stop: 'Stop studying',
    studyAgain: 'Study after all',
    readAgain: 'Read again',
    readingAgain: (who: string) => `Asked your reading computer to read ${who} again.`,
    reading: 'Reading',
    seePosts: 'See posts',
    hidePosts: 'Hide posts',
    followers: (n: number) => count(n, 'follower'),
    posted: (when: string) => `posted ${when}`,
    postsRead: (n: number) => count(n, 'post') + ' read',
    standouts: (n: number) => count(n, 'standout'),
    readWhen: (when: string) => `read ${when}`,
    notRead: 'Not read yet',
    smaller: `Under ${DONE_WELL.followersAtLeast.toLocaleString('en-US')} followers, so a search wouldn’t have suggested them.`,
    noneSuggested: `Nobody to tick yet. Find creators now looks in your ticked niches for creators with ${DONE_WELL.followersAtLeast.toLocaleString('en-US')}+ followers who posted in the last ${DONE_WELL.postedWithinDays} days.`,
    noneStudying: 'Nobody studied yet. Tick creators under Suggested, or add one from a link.',
    noneSkipped: 'Nobody skipped.',
    /** Setting up on its own (decisions 30 and 31). */
    byAi: 'Picked by the AI',
    match: (n: number, why: string | null) => `${n} of 10 close${why ? `: ${why}` : ''}`,
    engagement: (rate: number) =>
      `${(rate * 100).toFixed(rate >= 0.1 ? 0 : 1)}% likes and comments for their followers`,
    posts: {
      title: 'Their posts',
      none: 'No posts read yet.',
      standout: 'Standout',
      tooNew: 'Under a week old',
      tooFew: 'Too few posts around it',
    },
  },
  standouts: {
    title: 'Standouts',
    intro: `Posts that did at least ${STANDOUT.times} times better than the ${STANDOUT.eachSide} posts on each side of them, on views or on likes plus comments, with the AI’s notes on why each worked.`,
    none: 'No standouts yet. Once creators are studied, their posts that beat their normal show here.',
    allNetworks: 'All networks',
    allCreators: 'All creators',
    open: 'Open post',
    views: (n: number) => count(n, 'view'),
    engagement: (n: number) => `${n.toLocaleString('en-US')} likes and comments`,
    on: { views: 'On views', engagement: 'On likes and comments', both: 'On both' },
    more: 'Show more',
    notes: {
      why: 'Why it worked',
      hook: 'Hook',
      format: 'Format',
      topic: 'Topic',
      techniques: 'Techniques',
      useIt: 'For you',
      waiting: 'The AI’s notes on this one are on the way.',
    },
    watched: {
      title: 'Watched',
      hook: 'First seconds',
      seen: 'On screen',
      heard: 'Heard',
      pacing: 'Pacing',
      why: 'Why it worked',
      watching: 'Your reading computer is watching it.',
    },
  },
  playbook: {
    title: 'Playbook',
    intro:
      'What works for the creators you study, and for your own posts that did best, written by the AI from its notes on their standouts. Use it to plan your own posts.',
    none: 'No Playbook yet. Once a few standouts have the AI’s notes, it writes one here.',
    write: 'Write it again',
    writing: 'Writing…',
    done: 'The Playbook is written.',
    written: (when: string, n: number) => `Written ${when} from ${count(n, 'standout')}.`,
    newSince: (n: number) => `${count(n, 'standout')} noted since.`,
    examples: 'From',
    yourPost: 'Your post',
    nothingToWrite:
      'There’s nothing to write a Playbook from yet: no standout has the AI’s notes. Study creators first, then their standouts get notes on their own.',
  },
  /** Your link, at the top of the Playbook, and on each post (docs/socialcontent.md, "Your link"; the owner, 24 Nov). */
  link: {
    title: 'Your link',
    intro:
      'Where your posts send people, like your booking page or shop. The AI only mentions a link when you have one here, and says where to find it.',
    label: 'Link',
    placeholder: 'yourbusiness.com/book',
    none: 'No link yet, so your posts never mention one.',
    where: 'Where it goes',
    places: { post: 'In the post', bio: 'Link in bio', comment: 'First comment' } as Readonly<
      Record<'post' | 'bio' | 'comment', string>
    >,
    /** What a place means on a network, in a line. */
    hint: (network: string, place: 'post' | 'bio' | 'comment'): string =>
      place === 'comment' && repliesWithLink(network)
        ? 'On Threads and X, the first comment is a reply under the post.'
        : place === 'post' && network === 'instagram'
          ? 'Instagram doesn’t let people tap a link in a post, so most say it’s in the bio.'
          : {
              post: 'On its own line after the words.',
              bio: 'The post says it’s in your bio. Keep the link in your profile’s bio yourself.',
              comment: 'Written as the first comment once the post is up.',
            }[place],
    save: 'Save link',
    saving: 'Saving…',
    saved: 'Your link is saved.',
    carried: (n: number) =>
      `${count(n, 'post')} not up yet already pointed to a link, and now ${n === 1 ? 'carries' : 'carry'} yours.`,
    remove: 'Take it off',
    removed: 'Your link is off. Posts that point to one need it back, or the link taken off them.',
    onlyManagers: 'Only an owner or admin can change it.',
    /** On a post. */
    post: 'Link',
    postNone: 'No link',
    noLinkYet: 'Add your link on the Playbook page first.',
    openPlaybook: 'Open Playbook',
    commentWent: 'Its first comment with your link went up.',
    commentFailed: 'Its first comment with your link didn’t go up. Add it yourself.',
    copyLink: 'Copy your link',
    copied: 'Copied.',
  },
  ideas: {
    title: 'Ideas',
    intro:
      'Ideas for your own posts, from the Playbook and what HandsFreeOS knows about your business. Each is a tip, a customer problem, a story or your offer, about a line from your lists in Main offer → For your posts and messages. Write the post from one, and it goes on your Calendar. Saved ideas are written first when the calendar fills, and 10 more come on their own whenever fewer than 5 wait.',
    none: 'No ideas yet. Get ideas once there’s a Playbook.',
    get: 'Get ideas',
    getting: 'Thinking…',
    got: (n: number) => (n ? `Added ${count(n, 'idea')}.` : 'No new ideas this time.'),
    tabs: { new: 'New', saved: 'Saved', used: 'Used', skipped: 'Skipped' },
    save: 'Save',
    use: 'Mark used',
    write: 'Write the post',
    skip: 'Skip',
    again: 'Back to new',
    hook: 'Hook',
    format: 'Format',
    outline: 'Outline',
    why: 'Why it should work',
    basedOn: (n: number) => `Based on ${count(n, 'standout')}`,
    about: 'About',
    source: 'Found on',
    decided: 'Done.',
    needsPlaybook:
      'Ideas come from the Playbook, and there isn’t one yet. Once a few standouts have the AI’s notes, it’s written on its own.',
    noneNew: 'No new ideas. Get ideas for more.',
    noneSaved: 'Nothing saved yet.',
    noneUsed: 'Nothing used yet.',
    noneSkipped: 'Nothing skipped.',
  },
  watch: {
    title: 'Watching videos',
    intro:
      'The AI can also watch standout videos (Instagram’s for now): it looks at frames from each and listens to what’s said, then notes the hook, what’s on screen, the pacing and why it worked.',
    cost: 'This uses a lot more AI than notes from the numbers and caption alone, about 10 to 20 times as much for each video. It’s off until you turn it on.',
    on: 'Watch new standout videos',
    tryIt: 'Try it on a few videos',
    tryHint: 'Watches up to 5 of the newest standout videos once, without turning it on.',
    asked: (n: number) =>
      n
        ? `Asked your reading computer to watch ${count(n, 'video')}. The AI’s notes show on each under Standouts.`
        : 'No new Instagram standout videos to watch yet.',
  },
  kinds: {
    video: 'Video',
    photo: 'Photo',
    carousel: 'Carousel',
    text: 'Text',
    link: 'Link',
    other: 'Post',
  },
  settings: {
    title: 'Settings',
    networks: 'Networks',
    networksIntro: 'The networks creators are looked for and read on.',
    coming: 'Coming later',
    reader: 'Whose computer reads',
    readerIntro:
      'One computer reads the networks for the whole business, in Chrome with the HandsFreeOS Social extension, at a person’s pace. It shares each network’s pace with Social Outreach, so the two never add up.',
    readerIs: (name: string | null) =>
      name ? `${name}’s computer reads the networks.` : 'A teammate’s computer reads the networks.',
    readerMine: 'Your computer reads the networks.',
    readerNone: 'No computer reads yet.',
    readOnMine: 'Read on my computer',
    readerStop: 'Stop reading',
    managersOnly: 'Only an owner or admin of this business changes these.',
    extensionHow:
      'Install the extension (0.128.2 or later) in Chrome on that computer, sign in to it with your HandsFreeOS account, and stay signed in there to each network it studies (Instagram, Facebook, LinkedIn). It reads while Chrome is open, in a window of its own.',
    /** The download's button, the same as Social Outreach's (docs/outreach.md, decision 189). */
    getExtension: EXTENSION_DOWNLOAD_WORDS.download,
    watchSaved: (on: boolean) =>
      on ? 'Watching is on: new standout videos are watched as they’re found.' : 'Watching is off.',
    schedule:
      'Each creator studied is read again once a week for new posts, and new creators are looked for once a month.',
    saved: 'Saved.',
    doing: 'What it’s doing',
    waiting: (n: number) =>
      n ? `${count(n, 'thing')} waiting for the reading computer.` : 'Nothing waiting.',
    noWork: 'Nothing asked yet.',
    stop: 'Stop',
    stopped: 'Stopped.',
    posting: 'Posting',
    postingIntro:
      'How many of your own posts the AI writes for each network, and when they go, in your business’s time zone. The Calendar fills two weeks ahead from this. Posts go up from the reading computer, so a time only works while Chrome is open there.',
    perWeek: (network: string) => `Posts a week on ${network}`,
    perWeekOption: (n: number) => (n ? `${n} a week` : 'Off'),
    /** Threads and X start off, with 5 a week suggested (decision 41). */
    shortOff: (network: string, n: number) =>
      `Off for now. About ${n} a week works well on ${network}: short posts, words alone about half the time.`,
    shortOn: (n: number) => `Post ${n} a week`,
    at: 'at',
    timeFor: (network: string) => `Time for ${network}`,
    /** AI picks or I pick, on each network (decision 21). */
    modeFor: (network: string) => `Who picks the times on ${network}`,
    modes: { ai: 'AI picks', mine: 'I pick' } as const,
    modeHints: {
      ai: 'You say how many. The AI picks the days and the best times, and learns from how your posts do.',
      mine: 'You pick the days and the times, up to 3 a day.',
    } as const,
    perDay: (network: string) => `Most a day on ${network}`,
    perDayOption: (n: number | null) => (n ? `Up to ${n} a day` : 'Spread them out'),
    between: 'between',
    and: 'and',
    fromFor: (network: string) => `Earliest time on ${network}`,
    toFor: (network: string) => `Latest time on ${network}`,
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const,
    addTime: 'Add a time',
    addTimeFor: (day: string) => `Add a time on ${day}`,
    removeTime: (day: string, time: string) => `Remove ${time} on ${day}`,
    noTimes: 'No posts',
    learnedNone: (time: string) =>
      `Nothing learned yet: it starts near ${time}, then learns from the creators’ best posts and your own.`,
    learnedBest: (times: string, from: string) => `Best times so far: ${times}, from ${from}.`,
    learnedFrom: {
      creators: (n: number) => `${count(n, 'post')} by the creators you study`,
      both: (own: number, creators: number) =>
        `${count(own, 'of your posts', 'of your posts')} and ${count(creators, 'by creators', 'by creators')}`,
      own: (n: number) => count(n, 'of your posts', 'of your posts'),
    },
    learnedTrying: 'About 1 in 5 posts go at a new time, so it keeps learning.',
    /** Setting up on its own (decisions 29 to 31). */
    picking: 'Picking creators',
    autoPick: 'Pick niches and creators on its own',
    autoPickHint:
      'It ticks your niche and the 2 closest, studies the best 10 creators on each network, and swaps out quiet ones once a month. It never drops ones you ticked or added, or picks ones you skipped.',
    autoPickSaved: (on: boolean) =>
      on
        ? 'It picks niches and creators on its own again.'
        : 'It won’t pick on its own. Tick niches and creators under Creators.',
    /** Posts from new 5-star reviews (docs/socialcontent.md, "Posts from 5-star reviews"), in Posting. */
    reviewPosts: '5-star reviews as posts',
    reviewPostsHint:
      'When a customer leaves a new 5-star review with words, on Google or your review page, Design Studio makes a picture of it and the AI writes a thank-you post around it for each network in your plan, each waiting for your OK. Works while Design Studio is on too.',
    reviewPostsSaved: (on: boolean) =>
      on
        ? 'New 5-star reviews become posts, each waiting for your OK.'
        : 'New 5-star reviews won’t become posts. Posts already written from reviews stay.',
    facebookPage: 'Your Facebook Page',
    savePage: 'Save',
    facebookWhere: 'Where Facebook posts go',
    /** How its pictures look (design tools, part 6): the logo, fonts and layouts; the colours are the brand kit's. */
    look: {
      title: 'How your pictures look',
      intro:
        'The logo, fonts and layouts on the pictures it designs. The colours come from your brand kit. New pictures follow this; press Make it again on a post for a new one.',
      logo: 'Your logo',
      logoOptions: { corner: 'Every page', last: 'Last page only', never: 'Never' } as const,
      logoHint: 'In a small white box in the bottom right corner.',
      noLogo: 'Add your logo in Settings → Workspace → Brand kit and it goes on your pictures.',
      fonts: 'Fonts',
      fontsKit: 'Like my brand kit',
      fontsPicked: 'Pick fonts',
      kitFont: (kitFont: string | null, face: string) =>
        kitFont
          ? `Your brand kit’s font is ${kitFont}, so pictures use ${face}, the nearest one.`
          : 'Your brand kit has no font yet, so it picks from all four.',
      layouts: 'Layouts',
      layoutsAll: 'All of them',
      layoutsPicked: 'Pick layouts',
      layoutsHint:
        'Keep at least one of Bold, Clean, Split or Sticky note, and Photo or Framed for pictures with a photo.',
      layoutNames: {
        bold: 'Bold',
        clean: 'Clean',
        split: 'Split',
        number: 'Big number',
        list: 'List',
        quote: 'Quote',
        myth: 'Myth and fact',
        beforeAfter: 'Before and after',
        note: 'Sticky note',
        highlight: 'Highlight',
        photo: 'Photo',
        framed: 'Framed',
      } as const,
      save: 'Save',
      saved: 'Saved. New pictures look like this.',
    },
  },
  /** Setting up on its own (decisions 28 to 33), on top of Creators. */
  setup: {
    title: 'Setting up on its own',
    intro:
      'It finds the creators closest to what you do, studies them, then fills your calendar. Change anything as it goes: tick or skip niches and creators, or turn picking off in Settings.',
    states: { done: 'Done', doing: 'Working on it', waiting: 'Waiting', off: 'Off' } as const,
    fix: {
      settings: 'Open Settings',
      niches: 'See niches',
      'main-offer': 'Open Main offer',
      'main-offer-lists': 'Open For your posts and messages',
    } as const,
  },
  activity: {
    title: 'What it’s doing',
    reader: (name: string, ago: string, version: string | null) =>
      `Reading on ${name}’s computer · checked in ${ago}${version ? ` · extension ${version}` : ''}`,
    readerQuiet: (name: string, ago: string) =>
      `${name}’s computer last checked in ${ago}. Open Chrome there with the HandsFreeOS Social extension, and it picks up where it left off.`,
    readerNever: (name: string) =>
      `${name}’s computer hasn’t checked in yet. Open Chrome there with the HandsFreeOS Social extension (${EXTENSION_DOWNLOAD_WORDS.download} is in Settings here), signed in to HandsFreeOS.`,
    now: 'Now',
    waiting: (n: number) => `${count(n, 'more thing')} waiting`,
    lately: 'Lately',
    nothing:
      'Nothing yet. Press Find creators now to search your ticked niches, or add a creator you know.',
    starting: 'Starting…',
    all: 'Everything it did is in Settings.',
  },
  /** The business's own posts and their calendar (part 8). */
  calendar: {
    title: 'Calendar',
    intro:
      'Your own posts for the next two weeks, written by the AI from your Playbook and ideas. Nothing goes up until you OK it.',
    fill: 'Fill the calendar',
    filling: 'Writing posts…',
    fillAsked:
      'Writing posts for the open days. They show here as they’re written, each waiting for your OK.',
    fillNothing: 'Every day in your plan already has a post.',
    filled: (ago: string | null, next: string | null) =>
      [ago ? `Filled ${ago}` : null, next ? `fills again ${next}` : null]
        .filter(Boolean)
        .join(' · '),
    neverFilled:
      'Press Fill the calendar to have the AI write posts for the open days in your plan. After that it tops up once a week on its own.',
    /** The switch that stops it filling itself (the owner, 11 Nov). */
    autoFill: 'Fill on its own',
    autoFillHint:
      'The AI writes posts for the open days in the next two weeks, and tops up once a week. Turn it off to stop it.',
    fillOffLine: (ago: string | null) =>
      ago
        ? `Filled ${ago} · filling on its own is off, so the AI writes no more posts unless you ask for one.`
        : 'Filling on its own is off, so the AI writes no posts unless you ask for one.',
    fillOffWho: 'An owner or admin can turn filling on its own back on.',
    fillStopped:
      'Stopped. The AI won’t write posts on its own until you turn Fill on its own back on. The posts already written stay.',
    fillStarted:
      'Filling on its own again. The AI writes posts for any open days now, each waiting for your OK.',
    approveWeek: 'OK the week',
    approvedWeek: (n: number, notReady: number) =>
      [
        n ? `OK’d ${count(n, 'post')}.` : 'Nothing new to OK this week.',
        notReady ? `${count(notReady, 'post')} still need something first.` : null,
      ]
        .filter(Boolean)
        .join(' '),
    write: 'Write a post',
    writing: 'Writing…',
    written: 'Written. It’s waiting for your OK.',
    /** Several networks at once: one post for each, about the same thing (the owner, 14 Nov). */
    writtenMany: (n: number, missed: readonly string[]) =>
      [
        `Written ${count(n, 'post')}, one for each network. They’re waiting for your OK.`,
        missed.length
          ? `${listShown(missed)} didn’t work this time. Press Write a post to try ${missed.length === 1 ? 'it' : 'them'} again.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
    /**
     * Write a post asks two things first (the owner, 14 Nov): which networks, one or more, and the AI on its own or
     * your direction.
     */
    writeAsk: 'Each goes on the next open day in your plan for its network, and waits for your OK.',
    writeNetwork: 'Which networks?',
    writeNetworkHint:
      'Pick one or more. Each gets its own post about the same thing, written to fit it: Threads keeps to 500 characters, X to 280, and Instagram always gets a picture.',
    writeHow: 'How should the AI write it?',
    writeAuto: 'AI on its own',
    writeAutoHint:
      'It picks what to post about from your Playbook, ideas and business, the same way Fill the calendar does.',
    writeMine: 'My direction',
    writeMineHint: 'Tell the AI what the post is about, and it writes it from that.',
    writeAbout: 'What should the post be about?',
    writeAboutPlaceholder: 'For example: our spring tune-up special, 20% off through May',
    writeGo: (n: number) => (n > 1 ? `Write ${n} posts` : 'Write it'),
    writeCancel: 'Cancel',
    /**
     * What the phone's Write a post sheet says once Write is pressed (the owner, 30 Nov: they couldn't tell whether
     * their posts were made, still being made, or had failed): writing, written and where, or why not.
     */
    writingTitle: (n: number) => (n > 1 ? `Writing ${n} posts…` : 'Writing your post…'),
    writingHint: (networks: readonly string[]) =>
      `For ${listShown(networks)}. The AI takes about a minute. You can close this: the writing carries on, and a message says when it’s done.`,
    writtenTitle: (n: number) => (n > 1 ? `${count(n, 'post')} written` : 'Your post is written'),
    /** Where they went: one day, or the first of several. */
    writtenWhere: (n: number, days: readonly string[]) =>
      `${n > 1 ? 'They’re' : 'It’s'} on your Calendar ${days.length > 1 ? 'from' : 'for'} ${days[0] ?? 'the next open day'}, waiting for your OK.`,
    writtenNoDay: (n: number) =>
      `${n > 1 ? 'They’re' : 'It’s'} under No day yet on your Calendar, waiting for your OK. Pick when ${n > 1 ? 'each goes' : 'it goes'} first.`,
    ownPhoto: 'Needs your photo',
    /** `own` of the `n` written are to go up with the person's own photo, which no picture is made for. */
    ownPhotoHint: (own: number, n: number) =>
      n === 1
        ? 'It uses your own photo: open it and press Add your photo before you OK it.'
        : own === 1
          ? '1 of them uses your own photo: open it and press Add your photo before you OK it.'
          : `${own} of them use your own photo: open each and press Add your photo before you OK it.`,
    writtenMissed: (missed: readonly string[]) => `${listShown(missed)} didn’t work this time.`,
    tryMissed: (n: number) => (n > 1 ? `Try ${n} again` : 'Try it again'),
    seeWritten: (n: number) => (n > 1 ? 'See them on the Calendar' : 'See it on the Calendar'),
    writeDone: 'Done',
    writeClose: 'Close',
    refusedTitle: (n: number) => (n > 1 ? 'The posts weren’t written' : 'The post wasn’t written'),
    writeAgain: 'Try again',
    writeChange: 'Change what I asked',
    /** The sheet was closed while it wrote: a message says how it went. */
    writtenToast: (n: number, days: readonly string[], ownPhoto: number) =>
      [
        days.length
          ? `Written ${count(n, 'post')} ${days.length > 1 ? 'from' : 'for'} ${days[0]}, waiting for your OK.`
          : `Written ${count(n, 'post')}, waiting for your OK.`,
        ownPhoto ? `${count(ownPhoto, 'post')} need${ownPhoto === 1 ? 's' : ''} your photo.` : null,
      ]
        .filter(Boolean)
        .join(' '),
    refusedToast: (n: number, why: string) =>
      `${n > 1 ? 'The posts weren’t written' : 'The post wasn’t written'}. ${why}`,
    /**
     * Post now, on the Calendar's posts and on Write a post's list of what it wrote (the owner, 30 Nov: "need a post
     * now option on the posts in the content calendar especially after we use the write post feature"). A post that
     * can't go yet says what it's missing in its place.
     */
    postNow: 'Post now',
    postNowLabel: (title: string) => `Post “${title}” now`,
    postAllNow: (n: number) => (n === 2 ? 'Post both now' : `Post all ${n} now`),
    postNowHint: (n: number) =>
      n > 1
        ? 'Post now puts one up in a minute or two, from the computer that posts, without waiting for its day.'
        : 'Post now puts it up in a minute or two, from the computer that posts, without waiting for its day.',
    goingUp: 'Going up in a minute or two.',
    open: 'Open day',
    openHint: (network: string, time: string) => `${network} at ${time}`,
    writeFor: 'Write one',
    /** An open place, pressed anywhere (the owner, 15 Nov). */
    writeOpen: (network: string, time: string) => `Write the ${network} post for ${time}`,
    undated: 'No day yet',
    plan: 'Your plan',
    planEdit: 'Change the plan in Settings.',
    planLine: (network: string, perWeek: number, time: string) =>
      perWeek ? `${network}: ${count(perWeek, 'post')} a week at ${time}` : `${network}: off`,
    planAi: (network: string, perWeek: number, perDay: number | null) =>
      perWeek
        ? `${network}: ${count(perWeek, 'post')} a week${perDay ? `, up to ${perDay} a day` : ''}, at the times the AI picks`
        : `${network}: off`,
    planMine: (network: string, posts: number) =>
      posts ? `${network}: ${count(posts, 'post')} a week at your times` : `${network}: off`,
    /** An open place at an hour AI picks is trying out (decision 26). */
    trying: 'A new time, to keep learning',
    ready: (n: number) => (n ? `${count(n, 'post')} OK’d, going up at their times.` : null),
    /** Who puts the OK'd posts up (part 9): the reading computer, in Chrome with the extension. */
    poster: (name: string | null, mine: boolean) =>
      mine
        ? 'They go up from your computer, in Chrome with the HandsFreeOS Social extension, while Chrome is open.'
        : `They go up from ${name ? `${name}’s` : 'a teammate’s'} computer, in Chrome with the HandsFreeOS Social extension, while Chrome is open there.`,
    posterQuiet: (ago: string) =>
      `That computer last checked in ${ago}. Posts wait until Chrome is open there again, up to a day after their time.`,
    posterNever:
      'That computer hasn’t checked in yet. Open Chrome there with the HandsFreeOS Social extension, signed in to HandsFreeOS.',
    posterNone:
      'No computer puts them up yet. An owner or admin picks one in Settings → Whose computer reads.',
    laterOn: (networks: string) =>
      `Posting on ${networks} comes in a later update: copy those and post them yourself until then.`,
    empty: 'No posts yet. Fill the calendar, or write one from an idea under Ideas.',
    /** What went up in the 30 days before, and what didn't go up (the owner, 15 Nov). */
    recent: 'Lately',
    /** Redo (the owner, 15 Nov): picked posts put up again, one every 30 minutes on each network. */
    redoPosted: (networks: readonly string[]) =>
      `The ones that went up go up again. Delete the old ones on ${listShown(networks)} yourself, since HandsFreeOS can’t take posts down.`,
    redone: (n: number, notRedone: number) =>
      [
        n
          ? n === 1
            ? 'It goes up again in a minute or two, from the computer that posts.'
            : `${count(n, 'post')} go up again from the computer that posts: the first in a minute or two, then one every 30 minutes on each network.`
          : null,
        notRedone
          ? `${count(notRedone, 'post')} couldn’t be redone. Open ${notRedone === 1 ? 'it' : 'them'} to see what ${notRedone === 1 ? 'it needs' : 'they need'}.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
    today: 'Today',
    tomorrow: 'Tomorrow',
  },
  /**
   * Picking many posts on the Calendar, its List, Week and Month looks, and what a post that didn't post can do (the
   * owner, 15 Nov; the design they OK'd).
   */
  picking: {
    looks: { list: 'List', week: 'Week', month: 'Month' },
    looksLabel: 'How the calendar looks',
    listTitle: 'Today and the next 2 weeks',
    today: 'Today',
    back: { week: 'Last week', month: 'Last month' },
    ahead: { week: 'Next week', month: 'Next month' },
    select: 'Select',
    pick: 'Pick',
    shows: {
      all: 'All',
      waiting: 'Waiting for your OK',
      okd: 'OK’d',
      posted: 'Posted',
      failed: 'Didn’t post',
      hidden: 'Hidden',
    },
    showsLabel: 'Show',
    pickWeek: 'Pick the whole week',
    pickMonth: (month: string) => `Pick all of ${month}`,
    pickShown: 'Pick everything shown',
    pickDay: (day: string) => `Pick all of ${day}`,
    pickWeekOf: (range: string) => `Pick the whole week of ${range}`,
    pickLately: 'Pick everything under Lately',
    pickPost: (title: string) => `Pick “${title}”`,
    dayPicked: (n: number, of: number) => (n && n === of ? `All ${of}` : `${n} of ${of}`),
    menu: {
      quick: 'Quick picks',
      today: (day: string) => `Today, ${day}`,
      thisWeek: (range: string) => `This week, ${range}`,
      thisMonth: (month: string) => `All of ${month}`,
      inRange: (range: string) => `All in ${range}`,
      everythingIn: (range: string) => `Everything in ${range}`,
      anyDate: 'Any date',
      everything: 'Everything',
      allWaiting: 'All waiting for your OK',
      allPast: 'All past posts',
      allFailed: 'All that didn’t post',
      allHidden: 'All hidden',
      waiting: 'Waiting for your OK',
      okd: 'OK’d',
      past: 'Past posts',
      failed: 'Didn’t post',
      hidden: 'Hidden',
      clear: 'Clear what’s picked',
      adds: 'Each pick adds to what’s already picked.',
      finding: 'Finding them…',
      more: (n: number) =>
        `Picked the first ${n.toLocaleString('en-US')}. Act on these, then pick again for the rest.`,
    },
    picked: (n: number) => `${n.toLocaleString('en-US')} picked`,
    pickedIn: (n: number, range: string) => `${n.toLocaleString('en-US')} picked · ${range}`,
    summary: (s: { waiting: number; okd: number; past: number; failed: number; hidden: number }) =>
      [
        s.waiting ? `${s.waiting} waiting for your OK` : null,
        s.okd ? `${s.okd} OK’d` : null,
        s.past
          ? s.failed
            ? `${s.past} past, ${s.failed === s.past ? (s.past === 1 ? 'it' : 'all') : s.failed} didn’t post`
            : `${s.past} past`
          : null,
        s.hidden ? `${s.hidden} already hidden` : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'Nothing these can do yet',
    ok: 'OK',
    redo: 'Redo',
    look: 'Check if posted',
    lookShort: 'Check',
    mark: 'Mark posted',
    hide: 'Hide',
    show: 'Show again',
    remove: 'Delete',
    cancel: 'Cancel',
    more: 'More',
    actionsLabel: 'What to do with the picked posts',
    lookHint: 'Looks on the network to see if it went up after all',
    markHint: 'For posts you can see on the network',
    /** What each did, in the bar after it's pressed. */
    approved: (n: number, left: number) =>
      [
        n ? `OK’d ${count(n, 'post')}. They go up at their times.` : null,
        left
          ? `${count(left, 'post')} couldn’t be OK’d. Open ${left === 1 ? 'it' : 'them'} to see what ${left === 1 ? 'it needs' : 'they need'}.`
          : null,
      ]
        .filter(Boolean)
        .join(' ') || 'Nothing to OK.',
    hidden: (n: number) =>
      n
        ? `Hid ${count(n, 'post')}. ${n === 1 ? 'It stays' : 'They stay'} under Hidden, and ${n === 1 ? 'it won’t' : 'none of them will'} go up while hidden.`
        : 'Nothing new to hide.',
    shown: (n: number) =>
      n ? `${count(n, 'post')} back on the Calendar.` : 'Nothing hidden to show again.',
    removed: (n: number, left: number) =>
      [
        n ? `Deleted ${count(n, 'post')} from the Calendar.` : null,
        left
          ? `${count(left, 'post')} couldn’t be deleted: one going up right now waits till it’s done.`
          : null,
      ]
        .filter(Boolean)
        .join(' ') || 'Nothing to delete.',
    marked: (n: number, left: number) =>
      [
        n ? `Marked ${count(n, 'post')} as posted.` : null,
        left ? `${count(left, 'post')} weren’t marked: only a post that didn’t post can be.` : null,
      ]
        .filter(Boolean)
        .join(' ') || 'Nothing to mark.',
    lookAsked: (n: number, left: number) =>
      [
        n
          ? `Looking for ${count(n, 'post')} on the networks, from the computer that posts. Each found is marked as posted.`
          : null,
        left
          ? `${count(left, 'post')} weren’t looked for: only a post that didn’t post can be.`
          : null,
      ]
        .filter(Boolean)
        .join(' ') || 'Nothing to look for.',
    /** Delete asks first. */
    removeTitle: (n: number) => (n === 1 ? 'Delete this post?' : `Delete ${count(n, 'post')}?`),
    removeSays: (upcoming: number) =>
      upcoming
        ? `They come off the Calendar. ${upcoming === 1 ? 'The 1 that hasn’t gone up yet won’t post, and its day opens' : `The ${upcoming} that haven’t gone up yet won’t post, and their days open`} up for Fill the calendar.`
        : 'They come off the Calendar.',
    removeUp: (n: number, networks: string) =>
      `${n === 1 ? '1 of them is' : `${n} of them are`} already up on ${networks}. Deleting here doesn’t take ${n === 1 ? 'it' : 'them'} down there. To take one down, delete it on that network.`,
    removeHideInstead:
      'Want them out of sight but kept? Hide them instead. You can show hidden posts again any time.',
    removeKeep: 'Keep them',
    removeHide: 'Hide instead',
    removeGo: (n: number) => (n === 1 ? 'Delete it' : `Delete ${count(n, 'post')}`),
    removeWho: 'Only an owner or admin can delete posts. Hide them instead, or ask one of them.',
    /** Mark as posted asks first. */
    markTitle: (title: string | null, n: number) =>
      title ? `Mark “${title}” as posted?` : `Mark ${count(n, 'post')} as posted?`,
    markSays: (network: string) =>
      `Do this when you can see it on ${network}. It moves to Posted and won’t go up again.`,
    markLink: 'Link to the post',
    markLinkOptional: '(you can skip this)',
    markLinkHint:
      'With the link, its likes and views show on the Calendar. Don’t have it? Press Check if it posted instead, and Chrome finds it for you.',
    markMany: 'Marking several at once skips the links. Each one can get its link later.',
    markGo: 'Mark as posted',
    markCancel: 'Cancel',
    /** A post that didn't post. */
    tryAgain: 'Try again',
    lookOne: 'Check if it posted',
    /** After a check that didn't find it: look again (the owner, 17 Nov, on posts the old, blind check had missed). */
    lookAgain: 'Check again',
    markOne: 'Mark as posted',
    markAnyway: 'Mark as posted anyway',
    lookSoon: (time: string) => `It looks for it on its own at ${time}.`,
    looking: (network: string) =>
      `Looking on ${network} for it. Chrome does this on the computer that posts, usually in under a minute. If Chrome is closed, it looks once Chrome opens.`,
    notFound: (network: string, time: string) => `It isn’t on ${network}. Checked at ${time}.`,
    lookCouldnt: (why: string) => `It couldn’t look: ${why}`,
    openNoPick: 'Can’t be picked: there’s no post yet.',
    /** An open place on the Month look: pressing it writes its post. */
    openChip: 'Open',
    moreOn: (n: number) => `+${n} more`,
    legendLabel: 'What the colors mean',
    monthHint: 'Tick a day to pick it. Tick the box left of a week to pick the whole week.',
    olderHint: 'To pick every past post, even older ones, use Pick → All past posts.',
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    weekdaysShort: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    /** A network in a few letters, on the Week and Month looks. */
    short: {
      instagram: 'IG',
      facebook: 'FB',
      linkedin: 'LI',
      threads: 'TH',
      x: 'X',
      tiktok: 'TT',
      youtube: 'YT',
    } as Readonly<Record<string, string>>,
    listRange: 'today and the next 2 weeks',
    latelyHint: 'What posted, or didn’t, before today',
    pickedOfShown: (n: number, of: number) => (n && n === of ? `All ${of} shown` : `${n} of ${of}`),
    openWeek: (day: string) => `Open the week of ${day}`,
    hiddenBadge: 'Hidden',
    nothingShown: 'Nothing here under this filter.',
    /**
     * Redo on posts waiting to go up (the owner, 15 Nov): the AI writes them again. Past ones still go up again.
     */
    redoHint: 'Waiting posts are written again by the AI. Past posts go up again.',
    redoTitle: (n: number) => (n === 1 ? 'Redo this post?' : `Redo ${count(n, 'post')}?`),
    redoRewrite: (n: number) =>
      n === 1
        ? 'The AI writes it again in new words. It waits for your OK again.'
        : `The AI writes ${n === 2 ? 'both' : `these ${n}`} again in new words, a few at a time. Each waits for your OK again.`,
    redoPast: (n: number) =>
      `${count(n, 'post')} that went up or didn’t go up ${n === 1 ? 'goes' : 'go'} up again, 30 minutes apart on each network.`,
    redoGo: (n: number) => (n === 1 ? 'Redo it' : `Redo ${count(n, 'post')}`),
    redoCancel: 'Cancel',
    rewritten: (n: number, left: number) =>
      [
        n
          ? n === 1
            ? 'The AI is writing it again. Its new words show in a minute or two, waiting for your OK.'
            : `The AI is writing ${count(n, 'post')} again, a few at a time. Each shows its new words in a minute or two, waiting for your OK.`
          : null,
        left
          ? `${count(left, 'post')} couldn’t be written again. Open ${left === 1 ? 'it' : 'them'} to see why.`
          : null,
      ]
        .filter(Boolean)
        .join(' ') || 'Nothing to write again.',
    /** Why Redo didn't write a picked post again. */
    rewriteWhy: {
      gone: 'It isn’t on the Calendar anymore.',
      up: 'It went up or is going up. Redo puts a post that went up up again instead.',
      failed: 'It didn’t post. Redo puts it up again instead.',
      hidden: 'It’s hidden. Show it again first.',
      network: 'The AI doesn’t write posts for this network.',
    },
  },
  post: {
    /** The line from the lists a post is about (decision 34). */
    about: (line: string) => `About: “${line}”`,
    states: {
      draft: 'Waiting for your OK',
      ready: 'OK’d',
      posting: 'Posting…',
      posted: 'Posted',
      failed: 'Didn’t post',
      skipped: 'Skipped',
    },
    formats: { photo: 'Picture', carousel: 'Carousel', video: 'Video', text: 'Words only' },
    ways: {
      design: 'Designed by the AI',
      photo: 'Photo with words, by the AI',
      own: 'Your own',
    },
    waysHint: {
      design:
        'A picture with words on it, in your colour: tips, steps, a quote, a big claim, or each slide of a carousel.',
      photo:
        'A lifelike photo made by OpenAI’s image AI, with your words laid over it like a Canva design. It costs 9¢ each.',
      own: 'A photo or video you take: the real you, your team or your work.',
    },
    pictureStates: {
      none: null,
      waiting: 'Waiting to make the picture…',
      making: 'Making the picture…',
      made: null,
      failed: 'The picture didn’t work.',
    },
    title: 'Title',
    words: 'Words',
    hook: 'Hook',
    hashtags: 'Hashtags',
    hashtagsHint:
      'Without the #, separated by spaces. They’re added at the end when it goes up. Instagram takes 5 at most, so only the first 5 go up there.',
    slides: 'Slides',
    slide: (n: number) => `Slide ${n}`,
    addSlide: 'Add a slide',
    /** What a post on Threads or X takes, with its tags (decision 41). */
    characters: (used: number, most: number) => `${used} of ${most} characters, with the tags`,
    chain: 'More posts under it',
    chainHint: (network: string) =>
      `For a longer tip: each goes under the one before, as a thread on ${network}. Up to 4.`,
    chainPost: (n: number) => `Post ${n}`,
    addChainPost: 'Add a post under it',
    removeChainPost: (n: number) => `Remove post ${n}`,
    script: 'Script',
    lines: 'What to say',
    shots: 'What to film',
    picture: 'Picture',
    /** A post's pictures full screen (the owner, 11 Nov). */
    fullScreen: (name: string) => `See ${name} full screen`,
    viewer: 'Pictures full screen',
    viewerOf: (n: number, total: number) => `${n} of ${total}`,
    viewerPrevious: 'Previous picture',
    viewerNext: 'Next picture',
    viewerClose: 'Close',
    pictureShows: 'What it shows',
    makePicture: 'Make the picture',
    makeAgain: 'Make it again',
    /** What the picture check still found wrong with the pictures kept (the owner's pick, 16 Nov). */
    pictureFlagged: (problems: readonly string[]) =>
      `The picture check still found: ${problems.map((x) => x.replace(/[.\s]+$/, '')).join('; ')}. Press Make it again for a new one, or look closely before you OK it.`,
    makeAsk: 'What to change (optional)',
    makeAsked: 'Making it. It shows here in a minute.',
    /** Fixing a picture's words by hand, drawn again at no AI cost (design tools, part 6). */
    changeWords: 'Change the words',
    changeWordsHint: 'Fix a word or two and it draws the pictures again, with no AI.',
    wordsPage: (n: number, total: number) => (total > 1 ? `Picture ${n}` : 'The picture'),
    wordsFields: {
      kicker: 'Small line above',
      heading: 'Heading',
      body: 'Words under it',
      items: 'Items, one a line',
      mark: 'Big number or highlighted words',
      footer: 'Bottom line',
    } as const,
    beforeAfterItems: 'Before, then after, one a line',
    redraw: 'Draw it again',
    redrawn: 'Drawn again with your words.',
    cancelWords: 'Cancel',
    /** Words over the person's own photo, or the photo plain again (design tools, part 6). */
    wordsOnPhoto: 'Put words on it',
    wordsOnPhotoHint:
      'The AI lays your words over your photo in your colours, fonts and logo. Your photo stays as it is and is never sent to OpenAI.',
    wordsOnPhotoAsked: 'Putting words on your photo. It shows here in a minute.',
    plainPhoto: 'Post it plain',
    plainPhotoDone: 'Your photo goes up as it is.',
    switchTo: (way: string) => `Switch to ${way.toLowerCase()}`,
    upload: 'Add your photo',
    uploading: 'Adding…',
    /** One of the business's own pictures (Settings → Your pictures) as the post's picture. */
    fromPictures: 'From Your pictures',
    fromPicturesPick: 'Pick one of your pictures',
    fromPicturesUnread:
      'That picture couldn’t be read just now. Try again in a minute, or add the photo from your computer.',
    remove: 'Remove',
    video: 'Your video',
    addVideo: 'Add your video',
    otherVideo: 'Use another video',
    videoHint:
      'Record the video from the script, then add it here. Up to 25 MB: about a minute at 720p. Your phone can make it smaller when you share it.',
    facebookWhere: 'Where on Facebook',
    facebookWhereOptions: { profile: 'Your profile', page: 'Your Page' },
    when: 'When it goes',
    time: 'Time',
    needsPage: 'Add your Facebook Page’s link in Settings → Posting first.',
    noDay: 'No day yet',
    save: 'Save',
    saved: 'Saved.',
    unOkd: 'Saved. Changing it took the OK back, so OK it again when it’s right.',
    approve: 'OK it',
    approved: 'OK’d. It goes up at its time.',
    postNow: 'Post it now',
    postingNow: 'Putting it up…',
    postNowAsked: 'It goes up in a minute or two, from the computer that posts.',
    postedOn: (ago: string | null) => `Posted${ago ? ` ${ago}` : ''}`,
    seeIt: {
      profile: 'See it on your profile',
      page: 'See it on your Page',
      feed: (network: string) => `See it on ${network}`,
    },
    wentUp: {
      profile: 'On your profile',
      page: 'On your Page',
      feed: (network: string) => `On ${network}`,
    },
    didntPost: 'Didn’t post',
    numbers: {
      title: 'How it did',
      after: (days: number) => `After ${days === 1 ? '1 day' : `${days} days`}`,
      soon: `Its numbers are read ${OWN.firstDays} and ${OWN.secondDays} days after it went up.`,
      noneShown: 'no numbers shown',
      couldnt: (why: string) => `couldn’t read its numbers. ${why}`,
      doneWell: (times: number, on: 'views' | 'engagement' | 'both', where: string | null) =>
        `It did well: ${times} times your usual ${on === 'views' ? 'views' : on === 'both' ? 'views, likes and comments' : 'likes and comments'}${where ? ` ${where.charAt(0).toLowerCase()}${where.slice(1)}` : ''}. It goes into the Playbook.`,
    },
    tryAgain:
      'Fix what it says, then press Post it now. Places it already went up in are left out, so it never goes up twice there.',
    copy: 'Copy the words',
    copied: 'Copied.',
    takeBack: 'Take the OK back',
    takenBack: 'The OK is taken back.',
    skip: 'Skip it',
    skipped: 'Skipped. Its day is open again.',
    restore: 'Bring it back',
    restored: 'It’s back, waiting for your OK.',
    /** Taking a post off the calendar (owners and admins, with `remove` as its button): its day opens again. */
    removeLabel: (title: string) => `Remove ${title}`,
    removeTitle: 'Remove this post?',
    removeAsk:
      'It comes off the calendar and isn’t posted. Its day opens up, so Fill the calendar or Write one puts a new post there.',
    /** One that went up: it comes off the Calendar but stays up on the network. */
    removeAskPosted: 'It comes off the Calendar. Nothing goes up again.',
    removeYes: 'Remove it',
    removeNo: 'Keep it',
    removed: (hadDay: boolean) =>
      hadDay
        ? 'Removed. Its day is open: press Fill the calendar to have a new post written for it.'
        : 'Removed.',
    rewrite: 'Write it again',
    rewriteAsk: 'What to change (optional)',
    rewritten: 'Written again. It’s waiting for your OK.',
    fromIdea: 'From an idea',
    madeByAi: 'Written by the AI',
    approvedBy: (name: string | null, ago: string | null) =>
      `OK’d${name ? ` by ${name}` : ''}${ago ? ` ${ago}` : ''}`,
    network: 'Network',
    format: 'Format',
  },
  /** The phone's screens (part 5): its one row under More, its first screen's pages, and what needs signal there. */
  phone: {
    more: 'Creators, standout posts, the Playbook, ideas and your Calendar',
    pages: {
      creators: (studying: number, suggested: number) =>
        [
          studying ? `${count(studying, 'creator')} studied` : null,
          suggested ? `${suggested.toLocaleString('en-US')} to tick` : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'Your niches, and the creators found in them',
      standouts: (n: number) => (n ? count(n, 'standout') : 'Posts that beat their normal'),
      playbook: 'What works for the creators you study',
      ideas: 'Ideas for your own posts',
      calendar: 'Your own posts, two weeks ahead, and how they did',
      gear: 'Networks, whose computer reads, and watching videos',
    },
    needsSignal: (screen: string) => `${screen} needs signal. Try again when you’re back online.`,
    tryAgain: 'Try again',
    loading: 'Loading…',
    creator: 'Creator',
    pickCreator: 'Pick a creator',
    morePosts: 'Show more posts',
    openProfile: 'Open their page',
    extensionOnComputer: `Get the extension on that computer: open this add-on’s Settings in HandsFreeOS on the web there, and press ${EXTENSION_DOWNLOAD_WORDS.download}.`,
    watchAsk: 'Turn on watching videos?',
    watchYes: 'Turn it on',
    watchKeep: 'Keep it off',
    /** A post's words handed to the phone's share sheet (Copy, or the network's own app). */
    shareWords: 'Share the words',
  },
  /**
   * Update the calendar (the owner, 2 Dec): the question after posts a week change, the Calendar's notice when more
   * posts wait than the plan has room for, and how it went.
   */
  reshuffle: {
    askTitle: 'Update your calendar now?',
    ask: (
      network: string,
      r: {
        readonly waiting: number;
        readonly moving: number;
        readonly later: number;
        readonly lastNow: string | null;
        readonly lastAfter: string | null;
        readonly perWeek: number;
      },
    ) => {
      const waiting = `You have ${count(r.waiting, `${network} post`)} waiting.`;
      const keep = 'Nothing is deleted, and OK’d posts keep their OK.';
      const last =
        r.lastAfter && r.lastNow && r.lastAfter !== r.lastNow
          ? ` The last one would go ${fmtDateShort(r.lastAfter)} instead of ${fmtDateShort(r.lastNow)}.`
          : '';
      return r.later > 0
        ? `${waiting} To fit ${r.perWeek} a week, ${count(r.moving, 'post')} would move later, spread out over the weeks ahead.${last} ${keep}`
        : `${waiting} To fit ${r.perWeek} a week, ${count(r.moving, 'post')} would move sooner, closer together.${last} The open days after that fill as usual. ${keep}`;
    },
    yes: 'Update the calendar',
    no: 'Not now',
    /** The Calendar's notice, for the networks with more posts waiting than their plan has room for. */
    over: (networks: readonly string[]) =>
      `${listShown(networks)} ${networks.length === 1 ? 'has' : 'have'} more posts waiting than your plan has room for.`,
    overHint:
      'Update the calendar to spread them out over the weeks ahead, in the same order. Nothing is deleted, and OK’d posts keep their OK.',
    done: (moved: number) =>
      moved
        ? `Updated. ${count(moved, 'post')} moved to fit your plan, and nothing was deleted.`
        : 'Your calendar already fits your plan.',
    /** What the Assistant's card asks. */
    what: (networks: readonly string[]) =>
      networks.length
        ? `Update the calendar to fit the plan on ${listShown(networks.map((n) => networkName(n as ContentNetwork)))}`
        : 'Update the calendar to fit the plan',
  },
  /** What HandsFreeOS says about a post that didn't go up (part 9), on the post and the Calendar. */
  posting: {
    unsure: (network: string) =>
      `The computer that posts started putting it up but never said how it went, so it may have gone up. Look on ${network}: if it isn’t there, press Post it now.`,
    late: 'The computer that posts wasn’t on within a day of its time. Pick a new day and OK it again, or press Post it now.',
    noVideo: 'It has no video yet. Add your video to the post, then press Post it now.',
    noPicture:
      'Its pictures aren’t on the post anymore. Make the picture again or add your own, then press Post it now.',
    notOn: (network: string) =>
      `The extension doesn’t post on ${network} yet. Copy the words and post it yourself, or skip it.`,
    stoppedAt: (place: string, why: string) => `${place}: ${why}`,
    gone: 'That post isn’t going up anymore. The extension moves on to the next one.',
  },
  work: {
    kinds: {
      find: (niche: string, network: string) => `Find creators for “${niche}” on ${network}`,
      profile: (who: string, network: string) => `Read ${who}’s profile on ${network}`,
      posts: (who: string, network: string) => `Read ${who}’s posts on ${network}`,
      watch: (who: string, network: string) => `Watch a video of ${who}’s on ${network}`,
    },
    states: {
      waiting: 'Waiting',
      taken: 'Working on it',
      done: 'Done',
      failed: 'Didn’t work',
      stopped: 'Stopped',
    },
    found: (n: number) => `${count(n, 'creator')} found`,
    read: (n: number) => `${count(n, 'post')} read`,
    askedFor: {
      person: 'asked for',
      weekly: 'weekly',
      monthly: 'monthly',
      added: 'added',
      studying: 'ticked',
      standout: 'new standout',
      trying: 'trying',
    },
  },
} as const;
