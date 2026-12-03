'use client';
/**
 * Social Outreach's playbook builder (docs/outreach.md): a playbook asked a question at a time, each with choices to
 * tap and room for the business's own words, and a conversation script where each answer adds one of the playbook's
 * tags and says what happens next. A new playbook walks every step; one being changed opens on the last, where each
 * part has its own Change. It's checked as it's written by the same rules the server holds (`PlaybookDetails`), so a
 * step with a problem on it doesn't carry on.
 *
 * Where to look has each network's own words on a customers' playbook (decision 92), each shown while its network is
 * ticked: the words Facebook's post search goes with (decision 141), the hashtags Instagram looks at (cleaned as
 * they're typed), the words LinkedIn's post search goes with, and the kinds of business Alignable searches for, with whether the business works with these clients online. The AI
 * writes each list once; a save sends one only when the person changed it, so a builder left open never puts an empty
 * list back over what the AI wrote meanwhile, and never says what the AI has written (`wordsWritten`, the server's).
 */
import { NETWORK_WORDS as NW } from '@hfos/core/addons/outreach/network-words';
import { PLATFORM_KEYS, PLATFORMS, WORKING_PLATFORMS } from '@hfos/core/addons/outreach/networks';
import { NICHE_FIT_WORDS, type NicheFitOutput } from '@hfos/core/addons/outreach/niche-fit';
import type {
  AssistDraft,
  AssistQuestion,
  PlaybookOffer,
} from '@hfos/core/addons/outreach/playbook-assist';
import {
  ANSWER_NEXTS,
  answerNextLabel,
  blankPlaybook,
  NEW_PLAYBOOK_WAYS,
  PLAYBOOK_SAVE_WORDS as SAVE,
  FIND_WORDS_PARTS,
  forPartners,
  hasKeywordsOn,
  hasWordsOn,
  nextQuestionId,
  followUpGapsFor,
  PACE_LIMITS,
  paceOf,
  PLAYBOOK_GOAL_KEYS,
  PLAYBOOK_GOALS,
  PLAYBOOK_LIMITS,
  PLAYBOOK_STEP_KEYS,
  PLAYBOOK_STEPS,
  STEPS_HINT,
  PLAYBOOK_SUGGESTIONS,
  PLAYBOOK_TEMPLATES,
  PlaybookDetails,
  WORDS_PLATFORM_KEYS,
  type PlaybookAnswer,
  type PlaybookGoal,
  type PlaybookQuestion,
  type PlaybookStep,
  type PlaybookTemplateKey,
  type WordsPlatform,
} from '@hfos/core/addons/outreach/playbooks';
import { hashtagLetters, hashtagOf } from '@hfos/core/addons/outreach/posts';
import {
  CHAT_DEMO,
  CHAT_QUESTIONS,
  CHAT_STORY,
  CHAT_WRAP_AFTER,
  chatOf,
  LOCKED_RULES,
  NETWORKING_KEYS,
  NETWORKING_ON,
  partChanged,
  partShown,
  partsChanged,
  PLAYBOOK_CHAT,
  PLAYBOOK_NETWORKING,
  opensFor,
  PLAYBOOK_REFER,
  refersOf,
  SCRIPT_BLANKS,
  SCRIPT_GROUPS,
  SCRIPT_INFO,
  SCRIPT_LIMITS,
  SCRIPT_WORDS as SW,
  scriptDraftOf,
  scriptToSave,
  typedFirsts,
  typedPart,
  wayRows,
  waysIssue,
  waysOf,
  WAYS_WORDS,
  withFirsts,
  withPart,
  withWay,
  OPEN_WAYS,
  type OpenWay,
  type PlaybookChat,
  type PlaybookNetworking,
  type ScriptDraft,
  type WayHas,
} from '@hfos/core/addons/outreach/script';
import {
  scriptMinutes,
  VIDEO_LIMITS,
  VIDEO_PARTS,
  VIDEO_SHOWS,
  VIDEO_TIPS,
  VIDEO_WORDS as V,
  type VideoDraft,
  type VideoPart,
  type VideoScript,
} from '@hfos/core/addons/outreach/video';
import { VIDEO_LIBRARY_WORDS as VL } from '@hfos/core/addons/outreach/video-library';
import {
  findWordsHint,
  keywordsHint,
  OUTREACH_WORDS as W,
  playbookSectionTitle,
} from '@hfos/core/addons/outreach/words';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  Loader2,
  ExternalLink,
  FlaskConical,
  Lock,
  MessageCircleQuestion,
  Plus,
  RotateCcw,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import { PageHeader } from '@/components/shell/page-header';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink, buttonClassName } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, Hint, Label } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { RadioCard } from '@/components/ui/radio-card';
import { Segmented } from '@/components/ui/segmented';
import { Stepper } from '@/components/ui/stepper';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { LeaveGuard } from '@/components/ui/leave-guard';
import { apiBrowser, ApiError, errorMessage, unwrap } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';
import { usePublicOrigin } from '@/lib/use-origin';
import { cn } from '@/lib/utils';
import { outreachHref } from './address';
import { AiHelp } from './ai-help';
import { PlaybookTest } from './playbook-test';
import type { Playbook } from './types';

// ---------- the answers ----------

/** The playbook as it's being written: words as typed, so nothing half-written is lost between steps. */
interface Draft {
  name: string;
  goal: PlaybookGoal;
  offer: string;
  link: string;
  niche: string;
  problem: string;
  proof: string[];
  usefulWhat: string;
  usefulLink: string;
  videoLink: string;
  videoScript: VideoScript | null;
  audience: string;
  signs: string[];
  skip: string[];
  area: string;
  platforms: PlaybookDetails['platforms'];
  groupWords: string[];
  /**
   * Each network's own words and whether it works online (data version 8, decision 92). A save sends each only when the
   * person changed it (`FIND_PARTS`), so the server keeps what the AI wrote meanwhile. Facebook's from data version 9.
   */
  facebookSearches: string[];
  hashtags: string[];
  postSearches: string[];
  businessKinds: string[];
  /** Threads' and X's hourly searches (decision 163). */
  threadsSearches: string[];
  xSearches: string[];
  /** Keywords for what the business offers and who it competes with (decision 198), searched on every network. */
  keywords: string[];
  worksOnline: boolean | null;
  steps: PlaybookStep[];
  pace: PlaybookDetails['pace'];
  tone: string;
  samples: string[];
  /** What it says for each message (decision 164): the business's own words as typed, the rest the starting words. */
  script: ScriptDraft;
  /**
   * The ways it may start a chat (decision 183): the AI picks one for each person. None for a new one till they're
   * ticked, and it won't carry on without one.
   */
  ways: OpenWay[];
  /** What the networking chat after an introduction may offer (decision 173). */
  networking: PlaybookNetworking;
  /** How that chat goes (decision 180). */
  chat: PlaybookChat;
  /** Whether its people may be referred on posts asking for a recommendation (decision 174). */
  refer: boolean;
  questions: PlaybookQuestion[];
  avoid: string[];
  disclaimer: string;
  tags: string[];
}

const fromDetails = (name: string, d: PlaybookDetails): Draft => ({
  name,
  goal: d.goal,
  offer: d.offer ?? '',
  link: d.link ?? '',
  niche: d.niche ?? '',
  problem: d.problem ?? '',
  proof: d.proof ?? [],
  usefulWhat: d.usefulWhat ?? '',
  usefulLink: d.usefulLink ?? '',
  videoLink: d.videoLink ?? '',
  videoScript: d.videoScript ?? null,
  audience: d.audience ?? '',
  signs: d.signs,
  skip: d.skip,
  area: d.area ?? '',
  platforms: d.platforms,
  groupWords: d.groupWords,
  facebookSearches: d.facebookSearches ?? [],
  hashtags: d.hashtags ?? [],
  postSearches: d.postSearches ?? [],
  businessKinds: d.businessKinds ?? [],
  threadsSearches: d.threadsSearches ?? [],
  xSearches: d.xSearches ?? [],
  keywords: d.keywords ?? [],
  worksOnline: d.worksOnline ?? null,
  steps: d.steps,
  pace: d.pace,
  tone: d.tone ?? '',
  samples: d.samples,
  script: scriptDraftOf(d.script),
  ways: waysOf(d),
  networking: { ...NETWORKING_ON, ...(d.networking ?? {}) },
  chat: chatOf(d),
  refer: refersOf(d),
  questions: d.questions,
  avoid: d.avoid,
  disclaimer: d.disclaimer ?? '',
  tags: d.tags,
});

const orNull = (v: string) => v.trim() || null;

/** The lists written a line at a time, in a box with Add. */
const LIST_KEYS = [
  'proof',
  'signs',
  'skip',
  'groupWords',
  'facebookSearches',
  'hashtags',
  'postSearches',
  'businessKinds',
  'threadsSearches',
  'xSearches',
  'keywords',
  'tags',
  'avoid',
] as const;
type ListKey = (typeof LIST_KEYS)[number];
/** The lists of whole messages, each in its own box. */
type MessageKey = 'samples';
type MultiKey = ListKey | MessageKey;
/** What's typed in a list's box and not added yet. */
type Typing = Partial<Record<ListKey, string>>;

/** The playbook with what's typed in each list's box added, unless it's there already or the list is full. */
const withTyping = (d: Draft, typing: Typing): Draft =>
  LIST_KEYS.reduce((out, k) => {
    const t = typing[k]?.trim();
    const list = out[k];
    return t &&
      list.length < PLAYBOOK_LIMITS[k].most &&
      !list.some((x) => x.toLowerCase() === t.toLowerCase())
      ? { ...out, [k]: [...list, t] }
      : out;
  }, d);

/**
 * Each network's own words, and whether it works online (decision 92): a save sends one only when the person changed it
 * and it shows (`hasWordsOn`), so a builder left open never puts back what the AI wrote since it opened. Left out, the
 * server keeps what's saved.
 */
const FIND_PARTS = [
  'facebookSearches',
  'hashtags',
  'postSearches',
  'businessKinds',
  'worksOnline',
  'threadsSearches',
  'xSearches',
  'keywords',
] as const;
type FindPart = (typeof FIND_PARTS)[number];
/**
 * The network whose part it is: the works-online switch is Alignable's, as its search goes by it. The keywords are
 * every network's with a post search (decision 198, `hasKeywordsOn`).
 */
const FIND_PART_ON: Readonly<Record<Exclude<FindPart, 'keywords'>, WordsPlatform>> = {
  facebookSearches: 'facebook',
  hashtags: 'instagram',
  postSearches: 'linkedin',
  businessKinds: 'alignable',
  worksOnline: 'alignable',
  threadsSearches: 'threads',
  xSearches: 'x',
};

/** Whether a part of `FIND_PARTS` shows: its network ticked, on a customers' playbook. */
const findPartShows = (d: Draft, k: FindPart): boolean =>
  k === 'keywords' ? hasKeywordsOn(d) : hasWordsOn(d, FIND_PART_ON[k]);

/** The parts of `FIND_PARTS` the person changed from where the builder started, on a network that shows them. */
const changedFindParts = (d: Draft, start: Draft): FindPart[] =>
  FIND_PARTS.filter(
    (k) => findPartShows(d, k) && JSON.stringify(d[k]) !== JSON.stringify(start[k]),
  );

/**
 * What's saved: empty words as none, the steps in the order they're taken, and blank messages left out. Each network's
 * own words go only as `sent` says (all of them for checking it); what the AI has written never does.
 */
const toDetails = (d: Draft, sent: readonly FindPart[] = FIND_PARTS): PlaybookDetails => ({
  goal: d.goal,
  offer: orNull(d.offer),
  link: orNull(d.link),
  niche: orNull(d.niche),
  problem: orNull(d.problem),
  proof: d.proof,
  usefulWhat: orNull(d.usefulWhat),
  usefulLink: orNull(d.usefulLink),
  videoLink: orNull(d.videoLink),
  videoScript: d.videoScript,
  audience: orNull(d.audience),
  signs: d.signs,
  skip: d.skip,
  area: orNull(d.area),
  platforms: d.platforms,
  groupWords: d.groupWords,
  ...(sent.includes('facebookSearches') ? { facebookSearches: d.facebookSearches } : {}),
  ...(sent.includes('hashtags') ? { hashtags: d.hashtags } : {}),
  ...(sent.includes('postSearches') ? { postSearches: d.postSearches } : {}),
  ...(sent.includes('businessKinds') ? { businessKinds: d.businessKinds } : {}),
  ...(sent.includes('worksOnline') ? { worksOnline: d.worksOnline } : {}),
  ...(sent.includes('threadsSearches') ? { threadsSearches: d.threadsSearches } : {}),
  ...(sent.includes('xSearches') ? { xSearches: d.xSearches } : {}),
  ...(sent.includes('keywords') ? { keywords: d.keywords } : {}),
  steps: PLAYBOOK_STEP_KEYS.filter((s) => d.steps.includes(s)),
  pace: d.pace,
  tone: orNull(d.tone),
  samples: d.samples.map((s) => s.trim()).filter(Boolean),
  // Only the parts in the business's own words: the rest keep following the starting words (decision 164).
  script: scriptToSave(d.goal, d.script),
  ways: d.ways,
  // For a phone built before the ways (decision 168's choice).
  opens: opensFor(d.ways),
  networking: d.networking,
  chat: d.chat,
  refer: d.refer,
  // The styles and openers from before decision 164 are its first message's versions now.
  openerStyles: [],
  ownOpeners: [],
  questions: d.questions,
  avoid: d.avoid,
  disclaimer: orNull(d.disclaimer),
  tags: d.tags,
});

