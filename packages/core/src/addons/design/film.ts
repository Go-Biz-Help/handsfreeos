/**
 * A design as it plays (docs/designstudio.md, "Motion"): its pages one after another, each for as long as it shows,
 * one giving way to the next. What's showing at a moment is worked out here (`filmAt`), and so is every change a
 * person or the Assistant makes to how a design moves, so the editor and a step make the same one.
 *
 * How one thing moves is in ./motion.ts, which knows nothing of a drawing; this file reads both. Browser-safe and
 * pure.
 */
import { hasClip, type DesignDoc, type DesignLayer, type DesignPage } from './doc';
import { turnedBox, type PageSize } from './layout';
import {
  PAGE_SECONDS,
  PAGE_SECONDS_LEAST,
  PAGE_SECONDS_MOST,
  TURN_SECONDS,
  inSeconds,
  loopSeconds,
  motionSpan,
  tidyMotion,
  unitsOf,
  type Motion,
  type MotionIn,
  type MotionLoop,
  type MotionPace,
  type MotionRamp,
  type PageTurn,
} from './motion';
import { pageSizeOn } from './sizes';
import { soundChanged, tidySound, type DesignSound, type SoundChange } from './sound';
import { pageAt, withLayerChanged } from './things';

/** How long a page shows when its design plays, in seconds. */
export const pageSeconds = (page: { readonly seconds?: number | undefined }): number =>
  page.seconds ?? PAGE_SECONDS;

/** How long a turn takes on the page it brings, which shows for `seconds`: never more than half of them. */
const leadOf = (seconds: number): number => Math.min(TURN_SECONDS, seconds / 2);

/** One page of a film: which of the design's, when it starts, and how the page before gives way to it. */
export interface FilmPage {
  /** Which of the design's pages, counted from 0. */
  readonly index: number;
  /** When it starts, in seconds from the film's start. */
  readonly from: number;
  /** How long it shows, the page before giving way to it included. */
  readonly seconds: number;
  /** How long the page before takes to give way to it: 0 for the first page, and where that page says no way. */
  readonly lead: number;
  /** How the page before gives way to it. */
  readonly turn?: PageTurn;
  /** Its size, in its own units. */
  readonly size: PageSize;
}

/** A design as it plays: its pages in order, how long the whole takes, and the frame every page is shown in. */
export interface Film {
  readonly pages: readonly FilmPage[];
  readonly seconds: number;
  /** The first page's size. A page of another size is put whole in the middle of it (`fitIn`). */
  readonly frame: PageSize;
}

/**
 * The film of a design: from the page named to its last, or that page alone (`only`). `design` is the design's own
 * page size, for every page that says none.
 *
 * A page that's given way to starts moving once it has arrived: its things come in after the turn, never under it.
 * So a page's own time (what `poseAt` counts in) is what's left of its seconds after the turn.
 */
export function filmOf(
  doc: DesignDoc,
  design: PageSize,
  opts: { readonly from?: number; readonly only?: boolean } = {},
): Film {
  const first = Math.min(doc.pages.length - 1, Math.max(0, opts.from ?? 0));
  const last = opts.only ? first : doc.pages.length - 1;
  const pages: FilmPage[] = [];
  let from = 0;
  for (let index = first; index <= last; index++) {
    const page = doc.pages[index]!;
    const seconds = pageSeconds(page);
    const turn = index > first ? doc.pages[index - 1]!.turn : undefined;
    pages.push({
      index,
      from,
      seconds,
      lead: turn ? leadOf(seconds) : 0,
      ...(turn ? { turn } : {}),
      size: pageSizeOn(page, design),
    });
    from += seconds;
  }
  return { pages, seconds: from, frame: pages[0]!.size };
}

/** How long a film's page has to itself: its seconds, less the turn that brings it. What its things are timed in. */
export const playSeconds = (page: FilmPage): number => page.seconds - page.lead;

/**
 * How long a page has to itself when the whole design plays, and how long the turn that brings it takes (0 for the
 * first page, and where the page before says no way): what its things are timed in, and from when.
 */
