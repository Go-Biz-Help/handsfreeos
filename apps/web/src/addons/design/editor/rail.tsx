'use client';
/**
 * The editor's left side (docs/designstudio.md, "The editor"): a rail of what can go on the page, and the panel each
 * opens. Words (a heading, a subheading, body words, and the business's own details), Pictures (Your pictures, with
 * uploading and Make a picture for people who may, and Free photos where they're on), Shapes (a box, a circle, a line
 * and the drawn ones, each a tile of its own outline), Icons, Graphics (seals, ribbons, dividers, backdrops, doodles
 * and borders, each a tile of its own drawing), Frames (shapes that hold a picture, and photo grids of them), Charts
 * and Tables (each kind and each ready-made table a tile of its own small picture), QR code, Brand kit (the logo,
 * color and font), and Layers (what's on the page, the front first, each with a lock). Videos adds a clip and Music
 * the design's sound (./music-panel.tsx), each with a free list where one is set up. How things move is on the right,
 * under Motion (./side.tsx).
 */
import { blankTag, DESIGN_BLANKS, MAILING_ADDRESS } from '@hfos/core/addons/design/blanks';
import { brandHeadingFontOf } from '@hfos/core/addons/design/brand';
import type { DesignClip } from '@hfos/core/addons/design/clips';
import { secondsShown } from '@hfos/core/addons/design/film';
import {
  layerName,
  QR_LINK_MOST,
  startingFont,
  type BrandFontRole,
  type DesignLayer,
  type DesignPicture,
} from '@hfos/core/addons/design/doc';
import {
  CHART_KINDS,
  CHART_NAMES,
  CHART_USES,
  chartTile,
  isOneNumber,
  type ChartKind,
} from '@hfos/core/addons/design/charts';
import { TABLE_LOOKS, tableTile, type TableLookKey } from '@hfos/core/addons/design/drawn-tables';
import {
  FRAME_STARTERS,
  frameStarterName,
  PHOTO_GRIDS,
  type FrameStarter,
} from '@hfos/core/addons/design/frames';
import {
  DESIGN_GRAPHIC_GROUP_NAMES,
  DESIGN_GRAPHIC_GROUPS,
  findDesignGraphics,
  graphicInks,
  graphicTile,
  type DesignGraphicGroup,
} from '@hfos/core/addons/design/graphics';
import {
  DESIGN_ICON_GROUP_NAMES,
  DESIGN_ICON_GROUPS,
  findDesignIcons,
  ICON_GRID,
  ICON_LINE,
  type DesignIconGroup,
} from '@hfos/core/addons/design/icons';
import {
  STOCK_LIBRARY,
  STOCK_LIBRARY_HREF,
  STOCK_SHAPE_NAMES,
  STOCK_SHAPES,
  stockPhotoByHref,
  stockPhotoSrc,
  type DesignPhotosSearchOutput,
  type StockPhotoFound,
  type StockShape,
} from '@hfos/core/addons/design/photos';
import { newLookText, WORD_LOOKS, type WordLookKey } from '@hfos/core/addons/design/looks';
import type { StockVideoFound } from '@hfos/core/addons/design/stock';
import { drawnShape, shapePath } from '@hfos/core/addons/design/shapes';
import {
  DESIGN_BLUE,
  qrLinkOf,
  SHAPE_STARTERS,
  TEXT_STARTERS,
  type ShapeStarter,
  type TextStarter,
} from '@hfos/core/addons/design/things';
import { DESIGN_REFUSALS, DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { PICTURE_UPLOAD_AT_ONCE, type PictureRow } from '@hfos/core';
import {
  ChartColumn,
  Circle,
  Group,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Lock,
  LockOpen,
  Minus,
  Music,
  Palette,
  QrCode,
  Shapes,
  Square,
  SquareRoundCorner,
  Star,
  Sticker,
  Table as TableIcon,
  Type,
  Upload,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';
import { useFocusOnOpen } from '@/lib/focus-on-open';
import { logoSrc, pictureSrc } from '@/lib/look';
import { PICTURE_ACCEPT, pictureActions } from '@/lib/picture-actions';
import { cn } from '@/lib/utils';
import type { DesignKit } from '../types';
import { MakePicture, type AiPictures } from './ai-pictures';
import { CLIP_ACCEPT, useClipStill } from './clip';
import type { SoundPanel } from './motion-panel';
import { MusicPanel } from './music-panel';
import { useWordsShots } from './shots';
import { askFreeStart, FreeVideos, rememberedOn, rememberOn, useFreeStart } from './stock';

const W = DESIGN_WORDS.editor;
const C = W.clip;

export const RAIL = [
  'words',
  'pictures',
  'videos',
  'music',
  'shapes',
  'icons',
  'graphics',
  'frames',
  'charts',
  'tables',
  'qr',
  'kit',
  'layers',
] as const;
export type RailKey = (typeof RAIL)[number];

const RAIL_ICONS: Readonly<Record<RailKey, LucideIcon>> = {
  words: Type,
  pictures: ImageIcon,
  videos: Video,
  music: Music,
  shapes: Shapes,
  icons: Star,
  graphics: Sticker,
  frames: LayoutDashboard,
  charts: ChartColumn,
  tables: TableIcon,
  qr: QrCode,
  kit: Palette,
  layers: Layers,
};
/** The four plain shapes' pictures; a drawn shape's tile is drawn from its own outline. */
const SHAPE_ICONS: Readonly<Partial<Record<ShapeStarter, LucideIcon>>> = {
  rect: Square,
  rounded: SquareRoundCorner,
  ellipse: Circle,
  line: Minus,
};
const TEXT_LOOK: Readonly<Record<TextStarter, string>> = {
  heading: 'text-[19px] font-bold leading-tight',
  subheading: 'text-[15px] font-semibold',
  body: 'text-[13px]',
};
const TEXT_WORDS: Readonly<Record<TextStarter, { add: string; text: string }>> = {
  heading: { add: W.words.heading, text: W.words.headingText },
  subheading: { add: W.words.subheading, text: W.words.subheadingText },
  body: { add: W.words.body, text: W.words.bodyText },
};

export interface RailActions {
  addText(kind: TextStarter, text: string): void;
  /** Words in a ready-made look, saying its own sample. */
  addLook(key: WordLookKey): void;
  addShape(kind: ShapeStarter): void;
  /** A picture chosen: into the frame that's picked, or onto the page as a new picture. */
  addPicture(picture: DesignPicture): void;
  /** An empty frame, and a photo grid of them by its key. */
  addFrame(kind: FrameStarter): void;
  addGrid(key: string): void;
  /** One of the brand kit's more logos, put down as it is. */
  addMoreLogo(logo: { path: string; width: number; height: number }): void;
  addIcon(icon: string): void;
  addGraphic(key: string): void;
  /** A chart of a kind, with a few numbers to type over. */
  addChart(kind: ChartKind): void;
  /** A table in a ready-made look, with a few words to type over. */
  addTable(look: TableLookKey): void;
  addQr(link: string): void;
  /** One of the brand kit's colors on what's picked: its main color follows the kit, the others are kept as picked. */
  useKitColor(color: string): void;
  /** The brand kit's font, or its heading font, on the words picked. */
  useBrandFont(role?: BrandFontRole): void;
  pick(id: string): void;
  /** Locks a thing where it is, or unlocks it, from its row in Layers. */
  lock(id: string, locked: boolean): void;
}

/** Adding a video clip (docs/designstudio.md, "Video clips"), as Videos shows it. */
export interface ClipAdding {
  /** A file that was just picked is being kept. */
  readonly adding: boolean;
  /** Whether this person may add a file to the design's record. */
  readonly may: boolean;
  /** Takes the file a person picked as a clip on the page that's showing. */
  add(file: File): void;
  /** One of the design's own clips, on the page that's showing as well. */
  again(clip: DesignClip): void;
  /** The free video being brought in now (./stock.tsx), by the library's id; null when none is. */
  readonly bringing: string | null;
  /**
   * Brings a free video in as the design's own clip, and puts it on the page that's showing. Answers why it couldn't,
   * or null when it did, or when another was still coming in.
   */
  bring(video: StockVideoFound): Promise<string | null>;
}

export function Rail({
  workspaceId,
  open,
  onOpen,
  kit,
  layers,
  picked,
  pickedIds,
  actions,
  ai,
  canGraphics,
  canFrames,
  canCharts,
  canTables,
  clips,
  clipsHere,
  sound,
  intoFrame,
}: {
  workspaceId: string;
  open: RailKey | null;
  onOpen: (key: RailKey | null) => void;
  kit: DesignKit;
  /** Bottom to top, as the drawing keeps them. */
  layers: readonly DesignLayer[];
  /** The one thing picked; null with nothing picked, or several. */
  picked: DesignLayer | null;
  /** Everything picked. */
  pickedIds: readonly string[];
  actions: RailActions;
  /** AI pictures: what's set up, and what's being made. */
  ai: AiPictures;
  /** Whether graphics can go on a page here: the API reached keeps one (see `graphics` on `design.design.get`). */
  canGraphics: boolean;
  /** The same for frames and photo grids (see `frames` on `design.design.get`). */
  canFrames: boolean;
  /** The same for charts (see `charts` on `design.design.get`). */
  canCharts: boolean;
  /** The same for tables (see `tables` on `design.design.get`). */
  canTables: boolean;
  /** Adding a video clip: left out where the API reached keeps none (see `clips` on `design.design.get`). */
  clips: ClipAdding | undefined;
  /** The clips the design holds, once each. */
  clipsHere: readonly DesignClip[];
  /** The design's sound: left out where the API reached keeps none (see `sound` on `design.design.get`). */
  sound: SoundPanel | undefined;
  /** Whether a picture chosen now goes in a frame that's picked, and not on the page as a new one. */
  intoFrame: boolean;
}) {
  // Whether the free lists are on is asked as the editor opens, so Pictures, Videos and Music show their two lists the
  // moment they're clicked.
  const mediaToo = !!clips?.may || !!sound?.free;
  useEffect(() => {
    askPhotosStart(workspaceId);
    if (mediaToo) askFreeStart(workspaceId);
  }, [workspaceId, mediaToo]);
  const rail = RAIL.filter(
    (key) =>
      (key !== 'graphics' || canGraphics) &&
      (key !== 'frames' || canFrames) &&
      (key !== 'charts' || canCharts) &&
      (key !== 'tables' || canTables) &&
      (key !== 'videos' || !!clips) &&
      (key !== 'music' || !!sound),
  );
  return (
    <div className="flex flex-none border-r border-border bg-card">
      <nav
        className="flex w-[72px] flex-none flex-col gap-1 overflow-y-auto border-r border-border p-2"
        aria-label="Add to the page"
      >
        {rail.map((key) => {
          const Icon = RAIL_ICONS[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={open === key}
              onClick={() => onOpen(open === key ? null : key)}
              className={cn(
                'flex flex-col items-center gap-1 rounded-control px-1 py-2 text-[11px] font-medium leading-tight focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                open === key
                  ? 'bg-accent-soft text-accent-text'
                  : 'text-text-2 hover:bg-card-2 hover:text-text',
              )}
              data-testid={`design-rail-${key}`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
              {W.rail[key]}
            </button>
          );
        })}
      </nav>
      {open ? (
        <section
          className="flex w-[264px] flex-none flex-col overflow-y-auto p-4"
          aria-label={W.rail[open]}
          data-testid={`design-panel-${open}`}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-[13.5px] font-semibold text-text">{W.rail[open]}</h2>
            <button
              type="button"
              aria-label={W.closePanel}
              title={W.closePanel}
              onClick={() => onOpen(null)}
              className="rounded-control p-1 text-text-3 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {open === 'words' ? <WordsPanel kit={kit} actions={actions} /> : null}
          {open === 'pictures' ? (
            <PicturesPanel
              workspaceId={workspaceId}
              kit={kit}
              actions={actions}
              ai={ai}
              intoFrame={intoFrame}
            />
          ) : null}
          {open === 'videos' && clips ? (
            <VideosPanel
              workspaceId={workspaceId}
              clips={clips}
              here={clipsHere}
              intoFrame={intoFrame}
            />
          ) : null}
          {open === 'music' && sound ? (
            <MusicPanel workspaceId={workspaceId} sound={sound} />
          ) : null}
          {open === 'shapes' ? <ShapesPanel actions={actions} /> : null}
          {open === 'icons' ? <IconsPanel kit={kit} actions={actions} /> : null}
          {open === 'graphics' ? <GraphicsPanel kit={kit} actions={actions} /> : null}
          {open === 'frames' ? <FramesPanel actions={actions} /> : null}
          {open === 'charts' ? <ChartsPanel kit={kit} actions={actions} /> : null}
          {open === 'tables' ? <TablesPanel kit={kit} actions={actions} /> : null}
          {open === 'qr' ? <QrPanel kit={kit} actions={actions} /> : null}
          {open === 'kit' ? (
            <KitPanel workspaceId={workspaceId} kit={kit} picked={picked} actions={actions} />
          ) : null}
          {open === 'layers' ? (
            <LayersPanel layers={layers} pickedIds={pickedIds} actions={actions} />
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-[12.5px] leading-snug text-text-3">{children}</p>
);

const tile =
  'rounded-control border border-border-strong bg-card text-left hover:border-accent hover:bg-card-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring';

function WordsPanel({ kit, actions }: { kit: DesignKit; actions: RailActions }) {
  const details = (
    [
      ['name', kit.business.name],
      ['phone', kit.business.phone],
      ['website', kit.business.website],
      ['address', kit.business.address],
      ['license', kit.business.license],
    ] as const
  ).filter((d): d is readonly [(typeof d)[0], string] => !!d[1]);
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{W.words.hint}</Hint>
      {TEXT_STARTERS.map((kind) => (
        <button
          key={kind}
          type="button"
          onClick={() => actions.addText(kind, TEXT_WORDS[kind].text)}
          className={cn(tile, 'px-3 py-2.5 text-text', TEXT_LOOK[kind])}
          style={{ fontFamily: `"${startingFont(kit.font)}", var(--font-sans, sans-serif)` }}
          data-testid={`design-add-${kind}`}
        >
          {TEXT_WORDS[kind].add}
        </button>
      ))}
      <h3 className="mt-3 text-[12.5px] font-medium text-text">{W.words.looks}</h3>
      <Hint>{W.words.looksHint}</Hint>
      <LookTiles kit={kit} onAdd={actions.addLook} />
      <h3 className="mt-3 text-[12.5px] font-medium text-text">{W.words.details}</h3>
      <Hint>{details.length > 1 ? W.words.detailsHint : W.words.detailsNone}</Hint>
      {details.map(([key, value]) => (
        <button
          key={key}
          type="button"
          onClick={() => actions.addText(key === 'name' ? 'subheading' : 'body', value)}
          aria-label={W.words.add(W.words.detail[key])}
          className={cn(tile, 'px-3 py-2')}
          data-testid={`design-add-detail-${key}`}
        >
          <span className="block text-[11.5px] text-text-3">{W.words.detail[key]}</span>
          <span className="block truncate text-[13px] text-text">{value}</span>
        </button>
      ))}
      <h3 className="mt-3 text-[12.5px] font-medium text-text">{W.words.blanks}</h3>
      <Hint>{W.words.blanksHint}</Hint>
      <div className="grid grid-cols-2 gap-1.5">
        {DESIGN_BLANKS.filter((b) => b.offered).map((b) => (
          <button
            key={b.path}
            type="button"
            onClick={() => actions.addText('body', blankTag(b.path))}
            aria-label={W.words.add(b.label)}
            className={cn(tile, 'truncate px-2.5 py-2 text-[13px] text-text')}
            data-testid={`design-add-blank-${b.path.replace('.', '-')}`}
          >
            {b.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => actions.addText('body', MAILING_ADDRESS)}
        aria-label={W.words.add(W.words.mailing)}
        className={cn(tile, 'px-3 py-2 text-[13px] text-text')}
        data-testid="design-add-blank-mailing"
      >
        {W.words.mailing}
      </button>
    </div>
  );
}

/** A look's tile: half the panel wide, and its small picture's own shape. */
const LOOK_TILE = { width: 112, height: 56 } as const;
/** The page a look's sample is sized for: only so its words come out a size the tile then fits. */
const LOOK_PAGE = { width: 1080, height: 1080 } as const;
/** What a look is shown on: pale paper, so a white edge and a soft shadow both show. */
const LOOK_PAPER = '#f1f3f5';

/**
 * Every ready-made look on a tile, each a small picture of its own sample words in the brand kit as it is, drawn
 * by the page's own drawing code (./shots.ts).
 */
function LookTiles({ kit, onAdd }: { kit: DesignKit; onAdd(key: WordLookKey): void }) {
  const samples = useMemo(() => WORD_LOOKS.map((look) => newLookText(LOOK_PAGE, look, kit)), [kit]);
  const shots = useWordsShots(
    samples,
    kit.color ?? '',
    LOOK_TILE.width,
    LOOK_TILE.height,
    LOOK_PAPER,
  );
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {WORD_LOOKS.map((look, i) => (
        <button
          key={look.key}
          type="button"
          onClick={() => onAdd(look.key)}
          aria-label={W.words.addLook(look.name)}
          className={cn(
            tile,
            'flex flex-col items-stretch gap-1 p-1 text-center text-[11.5px] leading-tight text-text-2',
          )}
          data-testid={`design-add-look-${look.key}`}
        >
          <span
            className="block overflow-hidden rounded-[5px]"
            style={{
              aspectRatio: `${LOOK_TILE.width} / ${LOOK_TILE.height}`,
              backgroundColor: LOOK_PAPER,
            }}
          >
            {shots[i] ? (
              <img src={shots[i]} alt="" className="h-full w-full" draggable={false} />
            ) : null}
          </span>
          {look.name}
        </button>
      ))}
    </div>
  );
}

/** One of the design's clips: its still, its name and how long it is. A click puts it on the page as well. */
function ClipTile({ clip, onAdd }: { clip: DesignClip; onAdd: () => void }) {
  const still = useClipStill(clip);
  return (
    <button
      type="button"
      aria-label={C.again1(clip.name)}
      title={C.again1(clip.name)}
      onClick={onAdd}
      className={cn(tile, 'flex flex-col overflow-hidden')}
      data-testid="design-clip-tile"
    >
      <span className="flex aspect-video w-full items-center justify-center bg-card-2">
        {still ? (
          <img src={still} alt="" className="h-full w-full object-cover" />
        ) : (
          <Video className="h-5 w-5 text-text-3" aria-hidden />
        )}
      </span>
      <span className="truncate px-1.5 py-1 text-[11.5px] text-text-2">
        {C.file(clip.name, secondsShown(clip.seconds))}
      </span>
    </button>
  );
}

/**
 * Videos (docs/designstudio.md, "Video clips"): a clip from the person's own computer, onto the page that's showing
 * or into a frame that's picked, and the clips the design already holds, to put on another page. Where free videos
 * are set up, and for someone who may add a file, a second list beside it: Free videos (./stock.tsx).
 */
function VideosPanel({
  workspaceId,
  clips,
  here,
  intoFrame,
}: {
  workspaceId: string;
  clips: ClipAdding;
  here: readonly DesignClip[];
  intoFrame: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  // Free videos are offered only where they're set up: asked once, with nothing to look for.
  const { on, start } = useFreeStart(workspaceId);
  const free = clips.may && on;
  const [tab, setTab] = useState<'yours' | 'free'>('yours');
  const tabs = free ? (
    <div className="grid grid-cols-2 gap-1 rounded-control bg-card-2 p-1" role="group">
      {(['yours', 'free'] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={tab === t}
          onClick={() => setTab(t)}
          className={cn(
            'h-7 rounded-[6px] text-[12.5px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
            tab === t ? 'bg-card text-text shadow-1' : 'text-text-2 hover:text-text',
          )}
          data-testid={`design-videos-${t}`}
        >
          {t === 'yours' ? W.stock.yours : W.stock.videos}
        </button>
      ))}
    </div>
  ) : null;
  // With a frame picked, the next clip goes in it: said on both lists, before anything is clicked.
  const into = intoFrame ? (
    <p
      className="rounded-control bg-accent-soft px-2.5 py-2 text-[12.5px] leading-snug text-accent-text"
      data-testid="design-clips-into-frame"
    >
      {C.hintFrame}
    </p>
  ) : null;
  if (free && tab === 'free')
    return (
      <div className="flex flex-col gap-2.5">
        {tabs}
        {into}
        {start ? (
          <FreeVideos
            workspaceId={workspaceId}
            start={start}
            bringing={clips.bringing}
            onBring={clips.bring}
          />
        ) : (
          // Shown as remembered, and still being asked: a moment.
          <Hint>{W.stock.going}</Hint>
        )}
      </div>
    );
  return (
    <div className="flex flex-col gap-2.5">
      {tabs}
      <Hint>{C.hint}</Hint>
      {into}
      {clips.may ? (
        <>
          <input
            ref={picker}
            type="file"
            accept={CLIP_ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Picking the same file again is still a pick.
              e.target.value = '';
              if (file) clips.add(file);
            }}
            data-testid="design-clip-file"
          />
          <Button
            variant="secondary"
            size="sm"
            loading={clips.adding}
            disabled={clips.adding}
            onClick={() => picker.current?.click()}
            data-testid="design-clip-add"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden />
            {clips.adding ? C.adding : C.add}
          </Button>
          <Hint>
            {C.kinds} {C.rights}
          </Hint>
        </>
      ) : (
        <Hint>{C.notYours}</Hint>
      )}
      {here.length ? (
        <>
          <h3 className="mt-1.5 text-[12.5px] font-medium text-text">{C.inDesign}</h3>
          <Hint>{C.inDesignHint}</Hint>
          <div className="grid grid-cols-2 gap-2" data-testid="design-clips">
            {here.map((clip) => (
              <ClipTile key={clip.file} clip={clip} onAdd={() => clips.again(clip)} />
            ))}
          </div>
        </>
      ) : null}
      <Hint>{C.stills}</Hint>
      <Hint>{C.silent}</Hint>
    </div>
  );
}

function ShapesPanel({ actions }: { actions: RailActions }) {
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{W.shapes.hint}</Hint>
      <div className="grid grid-cols-3 gap-2">
        {SHAPE_STARTERS.map((kind) => {
          const Icon = SHAPE_ICONS[kind];
          const drawn = drawnShape(kind);
          // Drawn as wide for its height as a new one starts, inside a 24 by 24 square.
          const wide = drawn ? Math.min(24, 24 * drawn.aspect) : 24;
          const tall = drawn ? Math.min(24, 24 / drawn.aspect) : 24;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => actions.addShape(kind)}
              className={cn(
                tile,
                'flex flex-col items-center gap-1.5 px-1 py-2.5 text-center text-[11.5px] leading-tight text-text-2',
              )}
              data-testid={`design-add-${kind}`}
            >
              {Icon ? (
                <Icon className="h-7 w-7 text-text" strokeWidth={1.5} aria-hidden />
              ) : (
                <svg
                  viewBox="-2 -2 28 28"
                  className="h-7 w-7 text-text"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path
                    d={shapePath(kind, wide, tall)}
                    transform={`translate(${(24 - wide) / 2} ${(24 - tall) / 2})`}
                  />
                </svg>
              )}
              {W.shapes[kind]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PicturesPanel({
  workspaceId,
  kit,
  actions,
  ai,
  intoFrame,
}: {
  workspaceId: string;
  kit: DesignKit;
  actions: RailActions;
  ai: AiPictures;
  intoFrame: boolean;
}) {
  const [list, setList] = useState<PictureRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [uploading, setUploading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    try {
      setList(await pictureActions(workspaceId).list());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [workspaceId]);
  // Again whenever an AI picture lands there.
  useEffect(() => {
    void load();
  }, [load, ai.landed]);
  // One being made is ready in a few seconds: looked for again until none is.
  const making = !!list?.some((p) => p.status === 'uploading' || p.status === 'making');
  useEffect(() => {
    if (!making) return;
    const t = window.setTimeout(() => void load(), 2500);
    return () => window.clearTimeout(t);
  }, [making, list, load]);

  const upload = async (files: File[]) => {
    setUploading(true);
    let done = 0;
    try {
      for (const f of files.slice(0, PICTURE_UPLOAD_AT_ONCE)) {
        await pictureActions(workspaceId).upload(f);
        done += 1;
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setUploading(false);
      if (done) toast.success(W.pictures.uploaded(done));
      void load();
    }
  };

  // Free photos are offered only where they're set up: asked once as the editor opens, with nothing to look for, and
  // shown at once as this browser was last told.
  const [tab, setTab] = useState<'yours' | 'free'>('yours');
  const [freeOn, setFreeOn] = useState(() => rememberedOn('photos', workspaceId) === true);
  useEffect(() => {
    let on = true;
    photosStart(workspaceId).then(
      (out) => on && setFreeOn(out.on),
      () => on && setFreeOn(false),
    );
    return () => {
      on = false;
    };
  }, [workspaceId]);

  const shown = (list ?? []).filter((p) => p.status !== 'failed');
  const tabs = freeOn ? (
    <div className="grid grid-cols-2 gap-1 rounded-control bg-card-2 p-1" role="group">
      {(['yours', 'free'] as const).map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={tab === t}
          onClick={() => setTab(t)}
          className={cn(
            'h-7 rounded-[6px] text-[12.5px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
            tab === t ? 'bg-card text-text shadow-1' : 'text-text-2 hover:text-text',
          )}
          data-testid={`design-pictures-${t}`}
        >
          {W.pictures[t]}
        </button>
      ))}
    </div>
  ) : null;
  // With a frame picked, the next picture clicked goes in it: said on both lists, before anything is clicked.
  const into = intoFrame ? (
    <p
      className="rounded-control bg-accent-soft px-2.5 py-2 text-[12.5px] leading-snug text-accent-text"
      data-testid="design-pictures-into-frame"
    >
      {W.pictures.hintFrame}
    </p>
  ) : null;
  if (freeOn && tab === 'free')
    return (
      <div className="flex flex-col gap-2.5">
        {tabs}
        {into}
        <FreePhotos workspaceId={workspaceId} actions={actions} />
      </div>
    );
  return (
    <div className="flex flex-col gap-2.5">
      {tabs}
      {into}
      {kit.canChangeKit ? (
        <>
          <input
            ref={file}
            type="file"
            accept={PICTURE_ACCEPT}
            multiple
            className="hidden"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = '';
              if (files.length) void upload(files);
            }}
            data-testid="design-upload-input"
          />
          <Button
            variant="secondary"
            size="sm"
            loading={uploading}
            onClick={() => file.current?.click()}
            data-testid="design-upload"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden />
            {W.pictures.upload}
          </Button>
          <MakePicture ai={ai} />
        </>
      ) : (
        <Hint>{DESIGN_REFUSALS.picturesNotYours}</Hint>
      )}
      {failed ? (
        <Hint>{W.pictures.loadFailed}</Hint>
      ) : list === null ? (
        <Hint>{W.pictures.loading}</Hint>
      ) : shown.length + ai.making === 0 ? (
        <Hint>{W.pictures.empty}</Hint>
      ) : (
        <>
          {intoFrame ? null : <Hint>{W.pictures.hint}</Hint>}
          <div className="grid grid-cols-2 gap-2" data-testid="design-pictures">
            {/* One for each AI picture on its way: it takes its place here when it lands. */}
            {Array.from({ length: ai.making }, (_, i) => (
              <div
                key={`making-${i}`}
                className="flex aspect-square items-center justify-center rounded-control border border-dashed border-border-strong px-2 text-center text-[11.5px] text-text-3"
              >
                {W.aiPictures.waitingTile}
              </div>
            ))}
            {shown.map((p) =>
              p.status === 'ready' && p.path && p.width && p.height ? (
                <button
                  key={p.id}
                  type="button"
                  aria-label={W.pictures.add(p.name)}
                  title={p.name}
                  onClick={() =>
                    actions.addPicture({
                      from: 'pictures',
                      path: p.path!,
                      width: p.width!,
                      height: p.height!,
                    })
                  }
                  className={cn(tile, 'aspect-square overflow-hidden p-0')}
                  data-testid="design-add-picture"
                >
                  <img
                    src={pictureSrc(p.path)}
                    alt={p.words || p.name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                </button>
              ) : (
                <div
                  key={p.id}
                  className="flex aspect-square items-center justify-center rounded-control border border-dashed border-border-strong px-2 text-center text-[11.5px] text-text-3"
                >
                  {W.pictures.making}
                </div>
              ),
            )}
          </div>
        </>
      )}
      <Hint>{W.pictures.manage}</Hint>
    </div>
  );
}

function KitPanel({
  workspaceId,
  kit,
  picked,
  actions,
}: {
  workspaceId: string;
  kit: DesignKit;
  picked: DesignLayer | null;
  actions: RailActions;
}) {
  const colorable = !!picked && picked.kind !== 'image' && !picked.locked;
  const wordsPicked = picked?.kind === 'text' && !picked.locked;
  const logo = kit.logo;
  return (
    <div className="flex flex-col gap-4">
      <Hint>{W.kit.hint}</Hint>
      <div className="flex flex-col gap-2">
        <h3 className="text-[12.5px] font-medium text-text">{W.kit.logo}</h3>
        {logo ? (
          <button
            type="button"
            aria-label={W.kit.addLogo}
            onClick={() => actions.addPicture({ from: 'logo', ...logo })}
            className={cn(tile, 'flex h-24 items-center justify-center bg-card-2 p-3')}
            data-testid="design-add-logo"
          >
            <img
              src={logoSrc(logo.path)}
              alt=""
              className="max-h-full max-w-full object-contain"
              draggable={false}
            />
          </button>
        ) : (
          <Hint>{W.kit.noLogo}</Hint>
        )}
      </div>
      {kit.moreLogos.length ? (
        <div className="flex flex-col gap-2" data-testid="design-more-logos">
          <h3 className="text-[12.5px] font-medium text-text">{W.kit.moreLogos}</h3>
          <div className="grid grid-cols-2 gap-2">
            {kit.moreLogos.map((l, i) => (
              <button
                key={l.path}
                type="button"
                aria-label={W.kit.addMoreLogo(i + 2)}
                title={W.kit.addMoreLogo(i + 2)}
                onClick={() => actions.addMoreLogo(l)}
                // A mid grey behind it, so a white logo and a dark one both show.
                className={cn(tile, 'flex h-16 items-center justify-center bg-[#9aa1ad] p-2')}
                data-testid="design-add-more-logo"
              >
                <img
                  src={logoSrc(l.path)}
                  alt=""
                  className="max-h-full max-w-full object-contain"
                  draggable={false}
                />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <h3 className="text-[12.5px] font-medium text-text">{W.kit.color}</h3>
        {kit.color ? (
          <>
            <div className="flex items-center gap-2.5 text-[13px] text-text">
              <span
                className="h-7 w-7 flex-none rounded-full border border-border-strong"
                style={{ backgroundColor: kit.color }}
                aria-hidden
              />
              {kit.color}
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={!colorable}
              onClick={() => actions.useKitColor(kit.color!)}
              data-testid="design-use-color"
            >
              {W.kit.useColor}
            </Button>
          </>
        ) : (
          <Hint>{W.kit.noColor}</Hint>
        )}
      </div>
      {kit.moreColors.length ? (
        <div className="flex flex-col gap-2" data-testid="design-more-colors">
          <h3 className="text-[12.5px] font-medium text-text">{W.kit.moreColors}</h3>
          <div className="flex flex-wrap gap-1.5">
            {kit.moreColors.map((c) => (
              <button
                key={c}
                type="button"
                title={W.kit.useMoreColor(c)}
                aria-label={W.kit.useMoreColor(c)}
                disabled={!colorable}
                onClick={() => actions.useKitColor(c)}
                className="h-7 w-7 rounded-full border border-border-strong focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                style={{ backgroundColor: c }}
                data-testid="design-use-more-color"
              />
            ))}
          </div>
          <Hint>{W.kit.moreColorsHint}</Hint>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <h3 className="text-[12.5px] font-medium text-text">{W.kit.font}</h3>
        <p
          className="text-[17px] text-text"
          style={{ fontFamily: `"${startingFont(kit.font)}", var(--font-sans, sans-serif)` }}
        >
          {startingFont(kit.font)}
        </p>
        {kit.font ? null : <Hint>{W.kit.ownFont}</Hint>}
        <Button
          variant="secondary"
          size="sm"
          disabled={!wordsPicked}
          onClick={() => actions.useBrandFont('brand')}
          data-testid="design-use-font"
        >
          {W.kit.useFont}
        </Button>
      </div>
      <div className="flex flex-col gap-2" data-testid="design-heading-font">
        <h3 className="text-[12.5px] font-medium text-text">{W.kit.headingFont}</h3>
        <p
          className="text-[17px] font-bold text-text"
          style={{ fontFamily: `"${brandHeadingFontOf(kit)}", var(--font-sans, sans-serif)` }}
        >
          {brandHeadingFontOf(kit)}
        </p>
        {kit.headingFont ? null : <Hint>{W.kit.noHeadingFont}</Hint>}
        <Button
          variant="secondary"
          size="sm"
          disabled={!wordsPicked}
          onClick={() => actions.useBrandFont('heading')}
          data-testid="design-use-heading-font"
        >
          {W.kit.useFont}
        </Button>
      </div>
      {kit.canChangeKit ? (
        <a
          href={`/app/w/${workspaceId}/settings/workspace`}
          target="_blank"
          rel="noreferrer"
          className="text-[13px] font-medium text-accent-text hover:underline"
        >
          {W.kit.change}
        </a>
      ) : null}
    </div>
  );
}

const LAYER_ICONS: Readonly<Record<DesignLayer['kind'], LucideIcon>> = {
  text: Type,
  image: ImageIcon,
  shape: Shapes,
  icon: Star,
  graphic: Sticker,
  chart: ChartColumn,
  table: TableIcon,
  qr: QrCode,
};

function LayersPanel({
  layers,
  pickedIds,
  actions,
}: {
  layers: readonly DesignLayer[];
  pickedIds: readonly string[];
  actions: RailActions;
}) {
  const front = [...layers].reverse();
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{front.length ? W.layers.hint : W.layers.empty}</Hint>
      <ul className="flex flex-col gap-1" data-testid="design-layers">
        {front.map((l) => {
          const Icon = LAYER_ICONS[l.kind];
          const on = pickedIds.includes(l.id);
          const name = layerName(l);
          return (
            <li key={l.id} className="group/layer flex items-center gap-0.5">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => actions.pick(l.id)}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-2 rounded-control border px-2.5 py-2 text-left text-[13px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                  on
                    ? 'border-accent-soft bg-accent-soft text-accent-text'
                    : 'border-transparent text-text hover:bg-card-2',
                )}
                data-testid="design-layer"
              >
                <Icon className="h-3.5 w-3.5 flex-none text-text-3" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {l.group ? (
                  <Group
                    className="h-3.5 w-3.5 flex-none text-text-3"
                    aria-label={W.layers.grouped}
                  />
                ) : null}
              </button>
              {/* A closed lock always shows; an open one waits for the pointer or the keyboard to reach its row. */}
              <button
                type="button"
                aria-pressed={l.locked}
                aria-label={l.locked ? W.layers.unlock(name) : W.layers.lock(name)}
                title={l.locked ? W.layers.unlock(name) : W.layers.lock(name)}
                onClick={() => actions.lock(l.id, !l.locked)}
                className={cn(
                  'flex h-8 w-8 flex-none items-center justify-center rounded-control text-text-3 hover:bg-card-2 hover:text-text focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                  l.locked ? 'text-text-2' : 'opacity-0 group-hover/layer:opacity-100',
                )}
                data-testid="design-layer-lock"
                data-locked={l.locked || undefined}
              >
                {l.locked ? (
                  <Lock className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <LockOpen className="h-3.5 w-3.5" aria-hidden />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ icons

const boxClass =
  'h-8 w-full min-w-0 rounded-control border border-border-strong bg-card px-2 text-[13px] text-text placeholder:text-placeholder focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring';
const chip = (on: boolean) =>
  cn(
    'h-7 rounded-full border px-2.5 text-[12px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
    on
      ? 'border-accent-soft bg-accent-soft text-accent-text'
      : 'border-border-strong bg-card text-text-2 hover:bg-card-2 hover:text-text',
  );

function IconsPanel({ kit, actions }: { kit: DesignKit; actions: RailActions }) {
  const [typed, setTyped] = useState('');
  const [group, setGroup] = useState<DesignIconGroup | null>(null);
  const found = useMemo(() => findDesignIcons(typed, group), [typed, group]);
  const box = useRef<HTMLInputElement>(null);
  useFocusOnOpen(box);
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{kit.color ? W.icons.hintBrand : W.icons.hint}</Hint>
      <input
        ref={box}
        type="search"
        aria-label={W.icons.search}
        placeholder={W.icons.searchHint}
        value={typed}
        maxLength={40}
        onChange={(e) => setTyped(e.target.value)}
        className={boxClass}
        data-testid="design-icon-search"
      />
      <div className="flex flex-wrap gap-1" role="group" aria-label={W.icons.group}>
        <button
          type="button"
          aria-pressed={group === null}
          onClick={() => setGroup(null)}
          className={chip(group === null)}
        >
          {W.icons.all}
        </button>
        {DESIGN_ICON_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={group === g}
            onClick={() => setGroup(group === g ? null : g)}
            className={chip(group === g)}
            data-testid={`design-icon-group-${g}`}
          >
            {DESIGN_ICON_GROUP_NAMES[g]}
          </button>
        ))}
      </div>
      {found.length ? (
        <div className="grid grid-cols-4 gap-1.5" data-testid="design-icons">
          {found.map((icon) => (
            <button
              key={icon.key}
              type="button"
              title={icon.name}
              aria-label={W.icons.add(icon.name)}
              onClick={() => actions.addIcon(icon.key)}
              className={cn(tile, 'flex aspect-square items-center justify-center text-text')}
              data-testid={`design-add-icon-${icon.key}`}
            >
              <svg
                viewBox={`0 0 ${ICON_GRID} ${ICON_GRID}`}
                className="h-6 w-6"
                fill="none"
                stroke="currentColor"
                strokeWidth={ICON_LINE * 0.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d={icon.d} />
              </svg>
            </button>
          ))}
        </div>
      ) : (
        <Hint>{W.icons.none(typed.trim())}</Hint>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ graphics

/** The side of the square a graphic's tile is drawn in. */
const GRAPHIC_TILE = 56;

/**
 * Our own drawings to dress a page with (docs/designstudio.md, "Graphics"), found by a word or by their kind. Each
 * tile is the graphic's own parts as SVG paths, in the brand color and the colors it starts in, so a tile can't
 * drift from what lands on the page.
 */
function GraphicsPanel({ kit, actions }: { kit: DesignKit; actions: RailActions }) {
  const [typed, setTyped] = useState('');
  const [group, setGroup] = useState<DesignGraphicGroup | null>(null);
  const found = useMemo(() => findDesignGraphics(typed, group), [typed, group]);
  const box = useRef<HTMLInputElement>(null);
  useFocusOnOpen(box);
  const color = kit.color ?? DESIGN_BLUE;
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{kit.color ? W.graphics.hintBrand : W.graphics.hint}</Hint>
      <input
        ref={box}
        type="search"
        aria-label={W.graphics.search}
        placeholder={W.graphics.searchHint}
        value={typed}
        maxLength={40}
        onChange={(e) => setTyped(e.target.value)}
        className={boxClass}
        data-testid="design-graphic-search"
      />
      <div className="flex flex-wrap gap-1" role="group" aria-label={W.graphics.group}>
        <button
          type="button"
          aria-pressed={group === null}
          onClick={() => setGroup(null)}
          className={chip(group === null)}
        >
          {W.graphics.all}
        </button>
        {DESIGN_GRAPHIC_GROUPS.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={group === g}
            onClick={() => setGroup(group === g ? null : g)}
            className={chip(group === g)}
            data-testid={`design-graphic-group-${g}`}
          >
            {DESIGN_GRAPHIC_GROUP_NAMES[g]}
          </button>
        ))}
      </div>
      {found.length ? (
        <div className="grid grid-cols-3 gap-1.5" data-testid="design-graphics">
          {found.map((g) => {
            // As wide for its height as a new one starts, inside the tile's square.
            const wide = g.aspect >= 1 ? GRAPHIC_TILE : GRAPHIC_TILE * g.aspect;
            const tall = g.aspect >= 1 ? GRAPHIC_TILE / g.aspect : GRAPHIC_TILE;
            return (
              <button
                key={g.key}
                type="button"
                title={g.name}
                aria-label={W.graphics.add(g.name)}
                onClick={() => actions.addGraphic(g.key)}
                className={cn(tile, 'flex aspect-square items-center justify-center bg-card-2')}
                data-testid={`design-add-graphic-${g.key}`}
              >
                <svg
                  viewBox={`0 0 ${GRAPHIC_TILE} ${GRAPHIC_TILE}`}
                  className="h-14 w-14"
                  aria-hidden
                >
                  <g
                    transform={`translate(${(GRAPHIC_TILE - wide) / 2} ${(GRAPHIC_TILE - tall) / 2})`}
                  >
                    {graphicTile(g.key, wide, tall, graphicInks(g.key, color)).map((part, i) =>
                      part.stroke ? (
                        <path
                          key={i}
                          d={part.d}
                          fill="none"
                          stroke={part.stroke}
                          strokeWidth={part.strokeWidth}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      ) : (
                        <path key={i} d={part.d} fill={part.fill} />
                      ),
                    )}
                  </g>
                </svg>
              </button>
            );
          })}
        </div>
      ) : (
        <Hint>{W.graphics.none(typed.trim())}</Hint>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ frames

/** The side of the square a frame's or a grid's tile is drawn in. */
const FRAME_TILE = 40;

/**
 * Shapes that hold a picture, and photo grids of them (docs/designstudio.md, "Frames and photo grids"). A frame's
 * tile is its own outline, filled pale as it lands on the page; a grid's is its frames, laid out as they land.
 */
function FramesPanel({ actions }: { actions: RailActions }) {
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{W.frames.hint}</Hint>
      <div className="grid grid-cols-4 gap-1.5" data-testid="design-frames">
        {FRAME_STARTERS.map((kind) => {
          const drawn = drawnShape(kind);
          // As wide for its height as a new one starts, inside the tile's square.
          const wide = drawn ? Math.min(FRAME_TILE, FRAME_TILE * drawn.aspect) : FRAME_TILE;
          const tall = drawn ? Math.min(FRAME_TILE, FRAME_TILE / drawn.aspect) : FRAME_TILE;
          const name = frameStarterName(kind);
          return (
            <button
              key={kind}
              type="button"
              title={name}
              aria-label={W.frames.add(name)}
              onClick={() => actions.addFrame(kind)}
              className={cn(tile, 'flex aspect-square items-center justify-center')}
              data-testid={`design-add-frame-${kind}`}
            >
              <svg
                viewBox={`-2 -2 ${FRAME_TILE + 4} ${FRAME_TILE + 4}`}
                className="h-9 w-9 text-text-2"
                fill="currentColor"
                fillOpacity={0.16}
                stroke="currentColor"
                strokeWidth={1.5}
                strokeLinejoin="round"
                aria-hidden
              >
                {drawn ? (
                  <path
                    d={shapePath(kind, wide, tall)}
                    transform={`translate(${(FRAME_TILE - wide) / 2} ${(FRAME_TILE - tall) / 2})`}
                  />
                ) : kind === 'ellipse' ? (
                  <circle cx={FRAME_TILE / 2} cy={FRAME_TILE / 2} r={FRAME_TILE / 2} />
                ) : (
                  <rect
                    width={FRAME_TILE}
                    height={FRAME_TILE}
                    rx={kind === 'rounded' ? FRAME_TILE * 0.18 : 0}
                  />
                )}
              </svg>
            </button>
          );
        })}
      </div>
      <h3 className="mt-1.5 text-[12.5px] font-medium text-text">{W.frames.grids}</h3>
      <Hint>{W.frames.gridsHint}</Hint>
      <div className="grid grid-cols-3 gap-1.5" data-testid="design-grids">
        {PHOTO_GRIDS.map((grid) => (
          <button
            key={grid.key}
            type="button"
            title={grid.name}
            aria-label={W.frames.addGrid(grid.name)}
            onClick={() => actions.addGrid(grid.key)}
            className={cn(tile, 'flex aspect-square items-center justify-center')}
            data-testid={`design-add-grid-${grid.key}`}
          >
            <svg
              viewBox={`0 0 ${FRAME_TILE} ${FRAME_TILE}`}
              className="h-12 w-12 text-text-2"
              fill="currentColor"
              fillOpacity={0.3}
              aria-hidden
            >
              {grid.cells.map(([x, y, width, height], i) => (
                <rect
                  key={i}
                  x={x * FRAME_TILE + 1}
                  y={y * FRAME_TILE + 1}
                  width={width * FRAME_TILE - 2}
                  height={height * FRAME_TILE - 2}
                  rx={1.5}
                />
              ))}
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ charts

/** The faint lines on a chart's tile: a gray that shows on a light panel and on a dark one. */
const CHART_TILE_INK = '#868e96';

/**
 * The kinds of chart (docs/designstudio.md, "Charts"): the ones for a few numbers, then the ones for one. Each
 * tile is the chart it starts as, drawn from the same marks as the page's (`chartTile`) in the brand color, so a
 * tile can't drift from what lands on the page.
 */
function ChartsPanel({ kit, actions }: { kit: DesignKit; actions: RailActions }) {
  const color = kit.color ?? DESIGN_BLUE;
  const tiles = (kinds: readonly ChartKind[], testId: string) => (
    <div className="grid grid-cols-2 gap-1.5" data-testid={testId}>
      {kinds.map((kind) => (
        <button
          key={kind}
          type="button"
          title={CHART_USES[kind]}
          aria-label={W.charts.add(CHART_NAMES[kind])}
          onClick={() => actions.addChart(kind)}
          className={cn(tile, 'flex flex-col items-center gap-1.5 px-2 pb-2 pt-2.5')}
          data-testid={`design-add-chart-${kind}`}
        >
          <span className="flex h-[54px] w-full items-center justify-center">
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(chartTile(kind, color, CHART_TILE_INK))}`}
              alt=""
              className="max-h-full max-w-full"
              draggable={false}
            />
          </span>
          <span className="text-[12px] font-medium leading-tight text-text-2">
            {CHART_NAMES[kind]}
          </span>
        </button>
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{W.charts.hint}</Hint>
      <h3 className="text-[12.5px] font-medium text-text">{W.charts.lists}</h3>
      {tiles(
        CHART_KINDS.filter((k) => !isOneNumber(k)),
        'design-charts',
      )}
      <h3 className="mt-1.5 text-[12.5px] font-medium text-text">{W.charts.one}</h3>
      {tiles(CHART_KINDS.filter(isOneNumber), 'design-charts-one')}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ tables

/**
 * The ready-made tables (docs/designstudio.md, "Tables"). Each tile is the table it starts as, drawn from the same
 * marks as the page's (`tableTile`) in the brand color, with a bar standing in for each cell's words.
 */
function TablesPanel({ kit, actions }: { kit: DesignKit; actions: RailActions }) {
  const color = kit.color ?? DESIGN_BLUE;
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{W.tables.hint}</Hint>
      <div className="grid grid-cols-2 gap-1.5" data-testid="design-tables">
        {TABLE_LOOKS.map((look) => (
          <button
            key={look.key}
            type="button"
            aria-label={W.tables.add(look.name)}
            onClick={() => actions.addTable(look.key)}
            className={cn(tile, 'flex flex-col items-center gap-1.5 px-2 pb-2 pt-2.5')}
            data-testid={`design-add-table-${look.key}`}
          >
            <span className="flex h-[54px] w-full items-center justify-center">
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(tableTile(look.key, color, CHART_TILE_INK))}`}
                alt=""
                className="max-h-full max-w-full"
                draggable={false}
              />
            </span>
            <span className="text-center text-[12px] font-medium leading-tight text-text-2">
              {look.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ a QR code

/** A phone number as a link a phone dials: "(512) 555-0100" is "tel:+15125550100". */
const telOf = (phone: string): string => {
  const digits = phone.replace(/[^0-9+]/g, '');
  return `tel:${digits.startsWith('+') ? digits : digits.length === 10 ? `+1${digits}` : digits}`;
};

function QrPanel({ kit, actions }: { kit: DesignKit; actions: RailActions }) {
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  useFocusOnOpen(box);
  const add = (from: string) => {
    const link = qrLinkOf(from);
    if (!link) {
      setWrong(W.qr.needed);
      box.current?.focus();
      return;
    }
    if (link.length > QR_LINK_MOST) {
      setWrong(W.qr.tooLong(QR_LINK_MOST));
      return;
    }
    setWrong(null);
    actions.addQr(link);
  };
  const yours = [
    kit.business.website
      ? { key: 'website', label: W.qr.website, link: kit.business.website }
      : null,
    kit.business.phone
      ? {
          key: 'phone',
          label: W.qr.phone,
          link: telOf(kit.business.phone),
          shows: kit.business.phone,
        }
      : null,
  ].filter((y) => y !== null);
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{W.qr.hint}</Hint>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(typed);
        }}
      >
        <label htmlFor="design-qr-link" className="text-[12.5px] font-medium text-text">
          {W.qr.link}
        </label>
        <input
          ref={box}
          id="design-qr-link"
          // Plain text: a bare address ("yourbusiness.com/book") is fine here, and a url box would refuse it.
          type="text"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={W.qr.linkHint}
          value={typed}
          maxLength={QR_LINK_MOST}
          aria-invalid={!!wrong}
          aria-describedby={wrong ? 'design-qr-wrong' : undefined}
          onChange={(e) => {
            setTyped(e.target.value);
            setWrong(null);
          }}
          className={boxClass}
          data-testid="design-qr-link"
        />
        {wrong ? (
          <p
            id="design-qr-wrong"
            className="text-[12.5px] leading-snug text-danger-text"
            role="alert"
          >
            {wrong}
          </p>
        ) : null}
        <Button type="submit" size="sm" data-testid="design-add-qr">
          <QrCode className="h-3.5 w-3.5" aria-hidden />
          {W.qr.add}
        </Button>
      </form>
      {yours.length ? (
        <>
          <h3 className="mt-3 text-[12.5px] font-medium text-text">{W.qr.yours}</h3>
          {yours.map((y) => (
            <button
              key={y.key}
              type="button"
              onClick={() => add(y.link)}
              className={cn(tile, 'px-3 py-2')}
              data-testid={`design-add-qr-${y.key}`}
            >
              <span className="block text-[11.5px] text-text-3">{y.label}</span>
              <span className="block truncate text-[13px] text-text">{y.shows ?? y.link}</span>
            </button>
          ))}
        </>
      ) : null}
      <Hint>{W.qr.paste}</Hint>
      <Hint>{W.qr.test}</Hint>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ free photos

const searchPhotos = (
  workspaceId: string,
  query: string,
  shape: StockShape,
  page: number,
): Promise<DesignPhotosSearchOutput> =>
  workerPost<DesignPhotosSearchOutput>('/v1/addons/design/actions/design.photos.search', {
    workspaceId,
    input: { query, shape, page },
  });

/** Whether free photos are on, for each business: asked once for as long as the page is open. */
const photoStarts = new Map<string, Promise<DesignPhotosSearchOutput>>();

function photosStart(workspaceId: string): Promise<DesignPhotosSearchOutput> {
  let got = photoStarts.get(workspaceId);
  if (!got) {
    got = searchPhotos(workspaceId, '', 'any', 1).catch((e: unknown) => {
      // Set up, but the library is busy or away just now: still offered, and a search says why.
      if (e instanceof ApiError && (e.rule === 'photos_busy' || e.rule === 'photos_failed'))
        return { on: true, photos: [], more: false };
      throw e;
    });
    photoStarts.set(workspaceId, got);
    got.then(
      (out) => rememberOn('photos', workspaceId, out.on),
      // One that couldn't be asked at all is asked again the next time.
      () => photoStarts.delete(workspaceId),
    );
  }
  return got;
}

const askPhotosStart = (workspaceId: string): void => {
  photosStart(workspaceId).catch(() => undefined);
};

/**
 * Free photos (docs/designstudio.md, "Free photos"): a search of the photo library, asked when Search is pressed
 * (never with each letter: the library allows only so many searches an hour). Each photo says who took it, with the
 * links the library's rules ask for, and is shown from the library's own address.
 */
function FreePhotos({ workspaceId, actions }: { workspaceId: string; actions: RailActions }) {
  const [typed, setTyped] = useState('');
  const [shape, setShape] = useState<StockShape>('any');
  const [asked, setAsked] = useState<{ query: string; shape: StockShape; page: number } | null>(
    null,
  );
  const [photos, setPhotos] = useState<readonly StockPhotoFound[]>([]);
  const [more, setMore] = useState(false);
  const [going, setGoing] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  /** Which search is the newest: an answer to an older one is dropped. */
  const newest = useRef(0);
  const box = useRef<HTMLInputElement>(null);
  useFocusOnOpen(box);

  const search = async (query: string, of: StockShape, page: number) => {
    if (!query) {
      box.current?.focus();
      return;
    }
    const mine = ++newest.current;
    setGoing(true);
    setWrong(null);
    try {
      const out = await searchPhotos(workspaceId, query, of, page);
      if (newest.current !== mine) return;
      setPhotos((was) => {
        if (page === 1) return out.photos;
        const have = new Set(was.map((p) => p.id));
        return [...was, ...out.photos.filter((p) => !have.has(p.id))];
      });
      setMore(out.more);
      setAsked({ query, shape: of, page });
    } catch (e) {
      if (newest.current !== mine) return;
      // The refusal says what to do: too many searches this hour, or to try again.
      setWrong(e instanceof ApiError && e.status !== 0 ? errorMessage(e) : W.photos.failed);
    } finally {
      if (newest.current === mine) setGoing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5" data-testid="design-free-photos">
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!going) void search(typed.trim(), shape, 1);
        }}
      >
        <input
          ref={box}
          type="search"
          aria-label={W.photos.search}
          placeholder={W.photos.searchHint}
          value={typed}
          maxLength={80}
          onChange={(e) => setTyped(e.target.value)}
          className={boxClass}
          data-testid="design-photo-search"
        />
        <Button
          type="submit"
          size="sm"
          loading={going && !asked}
          disabled={going}
          data-testid="design-photo-go"
        >
          {W.photos.go}
        </Button>
      </form>
      <div className="flex flex-wrap gap-1" role="group" aria-label={W.photos.shape}>
        {STOCK_SHAPES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={shape === s}
            disabled={going}
            onClick={() => {
              setShape(s);
              if (asked) void search(asked.query, s, 1);
            }}
            className={chip(shape === s)}
            data-testid={`design-photo-shape-${s}`}
          >
            {STOCK_SHAPE_NAMES[s]}
          </button>
        ))}
      </div>
      {wrong ? (
        <p className="text-[12.5px] leading-snug text-danger-text" role="alert">
          {wrong}
        </p>
      ) : going && !photos.length ? (
        <Hint>{W.photos.going}</Hint>
      ) : !asked ? (
        <Hint>{W.photos.start}</Hint>
      ) : photos.length === 0 ? (
        <Hint>{W.photos.none(asked.query)}</Hint>
      ) : null}
      {photos.length ? (
        <ul className="columns-2 gap-2" data-testid="design-photos">
          {photos.map((p) => (
            <li key={p.id} className="mb-2 break-inside-avoid">
              <button
                type="button"
                aria-label={W.photos.add(p.by, p.alt)}
                onClick={() =>
                  actions.addPicture({
                    from: 'stock',
                    id: p.id,
                    url: p.url,
                    width: p.width,
                    height: p.height,
                    by: p.by,
                    byLink: p.byLink,
                  })
                }
                className={cn(tile, 'block w-full overflow-hidden bg-card-2 p-0')}
                style={{ aspectRatio: `${p.width} / ${p.height}` }}
                data-testid="design-add-photo"
              >
                <img
                  src={stockPhotoSrc(p.url, 400)}
                  alt={p.alt}
                  loading="lazy"
                  className="h-full w-full object-cover"
                  draggable={false}
                />
              </button>
              <PhotoCredit by={p.by} byLink={p.byLink} />
            </li>
          ))}
        </ul>
      ) : null}
      {more && asked ? (
        <Button
          variant="secondary"
          size="sm"
          loading={going}
          onClick={() => void search(asked.query, asked.shape, asked.page + 1)}
          data-testid="design-photo-more"
        >
          {W.photos.more}
        </Button>
      ) : null}
      <Hint>{W.photos.from(STOCK_LIBRARY)}</Hint>
    </div>
  );
}

/** "Photo by Ana Lima on Unsplash", each name a link, as the library's rules ask wherever a photo shows. */
export function PhotoCredit({ by, byLink }: { by: string; byLink: string }) {
  const link = 'underline decoration-border-strong underline-offset-2 hover:text-text';
  return (
    <p className="mt-1 text-[11px] leading-snug text-text-3" data-testid="design-photo-credit">
      {W.photos.by}{' '}
      <a href={stockPhotoByHref(byLink)} target="_blank" rel="noreferrer" className={link}>
        {by}
      </a>{' '}
      {W.photos.on}{' '}
      <a href={STOCK_LIBRARY_HREF} target="_blank" rel="noreferrer" className={link}>
        {STOCK_LIBRARY}
      </a>
    </p>
  );
}