/** "example.com/book" is taken to mean https://example.com/book. */
const withScheme = (v: string) => {
  const t = v.trim();
  return t && !/^[a-z][a-z0-9+.-]*:/i.test(t) && /^[^\s/]+\.[^\s/]+/.test(t) ? `https://${t}` : t;
};

/** "Friendly" and then "No hard sell" make "Friendly, no hard sell". */
const addWords = (text: string, words: string) => {
  const t = text.trim().replace(/[.,;]+$/, '');
  return t ? `${t}, ${words.charAt(0).toLowerCase()}${words.slice(1)}` : words;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What an answer to the question at `at` leads to, in words: "Ask question 4", with the question's words too where
 * there's room. After the last question, carrying on means the questions are done.
 */
function leadsTo(
  next: string,
  at: number,
  questions: readonly PlaybookQuestion[],
  withText = false,
): string {
  if (next === 'continue')
    return at === questions.length - 1 ? 'No more questions' : ANSWER_NEXTS.continue;
  const to = questions.findIndex((q) => q.id === next);
  if (to < 0) return answerNextLabel(next, questions);
  const text = questions[to]!.text.trim();
  return withText && text ? `Ask question ${to + 1}: “${short(text)}”` : `Ask question ${to + 1}`;
}

/**
 * An answer's row: what they say, the tag it adds, what's next, and Take out. On a phone the words and Take out
 * share a line, and each choice has its own.
 */
const ANSWER_ROW =
  'grid grid-cols-[minmax(0,1fr)_32px] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,185px)_minmax(0,215px)_32px] sm:gap-2';

const short = (text: string, most = 48) =>
  text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text;

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

// ---------- the steps ----------

export type StepKey =
  | 'goal'
  | 'niche'
  | 'offer'
  | 'who'
  | 'skip'
  | 'where'
  | 'steps'
  | 'script'
  | 'video'
  | 'tags'
  | 'conversation'
  | 'voice'
  | 'review';

interface Step {
  readonly key: StepKey;
  /** The question it asks. */
  readonly title: string;
  /** One line under it: what the answer is for. */
  readonly blurb: string;
  /** Its name on the last step, beside Change. */
  readonly part: string;
  /** The parts of the playbook it writes. A problem in one of them keeps the step from carrying on. */
  readonly fields: readonly (keyof PlaybookDetails)[];
}

const STEPS: readonly Step[] = [
  {
    key: 'goal',
    part: 'Goal',
    title: 'What do you want from Facebook?',
    blurb: 'One thing a playbook. Make another playbook for something else.',
    fields: ['goal'],
  },
  {
    key: 'niche',
    part: 'Niche',
    title: 'Who in your main offer is this for?',
    blurb:
      'One slice of who your main offer is for. A playbook that talks to one kind of person gets more replies.',
    fields: ['niche', 'problem', 'proof'],
  },
  {
    key: 'offer',
    part: 'Offer',
    title: 'What do you offer them?',
    blurb: 'In your own words, and where they book or buy.',
    fields: ['offer', 'link', 'usefulWhat', 'usefulLink'],
  },
  {
    key: 'who',
    part: 'Who',
    title: 'Who are you looking for?',
    blurb: 'The extension and the AI look for these signs on profiles and posts.',
    fields: ['audience', 'signs', 'area'],
  },
  {
    key: 'skip',
    part: 'Leave alone',
    title: 'Who never gets a pitch?',
    blurb: 'The extension and the AI leave people like these alone.',
    fields: ['skip'],
  },
  {
    key: 'where',
    part: 'Where to look',
    title: 'Where do you find them?',
    blurb: 'The networks it works on, and words to search for to find these people there.',
    fields: ['platforms', 'groupWords', ...FIND_PARTS],
  },
  {
    key: 'steps',
    part: 'Steps and pace',
    title: 'What it does, and how fast',
    blurb: 'The steps it takes with each person, in this order.',
    fields: ['steps', 'pace'],
  },
  {
    key: 'script',
    part: SW.title,
    title: 'What does it say?',
    blurb: SW.blurb,
    fields: ['ways', 'script'],
  },
  {
    key: 'video',
    part: 'Short video',
    title: V.title,
    blurb: V.hint,
    fields: ['videoLink', 'videoScript'],
  },
  {
    key: 'tags',
    part: 'Tags',
    title: 'Which of your tags may it use?',
    blurb: 'People are only ever tagged with these. Answers in the conversation add them.',
    fields: ['tags'],
  },
  {
    key: 'conversation',
    part: 'Questions it may ask',
    title: 'Questions it may ask',
    blurb:
      'Optional. Your messages already ask what What it says tells them to. Add a question here only for when one fits a chat, like when someone’s unsure. Each answer can add a tag, and says what happens next.',
    fields: ['questions'],
  },
  {
    key: 'voice',
    part: 'How you sound',
    title: 'How do you sound?',
    blurb: 'So the drafts sound like you.',
    fields: ['tone', 'samples', 'avoid', 'disclaimer'],
  },
  {
    key: 'review',
    part: 'Check it',
    title: 'Check it and save',
    blurb: 'This is what the extension and the AI follow.',
    fields: [],
  },
];
const REVIEW = STEPS.length - 1;

/** How long a saved playbook waits after a change before it saves it, so typing saves once it stops. */
const SAVE_PAUSE_MS = 700;

/** A new playbook as it's being written, kept in the browser till it's made: its words, and the step it's on. */
interface LocalDraft {
  readonly draft: Partial<Draft>;
  readonly at: number;
}

/** The new playbook kept in this browser, if any. A browser that keeps nothing (a private window) has none. */
function readLocal(key: string): LocalDraft | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const kept = JSON.parse(raw) as Partial<LocalDraft> | null;
    return kept && typeof kept.draft === 'object' && kept.draft && typeof kept.at === 'number'
      ? { draft: kept.draft, at: kept.at }
      : null;
  } catch {
    return null;
  }
}

/** Keeps the new playbook in this browser, or forgets it (null). */
function writeLocal(key: string, kept: LocalDraft | null): void {
  try {
    if (kept) window.localStorage.setItem(key, JSON.stringify(kept));
    else window.localStorage.removeItem(key);
  } catch {
    // A browser that keeps nothing: the playbook is still made at the end.
  }
}

interface Issue {
  /** Where, as dots: `questions.0.answers.1.tag`. */
  readonly path: string;
  readonly message: string;
}

// ---------- the builder ----------

