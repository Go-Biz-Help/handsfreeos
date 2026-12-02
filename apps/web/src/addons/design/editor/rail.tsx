'use client';
/**
 * The editor's left side (docs/designstudio.md, "The editor"): a rail of what can go on the page, and the panel each
 * opens. Words (a heading, a subheading, body words, and the business's own details), Pictures (Your pictures, with
 * uploading for people who may), Shapes, Brand kit (the logo, color and font), and Layers (what's on the page, the
 * front first).
 */
import {
  layerName,
  startingFont,
  type DesignLayer,
  type DesignPicture,
} from '@hfos/core/addons/design/doc';
import {
  SHAPE_STARTERS,
  TEXT_STARTERS,
  type ShapeStarter,
  type TextStarter,
} from '@hfos/core/addons/design/things';
import { DESIGN_REFUSALS, DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { PICTURE_UPLOAD_AT_ONCE, type PictureRow } from '@hfos/core';
import {
  Circle,
  Image as ImageIcon,
  Layers,
  Lock,
  Minus,
  Palette,
  Shapes,
  Square,
  SquareRoundCorner,
  Type,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api/client';
import { logoSrc, pictureSrc } from '@/lib/look';
import { PICTURE_ACCEPT, pictureActions } from '@/lib/picture-actions';
import { cn } from '@/lib/utils';
import type { DesignKit } from '../types';

const W = DESIGN_WORDS.editor;

export const RAIL = ['words', 'pictures', 'shapes', 'kit', 'layers'] as const;
export type RailKey = (typeof RAIL)[number];

const RAIL_ICONS: Readonly<Record<RailKey, LucideIcon>> = {
  words: Type,
  pictures: ImageIcon,
  shapes: Shapes,
  kit: Palette,
  layers: Layers,
};
const SHAPE_ICONS: Readonly<Record<ShapeStarter, LucideIcon>> = {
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
  addShape(kind: ShapeStarter): void;
  addPicture(picture: DesignPicture): void;
  useBrandColor(): void;
  useBrandFont(): void;
  pick(id: string): void;
}

export function Rail({
  workspaceId,
  open,
  onOpen,
  kit,
  layers,
  picked,
  actions,
}: {
  workspaceId: string;
  open: RailKey | null;
  onOpen: (key: RailKey | null) => void;
  kit: DesignKit;
  /** Bottom to top, as the drawing keeps them. */
  layers: readonly DesignLayer[];
  picked: DesignLayer | null;
  actions: RailActions;
}) {
  return (
    <div className="flex flex-none border-r border-border bg-card">
      <nav
        className="flex w-[72px] flex-none flex-col gap-1 border-r border-border p-2"
        aria-label="Add to the page"
      >
        {RAIL.map((key) => {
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
            <PicturesPanel workspaceId={workspaceId} kit={kit} actions={actions} />
          ) : null}
          {open === 'shapes' ? <ShapesPanel actions={actions} /> : null}
          {open === 'kit' ? (
            <KitPanel workspaceId={workspaceId} kit={kit} picked={picked} actions={actions} />
          ) : null}
          {open === 'layers' ? (
            <LayersPanel layers={layers} picked={picked} actions={actions} />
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
    </div>
  );
}

function ShapesPanel({ actions }: { actions: RailActions }) {
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{W.shapes.hint}</Hint>
      <div className="grid grid-cols-2 gap-2">
        {SHAPE_STARTERS.map((kind) => {
          const Icon = SHAPE_ICONS[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => actions.addShape(kind)}
              className={cn(
                tile,
                'flex flex-col items-center gap-1.5 px-2 py-3 text-[12.5px] text-text-2',
              )}
              data-testid={`design-add-${kind}`}
            >
              <Icon className="h-7 w-7 text-text" strokeWidth={1.5} aria-hidden />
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
}: {
  workspaceId: string;
  kit: DesignKit;
  actions: RailActions;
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
  useEffect(() => {
    void load();
  }, [load]);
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

  const shown = (list ?? []).filter((p) => p.status !== 'failed');
  return (
    <div className="flex flex-col gap-2.5">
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
        </>
      ) : (
        <Hint>{DESIGN_REFUSALS.picturesNotYours}</Hint>
      )}
      {failed ? (
        <Hint>{W.pictures.loadFailed}</Hint>
      ) : list === null ? (
        <Hint>{W.pictures.loading}</Hint>
      ) : shown.length === 0 ? (
        <Hint>{W.pictures.empty}</Hint>
      ) : (
        <>
          <Hint>{W.pictures.hint}</Hint>
          <div className="grid grid-cols-2 gap-2" data-testid="design-pictures">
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
              onClick={actions.useBrandColor}
              data-testid="design-use-color"
            >
              {W.kit.useColor}
            </Button>
          </>
        ) : (
          <Hint>{W.kit.noColor}</Hint>
        )}
      </div>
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
          onClick={actions.useBrandFont}
          data-testid="design-use-font"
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

function LayersPanel({
  layers,
  picked,
  actions,
}: {
  layers: readonly DesignLayer[];
  picked: DesignLayer | null;
  actions: RailActions;
}) {
  const front = [...layers].reverse();
  return (
    <div className="flex flex-col gap-2.5">
      <Hint>{front.length ? W.layers.hint : W.layers.empty}</Hint>
      <ul className="flex flex-col gap-1" data-testid="design-layers">
        {front.map((l) => {
          const Icon = l.kind === 'text' ? Type : l.kind === 'image' ? ImageIcon : Shapes;
          return (
            <li key={l.id}>
              <button
                type="button"
                aria-pressed={picked?.id === l.id}
                onClick={() => actions.pick(l.id)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-control border px-2.5 py-2 text-left text-[13px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                  picked?.id === l.id
                    ? 'border-accent-soft bg-accent-soft text-accent-text'
                    : 'border-transparent text-text hover:bg-card-2',
                )}
                data-testid="design-layer"
              >
                <Icon className="h-3.5 w-3.5 flex-none text-text-3" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{layerName(l)}</span>
                {l.locked ? (
                  <Lock
                    className="h-3.5 w-3.5 flex-none text-text-3"
                    aria-label={W.layers.locked}
                  />
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
