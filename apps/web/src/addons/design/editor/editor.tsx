'use client';
/**
 * Design Studio's editor (docs/designstudio.md, "The editor"): one design, full screen. Along the top its name,
 * whether it's saved, undo and redo, the zoom, Download and what else can be done with it; on the left what can go on
 * the page; in the middle the page, with the design's pages in a strip under it; on the right what's picked and what
 * can be changed about it. Several things can be picked at once (Shift and a click, a box dragged round them, or
 * Ctrl+A): they move, copy and go together, and Group keeps them that way. A right-click opens a menu for what's
 * picked (./page-menu.tsx). A font being looked at in the font list (./font-pick.tsx) is drawn on the page without
 * being kept. Words are typed on the page: over a box of words, and in a table's cell, where Tab goes on to the next.
 * Play shows the design moving, laid over the page (./player.tsx); how each thing moves is picked under Motion, the
 * second of the two tabs along the top of the right side (./side.tsx, ./motion-panel.tsx).
 *
 * The drawing lives here, as plain data: every change makes a new one and remembers the last, which is undo. The
 * page (./stage.ts) draws whatever it's handed and says what the person did to it. Saving is on its own: a little
 * after the last change and never more than every five seconds, carrying the revision the change was made from, so two
 * windows can't overwrite each other.
 *
 * The Assistant sits beside it (⌘J, or Ask HandsFreeOS along the top): the editor moves over for its panel, and when
 * the Assistant changes this design the page shows it at once, as one change that Undo takes back.
 */
import { blanksIn } from '@hfos/core/addons/design/blanks';
import {
  brandColorOf,
  brandFontOf,
  brandFontFor,
  brandHeadingFontOf,
  followsBrandColor,
  patchWithMarks,
  wordsStart,
} from '@hfos/core/addons/design/brand';
import type { ChartKind } from '@hfos/core/addons/design/charts';
import {
  TABLE_CELL_MOST,
  TABLE_ROWS_MOST,
  tableAlign,
  tableBold,
  tableCellBox,
  tableFromText,
  tableHeightAfter,
  tableInk,
  tableNext,
  tablePasted,
  tableSize,
  tableWithCell,
  tableWithRow,
  type TableLookKey,
} from '@hfos/core/addons/design/drawn-tables';
import {
  chartWeights,
  clipsIn,
  DESIGN_LIMITS,
  fontsIn,
  PREVIEW_SIDE,
  nearestWeight,
  startingFont,
  tidy,
  type BrandFontRole,
  type DesignDoc,
  type DesignLayer,
  type DesignPicture,
  type ImageLayer,
  type PictureCrop,
  type TableLayer,
  type TextLayer,
} from '@hfos/core/addons/design/doc';
import { clipChanged, clipPlays, type DesignClip } from '@hfos/core/addons/design/clips';
import { PAGE_SECONDS_MOST } from '@hfos/core/addons/design/motion';
import { soundKindOf, type DesignSound, type SoundBeat } from '@hfos/core/addons/design/sound';
import {
  alignOnPage,
  turnedAbout,
  turnedAboutMiddle,
  zoomStep,
  type Box,
  type PageAlign,
  type SnapGuide,
} from '@hfos/core/addons/design/layout';
import {
  canPlay,
  comingInLook,
  filmSeconds,
  motionLook,
  pagePlays,
  pageSeconds,
  secondsBefore,
  secondsShown,
  turnLook,
  withMotion,
  withPageAnimated,
  withPageTimed,
  withSound,
  withSoundChanged,
} from '@hfos/core/addons/design/film';
import {
  frameCropped,
  frameEmptied,
  frameFilled,
  frameToFill,
  isFilledFrame,
  isFrame,
  newFrame,
  newPhotoGrid,
  type FrameStarter,
} from '@hfos/core/addons/design/frames';
import { newLookText, wordLook } from '@hfos/core/addons/design/looks';
import { withPagesSized, withSizesSaid } from '@hfos/core/addons/design/resize';
import {
  pageSizeOf,
  pageSizeOn,
  shownLength,
  sizeOnPage,
  sizesOf,
  sizeWords,
  type DesignSizeKept,
} from '@hfos/core/addons/design/sizes';
import {
  canAddPage,
  canGroup,
  canMove,
  canUngroup,
  copiesOfLayers,
  copyOfPage,
  cropped,
  DESIGN_BLUE,
  fitToWords,
  heldMove,
  newChart,
  newGraphic,
  newIcon,
  newImage,
  newPage,
  newQr,
  newShape,
  newTable,
  newText,
  onePage,
  pageAt,
  scaledAbout,
  scaleLimits,
  sizedTo,
  withBackground,
  withGroup,
  withItsGroup,
  withLayerChanged,
  withLayerMoved,
  withLayerReplaced,
  withLayers,
  withLayersChanged,
  withoutGroup,
  withoutLayer,
  withoutLayers,
  withoutPage,
  withPage,
  withPageMoved,
  type Order,
  type ShapeStarter,
  type TextStarter,
} from '@hfos/core/addons/design/things';
import { pageAtTime, timelineOf } from '@hfos/core/addons/design/timeline';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { wordsAround, wordsKindOf } from '@hfos/core/addons/design/write';
import {
  ChartNoAxesGantt,
  ChevronLeft,
  Download,
  History as HistoryIcon,
  Mail,
  Maximize,
  Maximize2,
  Minus,
  MoreHorizontal,
  Play,
  Plus,
  Redo2,
  Shirt,
  Undo2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { useAssistant } from '@/components/assistant/assistant-provider';
import { AssistantMark } from '@/components/assistant/mark';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCan, useWorkspaceShell } from '@/components/shell/workspace-shell';
import { ApiError, apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { designHref, templatesHref } from '../bits';
import type { DesignDetail, DesignKit } from '../types';
import { MakeEmailDialog } from '../email/make-email-dialog';
import { useAiPictures } from './ai-pictures';
import { AttachDialog } from './attach-dialog';
import { addClipFile, ClipRefused } from './clip';
import { clipFileSrc, noteClipFiles } from './clip-files';
import { playClock } from './clock';
import { CropDialog } from './crop-dialog';
import { DownloadDialog } from './download-dialog';
import { MockupDialog } from './mockup-dialog';
import { fontsReady } from './fonts';
import { ManyDialog } from './many-dialog';
import { MotionPanel, type ClipPanel, type MotionActions, type SoundPanel } from './motion-panel';
import { PageMenu, type PageMenuActions } from './page-menu';
import { PagesStrip, type PagesActions } from './pages-strip';
import { FilmPlayer, type Playing } from './player';
import { addSoundFile, soundBeat, soundBytes, SoundRefused, type SoundSrc } from './sound';
import { keepStock, stockRefusal } from './stock';
import { PropsPanel, type BlockOf, type PropsActions } from './props';
import { SidePanel, type SideTab } from './side';
import { Rail, type ClipAdding, type RailActions, type RailKey } from './rail';
import { ResizeDialog } from './resize-dialog';
import { srcOf } from './src';
import { DesignStage, drawFile, measureIn, tableLaid } from './stage';
import { Timeline, useTimelinePrefs, type TimelineActions } from './timeline';
import { useShownUnit } from './units';
import { VersionsDialog } from './versions-dialog';

const W = DESIGN_WORDS.editor;

/** How soon after the last change a save goes, and the least time between two saves. */
const SAVE_AFTER_MS = 1500;
const SAVE_EVERY_MS = 5000;
/**
 * Changes with the same key this close together are one undo step (a dragged slider, a typed number). A change
 * marked `whole` is one step with the others of its key however long between them: a drag along the timeline, which
 * may rest a while under the hand.
 */
const ONE_STEP_MS = 1200;
const UNDO_STEPS = 100;

// ------------------------------------------------------------------------------------------------ the drawing, and undo

interface History {
  readonly doc: DesignDoc;
  readonly past: readonly DesignDoc[];
  readonly future: readonly DesignDoc[];
  readonly key: string | null;
  readonly at: number;
}
type Step =
  | {
      type: 'change';
      fn: (doc: DesignDoc) => DesignDoc;
      key?: string | undefined;
      whole?: boolean | undefined;
      at: number;
    }
  | { type: 'undo' }
  | { type: 'redo' }
  /** The drawing was replaced whole from outside (an earlier version came back): nothing before it to undo to. */
  | { type: 'replace'; doc: DesignDoc }
  /** The Assistant changed the drawing: shown as one change, which Undo takes back. */
  | { type: 'take'; doc: DesignDoc };

function history(s: History, a: Step): History {
  if (a.type === 'replace') return { doc: a.doc, past: [], future: [], key: null, at: 0 };
  if (a.type === 'take')
    return {
      doc: a.doc,
      past: [...s.past, s.doc].slice(-UNDO_STEPS),
      future: [],
      key: null,
      at: 0,
    };
  if (a.type === 'undo') {
    const last = s.past[s.past.length - 1];
    if (!last) return s;
    return { doc: last, past: s.past.slice(0, -1), future: [s.doc, ...s.future], key: null, at: 0 };
  }
  if (a.type === 'redo') {
    const [next, ...rest] = s.future;
    if (!next) return s;
    return { doc: next, past: [...s.past, s.doc], future: rest, key: null, at: 0 };
  }
  const doc = a.fn(s.doc);
  if (doc === s.doc) return s;
  if (a.key && a.key === s.key && (a.whole || a.at - s.at < ONE_STEP_MS))
    return { ...s, doc, at: a.at };
  return {
    doc,
    past: [...s.past, s.doc].slice(-UNDO_STEPS),
    future: [],
    key: a.key ?? null,
    at: a.at,
  };
}

/**
 * A drawing after a change, with every table the change touched as tall as its words need now (core's
 * `tableHeightAfter`): rows grow as words are typed into them and shrink as they go, and a table dragged shorter
 * than its words stops at them. Measured in each table's own font, as the page draws it. Part of the same change,
 * so Undo takes both back together.
 */
function withTablesTall(was: DesignDoc, now: DesignDoc): DesignDoc {
  if (now === was) return now;
  let any = false;
  const pages = now.pages.map((p) => {
    const before = was.pages.find((b) => b.id === p.id);
    if (before?.layers === p.layers) return p;
    let touched = false;
    const layers = p.layers.map((l) => {
      if (l.kind !== 'table') return l;
      const old = before?.layers.find((b) => b.id === l.id);
      if (old === l) return l;
      const height = tableHeightAfter(old?.kind === 'table' ? old : null, l, measureIn(l.font));
      if (height === l.height) return l;
      touched = true;
      return { ...l, height };
    });
    if (!touched) return p;
    any = true;
    return { ...p, layers };
  });
  return any ? { ...now, pages } : now;
}

type SaveState = 'saved' | 'unsaved' | 'saving' | 'failed' | 'conflict';

const guideWords = (guides: readonly SnapGuide[]): string | null => {
  const across = guides.some((g) => g.axis === 'x' && g.pageCenter);
  const down = guides.some((g) => g.axis === 'y' && g.pageCenter);
  return across && down
    ? W.guide.centered
    : across
      ? W.guide.centeredAcross
      : down
        ? W.guide.centeredDown
        : null;
};

const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'));
    reader.readAsDataURL(blob);
  });

/** A thing by its id, whichever page it's on. */
const thingIn = (doc: DesignDoc, id: string | null): DesignLayer | null => {
  if (!id) return null;
  for (const p of doc.pages) {
    const found = p.layers.find((l) => l.id === id);
    if (found) return found;
  }
  return null;
};