export function PlaybookBuilder({
  workspaceId,
  playbook,
  template,
  businessTags,
  bookingPages,
  brandedOrigin,
  mainOffer,
  mainOfferVersion = null,
  videos = 0,
  doneHref,
  openAt,
}: {
  workspaceId: string;
  /** The playbook to change; null for a new one. */
  playbook: Playbook | null;
  /** Where a new one starts: a template, or null for blank. */
  template: PlaybookTemplateKey | null;
  /** The business's own tags, most used first, to tap in. */
  businessTags: readonly string[];
  /** The business's booking pages, to use as the link. */
  bookingPages: readonly { readonly name: string; readonly path: string }[];
  /** The business's own domain, when one is serving its public pages. */
  brandedOrigin: string | null;
  /** The business's live main offer (core's, docs/main-offer.md), which a playbook narrows; null with none live. */
  mainOffer: PlaybookOffer | null;
  /** Its live version, which the short video's script was written for or not. */
  mainOfferVersion?: number | null;
  /** How many videos the business's library has (decision 154): Permission ask needs one (decision 183). */
  videos?: number;
  /** Where saving or leaving goes: the Playbooks tab, or the setup it was started from. */
  doneHref?: string;
  /** A playbook opened on one of its steps (the setup's video step), carrying on to its summary. */
  openAt?: StepKey;
}) {
  const router = useRouter();
  const origin = usePublicOrigin(brandedOrigin);
  const home = doneHref ?? outreachHref(workspaceId, { view: 'playbooks' });
  const [start] = useState<Draft>(() => {
    if (playbook) return fromDetails(playbook.name, playbook.details as PlaybookDetails);
    const made = template
      ? fromDetails(PLAYBOOK_TEMPLATES[template].name, PLAYBOOK_TEMPLATES[template].details)
      : fromDetails('', blankPlaybook());
    // A new one starts with no way ticked to start a chat (decision 183, the owner: "they all start unticked and have to
    // choose which ones they want to move forward").
    const d = { ...made, ways: [...NEW_PLAYBOOK_WAYS] };
    // A new one's offer starts as the main offer's outcome, in a few words, to change if it needs to.
    return d.offer || !mainOffer?.outcome ? d : { ...d, offer: mainOffer.outcome };
  });
  const [draft, setDraft] = useState(start);
  /** The networks whose words the AI has written, as saved: the server's alone, and never sent back. */
  const written = (playbook?.details as PlaybookDetails | undefined)?.wordsWritten ?? [];
  // Whether the AI wrote the keywords (decision 198).
  const keywordsWritten =
    (playbook?.details as PlaybookDetails | undefined)?.keywordsWritten === true;
  const opened = playbook && openAt ? STEPS.findIndex((s) => s.key === openAt) : -1;
  const [at, setAt] = useState(opened >= 0 ? opened : playbook ? REVIEW : 0);
  /** Reached from the last step's Change: carrying on goes back there. */
  const [fromReview, setFromReview] = useState(opened >= 0);
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /** The AI's word on whether the niche fits the main offer, for the niche it read. */
  const [fit, setFit] = useState<{ niche: string; out: NicheFitOutput } | null>(null);
  /** The Test console, open over the builder with the playbook as it is on screen. */
  const [testing, setTesting] = useState(false);
  const [checking, setChecking] = useState(false);
  const offerHref = `/app/w/${workspaceId}/settings/main-offer`;
  /** Typed in a list's box and not added yet: it counts as added, and is added on moving to another step. */
  const [typing, setTyping] = useState<Typing>({});
  const typed = (k: ListKey) => ({
    text: typing[k] ?? '',
    onText: (t: string) => setTyping((x) => ({ ...x, [k]: t })),
  });

  const top = useRef<HTMLDivElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    top.current?.scrollIntoView({ block: 'start' });
  }, [at]);

  // Leaving with changes not saved asks first (`<LeaveGuard>`, below): a saved playbook's changes not saved yet. A new
  // one's are kept in the browser (`LocalDraft`), so closing it loses nothing.
  const dirty = useMemo(
    () =>
      !saved &&
      !!playbook &&
      (JSON.stringify(draft) !== JSON.stringify(start) ||
        Object.values(typing).some((t) => t?.trim())),
    [draft, playbook, saved, start, typing],
  );

  const issues = useMemo<Issue[]>(() => {
    const kept = withTyping(draft, typing);
    const checked = PlaybookDetails.safeParse(toDetails(kept));
    const found = checked.success
      ? []
      : checked.error.issues.map((i) => ({
          path: i.path.map(String).join('.'),
          message: i.message,
        }));
    // A hashtag is one people tag, as the server makes it on a save.
    const tags = kept.hashtags.flatMap((t, i) =>
      hashtagOf(t) === t ? [] : [{ path: `hashtags.${i}`, message: W.findWords.hashtagBad(t) }],
    );
    // A network's own words that don't show (its network unticked, or a partner playbook) aren't sent: nothing to fix.
    const hidden = FIND_PARTS.filter((k) => !findPartShows(kept, k));
    // At least one way to start a chat (decision 183): it won't carry on, or save, without one.
    const none = waysIssue(kept.ways);
    return [...found, ...tags, ...(none ? [{ path: 'ways', message: none }] : [])].filter(
      (i) => !hidden.some((k) => i.path === k || i.path.startsWith(`${k}.`)),
    );
  }, [draft, typing]);
  const nameIssue = taken ?? (draft.name.trim() ? null : 'Give the playbook a name.');
  const problems = (s: Step) =>
    issues.filter((i) => s.fields.some((f) => i.path === f || i.path.startsWith(`${f}.`)));
  const issueAt = (path: string) => issues.find((i) => i.path === path)?.message;
  /** The first problem in a part, wherever in it: one of a list's lines, or the list. */
  const issueIn = (path: string) =>
    issues.find((i) => i.path === path || i.path.startsWith(`${path}.`))?.message;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  /** Taking a tag out takes it off the answers that added it too. */
  const setTags = (tags: string[]) =>
    setDraft((d) => {
      const kept = new Set(tags.map((t) => t.toLowerCase()));
      return {
        ...d,
        tags,
        questions: d.questions.map((q) => ({
          ...q,
          answers: q.answers.map((a) =>
            a.tag !== null && !kept.has(a.tag.toLowerCase()) ? { ...a, tag: null } : a,
          ),
        })),
      };
    });

  /** The playbook as the AI reads it: as it stands, with what's typed in a list's box added. */
  const assistDraft = useMemo<AssistDraft>(() => {
    const d = withTyping(draft, typing);
    return {
      name: d.name,
      goal: d.goal,
      niche: d.niche,
      problem: d.problem,
      offer: d.offer,
      audience: d.audience,
      area: d.area,
      tone: d.tone,
      disclaimer: d.disclaimer,
      signs: d.signs,
      skip: d.skip,
      groupWords: d.groupWords,
      facebookSearches: d.facebookSearches,
      hashtags: d.hashtags,
      postSearches: d.postSearches,
      businessKinds: d.businessKinds,
      threadsSearches: d.threadsSearches,
      xSearches: d.xSearches,
      keywords: d.keywords,
      worksOnline: d.worksOnline,
      tags: d.tags,
      samples: d.samples.filter((m) => m.trim()),
      firsts: typedFirsts(d.goal, d.script).filter((m) => m.trim()),
      openerStyles: [],
      ownOpeners: [],
      avoid: d.avoid,
      questions: d.questions.map((q) => ({
        text: q.text,
        answers: q.answers.map((a) => ({ label: a.label })),
      })),
    };
  }, [draft, typing]);
  /** Adds a line the AI suggested to a list, unless it's there already or the list is full. */
  const addLine = (k: MultiKey, line: string): boolean => {
    const list = draft[k].filter((x) => x.trim());
    if (list.some((x) => x.toLowerCase() === line.toLowerCase())) return true;
    if (list.length >= PLAYBOOK_LIMITS[k].most) {
      toast.error(`That’s ${PLAYBOOK_LIMITS[k].most}, the most it takes. Take one out first.`);
      return false;
    }
    if (k === 'tags') setTags([...list, line]);
    else set(k, [...list, line]);
    return true;
  };
  /** Uses the AI's rewrite of a list in place of what's there. */
  const replaceLines = (k: MultiKey, lines: string[]) => {
    if (k === 'tags') setTags(lines);
    else set(k, lines);
    if (k !== 'samples') setTyping((x) => ({ ...x, [k]: '' }));
  };
  const addQuestion = (q: AssistQuestion) =>
    setDraft((d) =>
      d.questions.length >= PLAYBOOK_LIMITS.questions.most
        ? d
        : {
            ...d,
            questions: [
              ...d.questions,
              {
                id: nextQuestionId(d.questions),
                text: q.text,
                answers: q.answers.map((a) => ({ ...a })),
              },
            ],
          },
    );
  /** AI help for one of the parts. */
  const help = (
    part: 'niche' | 'problem' | 'offer' | 'audience' | 'area' | 'tone' | 'disclaimer',
  ) => (
    <AiHelp
      workspaceId={workspaceId}
      part={part}
      draft={assistDraft}
      written={!!draft[part].trim()}
      onWords={(w) => set(part, w)}
    />
  );
  /** Proof has no AI help: a result is real or it isn't there. */
  const listHelp = (k: Exclude<MultiKey, 'proof'>) => (
    <AiHelp
      workspaceId={workspaceId}
      part={k}
      draft={assistDraft}
      written={assistDraft[k].length > 0}
      onAdd={(line) => addLine(k, line)}
      onReplace={(lines) => replaceLines(k, lines)}
    />
  );

  const go = (to: number, back: boolean) => {
    setDraft((d) => {
      const kept = withTyping(d, typing);
      // A blank playbook gets its goal as a name to start from.
      return to === REVIEW && !kept.name.trim()
        ? { ...kept, name: PLAYBOOK_GOALS[kept.goal] }
        : kept;
    });
    setTyping({});
    setAt(to);
    setFromReview(back && to !== REVIEW);
  };

  const step = STEPS[at]!;
  const stuck = problems(step);

  /** Asks the AI whether the niche is inside the main offer's who. It only says; it never stops the playbook. */
  const checkFit = async () => {
    const niche = draft.niche.trim();
    setChecking(true);
    try {
      const out = await workerPost<NicheFitOutput>(
        '/v1/addons/outreach/actions/outreach.playbook.niche_fit',
        { workspaceId, input: { niche, problem: draft.problem.trim() } },
      );
      setFit({ niche, out });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setChecking(false);
    }
  };
  const fitShown = fit && fit.niche === draft.niche.trim() ? fit.out : null;

  /** What a save of the playbook as it stands sends: what's typed in a list's box counts as added. */
  const toSave = useMemo(() => {
    const kept = withTyping(draft, typing);
    return { name: draft.name.trim(), details: toDetails(kept, changedFindParts(kept, start)) };
  }, [draft, start, typing]);
  const bodyKey = useMemo(() => JSON.stringify(toSave), [toSave]);
  const ready = issues.length === 0 && nameIssue === null;

  // ---- A saved playbook saves itself as changes are made (the owner, 20 Nov 2026), once it has no problem ----
  const [saveState, setSaveState] = useState<
    | { readonly state: 'idle' | 'saving' | 'saved' }
    | { readonly state: 'failed'; readonly words: string }
  >({ state: 'idle' });
  /** What was last saved, as sent. It starts as the playbook opened. */
  const lastSaved = useRef(bodyKey);
  const latest = useRef({ body: toSave, bodyKey, ready });
  useEffect(() => {
    latest.current = { body: toSave, bodyKey, ready };
  });
  const running = useRef<Promise<boolean> | null>(null);
  /** Saves what's on screen now, one save at a time: true once nothing is left to save. */
  const push = useCallback(async (): Promise<boolean> => {
    if (!playbook) return false;
    while (running.current) await running.current;
    const now = latest.current;
    if (now.bodyKey === lastSaved.current) return true;
    if (!now.ready) return false;
    const run = (async () => {
      setSaveState({ state: 'saving' });
      try {
        unwrap(
          await apiBrowser().POST('/v1/commands/outreach.playbook.save', {
            body: { workspaceId, playbookId: playbook.id, ...now.body },
          }),
        );
        lastSaved.current = now.bodyKey;
        setSaveState({ state: 'saved' });
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.rule === 'outreach_playbook_name_taken') setTaken(e.message);
        setSaveState({ state: 'failed', words: errorMessage(e) });
        return false;
      }
    })();
    running.current = run;
    try {
      return await run;
    } finally {
      running.current = null;
    }
  }, [playbook, workspaceId]);
  // A change saves after a short pause, so typing saves once it stops.
  useEffect(() => {
    if (!playbook || bodyKey === lastSaved.current || !ready) return;
    const wait = setTimeout(() => void push(), SAVE_PAUSE_MS);
    return () => clearTimeout(wait);
  }, [bodyKey, playbook, push, ready]);
  // Leaving inside the app saves what's waiting.
  useEffect(() => () => void push(), [push]);
  const unsaved = !!playbook && bodyKey !== lastSaved.current;

  // ---- A new playbook is kept in the browser as it's written, and made at the end of its steps ----
  const localKey = playbook
    ? null
    : `hfos:outreach:new-playbook:${workspaceId}:${template ?? 'blank'}`;
  const [pickedUp, setPickedUp] = useState(false);
  const restored = useRef(false);
  useEffect(() => {
    if (!localKey || restored.current) return;
    restored.current = true;
    const kept = readLocal(localKey);
    if (!kept) return;
    setDraft({ ...start, ...kept.draft });
    setAt(Math.min(Math.max(kept.at, 0), REVIEW));
    setPickedUp(true);
  }, [localKey, start]);
  useEffect(() => {
    if (!localKey || !restored.current || saved) return;
    if (JSON.stringify(draft) === JSON.stringify(start) && at === 0)
      return writeLocal(localKey, null);
    writeLocal(localKey, { draft, at });
  }, [at, draft, localKey, saved, start]);
  const startOver = () => {
    if (localKey) writeLocal(localKey, null);
    setDraft(start);
    setTyping({});
    setAt(0);
    setFromReview(false);
    setPickedUp(false);
  };

  /** The last step's button: makes a new one, or for a saved one saves what's waiting and goes back. */
  const save = async () => {
    setBusy(true);
    try {
      if (playbook) {
        if (await push()) {
          setSaved(true);
          router.push(home);
          router.refresh();
        }
        return;
      }
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/outreach.playbook.save', {
          body: { workspaceId, template, ...toSave },
        }),
      );
      setSaved(true);
      if (localKey) writeLocal(localKey, null);
      toast.success(`${out.name} is ready.`);
      router.push(home);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.rule === 'outreach_playbook_name_taken') setTaken(e.message);
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  let body: ReactNode;
  switch (step.key) {
    case 'goal':
      body = (
        <div
          role="radiogroup"
          aria-label="What you want from Facebook"
          className="grid gap-2 sm:grid-cols-2"
        >
          {PLAYBOOK_GOAL_KEYS.map((k) => (
            <RadioCard
              key={k}
              selected={draft.goal === k}
              onSelect={() => set('goal', k)}
              title={PLAYBOOK_GOALS[k]}
              testId={`goal-${k}`}
            />
          ))}
        </div>
      );
      break;
    case 'niche':
      body = (
        <div className="space-y-5">
          {mainOffer ? (
            <div
              className="rounded-card border border-border bg-card-2 p-4 text-[13.5px]"
              data-testid="playbook-main-offer"
            >
              <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-text-3">
                Your main offer
              </h3>
              <p className="mt-1">{mainOffer.line}</p>
              {mainOffer.who ? (
                <p className="mt-1 text-text-2">Who it’s for: {mainOffer.who}</p>
              ) : null}
              <Link
                href={offerHref}
                className="mt-2 inline-block text-[13px] text-accent-text hover:underline"
              >
                Change it in Settings → Main offer
              </Link>
            </div>
          ) : (
            <Callout
              tone="warning"
              data-testid="playbook-no-main-offer"
              action={
                <Link
                  href={offerHref}
                  className={buttonClassName({ variant: 'secondary', size: 'sm' })}
                >
                  Build it
                </Link>
              }
            >
              {NICHE_FIT_WORDS.no_offer}
            </Callout>
          )}
          <div>
            <Field
              label="Niche"
              htmlFor="pb-niche"
              hint="One kind of person, like “Roofers with 2 to 3 crews in Ohio”."
              error={issueAt('niche')}
            >
              <Input
                id="pb-niche"
                value={draft.niche}
                maxLength={PLAYBOOK_LIMITS.niche}
                onChange={(e) => set('niche', e.target.value)}
                data-testid="playbook-niche"
              />
            </Field>
            {mainOffer?.who ? (
              <Picks
                label="From your main offer"
                options={[mainOffer.who]}
                on={(o) => draft.niche === o}
                onPick={(o) => set('niche', o)}
              />
            ) : null}
            {help('niche')}
            {mainOffer && draft.niche.trim() ? (
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                loading={checking}
                onClick={() => void checkFit()}
                data-testid="playbook-niche-check"
              >
                Check it fits my main offer
              </Button>
            ) : null}
            {fitShown ? (
              <Callout
                className="mt-3"
                tone={fitShown.fit === 'inside' ? 'info' : 'warning'}
                icon={fitShown.fit === 'inside' ? CheckCircle2 : undefined}
                data-testid="playbook-niche-fit"
                data-fit={fitShown.fit}
              >
                <div>
                  {NICHE_FIT_WORDS[fitShown.fit]}
                  {'why' in fitShown && fitShown.why ? (
                    <div className="mt-1 text-[13px] opacity-90">{fitShown.why}</div>
                  ) : null}
                </div>
              </Callout>
            ) : null}
          </div>
          <div>
            <Field
              label="Their biggest problem"
              htmlFor="pb-problem"
              hint="The one that costs them most, as they’d say it. First messages and your video lead with it."
              error={issueAt('problem')}
            >
              <Textarea
                id="pb-problem"
                rows={2}
                maxLength={PLAYBOOK_LIMITS.problem}
                value={draft.problem}
                onChange={(e) => set('problem', e.target.value)}
                data-testid="playbook-problem"
              />
            </Field>
            {help('problem')}
          </div>
          <ListField
            id="pb-proof"
            {...typed('proof')}
            label="Proof for this niche (optional)"
            hint="Real results only, a line each. The AI never makes one up."
            placeholder="Like “A 3-crew roofer got 14 inspections in 30 days”"
            items={draft.proof}
            onChange={(v) => set('proof', v)}
            suggestions={
              mainOffer?.proof.length
                ? [{ label: 'From your main offer', options: mainOffer.proof }]
                : []
            }
            limits={PLAYBOOK_LIMITS.proof}
            error={issueIn('proof')}
          />
        </div>
      );
      break;
    case 'offer':
      body = (
        <div className="space-y-5">
          <div>
            <Field
              label={W.offerLabel}
              htmlFor="pb-offer"
              hint="In your words, like “A 20-minute demo”."
              error={issueAt('offer')}
            >
              <Input
                id="pb-offer"
                value={draft.offer}
                maxLength={PLAYBOOK_LIMITS.offer}
                onChange={(e) => set('offer', e.target.value)}
                data-testid="playbook-offer"
              />
            </Field>
            {mainOffer?.outcome ? (
              <Picks
                label="From your main offer"
                options={[mainOffer.outcome]}
                on={(o) => draft.offer === o}
                onPick={(o) => set('offer', o)}
              />
            ) : null}
            <Picks
              label="Ideas"
              options={PLAYBOOK_SUGGESTIONS.offers[draft.goal]}
              on={(o) => draft.offer === o}
              onPick={(o) => set('offer', o)}
            />
            {help('offer')}
          </div>
          <div>
            <Field
              label="Where they book or buy (optional)"
              htmlFor="pb-link"
              hint="The link the drafts send when someone’s ready."
              error={issueAt('link')}
            >
              <Input
                id="pb-link"
                value={draft.link}
                placeholder="https://"
                inputMode="url"
                maxLength={PLAYBOOK_LIMITS.link}
                onChange={(e) => set('link', e.target.value)}
                onBlur={() => set('link', withScheme(draft.link))}
                data-testid="playbook-link"
              />
            </Field>
            {origin ? (
              <Picks
                label="Your booking pages"
                options={bookingPages.map((p) => p.name)}
                on={(name) =>
                  draft.link === `${origin}${bookingPages.find((p) => p.name === name)?.path}`
                }
                onPick={(name) => {
                  const page = bookingPages.find((p) => p.name === name);
                  if (page) set('link', `${origin}${page.path}`);
                }}
              />
            ) : null}
          </div>
          <div className="space-y-3">
            <Field
              label="Something useful to send (optional)"
              htmlFor="pb-useful-what"
              hint="A guide, a checklist or a video worth having, for someone who never answered."
              error={issueAt('usefulWhat')}
            >
              <Input
                id="pb-useful-what"
                value={draft.usefulWhat}
                placeholder="Like “A storm-season checklist”"
                maxLength={PLAYBOOK_LIMITS.usefulWhat}
                onChange={(e) => set('usefulWhat', e.target.value)}
                data-testid="playbook-useful-what"
              />
            </Field>
            <Field label="Its link" htmlFor="pb-useful-link" error={issueAt('usefulLink')}>
              <Input
                id="pb-useful-link"
                value={draft.usefulLink}
                placeholder="https://"
                inputMode="url"
                maxLength={PLAYBOOK_LIMITS.usefulLink}
                onChange={(e) => set('usefulLink', e.target.value)}
                onBlur={() => set('usefulLink', withScheme(draft.usefulLink))}
                data-testid="playbook-useful-link"
              />
            </Field>
          </div>
        </div>
      );
      break;
    case 'who':
      body = (
        <div className="space-y-5">
          <Field
            label="Who"
            htmlFor="pb-audience"
            hint="In plain words, like “Owners of small businesses that have customers to follow up with”."
            error={issueAt('audience')}
          >
            <Textarea
              id="pb-audience"
              rows={2}
              maxLength={PLAYBOOK_LIMITS.audience}
              value={draft.audience}
              onChange={(e) => set('audience', e.target.value)}
              data-testid="playbook-audience"
            />
          </Field>
          {help('audience')}
          <ListField
            id="pb-signs"
            {...typed('signs')}
            label="Signs someone fits"
            placeholder="Like “Posts about missed calls”"
            items={draft.signs}
            onChange={(v) => set('signs', v)}
            suggestions={[{ label: 'Ideas', options: PLAYBOOK_SUGGESTIONS.signs }]}
            limits={PLAYBOOK_LIMITS.signs}
            error={issueIn('signs')}
          />
          {listHelp('signs')}
          <Field
            label="Where they are (optional)"
            htmlFor="pb-area"
            hint="Towns or a region, when it matters."
            error={issueAt('area')}
          >
            <Input
              id="pb-area"
              value={draft.area}
              maxLength={PLAYBOOK_LIMITS.area}
              onChange={(e) => set('area', e.target.value)}
            />
          </Field>
          {help('area')}
        </div>
      );
      break;
    case 'skip':
      body = (
        <div>
          <ListField
            id="pb-skip"
            {...typed('skip')}
            label="Leave these alone"
            placeholder="Like “People who sell the same thing”"
            items={draft.skip}
            onChange={(v) => set('skip', v)}
            suggestions={[{ label: 'Ideas', options: PLAYBOOK_SUGGESTIONS.skip }]}
            limits={PLAYBOOK_LIMITS.skip}
            error={issueIn('skip')}
          />
          {listHelp('skip')}
        </div>
      );
      break;
    case 'where':
      body = (
        <div className="space-y-5">
          {/* One playbook for every network (Chris), with where it looks on each. */}
          <fieldset className="space-y-2" data-testid="playbook-networks">
            <legend className="text-[14px] font-semibold">{NW.playbookTitle}</legend>
            <p className="text-[13px] text-text-2">{NW.playbookAbout}</p>
            <div className="divide-y divide-border rounded-card border border-border bg-card">
              {WORKING_PLATFORMS.map((p) => {
                const on = draft.platforms.includes(p);
                return (
                  <div key={p} className="flex items-start justify-between gap-3 p-3.5">
                    <div>
                      <div className="text-[14px] font-medium">{PLATFORMS[p]}</div>
                      <div className="text-[13px] text-text-2">{NW.where(p)}</div>
                    </div>
                    <Switch
                      checked={on}
                      onChange={(v) =>
                        set(
                          'platforms',
                          v
                            ? PLATFORM_KEYS.filter((k) => k === p || draft.platforms.includes(k))
                            : draft.platforms.filter((k) => k !== p),
                        )
                      }
                      label={PLATFORMS[p]}
                      disabled={on && draft.platforms.length === 1}
                      testId={`playbook-network-${p}`}
                    />
                  </div>
                );
              })}
            </div>
            {issueIn('platforms') ? <FieldError>{issueIn('platforms')}</FieldError> : null}
          </fieldset>
          <ListField
            id="pb-groups"
            {...typed('groupWords')}
            label={playbookSectionTitle('groupWords', draft)}
            hint={
              forPartners(draft)
                ? W.partnerGroupWordsHint
                : 'Like “small business owners”, or your town’s name with what they do.'
            }
            items={draft.groupWords}
            onChange={(v) => set('groupWords', v)}
            limits={PLAYBOOK_LIMITS.groupWords}
            error={issueIn('groupWords')}
          />
          {listHelp('groupWords')}
          {/* Keywords for what the business offers and who it competes with, searched on every network (decision 198). */}
          {hasKeywordsOn(draft) ? (
            <div data-testid="playbook-words-keywords">
              <ListField
                id="pb-keywords"
                {...typed('keywords')}
                label={playbookSectionTitle('keywords', draft)}
                hint={keywordsHint({ keywords: draft.keywords, keywordsWritten })}
                items={draft.keywords}
                onChange={(v) => set('keywords', v)}
                limits={PLAYBOOK_LIMITS.keywords}
                error={issueIn('keywords')}
                testId="playbook-keywords"
              />
              {listHelp('keywords')}
            </div>
          ) : null}
          {/* Each network's own words, while it's ticked, on a customers' playbook (decision 92). */}
          {WORDS_PLATFORM_KEYS.filter((p) => hasWordsOn(draft, p)).map((p) => {
            const part = FIND_WORDS_PARTS[p];
            const tags = part === 'hashtags';
            return (
              <div key={p} className="space-y-3" data-testid={`playbook-words-${p}`}>
                <div>
                  <ListField
                    id={`pb-${part}`}
                    {...typed(part)}
                    label={playbookSectionTitle(part, draft)}
                    hint={[
                      findWordsHint({ [part]: draft[part], wordsWritten: written }, p),
                      ...(tags ? [W.findWords.hashtagHint] : []),
                    ].join(' ')}
                    items={draft[part]}
                    onChange={(v) => set(part, v)}
                    limits={PLAYBOOK_LIMITS[part]}
                    error={issueIn(part)}
                    // A hashtag is cleaned as it's typed: "#Austin Plumbing!" is austinplumbing.
                    {...(tags ? HASHTAG_LINES : {})}
                    testId={`playbook-${part}`}
                  />
                  {listHelp(part)}
                </div>
                {p === 'alignable' ? (
                  <div className="flex items-start justify-between gap-3 rounded-card border border-border bg-card p-3.5">
                    <div>
                      <div className="text-[14px] font-medium">{W.worksOnline.label}</div>
                      <div
                        className="text-[13px] text-text-2"
                        data-testid="playbook-works-online-says"
                      >
                        {draft.worksOnline ? W.worksOnline.yes : W.worksOnline.no}
                      </div>
                    </div>
                    <Switch
                      checked={draft.worksOnline === true}
                      onChange={(v) => set('worksOnline', v)}
                      label={W.worksOnline.label}
                      testId="playbook-works-online"
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      );
      break;
    case 'steps':
      body = (
        <div className="divide-y divide-border rounded-card border border-border bg-card">
          {PLAYBOOK_STEP_KEYS.map((k) => {
            const on = draft.steps.includes(k);
            return (
              <div key={k} className="p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[14px] font-medium">{PLAYBOOK_STEPS[k].label}</div>
                    <div className="text-[13px] text-text-2">{PLAYBOOK_STEPS[k].hint}</div>
                  </div>
                  <Switch
                    checked={on}
                    onChange={(v) =>
                      set('steps', v ? [...draft.steps, k] : draft.steps.filter((s) => s !== k))
                    }
                    label={PLAYBOOK_STEPS[k].label}
                    testId={`step-${k}`}
                  />
                </div>
                {on && k === 'message' ? (
                  <Pace
                    before="First message"
                    value={draft.pace.messageAfterDays}
                    limits={PACE_LIMITS.messageAfterDays}
                    after={(n) =>
                      n === 0
                        ? 'days after they accept: the same day'
                        : `${n === 1 ? 'day' : 'days'} after they accept`
                    }
                    onChange={(n) => set('pace', { ...draft.pace, messageAfterDays: n })}
                    testId="pace-message"
                  />
                ) : null}
                {on && k === 'follow_up' ? (
                  <FollowUpPace
                    pace={draft.pace}
                    onChange={(pace) => set('pace', pace)}
                    usefulWhat={draft.usefulWhat.trim()}
                    usefulLink={draft.usefulLink.trim()}
                    onChangeUseful={() =>
                      go(
                        STEPS.findIndex((st) => st.key === 'offer'),
                        false,
                      )
                    }
                  />
                ) : null}
              </div>
            );
          })}
          {(issueIn('steps') ?? issueIn('pace')) ? (
            <div className="p-3.5">
              <FieldError>{issueIn('steps') ?? issueIn('pace')}</FieldError>
            </div>
          ) : null}
          <div className="p-3.5 text-[13px] text-text-2" data-testid="playbook-steps-hint">
            {STEPS_HINT}
          </div>
        </div>
      );
      break;
    case 'video':
      body = (
        <VideoStep
          workspaceId={workspaceId}
          draft={draft}
          liveVersion={mainOfferVersion}
          onScript={(script) => set('videoScript', script)}
          scriptIssue={issueIn('videoScript')}
        />
      );
      break;
    case 'tags':
      body = (
        <div>
          <ListField
            id="pb-tags"
            {...typed('tags')}
            label="Tags it may use"
            hint="Taking one out takes it off the answers that add it."
            placeholder="Like “Wants a demo”"
            items={draft.tags}
            onChange={setTags}
            suggestions={[
              { label: 'Your tags', options: businessTags },
              {
                label: 'Ideas',
                options: PLAYBOOK_SUGGESTIONS.tags.filter(
                  (t) => !businessTags.some((b) => b.toLowerCase() === t.toLowerCase()),
                ),
              },
            ]}
            limits={PLAYBOOK_LIMITS.tags}
            error={issueIn('tags')}
            testId="playbook-tags"
          />
          {listHelp('tags')}
        </div>
      );
      break;
    case 'conversation':
      body = (
        <div>
          <Conversation
            questions={draft.questions}
            tags={draft.tags}
            onChange={(questions) => set('questions', questions)}
            // Tags is the step before, so carrying on from it comes straight back here.
            onAddTags={() =>
              go(
                STEPS.findIndex((s) => s.key === 'tags'),
                false,
              )
            }
            issueAt={issueAt}
          />
          <AiHelp
            workspaceId={workspaceId}
            part="questions"
            draft={assistDraft}
            written={draft.questions.length > 0}
            onQuestion={addQuestion}
            className="mt-4"
          />
        </div>
      );
      break;
    case 'voice':
      body = (
        <div className="space-y-6">
          <div>
            <Field
              label="Your tone"
              htmlFor="pb-tone"
              hint="Tap words to add them, or write it your way."
              error={issueAt('tone')}
            >
              <Textarea
                id="pb-tone"
                rows={2}
                maxLength={PLAYBOOK_LIMITS.tone}
                value={draft.tone}
                onChange={(e) => set('tone', e.target.value)}
              />
            </Field>
            <Picks
              options={PLAYBOOK_SUGGESTIONS.tone.filter(
                (t) => !draft.tone.toLowerCase().includes(t.toLowerCase()),
              )}
              onPick={(t) => set('tone', addWords(draft.tone, t))}
            />
            {help('tone')}
          </div>
          <div>
            <MessageList
              label="A few of your own messages (optional)"
              hint="Paste messages you’ve sent, so drafts sound like you."
              name="message"
              items={draft.samples}
              most={PLAYBOOK_LIMITS.samples.most}
              maxLength={PLAYBOOK_LIMITS.samples.line}
              onChange={(v) => set('samples', v)}
              error={issueIn('samples')}
            />
            {listHelp('samples')}
          </div>
          <ListField
            id="pb-avoid"
            {...typed('avoid')}
            label={W.playbookSections.avoid}
            items={draft.avoid}
            onChange={(v) => set('avoid', v)}
            suggestions={[{ label: 'Ideas', options: PLAYBOOK_SUGGESTIONS.avoid }]}
            limits={PLAYBOOK_LIMITS.avoid}
            error={issueIn('avoid')}
          />
          {listHelp('avoid')}
          <Field
            label="Every message must say (optional)"
            htmlFor="pb-disclaimer"
            hint="Only when your business has to, like a license number."
            error={issueAt('disclaimer')}
          >
            <Input
              id="pb-disclaimer"
              value={draft.disclaimer}
              maxLength={PLAYBOOK_LIMITS.disclaimer}
              onChange={(e) => set('disclaimer', e.target.value)}
            />
          </Field>
          {help('disclaimer')}
        </div>
      );
      break;
    case 'script':
      body = (
        <ScriptStep
          goal={draft.goal}
          script={draft.script}
          onChange={(script) => set('script', script)}
          ways={draft.ways}
          onWays={(ways) => set('ways', ways)}
          has={{
            proof: draft.proof.length > 0 || !!mainOffer?.proof.length,
            useful: !!draft.usefulWhat.trim(),
            video: !!draft.videoLink.trim() || videos > 0,
          }}
          warmUp={draft.steps.includes('engage')}
          onWarmUp={(on) =>
            set(
              'steps',
              PLAYBOOK_STEP_KEYS.filter((k) => (k === 'engage' ? on : draft.steps.includes(k))),
            )
          }
          waysIssue={issueAt('ways')}
          networking={draft.networking}
          onNetworking={(networking) => set('networking', networking)}
          chat={draft.chat}
          onChat={(chat) => set('chat', chat)}
          refer={draft.refer}
          onRefer={(refer) => set('refer', refer)}
          issueAt={(path) => issueIn(`script.${path}`)}
          firstsHelp={
            <AiHelp
              workspaceId={workspaceId}
              part="firsts"
              draft={assistDraft}
              written={assistDraft.firsts.length > 0}
              onAdd={(line) => {
                const firsts = typedFirsts(draft.goal, draft.script).filter((m) => m.trim());
                if (firsts.some((m) => m.toLowerCase() === line.toLowerCase())) return true;
                if (firsts.length >= SCRIPT_LIMITS.first.most) {
                  toast.error(
                    `That’s ${SCRIPT_LIMITS.first.most} versions, the most it takes. Take one out first.`,
                  );
                  return false;
                }
                set('script', withFirsts(draft.script, [...firsts, line]));
                return true;
              }}
              onReplace={(lines) =>
                set('script', withFirsts(draft.script, lines.slice(0, SCRIPT_LIMITS.first.most)))
              }
            />
          }
          onTest={() => setTesting(true)}
        />
      );
      break;
    case 'review':
      body = (
        <div className="space-y-5">
          <Field label={W.name} htmlFor="pb-name" hint="Only your team sees it." error={nameIssue}>
            <Input
              id="pb-name"
              value={draft.name}
              maxLength={PLAYBOOK_LIMITS.name}
              onChange={(e) => {
                setTaken(null);
                set('name', e.target.value);
              }}
              data-testid="playbook-name"
            />
          </Field>
          {issues.length ? (
            <Callout tone="danger">
              Some parts need a fix before it’s saved. Press Change beside each one marked in red.
            </Callout>
          ) : (
            <Callout
              tone="neutral"
              icon={FlaskConical}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTesting(true)}
                  data-testid="playbook-test-open"
                >
                  {SW.test}
                </Button>
              }
            >
              See what it would send someone, and how the chat goes from there, before you save.
            </Callout>
          )}
          <div className="divide-y divide-border rounded-card border border-border bg-card">
            {STEPS.slice(0, REVIEW).map((s, i) => {
              const wrong = problems(s)[0]?.message;
              return (
                <section
                  key={s.key}
                  className="flex items-start justify-between gap-4 p-4"
                  data-testid={`review-${s.key}`}
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-text-3">
                      {s.part}
                    </h3>
                    <div className="mt-1 text-[14px]">
                      <Summary
                        part={s.key}
                        draft={draft}
                        written={written}
                        keywordsWritten={keywordsWritten}
                      />
                    </div>
                    {wrong ? (
                      <p className="mt-1.5 text-[13px] text-danger-text" role="alert">
                        {wrong}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="flex-none text-[13px] text-accent-text hover:underline"
                    onClick={() => go(i, true)}
                    aria-label={`Change ${s.part.toLowerCase()}`}
                    data-testid={`review-change-${s.key}`}
                  >
                    Change
                  </button>
                </section>
              );
            })}
          </div>
        </div>
      );
      break;
  }

  return (
    <div ref={top} className="scroll-mt-6" data-testid="playbook-builder">
      <LeaveGuard dirty={dirty} />
      <Link
        href={home}
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-accent-text hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
        Social Outreach
      </Link>
      <PageHeader
        title={playbook ? `Change ${playbook.name}` : 'New playbook'}
        description="The extension and the AI follow it: who to look for, how to sound, and which of your tags to use."
      />
      <div className="mx-auto max-w-[760px]" data-testid={`playbook-step-${step.key}`}>
        {pickedUp ? (
          <Callout
            className="mb-4"
            tone="neutral"
            data-testid="playbook-picked-up"
            action={
              <Button variant="secondary" size="sm" onClick={startOver}>
                {SAVE.startOver}
              </Button>
            }
          >
            {SAVE.pickedUp}
          </Callout>
        ) : null}
        <Progress current={at} total={STEPS.length} />
        <h2 className="text-[19px] font-semibold">{step.title}</h2>
        <p className="mb-5 mt-1 text-[13.5px] text-text-2">{step.blurb}</p>
        {body}
        <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-5">
          {at === 0 ? (
            <Link href={home} className={buttonClassName({ variant: 'secondary' })}>
              Cancel
            </Link>
          ) : (
            <Button variant="secondary" onClick={() => go(at - 1, fromReview)} disabled={busy}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          )}
          {at === REVIEW ? (
            <Button
              onClick={() => void save()}
              loading={busy}
              disabled={issues.length > 0 || nameIssue !== null}
              data-testid="playbook-save"
            >
              {playbook ? SAVE.done : 'Make the playbook'}
            </Button>
          ) : (
            <Button
              onClick={() => go(fromReview ? REVIEW : at + 1, fromReview)}
              disabled={stuck.length > 0}
              data-testid="playbook-next"
            >
              {fromReview ? 'Back to the summary' : 'Continue'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
        {at < REVIEW && stuck.length > 0 ? (
          <p className="mt-2 text-right text-[13px] text-text-3">Fix the above to carry on.</p>
        ) : null}
        <div className="mt-3 flex justify-end">
          {playbook ? (
            <SaveLine state={saveState} unsaved={unsaved} ready={ready} />
          ) : (
            <p className="text-[12.5px] text-text-3" data-testid="playbook-kept-here">
              {SAVE.kept}
            </p>
          )}
        </div>
      </div>
      {testing ? (
        <PlaybookTest
          workspaceId={workspaceId}
          playbookId={playbook?.id ?? null}
          name={draft.name.trim() || PLAYBOOK_GOALS[draft.goal]}
          details={toDetails(withTyping(draft, typing))}
          versions={
            draft.ways.includes('pitch')
              ? typedFirsts(draft.goal, draft.script).filter((m) => m.trim()).length
              : 1
          }
          platforms={draft.platforms}
          open
          onClose={() => setTesting(false)}
        />
      ) : null}
    </div>
  );
}

// ---------- what it says ----------

/**
 * The ways it may start a chat (decision 183, the owner, 20 Nov 2026): tick the ones the AI may use, and for each person
 * it picks the one that fits best. Each says what follows it, whom it suits, and what it needs that isn't there yet.
 * The Warm up switch sits beside them (the owner's 4b). None ticked, it won't carry on.
 */
function WaysList({
  ways,
  onWays,
  has,
  warmUp,
  onWarmUp,
  issue,
}: {
  ways: readonly OpenWay[];
  onWays: (ways: OpenWay[]) => void;
  has: WayHas;
  warmUp: boolean;
  onWarmUp: (on: boolean) => void;
  issue: string | undefined;
}) {
  return (
    <div data-testid="playbook-ways">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13.5px] font-medium">{WAYS_WORDS.title}</p>
        <span className="text-[12.5px] text-text-3" data-testid="playbook-ways-count">
          {WAYS_WORDS.picked(ways.length)}
        </span>
      </div>
      <p className="mb-2 text-[12.5px] text-text-3">{WAYS_WORDS.blurb}</p>
      <div
        className={cn(
          'divide-y divide-border rounded-card border bg-card',
          issue ? 'border-danger' : 'border-border',
        )}
        role="group"
        aria-label={WAYS_WORDS.title}
      >
        {wayRows(ways, has).map((row) => (
          <div key={row.way} className="p-3.5" data-testid={`playbook-way-${row.way}`}>
            <Checkbox
              checked={row.on}
              onChange={(e) => onWays(withWay(ways, row.way, e.target.checked))}
              label={<span className="text-[14px] font-medium">{row.label}</span>}
              data-testid={`playbook-way-${row.way}-tick`}
            />
            <div className="ml-[28px] mt-0.5 space-y-1 text-[13px] text-text-2">
              <p>{row.hint}</p>
              <p className="text-[12.5px] text-text-3">{row.flow}</p>
              {row.tags.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {row.tags.map((t) => (
                    <Badge key={t}>{t}</Badge>
                  ))}
                </div>
              ) : null}
              {row.missing ? (
                <p
                  className="text-[12.5px] text-warning-text"
                  data-testid={`playbook-way-${row.way}-missing`}
                >
                  {row.missing}
                </p>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      <FieldError>{issue}</FieldError>
      <div className="mt-3 flex items-start justify-between gap-3 rounded-card border border-border bg-card p-3.5">
        <div>
          <div className="text-[14px] font-medium">{WAYS_WORDS.warmUp}</div>
          <div className="text-[13px] text-text-2">{WAYS_WORDS.warmUpHint}</div>
        </div>
        <Switch
          checked={warmUp}
          onChange={onWarmUp}
          label={WAYS_WORDS.warmUp}
          testId="playbook-ways-warm-up"
        />
      </div>
    </div>
  );
}

/**
 * How the networking chat goes (decision 180): the most times they write back before it wraps up, how often it asks and
 * shares your story, and when it offers the demo. Within those, it follows how keen they are.
 */
function ChatChoices({
  chat,
  onChat,
  demo,
}: {
  chat: PlaybookChat;
  onChat: (chat: PlaybookChat) => void;
  /** Whether Offer a demo is on: when to offer it shows only then. */
  demo: boolean;
}) {
  const C = PLAYBOOK_CHAT;
  const wraps = Array.from(
    { length: CHAT_WRAP_AFTER.max - CHAT_WRAP_AFTER.min + 1 },
    (_, i) => CHAT_WRAP_AFTER.min + i,
  );
  const row = (key: string, label: string, hint: string, control: ReactNode) => (
    <div
      key={key}
      className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
    >
      <div className="min-w-0">
        <div className="text-[14px] font-medium">{label}</div>
        <div className="text-[13px] text-text-2">{hint}</div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
  return (
    <div className="mt-5" data-testid="playbook-chat">
      <p className="mb-0.5 text-[13.5px] font-medium">{C.title}</p>
      <p className="mb-2 text-[12.5px] text-text-3">{C.blurb}</p>
      <div className="divide-y divide-border rounded-card border border-border bg-card">
        {row(
          'wrapAfter',
          C.wrapAfter.label,
          C.wrapAfter.hint,
          <Segmented
            ariaLabel={C.wrapAfter.label}
            value={String(chat.wrapAfter)}
            onChange={(v) => onChat({ ...chat, wrapAfter: Number(v) })}
            options={wraps.map((n) => ({
              value: String(n),
              label: C.wrapAfter.option(n),
              testId: `playbook-chat-wrap-${n}`,
            }))}
          />,
        )}
        {row(
          'questions',
          C.questions.label,
          `${C.questions.options[chat.questions].hint}. ${C.questions.hint}`,
          <Segmented
            ariaLabel={C.questions.label}
            value={chat.questions}
            onChange={(questions) => onChat({ ...chat, questions })}
            options={CHAT_QUESTIONS.map((k) => ({
              value: k,
              label: C.questions.options[k].label,
              testId: `playbook-chat-questions-${k}`,
            }))}
          />,
        )}
        {row(
          'story',
          C.story.label,
          `${C.story.options[chat.story].hint}. ${C.story.hint}`,
          <Segmented
            ariaLabel={C.story.label}
            value={chat.story}
            onChange={(story) => onChat({ ...chat, story })}
            options={CHAT_STORY.map((k) => ({
              value: k,
              label: C.story.options[k].label,
              testId: `playbook-chat-story-${k}`,
            }))}
          />,
        )}
        {demo
          ? row(
              'demoWhen',
              C.demoWhen.label,
              `${C.demoWhen.options[chat.demoWhen].hint}. ${C.demoWhen.hint}`,
              <Segmented
                ariaLabel={C.demoWhen.label}
                value={chat.demoWhen}
                onChange={(demoWhen) => onChat({ ...chat, demoWhen })}
                options={CHAT_DEMO.map((k) => ({
                  value: k,
                  label: C.demoWhen.options[k].label,
                  testId: `playbook-chat-demo-${k}`,
                }))}
              />,
            )
          : null}
      </div>
    </div>
  );
}

/**
 * What it says (decision 164): the playbook's own words for every message, by where in a chat each goes. The first
 * message has up to three versions that take turns. A part left as it came follows the starting words for the
 * playbook's goal; one changed says so, with a way back. Under them, what the words in brackets become, and the rules
 * no playbook changes.
 */
function ScriptStep({
  goal,
  script,
  onChange,
  ways,
  onWays,
  has,
  warmUp,
  onWarmUp,
  waysIssue: noWays,
  networking,
  onNetworking,
  chat,
  onChat,
  refer,
  onRefer,
  issueAt,
  firstsHelp,
  onTest,
}: {
  goal: PlaybookGoal;
  script: ScriptDraft;
  onChange: (script: ScriptDraft) => void;
  /** The ways it may start a chat (decision 183). */
  ways: readonly OpenWay[];
  onWays: (ways: OpenWay[]) => void;
  /** What the business has given that some ways need (the owner's 6a). */
  has: WayHas;
  /** The Warm up step (decision 161), shown beside the ways (the owner's 4b). */
  warmUp: boolean;
  onWarmUp: (on: boolean) => void;
  /** None ticked: it won't carry on. */
  waysIssue: string | undefined;
  /** What the networking chat after an introduction may offer (decision 173). */
  networking: PlaybookNetworking;
  onNetworking: (networking: PlaybookNetworking) => void;
  /** How that chat goes (decision 180). */
  chat: PlaybookChat;
  onChat: (chat: PlaybookChat) => void;
  /** Whether its people may be referred on posts (decision 174). */
  refer: boolean;
  onRefer: (refer: boolean) => void;
  /** The problem with a part, by its path in the script: "first.1", "yes". */
  issueAt: (path: string) => string | undefined;
  firstsHelp: ReactNode;
  onTest: () => void;
}) {
  const firsts = typedFirsts(goal, script);
  // Direct pitch isn't ticked: the first message's words are only Reconnect's question.
  const noPitch = !ways.includes('pitch');
  return (
    <div className="space-y-7" data-testid="playbook-script">
      <Callout
        tone="neutral"
        icon={FlaskConical}
        action={
          <Button variant="secondary" size="sm" onClick={onTest} data-testid="playbook-test-open">
            {SW.test}
          </Button>
        }
      >
        See what these words would send someone, and how the chat goes from there.
      </Callout>
      {SCRIPT_GROUPS.filter((g) => g.parts.some((part) => partShown(part, ways))).map((g) => (
        <section key={g.key} className="space-y-4">
          <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-text-3">
            {g.title}
          </h3>
          {g.key === 'networking' ? (
            // What the networking chat may offer, each once, when it fits (decision 173).
            <div data-testid="playbook-networking">
              <p className="mb-0.5 text-[13.5px] font-medium">{SW.networkingTitle}</p>
              <p className="mb-2 text-[12.5px] text-text-3">{SW.networkingBlurb}</p>
              <div className="divide-y divide-border rounded-card border border-border bg-card">
                {NETWORKING_KEYS.map((k) => (
                  <div key={k} className="flex items-start justify-between gap-3 p-3.5">
                    <div>
                      <div className="text-[14px] font-medium">{PLAYBOOK_NETWORKING[k].label}</div>
                      <div className="text-[13px] text-text-2">{PLAYBOOK_NETWORKING[k].hint}</div>
                    </div>
                    <Switch
                      checked={networking[k]}
                      onChange={(v) => onNetworking({ ...networking, [k]: v })}
                      label={PLAYBOOK_NETWORKING[k].label}
                      testId={`playbook-networking-${k}`}
                    />
                  </div>
                ))}
              </div>
              <ChatChoices chat={chat} onChat={onChat} demo={networking.demo} />
            </div>
          ) : null}
          {g.key === 'refer' ? (
            // Refer them on posts asking for a recommendation (decision 174): both wait for an OK on Today.
            <div className="flex items-start justify-between gap-3 rounded-card border border-border bg-card p-3.5">
              <div>
                <div className="text-[14px] font-medium">{PLAYBOOK_REFER.label}</div>
                <div className="text-[13px] text-text-2">{PLAYBOOK_REFER.hint}</div>
              </div>
              <Switch
                checked={refer}
                onChange={onRefer}
                label={PLAYBOOK_REFER.label}
                testId="playbook-refer"
              />
            </div>
          ) : null}
          {g.key === 'start' ? (
            <WaysList
              ways={ways}
              onWays={onWays}
              has={has}
              warmUp={warmUp}
              onWarmUp={onWarmUp}
              issue={noWays}
            />
          ) : null}
          {g.parts.map((part) => {
            // A way's words show only while it's ticked, and the networking chat's only while a way that starts a chat
            // is (decision 183).
            if (!partShown(part, ways)) return null;
            const info = SCRIPT_INFO[part];
            const changed = partChanged(goal, script, part);
            const head = (
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <Label htmlFor={`pb-script-${part}`} className="mb-0">
                  {part === 'first' && noPitch ? SW.pitchInIntro : info.label}
                </Label>
                {changed ? <Badge variant="accent">{SW.changed}</Badge> : null}
                {changed ? (
                  <button
                    type="button"
                    className="ml-auto inline-flex items-center gap-1 text-[12.5px] text-accent-text hover:underline"
                    onClick={() =>
                      onChange(
                        part === 'first' ? withFirsts(script, null) : withPart(script, part, null),
                      )
                    }
                    data-testid={`playbook-script-reset-${part}`}
                  >
                    <RotateCcw className="h-3 w-3" />
                    {SW.starting}
                  </button>
                ) : null}
              </div>
            );
            const when = (
              <p className="mb-2 text-[12.5px] text-text-3">
                <span className="font-medium">{SW.when}:</span>{' '}
                {part === 'first' && noPitch ? SW.pitchInIntroWhen : info.when}{' '}
                {info.says === 'message' ? SW.messageHint : ''}
              </p>
            );
            if (part === 'first')
              return (
                <div key={part} data-testid="playbook-script-first">
                  {head}
                  {when}
                  <div className="space-y-2">
                    {firsts.map((m, i) => (
                      <div key={i}>
                        <div className="flex items-start gap-2">
                          <Textarea
                            id={i === 0 ? 'pb-script-first' : undefined}
                            aria-label={`First message, version ${i + 1}`}
                            rows={3}
                            maxLength={SCRIPT_LIMITS.first.line}
                            value={m}
                            invalid={!!issueAt(`first.${i}`)}
                            onChange={(e) =>
                              onChange(
                                withFirsts(
                                  script,
                                  firsts.map((x, j) => (j === i ? e.target.value : x)),
                                ),
                              )
                            }
                            data-testid={`playbook-script-first-${i}`}
                          />
                          {firsts.length > 1 ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={SW.removeFirst(i + 1)}
                              onClick={() =>
                                onChange(
                                  withFirsts(
                                    script,
                                    firsts.filter((_, j) => j !== i),
                                  ),
                                )
                              }
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                        <FieldError>{issueAt(`first.${i}`)}</FieldError>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {firsts.length < SCRIPT_LIMITS.first.most ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onChange(withFirsts(script, [...firsts, '']))}
                        data-testid="playbook-script-first-add"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {SW.addFirst}
                      </Button>
                    ) : null}
                    <span className="text-[12.5px] text-text-3">
                      {SW.firstHint(SCRIPT_LIMITS.first.most)}
                    </span>
                  </div>
                  <FieldError>{issueAt('first')}</FieldError>
                  {firstsHelp}
                </div>
              );
            const words = typedPart(goal, script, part);
            return (
              <div key={part}>
                {head}
                {when}
                <Textarea
                  id={`pb-script-${part}`}
                  rows={words.length > 260 ? 5 : 3}
                  maxLength={SCRIPT_LIMITS.text}
                  value={words}
                  invalid={!!issueAt(part)}
                  onChange={(e) => onChange(withPart(script, part, e.target.value))}
                  data-testid={`playbook-script-${part}`}
                />
                <FieldError>{issueAt(part)}</FieldError>
              </div>
            );
          })}
        </section>
      ))}
      <section className="rounded-card border border-border bg-card-2 p-4">
        <h3 className="text-[13.5px] font-semibold">{SW.blanksTitle}</h3>
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-[auto_1fr]">
          {SCRIPT_BLANKS.map((b) => (
            <div key={b.blank} className="contents">
              <dt className="font-mono text-[12.5px] text-text">{b.blank}</dt>
              <dd className="text-text-2">{b.fills}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section
        className="rounded-card border border-border bg-card-2 p-4"
        data-testid="playbook-locked-rules"
      >
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          <Lock className="h-3.5 w-3.5 text-text-3" strokeWidth={1.75} />
          {SW.lockedTitle}
        </h3>
        <p className="mt-0.5 text-[12.5px] text-text-3">{SW.lockedBlurb}</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-text-2">
          {LOCKED_RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ---------- the conversation ----------

function Conversation({
  questions,
  tags,
  onChange,
  onAddTags,
  issueAt,
}: {
  questions: PlaybookQuestion[];
  tags: readonly string[];
  onChange: (questions: PlaybookQuestion[]) => void;
  onAddTags: () => void;
  issueAt: (path: string) => string | undefined;
}) {
  const move = (i: number, by: -1 | 1) => {
    const next = [...questions];
    const [q] = next.splice(i, 1);
    next.splice(i + by, 0, q!);
    onChange(next);
  };
  // Answers that led to a question taken out carry on to the next one instead.
  const remove = (i: number) => {
    const gone = questions[i]!.id;
    onChange(
      questions
        .filter((_, j) => j !== i)
        .map((q) => ({
          ...q,
          answers: q.answers.map((a) => (a.next === gone ? { ...a, next: 'continue' } : a)),
        })),
    );
  };
  return (
    <div className="space-y-4">
      {tags.length === 0 ? (
        <Callout
          tone="info"
          action={
            <Button variant="secondary" size="sm" onClick={onAddTags}>
              Add tags
            </Button>
          }
        >
          There are no tags yet, so answers can’t tag anyone.
        </Callout>
      ) : null}
      {questions.length === 0 ? (
        <Callout tone="neutral" icon={MessageCircleQuestion}>
          No questions yet. Add the first thing you’d ask, like “Do you use a CRM?”.
        </Callout>
      ) : null}
      {questions.map((q, i) => (
        <QuestionCard
          key={q.id}
          question={q}
          at={i}
          questions={questions}
          tags={tags}
          onChange={(changed) => onChange(questions.map((x, j) => (j === i ? changed : x)))}
          onMove={(by) => move(i, by)}
          onRemove={() => remove(i)}
          issueAt={issueAt}
        />
      ))}
      {questions.length < PLAYBOOK_LIMITS.questions.most ? (
        <Button
          variant="secondary"
          onClick={() =>
            onChange([...questions, { id: nextQuestionId(questions), text: '', answers: [] }])
          }
          data-testid="question-add"
        >
          <Plus className="h-4 w-4" />
          {W.addQuestion}
        </Button>
      ) : (
        <p className="text-[13px] text-text-3">
          That’s {PLAYBOOK_LIMITS.questions.most} questions, the most a playbook takes.
        </p>
      )}
    </div>
  );
}

function QuestionCard({
  question: q,
  at,
  questions,
  tags,
  onChange,
  onMove,
  onRemove,
  issueAt,
}: {
  question: PlaybookQuestion;
  at: number;
  questions: readonly PlaybookQuestion[];
  tags: readonly string[];
  onChange: (q: PlaybookQuestion) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  issueAt: (path: string) => string | undefined;
}) {
  const p = `questions.${at}`;
  const n = at + 1;
  const setAnswer = (j: number, a: PlaybookAnswer) =>
    onChange({ ...q, answers: q.answers.map((x, k) => (k === j ? a : x)) });
  const addAnswer = (label: string) =>
    onChange({ ...q, answers: [...q.answers, { label, tag: null, next: 'continue' }] });
  const used = new Set(q.answers.map((a) => a.label.trim().toLowerCase()));
  /** Where an answer can lead: the next question, one further down, the offer, later, or nowhere. */
  const nexts = (current: string): [string, string][] => {
    const list: [string, string][] = [['continue', leadsTo('continue', at, questions)]];
    // The very next question is "Ask the next question" already.
    questions.forEach((x, j) => {
      if (j > at + 1 || (x.id === current && j === at + 1))
        list.push([x.id, leadsTo(x.id, at, questions)]);
    });
    list.push(
      ['offer', ANSWER_NEXTS.offer],
      ['later', ANSWER_NEXTS.later],
      ['stop', ANSWER_NEXTS.stop],
    );
    // One that can't stay (a question above, or gone) still shows, with its problem under it.
    if (!list.some(([v]) => v === current)) list.push([current, leadsTo(current, at, questions)]);
    return list;
  };
  /** The playbook's own spelling of an answer's tag, which is matched whatever its capitals. */
  const tagValue = (tag: string | null) =>
    tag === null ? '' : (tags.find((t) => t.toLowerCase() === tag.toLowerCase()) ?? tag);

  return (
    <div className="rounded-card border border-border bg-card p-4" data-testid={`question-${n}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <Label htmlFor={`pb-q${n}`} className="mb-0">
          Question {n}
        </Label>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Move question ${n} up`}
            disabled={at === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Move question ${n} down`}
            disabled={at === questions.length - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Take out question ${n}`}
            onClick={onRemove}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <Input
        id={`pb-q${n}`}
        value={q.text}
        maxLength={PLAYBOOK_LIMITS.questions.line}
        placeholder="Like “Do you use a CRM?”"
        invalid={!!issueAt(`${p}.text`)}
        onChange={(e) => onChange({ ...q, text: e.target.value })}
        data-testid={`question-${n}-text`}
      />
      <FieldError>{issueAt(`${p}.text`) ?? issueAt(`${p}.id`)}</FieldError>

      <div className="mt-4 text-[13px] font-medium">Answers people give</div>
      {q.answers.length === 0 ? (
        <Hint className="mt-1">
          None: they answer in their own words, and the chat carries on to the next question.
        </Hint>
      ) : (
        <div className="mt-2 space-y-4 sm:space-y-2">
          <div className={cn(ANSWER_ROW, 'hidden text-[12px] text-text-3 sm:grid')} aria-hidden>
            <span>{W.theySay}</span>
            <span>{W.addsTag}</span>
            <span>{W.leadsTo}</span>
          </div>
          {q.answers.map((a, j) => {
            const wrong =
              issueAt(`${p}.answers.${j}.label`) ??
              issueAt(`${p}.answers.${j}.tag`) ??
              issueAt(`${p}.answers.${j}.next`);
            const tag = tagValue(a.tag);
            return (
              <div key={j} data-testid={`question-${n}-answer-${j + 1}`}>
                <div className={ANSWER_ROW}>
                  <Input
                    aria-label={`Answer ${j + 1} to question ${n}`}
                    value={a.label}
                    maxLength={PLAYBOOK_LIMITS.answers.line}
                    placeholder="What they might say"
                    invalid={!!issueAt(`${p}.answers.${j}.label`)}
                    onChange={(e) => setAnswer(j, { ...a, label: e.target.value })}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="justify-self-end sm:order-last"
                    aria-label={`Take out answer ${j + 1} to question ${n}`}
                    onClick={() => onChange({ ...q, answers: q.answers.filter((_, k) => k !== j) })}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                  <Select
                    aria-label={`Tag for answer ${j + 1} to question ${n}`}
                    className="col-span-2 sm:col-span-1"
                    value={tag}
                    onChange={(e) => setAnswer(j, { ...a, tag: e.target.value || null })}
                  >
                    <option value="">{W.noTag}</option>
                    {tags.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    {tag && !tags.includes(tag) ? <option value={tag}>{tag}</option> : null}
                  </Select>
                  <Select
                    aria-label={`After answer ${j + 1} to question ${n}`}
                    className="col-span-2 sm:col-span-1"
                    value={a.next}
                    onChange={(e) => setAnswer(j, { ...a, next: e.target.value })}
                  >
                    {nexts(a.next).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>
                <FieldError>{wrong}</FieldError>
              </div>
            );
          })}
        </div>
      )}
      <FieldError>{issueAt(`${p}.answers`)}</FieldError>
      {q.answers.length < PLAYBOOK_LIMITS.answers.most ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => addAnswer('')}
            data-testid={`question-${n}-add-answer`}
          >
            <Plus className="h-3.5 w-3.5" />
            {W.addAnswer}
          </Button>
          <Picks
            className="mt-0"
            options={PLAYBOOK_SUGGESTIONS.answers.filter((s) => !used.has(s.toLowerCase()))}
            onPick={addAnswer}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The conversation as it reads: each question, and where each answer leads. */
function Script({ questions }: { questions: readonly PlaybookQuestion[] }) {
  if (!questions.length) return <span className="text-text-3">No questions yet.</span>;
  return (
    <ol className="space-y-2.5">
      {questions.map((q, i) => (
        <li key={q.id}>
          <div className="font-medium">
            {i + 1}. {q.text.trim() || 'A question with no words yet'}
          </div>
          {q.answers.length ? (
            <ul className="mt-1 space-y-1 pl-4 text-[13px] text-text-2">
              {q.answers.map((a, j) => (
                <li key={j}>
                  “{a.label.trim() || '…'}”
                  {a.tag ? (
                    <>
                      {' '}
                      adds <Badge variant="accent">{a.tag}</Badge>
                    </>
                  ) : null}
                  , then {lower(leadsTo(a.next, i, questions, true))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5 pl-4 text-[13px] text-text-3">They answer in their own words.</p>
          )}
        </li>
      ))}
    </ol>
  );
}

// ---------- the summary ----------

const Missing = ({ children }: { children: ReactNode }) => (
  <span className="text-text-3">{children}</span>
);

function Summary({
  part,
  draft: d,
  written,
  keywordsWritten,
}: {
  part: StepKey;
  draft: Draft;
  /** The networks whose words the AI has written: an empty list of theirs looks at nothing. */
  written: readonly WordsPlatform[];
  /** Whether the AI wrote the keywords (decision 198): an empty list then searches none. */
  keywordsWritten: boolean;
}): ReactNode {
  const listed = (items: readonly string[], none: string) =>
    items.length ? items.join(' · ') : <Missing>{none}</Missing>;
  switch (part) {
    case 'goal':
      return PLAYBOOK_GOALS[d.goal];
    case 'niche':
      return (
        <>
          {d.niche.trim() || <Missing>No niche yet</Missing>}
          {d.problem.trim() ? (
            <div className="text-[13px] text-text-2">Their problem: {d.problem.trim()}</div>
          ) : null}
          {d.proof.length ? (
            <div className="text-[13px] text-text-2">
              {plural(d.proof.length, 'result')} as proof
            </div>
          ) : null}
        </>
      );
    case 'offer':
      return (
        <>
          {d.offer.trim() || <Missing>No offer written yet</Missing>}
          {d.link.trim() ? (
            <div className="truncate text-[13px] text-text-2">{d.link.trim()}</div>
          ) : null}
          {d.usefulWhat.trim() ? (
            <div className="text-[13px] text-text-2">Useful to send: {d.usefulWhat.trim()}</div>
          ) : null}
        </>
      );
    case 'who':
      return (
        <>
          {d.audience.trim() || <Missing>Nobody described yet</Missing>}
          {d.signs.length ? (
            <div className="text-[13px] text-text-2">Signs: {d.signs.join(' · ')}</div>
          ) : null}
          {d.area.trim() ? <div className="text-[13px] text-text-2">In {d.area.trim()}</div> : null}
        </>
      );
    case 'skip':
      return listed(d.skip, 'Nobody yet');
    case 'where':
      return (
        <>
          {d.platforms.length ? (
            d.platforms.map((p) => PLATFORMS[p]).join(', ')
          ) : (
            <Missing>{NW.playbookAtLeastOne}</Missing>
          )}
          {d.groupWords.length ? (
            <div className="text-[13px] text-text-2">Groups about {d.groupWords.join(' · ')}</div>
          ) : null}
          {hasKeywordsOn(d) && (d.keywords.length || keywordsWritten) ? (
            <div className="text-[13px] text-text-2" data-testid="review-words-keywords">
              {d.keywords.length
                ? `${playbookSectionTitle('keywords', d)}: ${d.keywords.join(' · ')}`
                : W.keywords.none}
            </div>
          ) : null}
          {WORDS_PLATFORM_KEYS.filter((p) => hasWordsOn(d, p)).map((p) => {
            const part = FIND_WORDS_PARTS[p];
            const lines = part === 'hashtags' ? d[part].map((t) => `#${t}`) : d[part];
            // An empty list the AI hasn't written yet says nothing: its words are on their way.
            if (!lines.length && !written.includes(p)) return null;
            return (
              <div key={p} className="text-[13px] text-text-2" data-testid={`review-words-${p}`}>
                {lines.length
                  ? `${playbookSectionTitle(part, d)}: ${lines.join(' · ')}`
                  : W.findWords.none[p]}
              </div>
            );
          })}
          {hasWordsOn(d, 'alignable') && d.worksOnline !== null ? (
            <div className="text-[13px] text-text-2">
              {d.worksOnline ? W.worksOnline.yes : W.worksOnline.no}
            </div>
          ) : null}
        </>
      );
    case 'steps': {
      const steps = PLAYBOOK_STEP_KEYS.filter((s) => d.steps.includes(s));
      if (!steps.length) return <Missing>No steps picked</Missing>;
      const pace = W.pace(
        steps.includes('message') ? d.pace.messageAfterDays : null,
        steps.includes('follow_up') ? paceOf(d.pace).followUps : null,
      );
      return (
        <>
          {steps.map((s) => PLAYBOOK_STEPS[s].label).join(' → ')}
          {pace ? <div className="text-[13px] text-text-2">{pace}</div> : null}
        </>
      );
    }
    case 'video':
      return (
        <>
          {d.videoScript ? V.summary(true) : <Missing>{V.summary(false)}</Missing>}
          {d.videoScript ? (
            <div className="text-[13px] text-text-2">{V.runs(scriptMinutes(d.videoScript))}</div>
          ) : null}
        </>
      );
    case 'tags':
      return d.tags.length ? (
        <div className="flex flex-wrap gap-1.5">
          {d.tags.map((t) => (
            <Badge key={t}>{t}</Badge>
          ))}
        </div>
      ) : (
        <Missing>No tags, so nobody gets tagged</Missing>
      );
    case 'conversation':
      return <Script questions={d.questions} />;
    case 'voice': {
      const samples = d.samples.filter((s) => s.trim()).length;
      return (
        <>
          {d.tone.trim() || <Missing>No tone written yet</Missing>}
          <div className="text-[13px] text-text-2">
            {samples
              ? `${plural(samples, 'message')} of yours to sound like`
              : 'None of your messages yet'}
            {d.avoid.length ? `. Never says ${d.avoid.join(', ')}` : ''}
            {d.disclaimer.trim() ? `. Always says “${short(d.disclaimer.trim(), 80)}”` : ''}
          </div>
        </>
      );
    }
    case 'script': {
      // The ways it may start a chat (decision 183), and the pitch's first messages while it's one of them.
      const firsts = d.ways.includes('pitch')
        ? typedFirsts(d.goal, d.script).filter((m) => m.trim())
        : [];
      const changed = partsChanged(d.goal, d.script);
      return (
        <>
          <div data-testid="playbook-summary-ways">
            {d.ways.length ? (
              `${WAYS_WORDS.title}: ${d.ways.map((w) => OPEN_WAYS[w].label).join(', ')}`
            ) : (
              <Missing>{WAYS_WORDS.none}</Missing>
            )}
          </div>
          <ul className="space-y-0.5">
            {firsts.map((m, i) => (
              <li key={i}>“{short(m.trim(), 110)}”</li>
            ))}
          </ul>
          <div className="text-[13px] text-text-2">
            {firsts.length > 1 ? `${plural(firsts.length, 'first message')} taking turns. ` : ''}
            {changed
              ? `${plural(changed, 'part')} in your own words, the rest in the starting words.`
              : 'Every part is in the starting words.'}
          </div>
        </>
      );
    }
    case 'review':
      return null;
  }
}

// ---------- small pieces ----------

/**
 * How a saved playbook's saving stands (the owner, 20 Nov 2026: it saves as changes are made): Saving…, Saved, what's
 * marked to fix first, or the server's words when one was refused.
 */
function SaveLine({
  state,
  unsaved,
  ready,
}: {
  state:
    | { readonly state: 'idle' | 'saving' | 'saved' }
    | { readonly state: 'failed'; readonly words: string };
  unsaved: boolean;
  ready: boolean;
}) {
  if (state.state === 'failed' && unsaved)
    return (
      <p
        role="alert"
        className="flex items-start gap-2 rounded-menu bg-danger-soft px-3 py-2 text-[13px] text-danger-text"
        data-testid="playbook-save-status"
        data-state="failed"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 flex-none" strokeWidth={1.75} aria-hidden />
        {state.words}
      </p>
    );
  const shown =
    state.state === 'saving'
      ? 'saving'
      : unsaved && !ready
        ? 'fix'
        : state.state === 'saved' && !unsaved
          ? 'saved'
          : 'idle';
  return (
    <p
      role="status"
      className={cn(
        'inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-medium',
        shown === 'saved'
          ? 'bg-success-soft text-success-text'
          : shown === 'fix'
            ? 'bg-warning-soft text-warning-text'
            : 'bg-card-2 text-text-2',
      )}
      data-testid="playbook-save-status"
      data-state={shown}
    >
      {shown === 'saving' ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} aria-hidden />
      ) : shown === 'saved' ? (
        <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
      ) : null}
      {shown === 'saving'
        ? SAVE.saving
        : shown === 'fix'
          ? SAVE.fix
          : shown === 'saved'
            ? SAVE.saved
            : SAVE.autosaves}
    </p>
  );
}

function Progress({ current, total }: { current: number; total: number }) {
  const done = ((current + 1) / total) * 100;
  return (
    <div className="mb-5">
      <div className="mb-2 flex items-center justify-between text-[13px] text-text-2">
        <span>
          Step {current + 1} of {total}
        </span>
        <span>{Math.round(done)}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-card-2">
        <div
          className="h-full rounded-full bg-accent transition-all"
          style={{ width: `${done}%` }}
        />
      </div>
    </div>
  );
}

/** A number of days, with what it means beside it. */
function Pace({
  before,
  after,
  value,
  limits,
  onChange,
  testId,
}: {
  before: string;
  after: (n: number) => string;
  value: number;
  limits: { readonly min: number; readonly max: number };
  onChange: (n: number) => void;
  testId: string;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[13.5px] text-text-2">
      <span>{before}</span>
      <Stepper
        value={value}
        onChange={onChange}
        min={limits.min}
        max={limits.max}
        label={`${before}, in days`}
        testId={testId}
      />
      <span>{after(value)}</span>
    </div>
  );
}

/**
 * How many follow-ups whoever goes quiet gets, and the quiet days before each (decision 67), then the check-in each
 * month with the playbook's something useful to send.
 */
function FollowUpPace({
  pace,
  onChange,
  usefulWhat,
  usefulLink,
  onChangeUseful,
}: {
  pace: PlaybookDetails['pace'];
  onChange: (pace: PlaybookDetails['pace']) => void;
  usefulWhat: string;
  usefulLink: string;
  onChangeUseful: () => void;
}) {
  const p = paceOf(pace);
  // A new count keeps the gaps already set, and starts any new ones where they'd start.
  const count = (n: number) => {
    const start = followUpGapsFor(n);
    onChange({
      ...pace,
      followUps: n,
      followUpGaps: start.map((g, i) => p.followUpGaps[i] ?? g),
    });
  };
  const gap = (i: number, days: number) =>
    onChange({
      ...pace,
      followUps: p.followUps,
      followUpGaps: p.followUpGaps.map((g, j) => (j === i ? days : g)),
    });
  return (
    <div className="mt-3 space-y-3" data-testid="pace-follow-ups">
      <Pace
        before="Send"
        value={p.followUps}
        limits={PACE_LIMITS.followUps}
        after={() =>
          `follow-ups until they answer (${PACE_LIMITS.followUps.min} to ${PACE_LIMITS.followUps.max})`
        }
        onChange={count}
        testId="pace-follow-up"
      />
      <ol className="divide-y divide-border pl-1">
        {p.followUpGaps.map((g, i) => (
          <li
            key={i}
            className="grid grid-cols-[100px_auto_minmax(0,1fr)] items-center gap-3 py-2 text-[13px]"
          >
            <span className="font-medium">Follow-up {i + 1}</span>
            <Stepper
              value={g}
              onChange={(n) => gap(i, n)}
              min={PACE_LIMITS.followUpGap.min}
              max={PACE_LIMITS.followUpGap.max}
              label={`Follow-up ${i + 1}, quiet days before it`}
              testId={`pace-gap-${i + 1}`}
            />
            <span className="text-text-2">
              {g === 1 ? 'quiet day' : 'quiet days'} after the last message
            </span>
          </li>
        ))}
      </ol>
      <div className="space-y-2">
        <p className="text-[13.5px] font-medium">Then a check-in each month</p>
        <div className="flex items-center gap-2.5 rounded-menu bg-card-2 px-3.5 py-3">
          <ExternalLink className="h-4 w-4 flex-none text-text-2" strokeWidth={1.5} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">
              {usefulWhat || 'Nothing useful to send yet'}
            </p>
            <p className="truncate text-[12px] text-text-3">
              {usefulWhat
                ? `${usefulLink ? `${usefulLink} · ` : ''}your something useful to send`
                : 'Without one, a check-in is a warm hello with no ask.'}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onChangeUseful} data-testid="pace-useful">
            {usefulWhat ? 'Change' : 'Add one'}
          </Button>
        </div>
        <p className="text-[12px] text-text-3">
          Until they answer, say no, or you stop it. Nobody gets the same message twice.
        </p>
      </div>
    </div>
  );
}

/**
 * The playbook's short video (decision 69): the AI writes its script from the main offer and the niche, part by part,
 * each with what to say and what to show, and writes one part again on Improve; the business changes the words as it
 * likes, and records it. The script is saved with the playbook; the video goes in the business's video library
 * (decision 154, Settings → Videos), where its link was.
 */
function VideoStep({
  workspaceId,
  draft,
  liveVersion,
  onScript,
  scriptIssue,
}: {
  workspaceId: string;
  draft: Draft;
  liveVersion: number | null;
  onScript: (script: VideoScript) => void;
  scriptIssue: string | undefined;
}) {
  const [busy, setBusy] = useState<'write' | VideoPart | null>(null);
  const script = draft.videoScript;
  const older =
    script !== null &&
    script.version !== null &&
    liveVersion !== null &&
    script.version !== liveVersion;
  const videoDraft: VideoDraft = {
    name: draft.name,
    niche: draft.niche,
    problem: draft.problem,
    proof: draft.proof,
    offer: draft.offer,
    tone: draft.tone,
    avoid: draft.avoid,
    disclaimer: draft.disclaimer,
  };
  const ask = async (part: VideoPart | null) => {
    setBusy(part ?? 'write');
    try {
      onScript(
        await workerPost<VideoScript>('/v1/addons/outreach/actions/outreach.video.script', {
          workspaceId,
          input: part
            ? { draft: videoDraft, mode: 'improve', part, script }
            : { draft: videoDraft, mode: 'write' },
        }),
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const change = (part: VideoPart, key: 'say' | 'show', value: string) => {
    if (!script) return;
    onScript({
      ...script,
      parts: script.parts.map((p) => (p.part === part ? { ...p, [key]: value } : p)),
    });
  };
  return (
    <div className="space-y-5" data-testid="playbook-video">
      <section className="rounded-card border border-border bg-card p-5">
        {script ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-text-2" data-testid="playbook-video-runs">
                {V.runs(scriptMinutes(script))}
                {script.version ? ` · written for your main offer, version ${script.version}` : ''}
              </p>
              <Button
                variant="secondary"
                size="sm"
                loading={busy === 'write'}
                disabled={busy !== null}
                onClick={() => void ask(null)}
                data-testid="playbook-video-again"
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                {V.again}
              </Button>
            </div>
            {older ? (
              <p
                role="status"
                className="mt-3 rounded-menu bg-warning-soft p-3 text-[13px] text-warning-text"
              >
                {V.older(script.version!)}
              </p>
            ) : null}
            {scriptIssue ? (
              <p className="mt-3 text-[13px] text-danger-text" role="alert">
                {scriptIssue}
              </p>
            ) : null}
            <ol className="mt-2 divide-y divide-border" data-testid="playbook-video-parts">
              {script.parts.map((p, i) => (
                <li key={p.part} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3 py-4">
                  <span
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-card-2 text-[12.5px] font-semibold text-text-2"
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-semibold">{VIDEO_PARTS[p.part].title}</span>
                        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-card-2 px-2.5 text-[12px] font-medium text-text-2">
                          <Video className="h-3.5 w-3.5" strokeWidth={1.5} />
                          {VIDEO_SHOWS[VIDEO_PARTS[p.part].shows]}
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busy === p.part}
                        disabled={busy !== null}
                        onClick={() => void ask(p.part)}
                        data-testid={`playbook-video-improve-${p.part}`}
                      >
                        {V.improve}
                      </Button>
                    </div>
                    <Field label={V.say} htmlFor={`pb-video-say-${p.part}`}>
                      <Textarea
                        id={`pb-video-say-${p.part}`}
                        value={p.say}
                        rows={3}
                        maxLength={VIDEO_LIMITS.say}
                        onChange={(e) => change(p.part, 'say', e.target.value)}
                        data-testid={`playbook-video-say-${p.part}`}
                      />
                    </Field>
                    <Field label={V.show} htmlFor={`pb-video-show-${p.part}`}>
                      <Input
                        id={`pb-video-show-${p.part}`}
                        value={p.show}
                        maxLength={VIDEO_LIMITS.show}
                        onChange={(e) => change(p.part, 'show', e.target.value)}
                      />
                    </Field>
                  </div>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-border-strong bg-card-2 p-5">
            <p className="text-[13.5px] text-text-2">{V.none}</p>
            <Button
              loading={busy === 'write'}
              onClick={() => void ask(null)}
              data-testid="playbook-video-write"
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.5} />
              {V.write}
            </Button>
          </div>
        )}
      </section>
      <div className="grid gap-5 md:grid-cols-2">
        <section
          className="space-y-3 rounded-card border border-border bg-card p-5"
          data-testid="playbook-video-library"
        >
          <p className="text-[13.5px] text-text-2">{VL.onPlaybook}</p>
          <ButtonLink
            size="sm"
            variant="secondary"
            href={outreachHref(workspaceId, { view: 'settings', part: 'videos' })}
            data-testid="playbook-video-library-open"
          >
            {VL.open}
          </ButtonLink>
        </section>
        <section className="rounded-card border border-border bg-card p-5">
          <h3 className="text-[15px] font-semibold">{V.tips}</h3>
          <ul className="mt-2.5 space-y-2">
            {VIDEO_TIPS.map((tip) => (
              <li key={tip} className="flex gap-2 text-[13px] text-text-2">
                <Check className="mt-0.5 h-4 w-4 flex-none text-accent-text" strokeWidth={1.75} />
                {tip}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** Words to tap instead of type. */
function Picks({
  label,
  options,
  on,
  onPick,
  className,
}: {
  label?: string;
  options: readonly string[];
  /** Which one is in use, for choices that replace what's there. */
  on?: (option: string) => boolean;
  onPick: (option: string) => void;
  className?: string;
}) {
  if (!options.length) return null;
  return (
    <div className={cn('mt-2 flex flex-wrap items-center gap-1.5', className)}>
      {label ? <span className="mr-0.5 text-[12.5px] text-text-3">{label}</span> : null}
      {options.map((o) => {
        const pressed = on?.(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on ? pressed : undefined}
            onClick={() => onPick(o)}
            className={cn(
              'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12.5px]',
              pressed
                ? 'border-accent-soft bg-accent-soft text-accent-text'
                : 'border-dashed border-border-strong text-text-2 hover:bg-card-2 hover:text-text',
            )}
          >
            {on ? null : <Plus className="h-3 w-3" aria-hidden />}
            {o}
          </button>
        );
      })}
    </div>
  );
}

/** Whole messages, each in its own box, with Add. */
function MessageList({
  label,
  hint,
  name,
  items,
  most,
  maxLength,
  onChange,
  error,
  placeholder,
  testId,
}: {
  label: string;
  hint: string;
  /** What one is called: "message", "opener". */
  name: string;
  items: string[];
  most: number;
  maxLength: number;
  onChange: (items: string[]) => void;
  error?: string;
  placeholder?: string;
  testId?: string;
}) {
  return (
    <div data-testid={testId}>
      <Label>{label}</Label>
      <p className="-mt-0.5 mb-2 text-[12.5px] text-text-3">{hint}</p>
      <div className="space-y-2">
        {items.map((s, i) => (
          <div key={i} className="flex items-start gap-2">
            <Textarea
              aria-label={`Your ${name} ${i + 1}`}
              rows={3}
              maxLength={maxLength}
              value={s}
              placeholder={placeholder}
              onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Take out ${name} ${i + 1}`}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
      {items.length < most ? (
        <Button
          variant="secondary"
          size="sm"
          className="mt-2"
          onClick={() => onChange([...items, ''])}
        >
          <Plus className="h-3.5 w-3.5" />
          Add {name === 'opener' ? 'an opener' : `a ${name}`}
        </Button>
      ) : null}
      <FieldError>{error}</FieldError>
    </div>
  );
}

/** How a list's lines are typed and shown, where they're more than words: a hashtag's. */
interface LineRules {
  /** What's typed, as the line it makes, as it's typed. */
  clean?: (text: string) => string;
  /** Why a line typed can't be added, or null when it can. */
  refuse?: (text: string) => string | null;
  /** A line as it shows. */
  shown?: (item: string) => string;
}

/**
 * A hashtag's lines (decision 92): cleaned as typed ("#Austin Plumbing!" is austinplumbing), refused when that makes no
 * hashtag anyone tags, and shown with their #.
 */
const HASHTAG_LINES: LineRules = {
  clean: (text) => hashtagLetters(text),
  refuse: (text) => (hashtagOf(text) ? null : W.findWords.hashtagBad(text)),
  shown: (item) => `#${item}`,
};

/** A list of short lines: each a chip to take out, a box to add one, and ideas to tap. */
function ListField({
  id,
  label,
  hint,
  placeholder,
  items,
  onChange,
  suggestions = [],
  limits: { line: maxLength, most: max },
  text,
  onText,
  error,
  clean,
  refuse,
  shown = (item) => item,
  testId,
}: {
  id: string;
  label: string;
  hint?: string;
  placeholder?: string;
  items: string[];
  onChange: (items: string[]) => void;
  suggestions?: readonly { readonly label: string; readonly options: readonly string[] }[];
  /** The most characters a line takes, and how many lines. */
  limits: { readonly line: number; readonly most: number };
  /** What's typed in its box and not added yet, which the builder keeps: it counts as added. */
  text: string;
  onText: (text: string) => void;
  error?: string;
  testId?: string;
} & LineRules) {
  const [said, setSaid] = useState<string | null>(null);
  const has = (v: string) => items.some((x) => x.toLowerCase() === v.toLowerCase());
  const full = items.length >= max;
  const add = (v: string) => {
    // An idea tapped is cleaned as one typed is.
    const t = (clean ? clean(v) : v).trim();
    if (!t) return;
    if (has(t)) return setSaid(`“${shown(t)}” is there already.`);
    if (full) return setSaid(`That’s ${max}, the most it takes.`);
    const no = refuse?.(t);
    if (no) return setSaid(no);
    onChange([...items, t]);
    onText('');
    setSaid(null);
  };
  return (
    <div data-testid={testId}>
      <Label htmlFor={id}>{label}</Label>
      {items.length ? (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {items.map((item, i) => (
            <li
              key={`${i}-${item}`}
              className="inline-flex min-h-7 items-center gap-1 rounded-full bg-accent-soft py-0.5 pl-2.5 pr-1 text-[13px] text-accent-text"
            >
              {shown(item)}
              <button
                type="button"
                aria-label={`Take out “${shown(item)}”`}
                onClick={() => onChange(items.filter((_, j) => j !== i))}
                className="inline-flex h-5 w-5 flex-none items-center justify-center rounded-full hover:bg-card"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Input
          id={id}
          value={full ? '' : text}
          maxLength={maxLength}
          disabled={full}
          placeholder={full ? `That’s ${max}, the most it takes.` : placeholder}
          onChange={(e) => {
            onText(clean ? clean(e.target.value) : e.target.value);
            setSaid(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(text);
            }
          }}
        />
        <Button variant="secondary" onClick={() => add(text)} disabled={full || !text.trim()}>
          Add
        </Button>
      </div>
      {said || error ? <FieldError>{said ?? error}</FieldError> : hint ? <Hint>{hint}</Hint> : null}
      {full
        ? null
        : suggestions.map((g) => (
            <Picks
              key={g.label}
              label={g.label}
              options={g.options.filter((o) => !has(o))}
              onPick={add}
            />
          ))}
    </div>
  );
}