export function pagePlays(
  doc: DesignDoc,
  index: number,
): { readonly lead: number; readonly seconds: number } {
  const page = doc.pages[index];
  if (!page) return { lead: 0, seconds: 0 };
  const seconds = pageSeconds(page);
  const lead = index > 0 && doc.pages[index - 1]!.turn ? leadOf(seconds) : 0;
  return { lead, seconds: seconds - lead };
}

/** What a film shows at a moment. */
export interface FilmMoment {
  /** The page showing, and how far into its own time it is. */
  readonly page: FilmPage;
  readonly t: number;
  /** While the page before is still giving way to it: that page, held at its last moment, and how far the turn has got. */
  readonly turning?: {
    readonly from: FilmPage;
    readonly fromT: number;
    readonly turn: PageTurn;
    readonly p: number;
  };
}

/** What's showing `t` seconds into a film. Before its start it's the first moment; past its end, the last. */
export function filmAt(film: Film, t: number): FilmMoment {
  const at = Math.min(film.seconds, Math.max(0, t));
  let n = film.pages.findIndex((p) => at < p.from + p.seconds);
  if (n < 0) n = film.pages.length - 1;
  const page = film.pages[n]!;
  const into = at - page.from;
  if (page.turn && n > 0 && into < page.lead) {
    const before = film.pages[n - 1]!;
    return {
      page,
      t: 0,
      turning: { from: before, fromT: playSeconds(before), turn: page.turn, p: into / page.lead },
    };
  }
  return { page, t: Math.min(playSeconds(page), into - page.lead) };
}

/** Whether anything about a design moves when it plays: a thing, or one page giving way to the next. */
export const hasMotion = (doc: DesignDoc): boolean =>
  doc.pages.some((p) => !!p.turn || p.layers.some((l) => !!l.motion));

/**
 * Whether there's anything to play: something moves, there's more than one page to go through, there's a sound, or
 * a page holds a video clip.
 */
export const canPlay = (doc: DesignDoc): boolean =>
  doc.pages.length > 1 || hasMotion(doc) || !!doc.sound || doc.pages.some(hasClip);

// ------------------------------------------------------------------------------------------------ changing it

/**
 * A change to how a thing moves: a part given replaces that part, null takes it off (a time goes back to the way's
 * own, a ramp to the way's own), and one left out stays.
 */
export interface MotionChange {
  readonly in?: MotionIn | null;
  readonly at?: number;
  readonly loop?: MotionLoop | null;
  readonly out?: MotionIn | null;
  readonly pace?: MotionPace;
  /** How long coming in takes, in seconds. */
  readonly inFor?: number | null;
  /** When it starts going out, in seconds after its page starts. */
  readonly outAt?: number | null;
  /** How long going out takes, in seconds. */
  readonly outFor?: number | null;
  readonly ramp?: MotionRamp | null;
}

/** A thing's motion after a change, as its drawing keeps it: undefined when nothing of it is left. */
export function motionChanged(l: DesignLayer, change: MotionChange): Motion | undefined {
  const was = l.motion ?? {};
  return tidyMotion(
    {
      in: change.in === undefined ? was.in : (change.in ?? undefined),
      at: change.at === undefined ? was.at : change.at,
      loop: change.loop === undefined ? was.loop : (change.loop ?? undefined),
      out: change.out === undefined ? was.out : (change.out ?? undefined),
      pace: change.pace === undefined ? was.pace : change.pace,
      inFor: change.inFor === undefined ? was.inFor : (change.inFor ?? undefined),
      outAt: change.outAt === undefined ? was.outAt : (change.outAt ?? undefined),
      outFor: change.outFor === undefined ? was.outFor : (change.outFor ?? undefined),
      ramp: change.ramp === undefined ? was.ramp : (change.ramp ?? undefined),
    },
    l.kind === 'text',
  );
}

const thingIn = (doc: DesignDoc, id: string): DesignLayer | undefined => {
  for (const p of doc.pages) for (const l of p.layers) if (l.id === id) return l;
  return undefined;
};