/** Several things by their ids, bottom to top as their pages hold them. */
const thingsIn = (doc: DesignDoc, ids: readonly string[]): DesignLayer[] =>
  doc.pages.flatMap((p) => p.layers.filter((l) => ids.includes(l.id)));

const NONE: readonly string[] = [];

const typingIn = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
};

export default function DesignEditor({
  workspaceId,
  design,
  kit,
}: {
  workspaceId: string;
  design: DesignDetail;
  kit: DesignKit;
}) {
  const router = useRouter();
  const designId = design.id;
  /**
   * The design's size as it was when it opened: what a page that says no size of its own was then. The drawing here
   * has every page's size said on it from the start (docs/designstudio.md, "Pages of different sizes"), so a page
   * never changes size because another one did, and a size change is undone like any other change.
   */
  const opened = useMemo<DesignSizeKept>(
    () => ({
      sizeKey: design.sizeKey,
      unit: design.unit,
      width: design.width,
      height: design.height,
    }),
    [design.sizeKey, design.unit, design.width, design.height],
  );
  const [state, step] = useReducer(history, null, () => ({
    doc: withSizesSaid(design.doc as unknown as DesignDoc, opened),
    past: [],
    future: [],
    key: null,
    at: 0,
  }));
  const doc = state.doc;
  // The page that's showing. A page that's gone (undone, say) falls back to the first.
  const [pageId, setPageId] = useState<string>(doc.pages[0]!.id);
  const pageNo = pageAt(doc, pageId);
  const first = doc.pages[pageNo]!;
  // Its size, and the page that makes in the editor's own units: each page may be a size of its own.
  const own = sizeOnPage(first, opened);
  const size = useMemo<DesignSizeKept>(
    () => ({ sizeKey: own.sizeKey, unit: own.unit, width: own.width, height: own.height }),
    [own.sizeKey, own.unit, own.width, own.height],
  );
  const page = useMemo(() => pageSizeOf(size), [size]);
  const unit = size.unit;
  // The measure sizes are read and typed in: the page's own, unless the person picked the other (Show sizes in).
  const { userId } = useWorkspaceShell();
  const [shownUnit, showIn] = useShownUnit(userId, workspaceId, unit);
  /** The sizes this design's pages are, each once. */
  const sizes = useMemo(() => sizesOf(doc.pages, opened), [doc.pages, opened]);
  const [pickedIds, setPickedIds] = useState<readonly string[]>(NONE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [croppingId, setCroppingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(true);
  const [, setPlaced] = useState(0);
  const [panel, setPanel] = useState<RailKey | null>('words');
  /** The tab showing on the right: it stays as the person left it while they pick other things. */
  const [side, setSide] = useState<SideTab>('look');
  const [lined, setLined] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [versions, setVersions] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [many, setMany] = useState(false);
  /** See it on a product. */
  const [onProduct, setOnProduct] = useState(false);
  /** Change size, and what it opens on: every page, or only the one that's showing. */
  const [resizing, setResizing] = useState<false | 'all' | 'one'>(false);
  /** The design playing over the page: what of it, and one more each time so a new play starts afresh. */
  const [playing, setPlaying] = useState<(Playing & { readonly key: number }) | null>(null);
  /** The right-click menu: where it's open, on screen. */
  const [menu, setMenu] = useState<{ readonly x: number; readonly y: number } | null>(null);
  /** One more whenever fonts arrive, so the pages' small pictures are drawn again in them. */
  const [fontsTick, setFontsTick] = useState(0);
  const [name, setName] = useState(design.name);
  const savedName = useRef(design.name);

  /** Everything picked on this page, bottom to top; `picked` is the one thing, when it's just one. */
  const pickedAll = useMemo(
    () => first.layers.filter((l) => pickedIds.includes(l.id)),
    [first.layers, pickedIds],
  );
  const picked = pickedAll.length === 1 ? pickedAll[0]! : null;
  const pickedId = picked?.id ?? null;
  /** The ids of what's picked and still here: something picked may have been undone away. */
  const liveIds = useMemo(() => pickedAll.map((l) => l.id), [pickedAll]);
  /**
   * With several picked, the ones a size, a place or an angle typed for them all changes: those that aren't locked,
   * or every one when they all are (a group locked whole, which only says where it is). Bottom to top.
   */
  const blockIds = useMemo(() => {
    if (pickedAll.length < 2) return NONE;
    const free = pickedAll.filter((l) => !l.locked);
    return (free.length ? free : pickedAll).map((l) => l.id);
  }, [pickedAll]);
  /** The straight box they fill together on the page, as the page drew them. */
  const [block, setBlock] = useState<Box | null>(null);
  const cropping =
    first.layers.find((l): l is ImageLayer => l.id === croppingId && l.kind === 'image') ?? null;
  const editing =
    first.layers.find((l): l is TextLayer => l.id === editingId && l.kind === 'text') ?? null;

  const change = useCallback(
    (fn: (doc: DesignDoc) => DesignDoc, key?: string, whole?: boolean) =>
      step({ type: 'change', fn: (d) => withTablesTall(d, fn(d)), key, whole, at: Date.now() }),
    [],
  );
  /** The cell of a table being typed in, on the page itself. */
  const [cell, setCell] = useState<{ id: string; row: number; col: number } | null>(null);

  // ---------------------------------------------------------------- the page

  const holder = useRef<HTMLDivElement>(null);
  const stage = useRef<DesignStage | null>(null);
  const says = useRef({
    picked: (ids: readonly string[]) => setPickedIds(ids.length ? ids : NONE),
    changed: (patches: Readonly<Record<string, Record<string, number>>>) =>
      change((d) => withLayersChanged(d, patches)),
    editWords: (id: string) => {
      setPickedIds([id]);
      setEditingId(id);
    },
    cropPicture: (id: string) => {
      setPickedIds([id]);
      setCroppingId(id);
    },
    editCell: (id: string, row: number, col: number) => {
      setEditingId(null);
      setPickedIds([id]);
      setCell({ id, row, col });
    },
    // The frame alone, even one of a grid, and the pictures to choose from: the one clicked goes in it.
    fillFrame: (id: string) => {
      setEditingId(null);
      setPickedIds([id]);
      setPanel('pictures');
    },
    guides: (guides: readonly SnapGuide[]) => setLined(guideWords(guides)),
    zoomed: (z: number, f: boolean) => {
      setZoom(z);
      setFit(f);
    },
    placed: () => setPlaced((n) => n + 1),
    menu: (at: { readonly x: number; readonly y: number }) => {
      setEditingId(null);
      setMenu(at);
    },
    unlock: (ids: readonly string[]) =>
      change((d) =>
        withLayersChanged(d, Object.fromEntries(ids.map((id) => [id, { locked: false }]))),
      ),
  });

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const accent =
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || DESIGN_BLUE;
    const made = new DesignStage(
      el,
      page,
      srcOf,
      {
        picked: (ids) => says.current.picked(ids),
        changed: (patches) => says.current.changed(patches),
        editWords: (id) => says.current.editWords(id),
        cropPicture: (id) => says.current.cropPicture(id),
        fillFrame: (id) => says.current.fillFrame(id),
        editCell: (id, row, col) => says.current.editCell(id, row, col),
        guides: (g) => says.current.guides(g),
        zoomed: (z, f) => says.current.zoomed(z, f),
        placed: () => says.current.placed(),
        menu: (at) => says.current.menu(at),
        unlock: (ids) => says.current.unlock(ids),
      },
      accent,
      unit,
    );
    stage.current = made;
    return () => {
      made.destroy();
      stage.current = null;
    };
    // A page of another size is another sheet of paper: laid out afresh, and fitted to the screen.
  }, [page, unit]);
  // The size said beside a thing as it's resized is in the measure the panel's boxes are in.
  useEffect(() => {
    stage.current?.showIn(shownUnit);
  }, [shownUnit, page, unit]);

  // A font being tried from the font list: the picked words (or the picked chart's or table's) are drawn in it, and
  // the drawing isn't touched, so there's nothing to save or undo until one is clicked.
  const [fontTry, setFontTry] = useState<{ id: string; font: string } | null>(null);
  const drawn = useMemo(() => {
    // Only while those words are still the one thing picked: picking something else ends the try.
    if (!fontTry || fontTry.id !== pickedId) return first;
    return {
      ...first,
      layers: first.layers.map((l) =>
        l.id !== fontTry.id
          ? l
          : l.kind === 'text'
            ? { ...l, font: fontTry.font, weight: nearestWeight(fontTry.font, l.weight) }
            : l.kind === 'chart' || l.kind === 'table'
              ? { ...l, font: fontTry.font }
              : l,
      ),
    };
  }, [first, fontTry, pickedId]);
  useEffect(() => {
    if (!fontTry) return;
    const l = drawn.layers.find((x) => x.id === fontTry.id);
    if (l?.kind !== 'text' && l?.kind !== 'chart' && l?.kind !== 'table') return;
    let on = true;
    void fontsReady(
      l.kind === 'text'
        ? [{ font: l.font, weight: l.weight, italic: l.italic }]
        : chartWeights(l.font).map((weight) => ({ font: l.font, weight, italic: false })),
    ).then(() => on && stage.current?.fontsArrived());
    return () => {
      on = false;
    };
  }, [drawn, fontTry]);

  // The table being typed in, and the cell: only while that table is still the one thing picked and still has it.
  const typingTable =
    drawn.layers.find(
      (l): l is TableLayer => l.kind === 'table' && l.id === cell?.id && l.id === pickedId,
    ) ?? null;
  const inCell =
    cell &&
    typingTable &&
    !typingTable.locked &&
    cell.row < typingTable.cells.length &&
    cell.col < (typingTable.cells[0]?.length ?? 0)
      ? cell
      : null;
  useEffect(() => {
    if (cell && !inCell) setCell(null);
  }, [cell, inCell]);

  useEffect(() => {
    stage.current?.render(drawn, pickedIds, editingId, inCell);
  }, [drawn, pickedIds, editingId, inCell]);

  // The box several picked things fill together, as the page has just drawn them: where the panel reads their
  // size and place from. Words are only as tall as the page made them, so it's asked once they're drawn.
  useEffect(() => {
    const box = blockIds.length ? (stage.current?.boxOfAll(blockIds) ?? null) : null;
    setBlock((was) =>
      was &&
      box &&
      was.x === box.x &&
      was.y === box.y &&
      was.width === box.width &&
      was.height === box.height
        ? was
        : box,
    );
  }, [drawn, blockIds, editingId, fontsTick]);

  // Its fonts: asked for as they come into use, and its words drawn again as each arrives.
  const fontKey = useMemo(
    () =>
      fontsIn(doc)
        .map((f) => `${f.font}|${f.weight}|${f.italic}`)
        .sort()
        .join(','),
    [doc],
  );
  const docNow = useRef(doc);
  docNow.current = doc;
  useEffect(() => {
    let on = true;
    const kitFont = startingFont(kit.font);
    const kitHeading = brandHeadingFontOf(kit);
    void fontsReady([
      ...fontsIn(docNow.current),
      { font: kitFont, weight: 400, italic: false },
      { font: kitFont, weight: 700, italic: false },
      ...(kitHeading === kitFont ? [] : [{ font: kitHeading, weight: 700 as const, italic: false }]),
    ]).then(() => {
      if (!on) return;
      stage.current?.fontsArrived();
      setFontsTick((n) => n + 1);
    });
    return () => {
      on = false;
    };
  }, [fontKey, kit.font, kit.headingFont]);

  // ---------------------------------------------------------------- saving

  const saved = useRef({ doc, revision: design.revision });
  const [save, setSave] = useState<SaveState>('saved');
  const [refusal, setRefusal] = useState<string | null>(null);
  const saving = useRef(false);
  const lastTry = useRef(0);
  /** A drawing the server refused as it is (too big, say): not sent again until it changes. */
  const refused = useRef<DesignDoc | null>(null);

  const keepPicture = useCallback(
    async (of: DesignDoc, revision: number) => {
      try {
        await fontsReady(fontsIn(of));
        // The small picture is of its first page, at that page's own size.
        const on = pageSizeOn(of.pages[0], pageSizeOf(opened));
        const scale = PREVIEW_SIDE / Math.max(on.width, on.height);
        let picture = '';
        for (const quality of [0.82, 0.6, 0.4]) {
          const file = await drawFile(of, on, srcOf, { scale, type: 'image/jpeg', quality });
          picture = await dataUrlOf(file.blob);
          if (picture.length <= DESIGN_LIMITS.previewChars) break;
        }
        if (!picture || picture.length > DESIGN_LIMITS.previewChars) return;
        await apiBrowser().POST('/v1/commands/design.design.keep_preview', {
          body: { workspaceId, designId, revision, picture },
        });
      } catch {
        // The Designs page shows a plain page for it until the next save draws one.
      }
    },
    [designId, opened, workspaceId],
  );

  const saveNow = useCallback(async (): Promise<boolean> => {
    const sending = docNow.current;
    if (sending === saved.current.doc) return true;
    if (saving.current) return false;
    saving.current = true;
    lastTry.current = Date.now();
    setSave('saving');
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/design.design.save', {
          body: {
            workspaceId,
            designId,
            revision: saved.current.revision,
            doc: sending as never,
          },
        }),
      );
      saved.current = { doc: sending, revision: out.revision };
      refused.current = null;
      setRefusal(null);
      setSave(docNow.current === sending ? 'saved' : 'unsaved');
      void keepPicture(sending, out.revision);
      return true;
    } catch (e) {
      const settled = e instanceof ApiError && e.status >= 400 && e.status < 500;
      if (e instanceof ApiError && e.rule === 'design_changed_elsewhere') setSave('conflict');
      else {
        if (settled) refused.current = sending;
        setSave('failed');
      }
      setRefusal(errorMessage(e));
      return false;
    } finally {
      saving.current = false;
    }
  }, [designId, keepPicture, workspaceId]);

  useEffect(() => {
    if (doc === saved.current.doc || save === 'conflict' || save === 'saving') return;
    if (doc === refused.current) return;
    if (save === 'saved') setSave('unsaved');
    const wait = Math.max(SAVE_AFTER_MS, lastTry.current + SAVE_EVERY_MS - Date.now());
    const t = window.setTimeout(() => void saveNow(), wait);
    return () => window.clearTimeout(t);
  }, [doc, save, saveNow]);

  /** Saves what isn't saved yet, waiting out a save already under way. False when it couldn't be. */
  const flush = useCallback(async (): Promise<boolean> => {
    for (let i = 0; i < 100 && saving.current; i++) await new Promise((r) => setTimeout(r, 100));
    return saveNow();
  }, [saveNow]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (docNow.current !== saved.current.doc) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      // Leaving by the browser's Back: what isn't saved yet is sent on the way out.
      void saveNow();
    };
  }, [saveNow]);

  // A design nobody has drawn a small picture of yet (made by the Assistant, or just started) gets one now.
  useEffect(() => {
    if (design.previewRevision !== design.revision)
      void keepPicture(design.doc as unknown as DesignDoc, design.revision);
  }, [design, keepPicture]);

  // ---------------------------------------------------------------- what the panels do

  const pageIdNow = useRef(first.id);
  pageIdNow.current = first.id;
  /** Puts things on the page that's showing, in front, and picks them. Nothing goes on when they wouldn't all fit. */
  const addAll = useCallback(
    (layers: readonly DesignLayer[]) => {
      if (!layers.length) return;
      const on = docNow.current.pages[pageAt(docNow.current, pageIdNow.current)];
      if ((on?.layers.length ?? 0) + layers.length > DESIGN_LIMITS.layers) {
        toast.error(W.full(DESIGN_LIMITS.layers));
        return;
      }
      change((d) => withLayers(d, layers, pageIdNow.current));
      setEditingId(null);
      setPickedIds(layers.map((l) => l.id));
    },
    [change],
  );
  const add = useCallback((layer: DesignLayer) => addAll([layer]), [addAll]);
  const pickedNow = useRef(pickedAll);
  pickedNow.current = pickedAll;
  /**
   * A picture chosen for the page. With a frame picked it goes in that frame, in place of the one there; with a
   * photo grid picked, in its next empty frame; otherwise it's a new picture on the page.
   */
  const putPicture = useCallback(
    (picture: DesignPicture) => {
      const into = frameToFill(pickedNow.current);
      if (!into) return add(newImage(page, picture));
      change((d) => {
        const l = thingIn(d, into);
        return isFrame(l) ? withLayerReplaced(d, into, frameFilled(l, picture)) : d;
      });
    },
    [add, change, page],
  );

  // AI pictures: asked about the first time something that offers one shows.
  const panelNow = useRef(panel);
  panelNow.current = panel;
  const editingNow = useRef(editingId);
  editingNow.current = editingId;
  const cutOutFrom =
    picked?.kind === 'image' && picked.picture.from === 'pictures' ? picked.picture : null;
  const aiPictures = useAiPictures(
    workspaceId,
    kit.canChangeKit,
    panel === 'pictures' || !!cutOutFrom,
    {
      // Onto the page that's showing, unless it's full or words are being typed on it: picking the picture would
      // drop them. It's in Your pictures either way.
      place: (picture) => {
        const on = docNow.current.pages[pageAt(docNow.current, pageIdNow.current)];
        if (editingNow.current) return false;
        // A frame that's picked takes it, which needs no room on the page.
        if (!frameToFill(pickedNow.current) && (on?.layers.length ?? 0) >= DESIGN_LIMITS.layers)
          return false;
        putPicture(picture);
        return true;
      },
      // In place of the picture it was cut from, when that's still what the thing shows.
      swap: (layerId, sourcePath, picture) => {
        const shows = (d: DesignDoc) => {
          const l = thingIn(d, layerId);
          return l?.kind === 'image' && l.picture.from === 'pictures' && l.picture.path === sourcePath;
        };
        if (!shows(docNow.current)) return false;
        change((d) => (shows(d) ? withLayerChanged(d, layerId, { picture }) : d));
        return true;
      },
      panelOpen: () => panelNow.current === 'pictures',
    },
  );
  const count = first.layers.length;
  const brandFont = kit.font ? startingFont(kit.font) : null;
  const headingFont = kit.headingFont ? brandHeadingFontOf(kit) : null;
  // AI words, for a box of words: what kind of box it is by its size, and what else this page says.
  const ai = useMemo(
    () =>
      picked?.kind === 'text'
        ? {
            workspaceId,
            kind: wordsKindOf(picked.size, page),
            around: wordsAround(first.layers, picked.id),
          }
        : null,
    [first.layers, page, picked, workspaceId],
  );

  /** New words, under the words already on the page with a little air while there's room: never on top of them. */
  const underWords = (made: TextLayer): TextLayer => {
    const lowest = Math.max(
      0,
      ...first.layers.flatMap((l) => {
        const box = l.kind === 'text' ? stage.current?.boxOf(l.id) : null;
        return box ? [box.y + box.height] : [];
      }),
    );
    const y = lowest + made.size * 0.5;
    const fits = lowest > 0 && y + made.size * made.lineHeight <= page.height;
    return fits ? { ...made, y: tidy(y) } : made;
  };
  const rail: RailActions = {
    addText: (kind: TextStarter, text: string) =>
      add(underWords(newText(page, kind, { text, count, ...wordsStart(kind, kit) }))),
    addLook: (key) => {
      const look = wordLook(key);
      if (look) add(underWords(newLookText(page, look, kit, { count })));
    },
    addShape: (kind: ShapeStarter) => {
      const color = brandColorOf(kit);
      add(newShape(page, kind, color, count, followsBrandColor(color, kit)));
    },
    addPicture: putPicture,
    addFrame: (kind: FrameStarter) => add(newFrame(page, kind, count)),
    // A grid's frames go on together, grouped and picked as one.
    addGrid: (key: string) => addAll(newPhotoGrid(page, key)),
    // One of the kit's more logos is put down as it is: only the main logo is followed.
    addMoreLogo: (logo) => add(newImage(page, { from: 'logo', ...logo }, false)),
    addIcon: (icon: string) => {
      const color = brandColorOf(kit);
      add(newIcon(page, icon, color, count, followsBrandColor(color, kit)));
    },
    addGraphic: (key: string) => {
      const color = brandColorOf(kit);
      add(newGraphic(page, key, color, count, followsBrandColor(color, kit)));
    },
    addChart: (kind: ChartKind) => {
      const color = brandColorOf(kit);
      add(
        newChart(page, kind, {
          color,
          font: brandFontOf(kit),
          count,
          brand: followsBrandColor(color, kit),
          brandFont: !!kit.font,
        }),
      );
    },
    addTable: (look: TableLookKey) => {
      const color = brandColorOf(kit);
      add(
        newTable(page, look, {
          color,
          font: brandFontOf(kit),
          count,
          brand: followsBrandColor(color, kit),
          brandFont: !!kit.font,
        }),
      );
    },
    addQr: (link: string) => add(newQr(page, link, count)),
    useKitColor: (color: string) => {
      if (!picked || picked.kind === 'image') return;
      const patch =
        picked.kind !== 'shape'
          ? { color }
          : picked.shape === 'line' || picked.fill === null
            ? { stroke: color }
            : { fill: color };
      change((d) => withLayerChanged(d, picked.id, patchWithMarks(patch, kit)));
    },
    useBrandFont: (role: BrandFontRole = 'brand') => {
      if (picked?.kind !== 'text' && picked?.kind !== 'chart' && picked?.kind !== 'table') return;
      const font = brandFontFor(role, kit);
      // Said outright which of the kit's fonts it follows: the two are the same font while the kit has no heading font.
      const fontFrom = (role === 'heading' ? kit.headingFont || kit.font : kit.font)
        ? role
        : undefined;
      // A chart's and a table's words are in their font's own regular and bold: they've no weight to keep.
      const patch =
        picked.kind === 'text'
          ? { font, weight: nearestWeight(font, picked.weight), fontFrom }
          : { font, fontFrom };
      change((d) => withLayerChanged(d, picked.id, patchWithMarks(patch, kit)));
    },
    // From Layers, a thing is picked on its own: the way to change one thing that's in a group.
    pick: (id: string) => {
      setEditingId(null);
      setPickedIds([id]);
    },
    lock: (id: string, locked: boolean) => change((d) => withLayerChanged(d, id, { locked })),
  };

  const removePicked = useCallback(() => {
    if (!liveIds.length) return;
    change((d) => withoutLayers(d, liveIds));
    setPickedIds(NONE);
  }, [change, liveIds]);
  const copyPicked = useCallback(() => {
    addAll(copiesOfLayers(thingsIn(docNow.current, liveIds), page));
  }, [addAll, page, liveIds]);
  const groupPicked = useCallback(() => {
    change((d) => withGroup(d, liveIds));
  }, [change, liveIds]);
  const ungroupPicked = useCallback(() => {
    change((d) => withoutGroup(d, liveIds));
  }, [change, liveIds]);
  const lockPicked = useCallback(
    (locked: boolean) => {
      if (!liveIds.length) return;
      change((d) =>
        withLayersChanged(d, Object.fromEntries(liveIds.map((id) => [id, { locked }]))),
      );
      // Locked things are never picked together: what's left picked is the one thing, or nothing. A group locked
      // whole is one locked thing, and stays picked.
      const group = liveIds.length > 1 ? withItsGroup(docNow.current, liveIds[0]!) : [];
      const whole = group.length === liveIds.length && group.every((id) => liveIds.includes(id));
      if (locked && liveIds.length > 1 && !whole) setPickedIds(NONE);
    },
    [change, liveIds],
  );
  /** Everything on the page that's showing and isn't locked. */
  const pickAll = useCallback(() => {
    const on = docNow.current.pages[pageAt(docNow.current, pageIdNow.current)];
    setEditingId(null);
    setPickedIds((on?.layers ?? []).filter((l) => !l.locked).map((l) => l.id));
  }, []);
  const cropTo = useCallback(
    (id: string, to: PictureCrop | null) =>
      change((d) => {
        const l = thingIn(d, id);
        if (l?.kind !== 'image') return d;
        // A frame keeps its box: only the part of its picture that shows changes.
        return withLayerChanged(d, id, l.inFrame ? frameCropped(to) : cropped(l, to));
      }),
    [change],
  );

  /**
   * What several picked things were when a size or an angle began to be typed for them all. Every digit is worked
   * out from here: "45" is one turn of 45 degrees, not 4 and then 41 more about a middle that moved, and a size
   * typed digit by digit is rounded once. It holds for as long as the things are still as the last digit left them.
   */
  const blockFrom = useRef<{
    key: string;
    layers: readonly DesignLayer[];
    box: Box;
    left: Readonly<Record<string, Readonly<Record<string, number>>>>;
  } | null>(null);
  const blockBase = (what: 'size' | 'turn') => {
    if (!block || !blockIds.length) return null;
    const key = `${blockIds.join(',')}:${what}`;
    const now = thingsIn(docNow.current, blockIds);
    const had = blockFrom.current;
    const asLeft = (l: DesignLayer) => {
      const left = had?.left[l.id];
      const is = l as unknown as Record<string, unknown>;
      return !!left && Object.entries(left).every(([k, v]) => is[k] === v);
    };
    if (had && had.key === key && now.every(asLeft)) return had;
    return (blockFrom.current = { key, layers: now, box: block, left: {} });
  };
  const blockChanged = (
    base: NonNullable<ReturnType<typeof blockBase>>,
    patches: Record<string, Record<string, number>>,
  ) => {
    base.left = patches;
    change((d) => withLayersChanged(d, patches), base.key);
  };

  /** What the panel says of several things picked: the box they fill, their angle, and what holds them. */
  const blockNow = useMemo<BlockOf | null>(() => {
    if (!block || pickedAll.length < 2) return null;
    const of = pickedAll.filter((l) => blockIds.includes(l.id));
    return {
      box: block,
      rotation: of[0]?.rotation ?? 0,
      lockX: of.some((l) => !!l.lockX),
      lockY: of.some((l) => !!l.lockY),
      lockTurn: of.some((l) => !!l.lockTurn),
      locked: pickedAll.every((l) => l.locked),
      words: pickedAll.some((l) => l.kind === 'text' && !l.locked),
      ...scaleLimits(of),
    };
  }, [block, pickedAll, blockIds]);

  const props: PropsActions = {
    patch: (patch, key) => {
      // A color or a font set to the brand kit's own follows the kit from now on; any other stops following.
      if (pickedId)
        change(
          (d) => withLayerChanged(d, pickedId, patchWithMarks(patch, kit)),
          key && `${pickedId}:${key}`,
        );
    },
    background: (color, key) =>
      change(
        (d) => withBackground(d, color, followsBrandColor(color, kit), first.id),
        key && `page:${first.id}:${key}`,
      ),
    // From the page's own part of the panel: about the page that's showing, where there's more than one.
    pageSize: () => {
      setEditingId(null);
      setResizing(doc.pages.length > 1 ? 'one' : 'all');
    },
    // Several picked line up as one: they keep their places among themselves. One held a way stays put that way.
    lineUp: (how: PageAlign) => {
      const free = pickedAll.filter((l) => !l.locked);
      const box = stage.current?.boxOfAll(free.map((l) => l.id));
      if (!box) return;
      const { dx, dy } = alignOnPage(box, page, how);
      change((d) =>
        withLayersChanged(
          d,
          Object.fromEntries(
            free.map((l) => {
              const go = heldMove(l, dx, dy);
              return [l.id, { x: tidy(l.x + go.dx), y: tidy(l.y + go.dy) }];
            }),
          ),
        ),
      );
    },
    // A size typed in: whatever keeps its shape has its other side worked out. Typed for several, every one grows
    // or shrinks by as much from the top left corner of the box they fill, as far as the smallest of them can go.
    resize: (ask, key) => {
      if (pickedAll.length > 1) {
        const base = blockBase('size');
        const from =
          ask.width !== undefined
            ? base?.box.width
            : ask.height !== undefined
              ? base?.box.height
              : 0;
        if (!base || !from) return;
        const { least, most } = scaleLimits(base.layers);
        const by = Math.min(most, Math.max(least, (ask.width ?? ask.height ?? from) / from));
        blockChanged(
          base,
          Object.fromEntries(base.layers.map((l) => [l.id, scaledAbout(l, by, base.box)])),
        );
        return;
      }
      if (!pickedId) return;
      change((d) => {
        const l = thingIn(d, pickedId);
        return l ? withLayerChanged(d, pickedId, sizedTo(l, ask)) : d;
      }, `${pickedId}:${key}`);
    },
    // An angle typed in turns it about its middle, as the round handle does. Several turn as one about the middle
    // of the box they fill: their angle is the bottom one's, and each turns by what that one has to.
    turnTo: (degrees, key) => {
      if (pickedAll.length > 1) {
        const base = blockBase('turn');
        if (!base) return;
        const by = degrees - (base.layers[0]?.rotation ?? 0);
        const about = { x: base.box.x + base.box.width / 2, y: base.box.y + base.box.height / 2 };
        blockChanged(
          base,
          Object.fromEntries(base.layers.map((l) => [l.id, turnedAbout(l, by, about)])),
        );
        return;
      }
      if (!pickedId) return;
      const drawnTall = stage.current?.heightOf(pickedId) ?? 0;
      change((d) => {
        const l = thingIn(d, pickedId);
        if (!l) return d;
        const height =
          l.kind === 'text' ? drawnTall : l.kind === 'shape' && l.shape === 'line' ? 0 : l.height;
        return withLayerChanged(
          d,
          pickedId,
          turnedAboutMiddle(
            { x: l.x, y: l.y, width: l.width, height, rotation: l.rotation },
            degrees,
          ),
        );
      }, `${pickedId}:${key}`);
    },
    // Several picked: the box they fill goes to an X or a Y typed in, and they keep their places in it.
    moveTo: (to, key) => {
      if (!block || !blockIds.length) return;
      const dx = to.x === undefined ? 0 : to.x - block.x;
      const dy = to.y === undefined ? 0 : to.y - block.y;
      change(
        (d) =>
          withLayersChanged(
            d,
            Object.fromEntries(
              thingsIn(d, blockIds).map((l) => [l.id, { x: tidy(l.x + dx), y: tidy(l.y + dy) }]),
            ),
          ),
        `${blockIds.join(',')}:${key}`,
      );
    },
    // Several picked: every one is held that way, or let go.
    hold: (way, held) =>
      change((d) =>
        withLayersChanged(
          d,
          Object.fromEntries(blockIds.map((id) => [id, { [way]: held ? true : undefined }])),
        ),
      ),
    lock: lockPicked,
    // The box made as wide as its words, which stay where they are on the page. Several picked: every box of words
    // among them that isn't locked.
    fitWords: () => {
      if (pickedAll.length > 1) {
        const fits = pickedAll.flatMap((l) => {
          if (l.kind !== 'text' || l.locked) return [];
          const widest = stage.current?.wordsWidthOf(l.id);
          const fit = widest ? fitToWords(l, widest) : null;
          return !fit || Math.abs(fit.width - l.width) < 0.5 ? [] : [[l.id, fit] as const];
        });
        if (fits.length) change((d) => withLayersChanged(d, Object.fromEntries(fits)));
        return;
      }
      if (picked?.kind !== 'text') return;
      const widest = stage.current?.wordsWidthOf(picked.id);
      if (!widest) return;
      if (Math.abs(fitToWords(picked, widest).width - picked.width) < 0.5) return;
      change((d) => {
        const l = thingIn(d, picked.id);
        return l?.kind === 'text' ? withLayerChanged(d, l.id, fitToWords(l, widest)) : d;
      });
    },
    tryFont: (font) =>
      setFontTry(
        font && (picked?.kind === 'text' || picked?.kind === 'chart' || picked?.kind === 'table')
          ? { id: picked.id, font }
          : null,
      ),
    order: (how: Order) => pickedId && change((d) => withLayerMoved(d, pickedId, how)),
    canOrder: (how: Order) => !!pickedId && canMove(doc, pickedId, how),
    copy: copyPicked,
    remove: removePicked,
    group: groupPicked,
    ungroup: ungroupPicked,
    canGroup: canGroup(doc, liveIds),
    canUngroup: canUngroup(doc, liveIds),
    showIn,
    crop: () => pickedId && setCroppingId(pickedId),
    showAll: () => pickedId && cropTo(pickedId, null),
    choosePicture: () => setPanel('pictures'),
    takeOut: () =>
      pickedId &&
      change((d) => {
        const l = thingIn(d, pickedId);
        return isFilledFrame(l) ? withLayerReplaced(d, l.id, frameEmptied(l)) : d;
      }),
    cutOut: () => {
      if (pickedId && cutOutFrom) void aiPictures.cutOut(pickedId, cutOutFrom);
    },
  };

  // ---------------------------------------------------------------- its pages

  const showPage = useCallback((id: string) => {
    setEditingId(null);
    setPickedIds(NONE);
    setPlaying(null);
    setPageId(id);
  }, []);
  const pages: PagesActions = {
    show: showPage,
    add: () => {
      if (!canAddPage(doc)) {
        toast.error(W.pages.full(DESIGN_LIMITS.pages));
        return;
      }
      const made = newPage(first);
      change((d) => withPage(d, made, first.id));
      showPage(made.id);
    },
    copy: () => {
      if (!canAddPage(doc)) {
        toast.error(W.pages.full(DESIGN_LIMITS.pages));
        return;
      }
      const made = copyOfPage(first);
      change((d) => withPage(d, made, first.id));
      showPage(made.id);
    },
    remove: () => {
      if (doc.pages.length < 2) return;
      const next = doc.pages[pageNo + 1] ?? doc.pages[pageNo - 1]!;
      change((d) => withoutPage(d, first.id));
      showPage(next.id);
      toast.success(W.pages.removed(pageNo + 1));
    },
    move: (by) => change((d) => withPageMoved(d, first.id, by)),
  };

  // ---------------------------------------------------------------- motion

  const plays = useRef(0);
  const play = useCallback((what: Playing) => {
    setEditingId(null);
    setCell(null);
    setMenu(null);
    plays.current += 1;
    setPlaying({ ...what, key: plays.current });
  }, []);
  const motion: MotionActions = {
    change: (to) => {
      if (!liveIds.length) return;
      const ids = liveIds;
      // A time typed a digit at a time is one change to undo.
      const typed = (['at', 'inFor', 'outAt', 'outFor'] as const).find(
        (k) => typeof to[k] === 'number',
      );
      change((d) => withMotion(d, ids, to), typed ? `${ids.join(',')}:motion-${typed}` : undefined);
      // A look at what was just picked: that part of the page, played once. Taking a motion off has nothing to show,
      // and a time being typed would start one at every digit.
      if (!(to.in || to.loop || to.out || to.pace || to.ramp)) return;
      const after = thingsIn(withMotion(docNow.current, ids, to), ids);
      const span = motionLook(after, pageSeconds(first), to);
      if (span) play({ from: pageNo, only: true, span });
    },
    animatePage: (kind) => {
      change((d) => withPageAnimated(d, first.id, kind, page));
      if (!kind) return;
      const after = withPageAnimated(docNow.current, first.id, kind, page).pages[pageNo];
      const span = after ? comingInLook(after) : null;
      if (span) play({ from: pageNo, only: true, span });
    },
    timePage: (to) => {
      change(
        (d) => withPageTimed(d, first.id, to),
        to.seconds === undefined ? undefined : `${first.id}:seconds`,
      );
      if (!to.turn) return;
      const span = turnLook(withPageTimed(docNow.current, first.id, to), pageNo);
      if (span) play({ from: pageNo, span });
    },
    playPage: () => play({ from: pageNo, only: true }),
  };
  const canPlayNow = canPlay(doc);

  // ---------------------------------------------------------------- sound

  /**
   * Where each sound this design has had since it opened is: the one it came with, in storage, and any added here,
   * as the file itself. `null` is one whose file isn't there anymore.
   */
  const [soundSrcs, setSoundSrcs] = useState<ReadonlyMap<string, SoundSrc | null>>(() => {
    const came = (design.doc as unknown as DesignDoc).sound?.file;
    return new Map(came ? [[came, design.soundFile ?? null]] : []);
  });
  const soundId = doc.sound?.file;
  const soundMet = !soundId || soundSrcs.has(soundId);
  const soundSrc = soundId ? (soundSrcs.get(soundId) ?? null) : null;
  // A sound this window hasn't met (an earlier version brought back): where it's kept is asked once it's saved.
  useEffect(() => {
    if (!soundId || soundMet) return;
    let on = true;
    void (async () => {
      let src: SoundSrc | null = null;
      try {
        if (await flush()) {
          const now = unwrap(
            await apiBrowser().POST('/v1/queries/design.design.get', {
              body: { workspaceId, designId },
            }),
          );
          if ((now.doc as unknown as DesignDoc).sound?.file === soundId)
            src = now.soundFile ?? null;
        }
      } catch {
        // It stays unfound: the panel says so, and adding it again works.
      }
      if (on) setSoundSrcs((was) => new Map(was).set(soundId, src));
    })();
    return () => {
      on = false;
    };
  }, [designId, flush, soundId, soundMet, workspaceId]);
  const [addingSound, setAddingSound] = useState(false);
  const [findingBeat, setFindingBeat] = useState(false);
  const mayAddFiles = useCan('records.write');
  /**
   * A free video or song that couldn't be brought in: said at the foot of the screen for longer than most notes, as
   * the person may be watching the tile, and answered so the list can say it too.
   */
  const refusedStock = (why: string): string => {
    toast.error(why, { duration: 10_000 });
    return why;
  };
  /** How the sound plays: under Motion on the right, with nothing picked. */
  const showSoundPlays = () => {
    setEditingId(null);
    setPickedIds(NONE);
    setSide('motion');
    // Sound is at the foot of a long panel, so it's brought into view once the panel has drawn.
    window.setTimeout(() => {
      document
        .querySelector('[data-testid="design-sound-name"], [data-testid="design-sound-open"]')
        ?.scrollIntoView({ block: 'center' });
    }, 0);
  };
  const sound: SoundPanel = {
    now: doc.sound,
    gone: !!soundId && soundMet && !soundSrc,
    adding: addingSound,
    may: mayAddFiles,
    add: (file) => {
      setAddingSound(true);
      addSoundFile(workspaceId, designId, file)
        .then((got) => {
          setSoundSrcs((was) => new Map(was).set(got.sound.file, { blob: got.blob }));
          change((d) => withSound(d, got.sound));
          toast.success(
            got.sound.beat
              ? W.sound.addedWithBeat(got.sound.name, String(got.sound.beat.bpm))
              : W.sound.added(got.sound.name),
          );
        })
        .catch((err: unknown) =>
          toast.error(err instanceof SoundRefused ? err.message : W.sound.failed(file.name)),
        )
        .finally(() => setAddingSound(false));
    },
    // A slider dragged, or a time typed a digit at a time, is one change to undo.
    change: (to) => {
      const typed = (['volume', 'at', 'from', 'to', 'fadeIn', 'fadeOut'] as const).find(
        (k) => typeof to[k] === 'number',
      );
      change(
        (d) => withSoundChanged(d, to),
        typed ? `sound:${typed}` : to.beat ? 'sound:beat' : undefined,
      );
    },
    finding: findingBeat,
    findBeat: () => {
      const now = docNow.current.sound;
      if (!now || !soundSrc) return;
      setFindingBeat(true);
      soundBeat(soundSrc)
        .then((beat) => {
          // The sound may have been swapped or taken off while this one was listened to.
          if (docNow.current.sound?.file !== now.file) return;
          if (!beat) {
            toast.message(W.sound.beatNone(now.name));
            return;
          }
          change((d) => withSoundChanged(d, { beat }));
          toast.success(W.sound.beatFound(String(beat.bpm)));
        })
        .catch(() => toast.error(W.sound.beatCantListen(now.name)))
        .finally(() => setFindingBeat(false));
    },
    remove: () => {
      change((d) => withSound(d, null));
      toast.success(W.sound.removed);
    },
    // Free music (./stock.tsx): the worker keeps the song on the design, and it lands like one of the person's own.
    free: mayAddFiles
      ? {
          workspaceId,
          use: async (song) => {
            try {
              const out = await keepStock(workspaceId, designId, 'song', song.id);
              if (out.kind !== 'song') return refusedStock(W.stock.failed);
              let src: SoundSrc = { bucket: out.file.bucket, objectPath: out.file.objectPath };
              let beat: SoundBeat | null = null;
              try {
                // Its bytes, got once: it plays at once, and it's listened to for its beat before it lands, so
                // adding it is one step to undo.
                const type = soundKindOf(out.sound.name);
                src = { blob: new Blob([await soundBytes(src)], type ? { type } : {}) };
                beat = await soundBeat(src);
              } catch {
                // It's kept all the same: it plays from where it's kept, and Motion can find its beat later.
              }
              const sound: DesignSound = { ...out.sound, ...(beat ? { beat } : {}) };
              setSoundSrcs((was) => new Map(was).set(sound.file, src));
              change((d) => withSound(d, sound));
              toast.success(
                beat
                  ? W.sound.addedWithBeat(sound.name, String(beat.bpm))
                  : W.sound.added(sound.name),
              );
              return null;
            } catch (e) {
              return refusedStock(stockRefusal(e, W.stock.failed));
            }
          },
        }
      : undefined,
    open: () => setPanel('music'),
    plays: showSoundPlays,
  };
  // ---------------------------------------------------------------- video clips

  // Where this design's clips and their stills are kept, said before the page first draws them (./clip-files.ts).
  useState(() => noteClipFiles(design.clipFiles ?? []));
  const [addingClip, setAddingClip] = useState(false);
  /** The free video being brought in (./stock.tsx), by the library's id. */
  const [bringingClip, setBringingClip] = useState<string | null>(null);
  /** The clips this design holds, once each: what Videos offers to put on the page again. */
  // The clips to put on another page: never one whose file is gone, which would only add a gray box.
  const clipsHere = useMemo(() => clipsIn(doc).filter((c) => clipFileSrc(c.file)), [doc]);
  /**
   * A clip on the page that's showing: in a frame that's picked, or as a new thing. A page too short to show the
   * part of it that plays is made as long, in the same step. Answers how long the page shows now when it was made
   * longer, null when it wasn't, and false when the page is full.
   */
  /** Whether a clip has somewhere to go: a frame that's picked, or a page that isn't full. Says so when it hasn't. */
  const roomForClip = (): boolean => {
    const now = docNow.current;
    const at = pageAt(now, pageIdNow.current);
    if (frameToFill(pickedNow.current)) return true;
    if ((now.pages[at]?.layers.length ?? 0) < DESIGN_LIMITS.layers) return true;
    toast.error(W.full(DESIGN_LIMITS.layers));
    return false;
  };
  const putClip = (clip: DesignClip): number | null | false => {
    if (!roomForClip()) return false;
    const now = docNow.current;
    const at = pageAt(now, pageIdNow.current);
    const into = frameToFill(pickedNow.current);
    const own = pagePlays(now, at);
    const part = clipPlays(clip).seconds;
    const longer =
      part > own.seconds + 0.05
        ? Math.min(PAGE_SECONDS_MOST, Math.round((part + own.lead) * 100) / 100)
        : null;
    const layer = into ? null : newImage(page, clip);
    const pageId = pageIdNow.current;
    change((d) => {
      const frame = into ? thingIn(d, into) : null;
      const put = layer
        ? withLayers(d, [layer], pageId)
        : into && isFrame(frame)
          ? withLayerReplaced(d, into, frameFilled(frame, clip))
          : d;
      return longer === null ? put : withPageTimed(put, pageId, { seconds: longer });
    });
    if (layer) {
      setEditingId(null);
      setPickedIds([layer.id]);
    }
    return longer;
  };
  const clipAdding: ClipAdding = {
    adding: addingClip,
    may: mayAddFiles,
    add: (file) => {
      setAddingClip(true);
      addClipFile(workspaceId, designId, file)
        .then((clip) => {
          const longer = putClip(clip);
          if (longer === false) return;
          toast.success(
            longer === null
              ? W.clip.added(clip.name)
              : W.clip.addedLonger(clip.name, secondsShown(longer)),
          );
        })
        .catch((err: unknown) =>
          toast.error(err instanceof ClipRefused ? err.message : W.clip.failed(file.name)),
        )
        .finally(() => setAddingClip(false));
    },
    again: (clip) => {
      // Whole again: which part of it plays is each thing's own.
      const { start: _start, end: _end, again: _again, ...whole } = clip;
      putClip(whole);
    },
    bringing: bringingClip,
    bring: async (video) => {
      // One at a time, and nothing is copied in with nowhere to put it.
      if (bringingClip) return null;
      if (!roomForClip()) return W.full(DESIGN_LIMITS.layers);
      setBringingClip(video.id);
      try {
        const out = await keepStock(workspaceId, designId, 'video', video.id);
        if (out.kind !== 'video') return refusedStock(W.stock.failed);
        // Where the worker kept it and its still, said before the page draws it.
        noteClipFiles(out.files);
        const longer = putClip(out.clip);
        if (longer === false) return W.full(DESIGN_LIMITS.layers);
        toast.success(
          longer === null
            ? W.clip.added(out.clip.name)
            : W.clip.addedLonger(out.clip.name, secondsShown(longer)),
        );
        return null;
      } catch (err) {
        return refusedStock(stockRefusal(err, W.stock.failed));
      } finally {
        setBringingClip(null);
      }
    },
  };
  const clipPanel: ClipPanel = {
    gone: (clip) => !clipFileSrc(clip.file),
    // A time typed a digit at a time is one change to undo.
    change: (to) => {
      const id = pickedNow.current.length === 1 ? pickedNow.current[0]!.id : null;
      if (!id) return;
      const typed = to.start !== undefined ? 'start' : typeof to.end === 'number' ? 'end' : null;
      change(
        (d) => {
          const l = thingIn(d, id);
          return l?.kind === 'image' && l.picture.from === 'clip'
            ? withLayerChanged(d, id, { picture: clipChanged(l.picture, to) })
            : d;
        },
        typed ? `${id}:clip-${typed}` : undefined,
      );
    },
  };

  const stopPlaying = useCallback(() => {
    // The keys go back to the page, when the player had them: a look at one change leaves them where they were.
    if (document.activeElement?.closest('[data-testid="design-player"]')) holder.current?.focus();
    setPlaying(null);
  }, []);
  // Where the page is on screen just now, for the player laid over it: asked each time the page says it moved.
  const onScreen = playing ? (stage.current?.pageOnScreen() ?? null) : null;

  // ---------------------------------------------------------------- the timeline

  const [timePrefs, setTimePrefs] = useTimelinePrefs(userId, workspaceId);
  /** The moment that's playing, shared by the player and the timeline (./clock.ts). */
  const [clock] = useState(playClock);
  const playingNow = useRef(playing);
  playingNow.current = playing;
  const timeline: TimelineActions = {
    // As from Layers, a thing is picked on its own; and how it moves is what the timeline is about.
    pick: (id) => {
      setEditingId(null);
      setPickedIds([id]);
      setSide('motion');
    },
    showPage,
    // A change made along the timeline is to the design as it is, so whatever was playing is over.
    timeThing: (id, to, key, whole) => {
      setPlaying(null);
      change((d) => withMotion(d, [id], to), key, whole);
    },
    timeSound: (to, key, whole) => {
      setPlaying(null);
      change((d) => withSoundChanged(d, to), key, whole);
    },
    timePage: (id, seconds, key, whole) => {
      setPlaying(null);
      change((d) => withPageTimed(d, id, { seconds }), key, whole);
    },
    goTo: (t) => {
      const d = docNow.current;
      const along = timelineOf(d, 0);
      const index = pageAtTime(along, t);
      const now = playingNow.current;
      // The page that moment is on is the one shown, so the rows under the line are its things.
      const on = along.pages[index]!;
      if (on.id !== pageIdNow.current) {
        setEditingId(null);
        setPickedIds(NONE);
        setPageId(on.id);
      }
      // What's playing already has that moment in it: it goes there, and holds.
      if (now && !now.span && (now.only ? now.from === index : now.from <= index)) {
        clock.go(t - along.pages[now.from]!.from);
        return;
      }
      // Else the whole design is held at it, so the player's bar and the ruler say the same time.
      setEditingId(null);
      setCell(null);
      setMenu(null);
      plays.current += 1;
      const held = { from: 0, at: t, held: true, key: plays.current };
      // Known at once: the next move of a drag along the ruler comes before this is drawn.
      playingNow.current = held;
      setPlaying(held);
    },
    sound: () => {
      showSoundPlays();
      // With none yet, Music on the left is where one is added.
      if (!docNow.current.sound) setPanel('music');
    },
    close: () => setTimePrefs({ open: false }),
  };

  // ---------------------------------------------------------------- keys

  const root = useRef<HTMLDivElement>(null);
  const clipboard = useRef<readonly DesignLayer[]>([]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        typingIn(e.target) ||
        downloading ||
        emailing ||
        versions ||
        attaching ||
        onProduct ||
        resizing ||
        croppingId ||
        playing
      )
        return;
      // Keys pressed in the Assistant's panel or an open menu are theirs, not the page's.
      const from = e.target as Node | null;
      if (from && from !== document.body && !root.current?.contains(from)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') {
        e.preventDefault();
        step({ type: e.shiftKey ? 'redo' : 'undo' });
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        step({ type: 'redo' });
        return;
      }
      // Past undo and redo, a key pressed in the timeline is the timeline's: Delete there never removes a thing.
      if (from instanceof Element && from.closest('[data-testid="design-timeline"]')) return;
      if (mod && key === 'v' && clipboard.current.length) {
        e.preventDefault();
        addAll(copiesOfLayers(clipboard.current, page));
        return;
      }
      if (mod && key === 'a') {
        // Everything on the page that isn't locked.
        e.preventDefault();
        pickAll();
        return;
      }
      const now = thingsIn(docNow.current, liveIds);
      if (!now.length) return;
      if (mod && key === 'c') {
        clipboard.current = now;
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        copyPicked();
        return;
      }
      if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) ungroupPicked();
        else groupPicked();
        return;
      }
      if (e.key === 'Escape') {
        setPickedIds(NONE);
        return;
      }
      // A locked thing stays as it is: the keys act on the rest.
      const free = now.filter((l) => !l.locked);
      if (!free.length) return;
      // Enter types over the words that are picked, or in a picked table's first cell: from the page itself, never
      // from a button it would press.
      if (
        e.key === 'Enter' &&
        !mod &&
        now.length === 1 &&
        (now[0]!.kind === 'text' || now[0]!.kind === 'table')
      ) {
        const on = e.target as Node | null;
        if (on === document.body || (on && holder.current?.contains(on))) {
          e.preventDefault();
          if (now[0]!.kind === 'table') setCell({ id: now[0]!.id, row: 0, col: 0 });
          else setEditingId(now[0]!.id);
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const gone = free.map((l) => l.id);
        change((d) => withoutLayers(d, gone));
        setPickedIds((was) => was.filter((id) => !gone.includes(id)));
        return;
      }
      // On the right side's two tabs the arrow keys go from one tab to the other, and nothing on the page moves.
      if (from instanceof Element && from.closest('[data-testid="design-side-tabs"]')) return;
      const by = e.shiftKey ? 10 : 1;
      const move: Record<string, [number, number]> = {
        ArrowLeft: [-by, 0],
        ArrowRight: [by, 0],
        ArrowUp: [0, -by],
        ArrowDown: [0, by],
      };
      const d = move[e.key];
      if (d) {
        e.preventDefault();
        const ids = free.map((l) => l.id);
        change(
          (was) =>
            withLayersChanged(
              was,
              Object.fromEntries(
                thingsIn(was, ids).map((l) => {
                  // One held a way stays put that way.
                  const go = heldMove(l, d[0], d[1]);
                  return [l.id, { x: tidy(l.x + go.dx), y: tidy(l.y + go.dy) }];
                }),
              ),
            ),
          `${ids.join(',')}:nudge`,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    addAll,
    attaching,
    change,
    copyPicked,
    croppingId,
    downloading,
    emailing,
    groupPicked,
    liveIds,
    onProduct,
    page,
    pickAll,
    playing,
    resizing,
    ungroupPicked,
    versions,
  ]);

  // ---------------------------------------------------------------- the right-click menu

  const pageMenu: PageMenuActions = {
    copy: copyPicked,
    remove: removePicked,
    group: groupPicked,
    ungroup: ungroupPicked,
    canGroup: props.canGroup,
    canUngroup: props.canUngroup,
    lock: lockPicked,
    order: props.order,
    canOrder: props.canOrder,
    paste: () => addAll(copiesOfLayers(clipboard.current, page)),
    canPaste: clipboard.current.length > 0,
    pickAll,
  };
  const closeMenu = useCallback(() => {
    setMenu(null);
    // The page gets the keys back.
    holder.current?.focus({ preventScroll: true });
  }, []);

  // ---------------------------------------------------------------- typing over words

  const typing = useRef<HTMLTextAreaElement>(null);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (!editing) return;
    setTyped(editing.text);
    const el = typing.current;
    if (!el) return;
    el.focus();
    el.select();
    // Only as words start being typed over: not again with every letter.
  }, [editingId]);
  useEffect(() => {
    const el = typing.current;
    if (!el || !editing) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [typed, editing, zoom]);
  const doneTyping = useCallback(() => {
    const id = editingId;
    if (!id) return;
    setEditingId(null);
    if (!typed.trim()) {
      change((d) => withoutLayer(d, id));
      setPickedIds(NONE);
    } else change((d) => withLayerChanged(d, id, { text: typed.slice(0, DESIGN_LIMITS.text) }));
  }, [change, editingId, typed]);
  const at = editing ? stage.current?.screenOf(editing.id) : null;
  const typingStyle: CSSProperties | undefined =
    editing && at
      ? {
          left: at.left,
          top: at.top,
          width: editing.width * at.zoom,
          transform: `rotate(${editing.rotation}deg)`,
          fontFamily: `"${editing.font}", sans-serif`,
          fontSize: editing.size * at.zoom,
          fontWeight: editing.weight,
          fontStyle: editing.italic ? 'italic' : 'normal',
          textDecoration: editing.underline ? 'underline' : 'none',
          lineHeight: editing.lineHeight,
          letterSpacing: `${editing.spacing}em`,
          textAlign: editing.align,
          color: editing.color,
        }
      : undefined;

  // ---------------------------------------------------------------- typing in a table's cell

  const cellBox = useRef<HTMLTextAreaElement>(null);
  const cellWords = inCell && typingTable ? typingTable.cells[inCell.row]![inCell.col]! : '';
  useEffect(() => {
    const el = cellBox.current;
    if (!inCell || !el) return;
    el.focus({ preventScroll: true });
    el.select();
    // Only as a cell starts being typed in: not again with every letter.
  }, [inCell?.id, inCell?.row, inCell?.col]);
  useEffect(() => {
    const el = cellBox.current;
    if (!el || !inCell) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [cellWords, inCell, zoom, typingTable]);
  /** Typing in the cell is over: the page gets the keys back, with the table still picked. */
  const doneCell = useCallback(() => {
    setCell(null);
    holder.current?.focus({ preventScroll: true });
  }, []);
  const setCells = useCallback(
    (id: string, next: (table: TableLayer) => readonly (readonly string[])[], key?: string) =>
      change((d) => {
        const l = thingIn(d, id);
        return l?.kind === 'table' ? withLayerChanged(d, id, { cells: next(l) }) : d;
      }, key),
    [change],
  );
  // Where the cell is on screen, worked out from the table as it is now, so the box to type in is never a letter
  // behind: its columns move as its words are typed.
  const cellLaid =
    inCell && typingTable ? tableLaid(typingTable, typingTable.width, typingTable.height) : null;
  const cellAt = inCell ? stage.current?.screenOf(inCell.id) : null;
  const cellStyle = (() => {
    if (!inCell || !typingTable || !cellLaid || !cellAt) return null;
    const box = tableCellBox(cellLaid, inCell.row, inCell.col);
    const turn = (typingTable.rotation * Math.PI) / 180;
    const bold = tableBold(typingTable, inCell.row, inCell.col);
    const frame: CSSProperties = {
      left: cellAt.left + (box.x * Math.cos(turn) - box.y * Math.sin(turn)) * cellAt.zoom,
      top: cellAt.top + (box.x * Math.sin(turn) + box.y * Math.cos(turn)) * cellAt.zoom,
      width: box.width * cellAt.zoom,
      height: box.height * cellAt.zoom,
      transform: `rotate(${typingTable.rotation}deg)`,
    };
    const words: CSSProperties = {
      fontFamily: `"${typingTable.font}", sans-serif`,
      fontSize: cellLaid.size * cellAt.zoom,
      fontWeight: chartWeights(typingTable.font)[bold ? 1 : 0],
      lineHeight: cellLaid.line / cellLaid.size,
      textAlign: tableAlign(typingTable, inCell.col),
      color: tableInk(typingTable, inCell.row),
      paddingInline: cellLaid.pad * cellAt.zoom,
    };
    return { frame, words };
  })();

  // ---------------------------------------------------------------- the name, and leaving

  const rename = async () => {
    const next = name.trim();
    if (!next) {
      setName(savedName.current);
      return;
    }
    if (next === savedName.current) return;
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/design.design.rename', {
          body: { workspaceId, designId, name: next },
        }),
      );
      savedName.current = next;
      setName(next);
    } catch (e) {
      setName(savedName.current);
      toast.error(e instanceof ApiError ? errorMessage(e) : W.renameFailed);
    }
  };

  const backHref = design.template
    ? templatesHref(workspaceId, { yours: true })
    : designHref(workspaceId);
  const leave = async () => {
    await flush();
    router.push(backHref);
    router.refresh();
  };

  // ---------------------------------------------------------------- the Assistant, beside the editor

  const a = useAssistant();
  const beside = a.open && a.docked;
  // Its panel takes 400 px: on a smaller screen the left panel folds away, to leave the page room.
  useEffect(() => {
    if (beside && window.innerWidth < 1500) setPanel(null);
  }, [beside]);

  // What isn't saved yet is saved as the Assistant starts on a question, so its change is made to the page as it is.
  useEffect(() => {
    if (a.running) void saveNow();
  }, [a.running, saveNow]);

  /** A drawing saved from outside this window, shown in place of the one here. */
  const take = useCallback(
    (back: { doc: DesignDoc; revision: number }, how: 'replace' | 'take') => {
      saved.current = { doc: back.doc, revision: back.revision };
      refused.current = null;
      setRefusal(null);
      setSave('saved');
      setEditingId(null);
      step({ type: how, doc: back.doc });
      void keepPicture(back.doc, back.revision);
    },
    [keepPicture],
  );

  /**
   * Reads the design again after the Assistant did something, and shows what changed: its drawing, its name, or that
   * it's gone. With changes here not saved yet the drawing is left alone: the save says it changed elsewhere, and
   * offers a reload.
   */
  const catching = useRef<'no' | 'yes' | 'again'>('no');
  const catchUp = useCallback(async () => {
    if (catching.current !== 'no') {
      catching.current = 'again';
      return;
    }
    do {
      catching.current = 'yes';
      try {
        const now = unwrap(
          await apiBrowser().POST('/v1/queries/design.design.get', {
            body: { workspaceId, designId },
          }),
        );
        // Where any clip it has by now is kept, before the page draws it.
        noteClipFiles(now.clipFiles ?? []);
        if (now.name !== savedName.current) {
          savedName.current = now.name;
          setName(now.name);
          toast.success(W.assistant.renamed(now.name));
        }
        if (
          now.revision !== saved.current.revision &&
          docNow.current === saved.current.doc &&
          !saving.current
        ) {
          take(
            {
              // A page of it that says no size is the design's size as it is now.
              doc: withSizesSaid(now.doc as unknown as DesignDoc, {
                sizeKey: now.sizeKey,
                unit: now.unit,
                width: now.width,
                height: now.height,
              }),
              revision: now.revision,
            },
            'take',
          );
          toast.success(W.assistant.changed);
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          toast.message(W.assistant.gone);
          router.push(backHref);
          router.refresh();
        }
        // Anything else: the next save says so if the design moved on.
      }
    } while ((catching.current as string) === 'again');
    catching.current = 'no';
  }, [backHref, designId, router, take, workspaceId]);

  // Each thing the Assistant finishes while the editor is open: the ones done before it opened are left alone.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const done = Object.entries(a.calls)
      .filter(
        ([, c]) =>
          (c.status === 'done' || c.status === 'confirmed') &&
          (!c.tool || c.tool.startsWith('design_')),
      )
      .map(([id]) => id);
    if (!seen.current) {
      seen.current = new Set(done);
      return;
    }
    const fresh = done.filter((id) => !seen.current!.has(id));
    if (!fresh.length) return;
    for (const id of fresh) seen.current.add(id);
    void catchUp();
  }, [a.calls, catchUp]);

  const status =
    save === 'saving'
      ? W.saving
      : save === 'saved'
        ? W.saved
        : save === 'unsaved'
          ? W.unsaved
          : W.saveFailed;

  return (
    <div
      ref={root}
      className={cn(
        'fixed inset-y-0 left-0 z-40 flex flex-col bg-bg text-text',
        // The Assistant's panel, docked, keeps its 400 px beside the editor.
        beside ? 'right-[400px]' : 'right-0',
      )}
      data-testid="design-editor"
      data-beside-assistant={beside || undefined}
    >
      <p className="m-auto max-w-[340px] px-6 text-center text-[15px] text-text-2 md:hidden">
        {W.tooNarrow}
      </p>
      <header className="@container hidden h-14 flex-none items-center gap-2 border-b border-border bg-card px-3 md:flex">
        <button
          type="button"
          onClick={() => void leave()}
          className="flex h-8 items-center gap-1 rounded-control px-2 text-[13.5px] font-medium text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          data-testid="design-back"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          {design.template ? DESIGN_WORDS.templates.title : W.back}
        </button>
        <span className="h-5 w-px bg-border" aria-hidden />
        <input
          aria-label={W.nameLabel}
          value={name}
          maxLength={DESIGN_LIMITS.name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void rename()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              setName(savedName.current);
              e.currentTarget.blur();
            }
          }}
          className="h-8 w-[min(280px,26vw)] min-w-0 rounded-control border border-transparent bg-transparent px-2 text-[14px] font-semibold text-text hover:border-border-strong focus:border-accent focus:bg-card focus:outline-none focus:ring-[3px] focus:ring-ring"
          data-testid="design-name"
        />
        {design.template ? (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11.5px] font-medium text-accent-text">
            {DESIGN_WORDS.templates.badge}
          </span>
        ) : null}
        <span
          className={cn('text-[12.5px]', save === 'failed' ? 'text-danger-text' : 'text-text-3')}
          role="status"
          data-testid="design-save-state"
          data-state={save}
        >
          {save === 'conflict' ? '' : status}
        </span>
        {save === 'failed' ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              refused.current = null;
              void saveNow();
            }}
            data-testid="design-save-again"
          >
            {W.tryAgain}
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            label={W.undo}
            disabled={!state.past.length}
            onClick={() => step({ type: 'undo' })}
            testId="design-undo"
          >
            <Undo2 className="h-4 w-4" aria-hidden />
          </IconButton>
          <IconButton
            label={W.redo}
            disabled={!state.future.length}
            onClick={() => step({ type: 'redo' })}
            testId="design-redo"
          >
            <Redo2 className="h-4 w-4" aria-hidden />
          </IconButton>
          <span className="mx-1.5 h-5 w-px bg-border" aria-hidden />
          <IconButton
            label={W.zoomOut}
            onClick={() => stage.current?.setZoom(zoomStep(zoom, 'out'))}
            testId="design-zoom-out"
          >
            <Minus className="h-4 w-4" aria-hidden />
          </IconButton>
          <span
            className="w-11 text-center text-[12.5px] tabular-nums text-text-2"
            data-testid="design-zoom"
          >
            {Math.round(zoom * 100)}%
          </span>
          <IconButton
            label={W.zoomIn}
            onClick={() => stage.current?.setZoom(zoomStep(zoom, 'in'))}
            testId="design-zoom-in"
          >
            <Plus className="h-4 w-4" aria-hidden />
          </IconButton>
          <IconButton
            label={W.zoomFit}
            pressed={fit}
            onClick={() => stage.current?.zoomToFit()}
            testId="design-zoom-fit"
          >
            <Maximize className="h-4 w-4" aria-hidden />
          </IconButton>
          <span className="mx-1.5 h-5 w-px bg-border" aria-hidden />
          {design.motion === true ? (
            <Button
              size="sm"
              variant="ghost"
              aria-label={W.timeline.open}
              aria-pressed={timePrefs.open}
              title={timePrefs.open ? W.timeline.hide : W.timeline.openTitle}
              className={cn(timePrefs.open && 'bg-card-2 text-text')}
              onClick={() => setTimePrefs({ open: !timePrefs.open })}
              data-testid="design-timeline-toggle"
            >
              <ChartNoAxesGantt className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden @[1040px]:inline">{W.timeline.open}</span>
            </Button>
          ) : null}
          {design.motion === true ? (
            <Button
              size="sm"
              variant="secondary"
              className="mr-1.5"
              aria-label={W.motion.playTitle}
              title={canPlayNow ? W.motion.playTitle : W.motion.playNothing}
              disabled={!canPlayNow}
              onClick={() => play({ from: pageNo })}
              data-testid="design-play"
            >
              <Play className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden @[1040px]:inline">{W.motion.play}</span>
            </Button>
          ) : null}
          {a.enabled ? (
            <button
              type="button"
              onClick={a.toggle}
              aria-pressed={a.open}
              aria-keyshortcuts={a.shortcut?.aria}
              aria-label={W.assistant.open}
              title={a.shortcut ? `${W.assistant.open} (${a.shortcut.title})` : W.assistant.open}
              className={cn(
                'mr-1.5 flex h-8 flex-none items-center gap-1.5 rounded-control border px-2 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                a.open
                  ? 'border-transparent bg-accent-soft text-accent-text'
                  : 'border-border bg-card text-text-2 hover:bg-card-2 hover:text-text',
              )}
              data-testid="design-ask"
            >
              <AssistantMark size={18} />
              <span className="hidden @[1180px]:inline">{W.assistant.open}</span>
            </button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            className="mr-1.5"
            aria-label={DESIGN_WORDS.email.open}
            title={DESIGN_WORDS.email.open}
            onClick={() => {
              setEditingId(null);
              setEmailing(true);
            }}
            data-testid="design-make-email"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden @[900px]:inline">{DESIGN_WORDS.email.open}</span>
          </Button>
          <Button
            size="sm"
            aria-label={W.download}
            title={W.download}
            onClick={() => {
              setEditingId(null);
              setDownloading(true);
            }}
            data-testid="design-download"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden @[900px]:inline">{W.download}</span>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={W.more}
              title={W.more}
              className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-control text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              data-testid="design-editor-more"
            >
              <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={() => {
                  setEditingId(null);
                  setVersions(true);
                }}
                data-testid="design-versions"
              >
                <HistoryIcon className="h-4 w-4" aria-hidden />
                {DESIGN_WORDS.versions.open}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  setEditingId(null);
                  setResizing('all');
                }}
                data-testid="design-resize"
              >
                <Maximize2 className="h-4 w-4" aria-hidden />
                {DESIGN_WORDS.resize.action}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  setEditingId(null);
                  setOnProduct(true);
                }}
                data-testid="design-mockup"
              >
                <Shirt className="h-4 w-4" aria-hidden />
                {DESIGN_WORDS.mockup.open}
              </DropdownMenuItem>
              {design.template ? null : (
                <DropdownMenuItem
                  onSelect={() => {
                    setEditingId(null);
                    setAttaching(true);
                  }}
                  data-testid="design-attach"
                >
                  <UserPlus className="h-4 w-4" aria-hidden />
                  {DESIGN_WORDS.attach.open}
                </DropdownMenuItem>
              )}
              {design.template ? null : (
                <DropdownMenuItem
                  onSelect={() => {
                    setEditingId(null);
                    setMany(true);
                  }}
                  data-testid="design-many"
                >
                  <Users className="h-4 w-4" aria-hidden />
                  {DESIGN_WORDS.many.open}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {save === 'conflict' || (save === 'failed' && refusal) ? (
        <div
          className="hidden flex-none items-center justify-between gap-3 border-b border-border bg-danger-soft px-4 py-2 text-[13px] text-danger-text md:flex"
          role="alert"
          data-testid="design-save-refusal"
        >
          <span>{refusal}</span>
          {save === 'conflict' ? (
            <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
              {W.reload}
            </Button>
          ) : null}
        </div>
      ) : design.template ? (
        <p className="hidden flex-none border-b border-border bg-accent-soft px-4 py-1.5 text-[12.5px] text-accent-text md:block">
          {DESIGN_WORDS.templates.changing}
        </p>
      ) : null}

      <div className="hidden min-h-0 flex-1 md:flex">
        <Rail
          workspaceId={workspaceId}
          open={panel}
          onOpen={setPanel}
          canGraphics={design.graphics === true}
          canFrames={design.frames === true}
          canCharts={design.charts === true}
          canTables={design.tables === true}
          clips={design.clips === true ? clipAdding : undefined}
          clipsHere={clipsHere}
          sound={design.sound === true ? sound : undefined}
          intoFrame={frameToFill(pickedAll) !== null}
          kit={kit}
          layers={first.layers}
          picked={picked}
          pickedIds={pickedIds}
          actions={rail}
          ai={aiPictures}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-card-2">
            <div
              ref={holder}
              tabIndex={0}
              className="absolute inset-0 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring"
              role="application"
              aria-label={W.pageLabel}
              // The menu key (or Shift+F10) on the page itself: a right-click is the page's own (./stage.ts).
              onContextMenu={(e) => {
                if (e.target !== e.currentTarget) return;
                e.preventDefault();
                const edge = e.currentTarget.getBoundingClientRect();
                setEditingId(null);
                setMenu({ x: edge.left + edge.width / 2, y: edge.top + edge.height / 2 });
              }}
              data-testid="design-page"
            />
            {editing && typingStyle ? (
              <textarea
                ref={typing}
                value={typed}
                aria-label={W.typeHere}
                placeholder={W.typeHere}
                spellCheck
                rows={1}
                maxLength={DESIGN_LIMITS.text}
                onChange={(e) => setTyped(e.target.value)}
                onBlur={doneTyping}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') e.currentTarget.blur();
                }}
                className="absolute m-0 origin-top-left resize-none overflow-hidden whitespace-pre-wrap break-words border-0 bg-transparent p-0 outline outline-[1.5px] outline-accent"
                style={typingStyle}
                data-testid="design-typing"
              />
            ) : null}
            {inCell && typingTable && cellStyle ? (
              <div
                className="absolute flex origin-top-left items-center outline outline-[1.5px] outline-accent"
                style={cellStyle.frame}
              >
                <textarea
                  ref={cellBox}
                  value={cellWords}
                  aria-label={W.panel.tableCell(inCell.row + 1, inCell.col + 1)}
                  spellCheck
                  rows={1}
                  maxLength={TABLE_CELL_MOST}
                  onChange={(e) => {
                    const words = e.target.value.replace(/\s*\n\s*/g, ' ');
                    const { id, row, col } = inCell;
                    setCells(
                      id,
                      (t) => tableWithCell(t.cells, row, col, words),
                      `${id}:cell:${row}:${col}`,
                    );
                  }}
                  onPaste={(e) => {
                    // Rows copied from a spreadsheet fill the cells from this one on, and the table grows to hold them.
                    const block = tableFromText(e.clipboardData.getData('text'));
                    if (!block) return;
                    e.preventDefault();
                    const { id, row, col } = inCell;
                    setCells(id, (t) => tablePasted(t.cells, row, col, block));
                  }}
                  onBlur={() => setCell((now) => (now === inCell ? null : now))}
                  onKeyDown={(e) => {
                    const { id, row, col } = inCell;
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      doneCell();
                    } else if (e.key === 'Tab') {
                      // On to the next cell, or back to the one before. Past the last cell, a new row to type in.
                      e.preventDefault();
                      const next = tableNext(typingTable.cells, row, col, e.shiftKey);
                      const { rows } = tableSize(typingTable.cells);
                      if (next) setCell({ id, row: next[0], col: next[1] });
                      else if (!e.shiftKey && rows < TABLE_ROWS_MOST) {
                        setCells(id, (t) => tableWithRow(t.cells, t.cells.length));
                        setCell({ id, row: rows, col: 0 });
                      }
                    } else if (e.key === 'Enter') {
                      // Down a row, as in a spreadsheet; done after the last.
                      e.preventDefault();
                      if (row + 1 < typingTable.cells.length) setCell({ id, row: row + 1, col });
                      else doneCell();
                    }
                  }}
                  className="m-0 w-full resize-none overflow-hidden whitespace-pre-wrap break-words border-0 bg-transparent py-0 outline-none"
                  style={cellStyle.words}
                  data-testid="design-table-typing"
                />
              </div>
            ) : null}
            {playing && onScreen ? (
              <FilmPlayer
                key={playing.key}
                doc={doc}
                page={page}
                place={onScreen}
                playing={playing}
                sound={
                  doc.sound && soundSrc
                    ? { sound: doc.sound, src: soundSrc, before: secondsBefore(doc, playing.from) }
                    : null
                }
                clock={clock}
                onDone={stopPlaying}
              />
            ) : null}
            {lined ? (
              <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-toast-bg px-3 py-1 text-[12.5px] text-toast-text shadow-2">
                {lined}
              </span>
            ) : null}
          </div>
          {timePrefs.open && design.motion === true ? (
            <Timeline
              doc={doc}
              pageNo={pageNo}
              pickedIds={pickedIds}
              playing={playing ? { before: secondsBefore(doc, playing.from) } : null}
              clock={clock}
              canSound={design.sound === true}
              soundSrc={soundSrc}
              snap={timePrefs.snap}
              onSnap={(snap) => setTimePrefs({ snap })}
              actions={timeline}
            />
          ) : null}
          <PagesStrip
            doc={doc}
            page={page}
            showing={pageNo}
            fontsTick={fontsTick}
            actions={pages}
          />
        </div>
        <SidePanel
          tab={side}
          onTab={setSide}
          look={
            <PropsPanel
              layer={picked}
              several={pickedAll.length > 1 ? pickedAll.length : 0}
              block={blockNow}
              background={first.background}
              backgroundFollows={!!first.backgroundFrom}
              brandColor={kit.color}
              moreColors={kit.moreColors}
              brandFont={brandFont}
              headingFont={headingFont}
              unit={shownUnit}
              ownUnit={unit}
              size={sizeWords(size)}
              sizeIn={
                shownUnit === unit
                  ? null
                  : W.panel.pageIn(
                      shownLength(page.width, shownUnit),
                      shownLength(page.height, shownUnit),
                      shownUnit,
                    )
              }
              sizes={sizes.length}
              ai={ai}
              cutOut={
                cutOutFrom && pickedId && aiPictures.can?.cutout
                  ? { busy: aiPictures.cutting(pickedId), stopped: aiPictures.can.stopped }
                  : null
              }
              canCurve={design.curvedWords === true}
              canFrames={design.frames === true}
              canThreeD={design.threeD === true}
              cell={inCell && picked?.id === inCell.id ? inCell : null}
              actions={props}
            />
          }
          motion={
            design.motion === true ? (
              <MotionPanel
                page={first}
                plays={pagePlays(doc, pageNo).seconds}
                last={pageNo === doc.pages.length - 1}
                total={filmSeconds(doc)}
                picked={pickedAll}
                actions={motion}
                sound={design.sound === true ? sound : undefined}
                clip={design.clips === true ? clipPanel : undefined}
              />
            ) : null
          }
        />
      </div>

      <PageMenu
        at={menu}
        picked={pickedAll.length}
        locked={pickedAll.length > 0 && pickedAll.every((l) => l.locked)}
        onClose={closeMenu}
        actions={pageMenu}
      />
      <DownloadDialog
        open={downloading}
        onOpenChange={setDownloading}
        workspaceId={workspaceId}
        name={name.trim() || savedName.current}
        size={size}
        sizeWords={sizes.length > 1 ? DESIGN_WORDS.resize.mixed : sizeWords(size)}
        page={page}
        doc={doc}
        showing={pageNo}
        canKeep={kit.canChangeKit}
        video={design.motion === true}
        soundSrc={soundSrc}
      />
      <MockupDialog
        open={onProduct}
        onOpenChange={setOnProduct}
        workspaceId={workspaceId}
        name={name.trim() || savedName.current}
        size={size}
        page={page}
        doc={doc}
        showing={pageNo}
        canKeep={kit.canChangeKit}
        brandColor={kit.color}
        moreColors={kit.moreColors}
      />
      <MakeEmailDialog
        open={emailing}
        onOpenChange={setEmailing}
        workspaceId={workspaceId}
        name={name.trim() || savedName.current}
        doc={onePage(doc, pageNo)}
        page={page}
        website={kit.business.website}
      />
      <VersionsDialog
        open={versions}
        onOpenChange={setVersions}
        workspaceId={workspaceId}
        designId={designId}
        name={name.trim() || savedName.current}
        page={page}
        timeZone={kit.timeZone}
        flush={flush}
        onRestored={(back) => {
          setPickedIds(NONE);
          setPageId(back.doc.pages[0]!.id);
          take(back, 'replace');
        }}
      />
      <CropDialog
        layer={cropping}
        onClose={() => setCroppingId(null)}
        onCrop={(to) => {
          if (croppingId) cropTo(croppingId, to);
          setCroppingId(null);
        }}
      />
      <AttachDialog
        open={attaching}
        onOpenChange={setAttaching}
        workspaceId={workspaceId}
        designId={designId}
        name={name.trim() || savedName.current}
        pages={doc.pages.length}
        blanks={attaching && blanksIn(doc).length > 0}
        flush={flush}
      />
      <ManyDialog
        open={many}
        onOpenChange={setMany}
        workspaceId={workspaceId}
        designId={designId}
        name={name.trim() || savedName.current}
        size={size}
        page={page}
        doc={doc}
        flush={flush}
      />
      <ResizeDialog
        open={!!resizing}
        onOpenChange={(o) => setResizing(o ? 'all' : false)}
        workspaceId={workspaceId}
        designId={designId}
        size={size}
        doc={doc}
        showing={pageNo}
        start={resizing === 'one' ? 'one' : 'all'}
        here={design.pageSizes === true}
        flush={flush}
        onChange={(to, onlyThisPage) => {
          setEditingId(null);
          change((d) =>
            withPagesSized(d, opened, to, onlyThisPage ? pageAt(d, pageIdNow.current) : null),
          );
        }}
      />
    </div>
  );
}

function IconButton({
  label,
  disabled,
  pressed,
  onClick,
  testId,
  children,
}: {
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  onClick: () => void;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-control text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
        pressed && 'bg-card-2 text-text',
      )}
      data-testid={testId}
    >
      {children}
    </button>
  );
}