/** The drawing with how these things move changed, each the same way: one step back for undo. */
export const withMotion = (
  doc: DesignDoc,
  ids: readonly string[],
  change: MotionChange,
): DesignDoc =>
  ids.reduce((d, id) => {
    const l = thingIn(d, id);
    return l ? withLayerChanged(d, id, { motion: motionChanged(l, change) }) : d;
  }, doc);

/**
 * How long after one thing the next starts, when a whole page comes in: less on a page with a great deal on it,
 * where the starts are spread evenly over the time there is.
 */
export const PAGE_STAGGER = 0.2;

/**
 * The drawing with everything on a page coming in the same way, one after another from the top of the page down
 * (and left to right along a row), or with none of it coming in (`null`). Grouped things come in together. What a
 * thing does while it shows and how it goes out are left as they are.
 */
export function withPageAnimated(
  doc: DesignDoc,
  pageId: string | null | undefined,
  kind: MotionIn | null,
  design: PageSize,
): DesignDoc {
  const page = doc.pages[pageAt(doc, pageId)];
  if (!page) return doc;
  if (kind === null)
    return withMotion(
      doc,
      page.layers.map((l) => l.id),
      { in: null },
    );
  const size = pageSizeOn(page, design);
  // Where each thing starts on the page: grouped things share their group's highest.
  const spot = new Map<string, { top: number; left: number }>();
  for (const l of page.layers) {
    const box = turnedBox(l.x, l.y, l.width, 'height' in l ? l.height : 0, l.rotation);
    const key = l.group ?? l.id;
    const was = spot.get(key);
    // A row is a twentieth of the page tall: things about level come in left to right.
    const row = Math.round(box.y / (size.height / 20));
    if (!was || row < was.top || (row === was.top && box.x < was.left))
      spot.set(key, { top: row, left: box.x });
  }
  const order = [...spot.entries()]
    .sort(([, a], [, b]) => a.top - b.top || a.left - b.left)
    .map(([key]) => key);
  // The last thing still has time to come in before the page ends.
  const room = Math.max(0, pageSeconds(page) - inSeconds(kind) - 0.5);
  const step = order.length > 1 ? Math.min(PAGE_STAGGER, room / (order.length - 1)) : 0;
  return page.layers.reduce((d, l) => {
    const at = order.indexOf(l.group ?? l.id) * step;
    return withLayerChanged(d, l.id, { motion: motionChanged(l, { in: kind, at }) });
  }, doc);
}

/** The one way everything on a page comes in, when it all comes in the same way; null when it doesn't, or nothing does. */
export function pageComesIn(page: DesignPage): MotionIn | null {
  const first = page.layers[0]?.motion?.in;
  if (!first) return null;
  // A way for words is played as another on anything else, and kept as that: so the words say which.
  const said = page.layers.find((l) => l.kind === 'text')?.motion?.in ?? first;
  return page.layers.every((l) => {
    const own = l.motion?.in;
    return own !== undefined && own === (l.kind === 'text' ? said : first);
  })
    ? said
    : null;
}

/**
 * The drawing with how long a page shows, or how it gives way to the next, changed. A part left out stays; `null`
 * puts it back to what a new page has (the usual seconds, no way of giving way).
 */
export function withPageTimed(
  doc: DesignDoc,
  pageId: string | null | undefined,
  change: { readonly seconds?: number | null; readonly turn?: PageTurn | null },
): DesignDoc {
  const at = pageAt(doc, pageId);
  return {
    ...doc,
    pages: doc.pages.map((p, i) => {
      if (i !== at) return p;
      const { seconds: wasSeconds, turn: wasTurn, ...page } = p;
      const seconds =
        change.seconds === undefined
          ? wasSeconds
          : change.seconds === null
            ? undefined
            : Math.min(
                PAGE_SECONDS_MOST,
                Math.max(PAGE_SECONDS_LEAST, Math.round(change.seconds * 100) / 100),
              );
      const turn = change.turn === undefined ? wasTurn : (change.turn ?? undefined);
      return {
        ...page,
        ...(seconds !== undefined && seconds !== PAGE_SECONDS ? { seconds } : {}),
        ...(turn ? { turn } : {}),
      };
    }),
  };
}

// ------------------------------------------------------------------------------------------------ its sound

/** The drawing with this sound under it, in place of any it had; `null` takes its sound off. */
export function withSound(doc: DesignDoc, sound: DesignSound | null): DesignDoc {
  const { sound: _was, ...rest } = doc;
  return sound ? { ...rest, sound: tidySound(sound) } : rest;
}

/** The drawing with how its sound is played changed. One with no sound stays as it is. */
export const withSoundChanged = (doc: DesignDoc, change: SoundChange): DesignDoc =>
  doc.sound ? { ...doc, sound: soundChanged(doc.sound, change) } : doc;

/**
 * How many seconds of a design have played when a page starts: where a film that starts on that page is in the
 * design's sound, so the third page alone is heard with the part of the sound that's under it.
 */
export const secondsBefore = (doc: DesignDoc, index: number): number =>
  doc.pages.slice(0, Math.max(0, index)).reduce((sum, p) => sum + pageSeconds(p), 0);

// ------------------------------------------------------------------------------------------------ a look at a change

/** The seconds of a film worth watching after a change: from when, to when. */
export type Look = readonly [from: number, to: number];

/** What a box of words has to bring in a piece at a time: how long its way in takes depends on it. */
export const motionUnits = (l: DesignLayer) => (l.kind === 'text' ? unitsOf(l.text) : undefined);

/**
 * The seconds of their page worth watching after a change to how things move there: the part that changed (how they
 * come in, what they do while they show, how they go out), for all of them together. `things` are as they are after
 * the change. Null when none of them moves.
 */
export function motionLook(
  things: readonly DesignLayer[],
  seconds: number,
  change: MotionChange,
): Look | null {
  let from = Infinity;
  let to = -Infinity;
  for (const l of things) {
    const m = l.motion;
    if (!m) continue;
    const span = motionSpan(m, seconds, motionUnits(l));
    const [a, b] =
      m.out &&
      (change.out !== undefined ||
        change.outAt !== undefined ||
        change.outFor !== undefined ||
        !(m.in || m.loop))
        ? [span.outFrom - 0.4, span.outTo + 0.3]
        : m.loop && (change.loop !== undefined || !m.in)
          ? [span.inTo, span.inTo + Math.min(3, 2 * loopSeconds(m.loop, m.pace))]
          : [span.inFrom - 0.2, span.inTo + 0.5];
    from = Math.min(from, a);
    to = Math.max(to, b);
  }
  const a = Math.max(0, from);
  const b = Math.min(seconds, to);
  return b > a ? [a, b] : null;
}

/** The seconds of a page worth watching to see everything on it come in: until the last of it is there. */
export function comingInLook(page: DesignPage): Look | null {
  const seconds = pageSeconds(page);
  const ends = page.layers.flatMap((l) =>
    l.motion?.in ? [motionSpan(l.motion, seconds, motionUnits(l)).inTo] : [],
  );
  return ends.length ? [0, Math.min(seconds, Math.max(...ends) + 0.5)] : null;
}

/**
 * The seconds of a film that starts on this page worth watching to see it give way to the next: a moment either side
 * of the turn. Null on the last page, and where the page says no way.
 */
export function turnLook(doc: DesignDoc, index: number): Look | null {
  const page = doc.pages[index];
  const next = doc.pages[index + 1];
  if (!page?.turn || !next) return null;
  const at = pageSeconds(page);
  const lead = Math.min(TURN_SECONDS, pageSeconds(next) / 2);
  return [Math.max(0, at - 0.6), Math.min(at + pageSeconds(next), at + lead + 0.6)];
}

/** How long a whole design takes to play, in seconds. */
export const filmSeconds = (doc: DesignDoc): number =>
  doc.pages.reduce((sum, p) => sum + pageSeconds(p), 0);

/** Seconds as a person reads them: "5 s", "2.5 s", "1 min 5 s". */
export function secondsShown(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  if (tenths < 600) return `${tenths / 10} s`;
  const whole = Math.round(seconds);
  const rest = whole % 60;
  return `${Math.floor(whole / 60)} min${rest ? ` ${rest} s` : ''}`;
}
