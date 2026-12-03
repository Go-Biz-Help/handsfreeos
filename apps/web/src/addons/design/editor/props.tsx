'use client';
/**
 * The editor's right-hand panel (docs/designstudio.md, "The editor"): what's picked, and everything that can be
 * changed about it. Words get their font, size, weight, lining up, spacing, color and an effect (a shadow, a glow, an
 * outline, depth, neon and the rest, each on a tile that shows it); shapes their fill, outline and corners; pictures Crop, a circle to be cut to,
 * and their corners; an icon its color; a QR code its link and colors; a chart its kind, its names and numbers, what
 * shows, its colors and its font; a table its rows and columns, how it looks, its colors, its font and its words'
 * size (its words are typed on the page); and everything how see-through it is, where it
 * lines up on the page, what it's in front of, and Lock, Copy and Remove. Every one thing starts with Size and place:
 * its width, height, X, Y and angle to type, Keep shape, a lock on each of X, Y and the angle, Fit box to words
 * for a box of words, and Show sizes in, which swaps pixels and inches. A locked thing says so first, with Unlock
 * beside it. A font is picked from a list that tries
 * each on the page (./font-pick.tsx). With several picked, or a group, it's what can be done to them together: the
 * same Size and place for the box they fill, Group, lining up, Lock, Copy and Remove. With nothing picked it's the
 * page's own color and size. A box of words starts with AI words (./ai-words.tsx): new words, or the ones there written
 * again, to pick from.
 *
 * It's drawn inside the editor's right side (./side.tsx), under its Look tab, and scrolls on its own there.
 */
import { DESIGN_BLANKS, wordsWithBlank } from '@hfos/core/addons/design/blanks';
import {
  CHART_DOTS_MOST,
  CHART_KINDS,
  CHART_LABEL_MOST,
  CHART_NAMES,
  CHART_NUMBER_MOST,
  CHART_POINTS_MOST,
  CHART_UNIT_MOST,
  chartDataFromText,
  isChartKind,
  isOneNumber,
  typedNumber,
  type ChartPoint,
} from '@hfos/core/addons/design/charts';
import {
  DESIGN_LIMITS,
  fontWeightsOf,
  nearestWeight,
  QR_LINK_MOST,
  SHAPE_NAMES,
  TEXT_EFFECTS,
  TEXT_WEIGHT_NAMES,
  threeDBase,
  type ChartLayer,
  type DesignLayer,
  type TableLayer,
  type TextAlign,
  type TextEffectKind,
  type TextLayer,
  type ThreeD,
} from '@hfos/core/addons/design/doc';
import {
  TABLE_ALIGNS,
  TABLE_COLS_MOST,
  TABLE_HEADERS,
  TABLE_LINES,
  TABLE_ROWS_MOST,
  TABLE_SIZE_LEAST,
  TABLE_SIZE_MOST,
  tableAlign,
  tableAligned,
  tableSize,
  tableWithColumn,
  tableWithoutColumn,
  tableWithoutRow,
  tableWithRow,
  type TableAlign,
} from '@hfos/core/addons/design/drawn-tables';
import {
  curvedTo,
  curveOf,
  isBent,
  MOST_WAVES,
  waveOf,
  wavesOf,
  wavyTo,
} from '@hfos/core/addons/design/curve';
import {
  frameCutOf,
  frameShapeOf,
  isEmptyFrame,
  isFilledFrame,
} from '@hfos/core/addons/design/frames';
import { graphicColors, graphicInks } from '@hfos/core/addons/design/graphics';
import { PAGE_ALIGNS, type Box, type PageAlign } from '@hfos/core/addons/design/layout';
import { DRAWN_SHAPE_KEYS, type DrawnShapeKey } from '@hfos/core/addons/design/shapes';
import {
  DESIGN_UNITS,
  lengthTyped,
  shownLength,
  type DesignUnit,
} from '@hfos/core/addons/design/sizes';
import {
  chartSwapped,
  effectHasColor,
  keepsShape,
  MIN_SIDE,
  MIN_TEXT_WIDTH,
  newEffect,
  newThreeD,
  ORDERS,
  qrLinkOf,
  TEXT_EFFECT_NAMES,
  type Order,
} from '@hfos/core/addons/design/things';
import { THREE_D_TURN_MOST, threeDSide } from '@hfos/core/addons/design/threed';
import { DESIGN_WORDS, PAGE_ALIGN_WORDS } from '@hfos/core/addons/design/words';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowUp,
  Bold,
  BringToFront,
  ClipboardPaste,
  Copy,
  Crop,
  Group,
  ImageMinus,
  ImagePlus,
  Italic,
  Link2,
  Link2Off,
  Lock,
  LockOpen,
  Maximize2,
  Minus,
  MoveHorizontal,
  Plus,
  SendToBack,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
  Underline,
  Ungroup,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';
import { RemoveBackground } from './ai-pictures';
import { AiWords, type AiWordsFor } from './ai-words';
import { ColorPick, Follows } from './color';
import { FontPick } from './font-pick';
import { PhotoCredit } from './rail';
import { useWordsShots } from './shots';

const W = DESIGN_WORDS.editor;
const P = W.panel;

const ALIGN_ICONS: Readonly<Record<PageAlign, LucideIcon>> = {
  left: AlignStartVertical,
  center: AlignCenterVertical,
  right: AlignEndVertical,
  top: AlignStartHorizontal,
  middle: AlignCenterHorizontal,
  bottom: AlignEndHorizontal,
};
const ORDER_ICONS: Readonly<Record<Order, LucideIcon>> = {
  front: BringToFront,
  forward: ArrowUp,
  back: ArrowDown,
  toBack: SendToBack,
};
const ORDER_WORDS: Readonly<Record<Order, string>> = {
  front: P.front,
  forward: P.forward,
  back: P.back,
  toBack: P.toBack,
};
const TEXT_ALIGN: readonly { value: TextAlign; icon: LucideIcon; label: string }[] = [
  { value: 'left', icon: TextAlignStart, label: P.alignLeft },
  { value: 'center', icon: TextAlignCenter, label: P.alignCenter },
  { value: 'right', icon: TextAlignEnd, label: P.alignRight },
];

/** What the panel can ask the editor to do. A `key` makes changes in one drag or one burst of typing one undo step. */
export interface PropsActions {
  patch(patch: Record<string, unknown>, key?: string): void;
  background(color: string, key?: string): void;
  /** Opens Change size, about the page that's showing. */
  pageSize(): void;
  lineUp(how: PageAlign): void;
  /** A width or a height typed in, in the page's own units. For several picked, the box they fill together. */
  resize(ask: { width?: number; height?: number }, key: string): void;
  /** An angle typed in, in degrees: it turns about its middle. Several picked turn as one. */
  turnTo(degrees: number, key: string): void;
  /** With several picked: an X or a Y typed in for the box they fill together. */
  moveTo(to: { x?: number; y?: number }, key: string): void;
  /** With several picked: holds every one of them a way, or lets them all go. */
  hold(way: 'lockX' | 'lockY' | 'lockTurn', held: boolean): void;
  /** Locks everything picked, or unlocks it. */
  lock(locked: boolean): void;
  /** Makes the picked box of words as wide as its words. Several picked: every box of words among them. */
  fitWords(): void;
  /** Shows the picked words in a font without changing them, as the font list is looked through; null puts them back. */
  tryFont(font: string | null): void;
  order(how: Order): void;
  canOrder(how: Order): boolean;
  copy(): void;
  remove(): void;
  /** Makes what's picked one group, or takes its groups apart. */
  group(): void;
  ungroup(): void;
  readonly canGroup: boolean;
  readonly canUngroup: boolean;
  /** Opens Crop for the picture that's picked; `showAll` shows the whole picture again. */
  crop(): void;
  showAll(): void;
  /** Asks for the picked picture's background to be removed. */
  cutOut(): void;
  /** Opens Pictures for the frame that's picked: the one clicked there goes in it. */
  choosePicture(): void;
  /** Takes the picture out of the frame that's picked, and leaves the empty frame. */
  takeOut(): void;
  /** Shows sizes in pixels or in inches from now on: the person's own choice, and nothing in the design changes. */
  showIn(unit: DesignUnit): void;
}

/** What Size and place says of several things picked, or a group: the box they fill together, and what holds them. */
export interface BlockOf {
  /** The straight box they fill on the page, as the page drew them. */
  readonly box: Box;
  /** Their angle: the bottom one's. */
  readonly rotation: number;
  /** Whether one of them is held that way: then none of them is moved or turned that way by a number. */
  readonly lockX: boolean;
  readonly lockY: boolean;
  readonly lockTurn: boolean;
  /** Every one of them is locked. */
  readonly locked: boolean;
  /** One of them is a box of words that isn't locked. */
  readonly words: boolean;
  /** How far they can shrink and grow together, as what their sizes are multiplied by. */
  readonly least: number;
  readonly most: number;
}

/** Remove background, for the picture that's picked. */
export interface CutOutFor {
  /** Being removed now. */
  readonly busy: boolean;
  /** Why it can't be asked for just now, in words; null otherwise. */
  readonly stopped: string | null;
}

export function PropsPanel({
  layer,
  several,
  block,
  background,
  backgroundFollows,
  brandColor,
  moreColors,
  brandFont,
  headingFont,
  unit,
  ownUnit,
  size,
  sizeIn,
  sizes,
  ai,
  cutOut,
  canCurve,
  canFrames,
  canThreeD,
  cell,
  actions,
}: {
  /** The one thing picked; null with nothing picked, or several. */
  layer: DesignLayer | null;
  /** How many things are picked, when it's more than one; else 0. */
  several: number;
  /** The box several picked things fill together, once the page has drawn them; null otherwise. */
  block: BlockOf | null;
  background: string;
  /** Whether the page's color follows the brand kit. */
  backgroundFollows: boolean;
  brandColor: string | null;
  /** The brand kit's more colors, offered after its color wherever one is picked. */
  moreColors: readonly string[];
  brandFont: string | null;
  /** The brand kit's heading font, when it has one that isn't its font. */
  headingFont: string | null;
  /** The measure sizes and places are read and typed in: the page's own, unless the person picked the other. */
  unit: DesignUnit;
  /** What the page that's showing is measured in. */
  ownUnit: DesignUnit;
  /** That page's size, in words: "Post · 1080 × 1350". */
  size: string;
  /** That size in the measure sizes show in, when it isn't the page's own: "That’s 11.25 × 14.06 inches." */
  sizeIn: string | null;
  /** How many sizes the design's pages are: more than 1 when they aren't all the same. */
  sizes: number;
  /** What AI words goes by for the box of words that's picked; null with anything else picked. */
  ai: AiWordsFor | null;
  /** Remove background, where it's offered for the picture that's picked; null otherwise. */
  cutOut: CutOutFor | null;
  /** Whether words can be curved here: the API reached keeps a curve (see `curvedWords` on `design.design.get`). */
  canCurve: boolean;
  /** Whether a picture can be cut to a drawn shape here: the API reached keeps one (see `frames` on `design.design.get`). */
  canFrames: boolean;
  /** Whether a shape or words can be made 3D here: the API reached keeps it (see `threeD` on `design.design.get`). */
  canThreeD: boolean;
  /** The cell being typed in, when the table that's picked is being typed in on the page. */
  cell: { readonly row: number; readonly col: number } | null;
  actions: PropsActions;
}) {
  const lineUp = (locked: boolean) => (
    <Section title={P.lineUp}>
      <div className="grid grid-cols-6 gap-1">
        {PAGE_ALIGNS.map((how) => (
          <Toggle
            key={how}
            label={PAGE_ALIGN_WORDS[how]}
            icon={ALIGN_ICONS[how]}
            disabled={locked}
            onClick={() => actions.lineUp(how)}
            testId={`design-line-up-${how}`}
          />
        ))}
      </div>
    </Section>
  );
  if (several > 1)
    return (
      <section
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4"
        aria-label={P.several(several)}
        data-testid="design-props"
      >
        <div>
          <h2 className="text-[13.5px] font-semibold text-text" data-testid="design-props-title">
            {P.several(several)}
          </h2>
          <p className="mt-1 text-[12.5px] leading-snug text-text-3">{P.severalHint}</p>
        </div>
        {block?.locked ? (
          <div
            className="flex items-center gap-2 rounded-control border border-border bg-card-2 p-2.5"
            data-testid="design-locked-note"
          >
            <Lock className="h-4 w-4 flex-none text-text-3" aria-hidden />
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-text-2">
              {P.lockedNoteAll}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => actions.lock(false)}
              data-testid="design-unlock-now"
            >
              {P.unlock}
            </Button>
          </div>
        ) : null}
        {block ? (
          <BlockSizeAndPlace block={block} unit={unit} own={ownUnit} actions={actions} />
        ) : null}
        <Section>
          <GroupButtons actions={actions} />
          <p className="text-[12px] leading-snug text-text-3">{P.groupHint}</p>
        </Section>
        {lineUp(!!block?.locked)}
        <div className="mt-auto grid grid-cols-3 gap-1.5 border-t border-border pt-4">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => actions.lock(!block?.locked)}
            data-testid="design-lock"
          >
            {block?.locked ? (
              <LockOpen className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Lock className="h-3.5 w-3.5" aria-hidden />
            )}
            {block?.locked ? P.unlock : P.lock}
          </Button>
          <Button variant="secondary" size="sm" onClick={actions.copy} data-testid="design-copy">
            <Copy className="h-3.5 w-3.5" aria-hidden />
            {P.copy}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="text-danger-text"
            onClick={actions.remove}
            data-testid="design-remove"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            {P.remove}
          </Button>
        </div>
      </section>
    );
  if (!layer)
    return (
      <section
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4"
        aria-label={P.page}
        data-testid="design-props"
      >
        <div>
          <h2 className="text-[13.5px] font-semibold text-text">{P.nothing}</h2>
          <p className="mt-1 text-[12.5px] leading-snug text-text-3">{P.nothingHint}</p>
        </div>
        <Section title={P.page}>
          <ColorPick
            label={W.kit.background}
            value={background}
            onChange={(c, key) => c && actions.background(c, key)}
            brand={brandColor}
            more={moreColors}
            follows={backgroundFollows}
            testId="design-page-color"
          />
        </Section>
        <Section title={DESIGN_WORDS.resize.sizeLabel}>
          <p className="text-[13px] text-text" data-testid="design-page-size">
            {size}
          </p>
          {sizeIn ? (
            <p className="text-[12.5px] leading-snug text-text-3" data-testid="design-page-size-in">
              {sizeIn}
            </p>
          ) : null}
          {sizes > 1 ? (
            <p className="text-[12.5px] leading-snug text-text-3" data-testid="design-page-sizes">
              {DESIGN_WORDS.resize.sizes(sizes)}
            </p>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={actions.pageSize}
            data-testid="design-page-size-change"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />
            {DESIGN_WORDS.resize.action}
          </Button>
          <ShowIn unit={unit} own={ownUnit} onPick={actions.showIn} />
        </Section>
      </section>
    );
  const line = layer.kind === 'shape' && layer.shape === 'line';
  const emptyFrame = isEmptyFrame(layer);
  const title =
    layer.kind === 'text'
      ? P.text
      : emptyFrame
        ? P.emptyFrame
        : isFilledFrame(layer)
          ? P.framed
          : layer.kind === 'image'
            ? layer.picture.from === 'logo'
              ? P.logo
              : layer.picture.from === 'stock'
                ? P.photo
                : layer.picture.from === 'clip'
                  ? P.clip
                  : P.image
            : layer.kind === 'icon'
              ? P.icon
              : layer.kind === 'graphic'
                ? P.graphic
                : layer.kind === 'chart'
                  ? P.chart
                  : layer.kind === 'table'
                    ? P.table
                    : layer.kind === 'qr'
                      ? P.qr
                      : line
                        ? P.line
                        : P.shape;
  // Words in 3D show without an effect: where a box says both, it's in 3D.
  const effect = layer.kind === 'text' && !layer.threeD ? layer.effect : undefined;
  // Curved words aren't wavy as well: a box that says both is curved.
  const wavy = layer.kind === 'text' && !curveOf(layer.curve) ? waveOf(layer.wave) : 0;
  const seeThrough = Math.round((1 - layer.opacity) * 100);
  return (
    <section
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4"
      aria-label={title}
      data-testid="design-props"
    >
      <h2 className="text-[13.5px] font-semibold text-text" data-testid="design-props-title">
        {title}
      </h2>

      {layer.locked ? (
        <div
          className="flex items-center gap-2 rounded-control border border-border bg-card-2 p-2.5"
          data-testid="design-locked-note"
        >
          <Lock className="h-4 w-4 flex-none text-text-3" aria-hidden />
          <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-text-2">{P.lockedNote}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => actions.patch({ locked: false })}
            data-testid="design-unlock-now"
          >
            {P.unlock}
          </Button>
        </div>
      ) : null}

      <SizeAndPlace layer={layer} unit={unit} own={ownUnit} actions={actions} />

      {layer.kind === 'text' ? (
        <>
          {ai ? (
            // A new one for each box: an answer for the last box never lands in this one.
            <AiWords
              key={layer.id}
              text={layer.text}
              from={ai}
              onUse={(text) => actions.patch({ text })}
            />
          ) : null}
          <Section>
            <Labeled label={P.addBlank}>
              {(id) => (
                <select
                  id={id}
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    actions.patch({
                      text: wordsWithBlank(layer.text, e.target.value, DESIGN_LIMITS.text),
                    });
                  }}
                  disabled={layer.locked}
                  className={selectClass}
                  data-testid="design-add-blank"
                >
                  <option value="">{P.addBlankPick}</option>
                  {DESIGN_BLANKS.filter((b) => b.offered).map((b) => (
                    <option key={b.path} value={b.path}>
                      {b.label}
                    </option>
                  ))}
                </select>
              )}
            </Labeled>
            <p className="text-[12px] leading-snug text-text-3">{P.addBlankHint}</p>
          </Section>
          <Section>
            <Labeled label={P.font}>
              {(id) => (
                <FontPick
                  id={id}
                  value={layer.font}
                  brandFont={brandFont}
                  headingFont={headingFont}
                  onTry={actions.tryFont}
                  onPick={(font) =>
                    actions.patch({ font, weight: nearestWeight(font, layer.weight) })
                  }
                />
              )}
            </Labeled>
            {layer.fontFrom ? <Follows testId="design-font-follows" /> : null}
            <div className="grid grid-cols-2 gap-2.5">
              <Num
                label={P.size}
                value={layer.size}
                min={4}
                max={2000}
                step={1}
                onChange={(size) => actions.patch({ size }, 'size')}
                testId="design-size"
              />
              <Labeled label={P.weight}>
                {(id) => (
                  <select
                    id={id}
                    value={layer.weight}
                    onChange={(e) => actions.patch({ weight: Number(e.target.value) })}
                    className={selectClass}
                    data-testid="design-weight"
                  >
                    {fontWeightsOf(layer.font).map((w) => (
                      <option key={w} value={w}>
                        {TEXT_WEIGHT_NAMES[w]}
                      </option>
                    ))}
                  </select>
                )}
              </Labeled>
            </div>
            <div className="flex items-center gap-1.5">
              <Toggle
                label={P.bold}
                icon={Bold}
                on={layer.weight >= 600}
                onClick={() =>
                  actions.patch({
                    weight: nearestWeight(layer.font, layer.weight >= 600 ? 400 : 700),
                  })
                }
                testId="design-bold"
              />
              <Toggle
                label={P.italic}
                icon={Italic}
                on={layer.italic}
                onClick={() => actions.patch({ italic: !layer.italic })}
                testId="design-italic"
              />
              <Toggle
                label={P.underline}
                icon={Underline}
                on={layer.underline}
                onClick={() => actions.patch({ underline: !layer.underline })}
                testId="design-underline"
              />
              <span className="mx-1 h-5 w-px bg-border" aria-hidden />
              {TEXT_ALIGN.map((a) => (
                <Toggle
                  key={a.value}
                  label={a.label}
                  icon={a.icon}
                  on={layer.align === a.value}
                  onClick={() => actions.patch({ align: a.value })}
                  testId={`design-align-${a.value}`}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Num
                label={P.lineHeight}
                value={layer.lineHeight}
                min={0.7}
                max={3}
                step={0.05}
                onChange={(lineHeight) => actions.patch({ lineHeight }, 'lineHeight')}
                testId="design-line-height"
              />
              <Num
                label={P.letterSpacing}
                value={layer.spacing}
                min={-0.2}
                max={1}
                step={0.01}
                onChange={(spacing) => actions.patch({ spacing }, 'spacing')}
                testId="design-letter-spacing"
              />
            </div>
          </Section>
          <Section>
            <ColorPick
              label={P.color}
              value={layer.color}
              onChange={(color, key) => color && actions.patch({ color }, key)}
              brand={brandColor}
              more={moreColors}
              follows={!!layer.colorFrom}
              testId="design-color"
            />
            <p className="text-[12px] leading-snug text-text-3">{P.editWords}</p>
          </Section>
          <Section>
            <fieldset data-testid="design-effect">
              <legend className="mb-1.5 text-[12.5px] font-medium text-text">{P.effect}</legend>
              <EffectTiles
                layer={layer}
                paper={background}
                onPick={(kind) =>
                  actions.patch({
                    effect: kind ? newEffect(kind, layer.color) : undefined,
                    // An effect makes words in 3D flat again: one or the other shows.
                    ...(kind && layer.threeD ? { threeD: undefined } : {}),
                  })
                }
              />
            </fieldset>
            {effect ? (
              <>
                {/* Hollow and neon letters are in the words' own color. */}
                {effectHasColor(effect.kind) ? (
                  <ColorPick
                    label={P.effectColor}
                    value={effect.color}
                    onChange={(color, key) =>
                      color && actions.patch({ effect: { ...effect, color } }, key)
                    }
                    brand={brandColor}
                    more={moreColors}
                    follows={!!effect.colorFrom}
                    testId="design-effect-color"
                  />
                ) : null}
                <Labeled
                  label={P.effectAmount}
                  hint={P.effectAmountValue(Math.round(effect.amount * 100))}
                >
                  {(id) => (
                    <input
                      id={id}
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(effect.amount * 100)}
                      onChange={(e) =>
                        actions.patch(
                          { effect: { ...effect, amount: Number(e.target.value) / 100 } },
                          'effect-amount',
                        )
                      }
                      className="w-full accent-[var(--accent)]"
                      data-testid="design-effect-amount"
                    />
                  )}
                </Labeled>
              </>
            ) : null}
          </Section>
          {canThreeD || layer.threeD ? (
            <ThreeDSection
              layer={layer}
              actions={actions}
              brandColor={brandColor}
              moreColors={moreColors}
            />
          ) : null}
          {canCurve || isBent(layer) ? (
            <Section>
              <Labeled
                label={P.curve}
                hint={P.curveValue(Math.round(curveOf(layer.curve) * 100))}
                title={P.curveHint}
              >
                {(id) => (
                  <input
                    id={id}
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={Math.round(curveOf(layer.curve) * 100)}
                    onChange={(e) =>
                      actions.patch(
                        curvedTo(layer, Number(e.target.value) / 100, MIN_TEXT_WIDTH),
                        'curve',
                      )
                    }
                    className="w-full accent-[var(--accent)]"
                    data-testid="design-curve"
                  />
                )}
              </Labeled>
              <Labeled label={P.wave} hint={P.waveValue(Math.round(wavy * 100))} title={P.waveHint}>
                {(id) => (
                  <input
                    id={id}
                    type="range"
                    min={-100}
                    max={100}
                    step={5}
                    value={Math.round(wavy * 100)}
                    onChange={(e) =>
                      actions.patch(
                        wavyTo(layer, Number(e.target.value) / 100, undefined, MIN_TEXT_WIDTH),
                        'wave',
                      )
                    }
                    className="w-full accent-[var(--accent)]"
                    data-testid="design-wave"
                  />
                )}
              </Labeled>
              {wavy ? (
                <Labeled label={P.waves} hint={P.wavesValue(wavesOf(layer.waves))}>
                  {(id) => (
                    <input
                      id={id}
                      type="range"
                      min={1}
                      max={MOST_WAVES}
                      step={1}
                      value={wavesOf(layer.waves)}
                      onChange={(e) =>
                        actions.patch(
                          wavyTo(layer, wavy, Number(e.target.value), MIN_TEXT_WIDTH),
                          'waves',
                        )
                      }
                      className="w-full accent-[var(--accent)]"
                      data-testid="design-waves"
                    />
                  )}
                </Labeled>
              ) : null}
              {isBent(layer) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => actions.patch(curvedTo(layer, 0, MIN_TEXT_WIDTH))}
                  data-testid="design-curve-straight"
                >
                  {P.curveStraight}
                </Button>
              ) : (
                <p className="text-[12px] leading-snug text-text-3">{P.curveHint}</p>
              )}
            </Section>
          ) : null}
        </>
      ) : null}

      {emptyFrame ? (
        <Section>
          <p className="text-[12px] leading-snug text-text-3">{P.frameHint}</p>
          <Button
            variant="secondary"
            size="sm"
            disabled={layer.locked}
            onClick={actions.choosePicture}
            data-testid="design-frame-choose"
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden />
            {P.frameChoose}
          </Button>
          <p className="text-[12px] leading-snug text-text-3">{P.frameChooseHint}</p>
          <Labeled label={P.frameShape}>
            {(id) => (
              <select
                id={id}
                value={frameCutOf(layer)}
                disabled={layer.locked}
                onChange={(e) => {
                  const shape = frameShapeOf(e.target.value as 'box' | 'oval' | DrawnShapeKey);
                  // Only a box has corners to round.
                  actions.patch(shape === 'rect' ? { shape } : { shape, radius: 0 });
                }}
                className={selectClass}
                data-testid="design-frame-shape"
              >
                <option value="box">{SHAPE_NAMES.rect}</option>
                <option value="oval">{SHAPE_NAMES.ellipse}</option>
                {DRAWN_SHAPE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {SHAPE_NAMES[key]}
                  </option>
                ))}
              </select>
            )}
          </Labeled>
          {layer.shape === 'rect' ? (
            <Num
              label={P.corners}
              value={layer.radius}
              min={0}
              max={Math.round(Math.min(layer.width, layer.height) / 2)}
              step={1}
              onChange={(radius) => actions.patch({ radius }, 'radius')}
              testId="design-corners"
            />
          ) : null}
        </Section>
      ) : null}

      {layer.kind === 'shape' && !line && !emptyFrame ? (
        <Section>
          <ColorPick
            label={P.fill}
            value={layer.fill}
            // A shape with neither fill nor outline can't be seen: taking its fill away gives it an outline.
            onChange={(fill, key) =>
              actions.patch(
                fill === null && !(layer.stroke && layer.strokeWidth > 0)
                  ? {
                      fill: null,
                      stroke: layer.stroke ?? layer.fill ?? '#1a1d23',
                      strokeWidth: Math.max(2, layer.strokeWidth),
                    }
                  : { fill },
                key,
              )
            }
            brand={brandColor}
            more={moreColors}
            follows={!!layer.fillFrom && layer.fill !== null}
            none={P.noFill}
            testId="design-fill"
          />
          <ColorPick
            label={P.outline}
            value={layer.stroke && layer.strokeWidth > 0 ? layer.stroke : null}
            onChange={(stroke, key) =>
              actions.patch(
                stroke === null
                  ? layer.fill
                    ? { stroke: null, strokeWidth: 0 }
                    : {}
                  : { stroke, strokeWidth: Math.max(2, layer.strokeWidth) },
                key,
              )
            }
            brand={brandColor}
            more={moreColors}
            follows={!!layer.strokeFrom && !!layer.stroke && layer.strokeWidth > 0}
            none={layer.fill ? P.noOutline : undefined}
            testId="design-outline"
          />
          <div className="grid grid-cols-2 gap-2.5">
            {layer.stroke && layer.strokeWidth > 0 ? (
              <Num
                label={P.thickness}
                value={layer.strokeWidth}
                min={1}
                max={400}
                step={1}
                onChange={(strokeWidth) => actions.patch({ strokeWidth }, 'strokeWidth')}
                testId="design-thickness"
              />
            ) : null}
            {layer.shape === 'rect' ? (
              <Num
                label={P.corners}
                value={layer.radius}
                min={0}
                max={Math.round(Math.min(layer.width, layer.height) / 2)}
                step={1}
                onChange={(radius) => actions.patch({ radius }, 'radius')}
                testId="design-corners"
              />
            ) : null}
          </div>
        </Section>
      ) : null}
      {layer.kind === 'shape' && !line && !emptyFrame && (canThreeD || layer.threeD) ? (
        <ThreeDSection
          layer={layer}
          actions={actions}
          brandColor={brandColor}
          moreColors={moreColors}
        />
      ) : null}

      {layer.kind === 'shape' && line ? (
        <Section>
          <ColorPick
            label={P.color}
            value={layer.stroke}
            onChange={(stroke, key) => stroke && actions.patch({ stroke }, key)}
            brand={brandColor}
            more={moreColors}
            follows={!!layer.strokeFrom}
            testId="design-color"
          />
          <Num
            label={P.thickness}
            value={layer.strokeWidth}
            min={1}
            max={400}
            step={1}
            onChange={(strokeWidth) =>
              actions.patch({ strokeWidth, height: strokeWidth }, 'strokeWidth')
            }
            testId="design-thickness"
          />
        </Section>
      ) : null}

      {layer.kind === 'image' ? (
        <Section>
          {layer.inFrame ? (
            // A frame's own: another picture, another part of it, or none. All of it showing again is in the
            // box that chooses the part.
            <div className="flex flex-col gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={layer.locked}
                onClick={actions.choosePicture}
                data-testid="design-frame-choose"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden />
                {P.frameAnother}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={layer.locked}
                onClick={actions.crop}
                data-testid="design-crop"
              >
                <Crop className="h-3.5 w-3.5" aria-hidden />
                {P.framePart}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={layer.locked}
                onClick={actions.takeOut}
                data-testid="design-frame-take-out"
              >
                <ImageMinus className="h-3.5 w-3.5" aria-hidden />
                {P.frameTakeOut}
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={layer.locked}
                onClick={actions.crop}
                data-testid="design-crop"
              >
                <Crop className="h-3.5 w-3.5" aria-hidden />
                {P.crop}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={layer.locked || !layer.crop}
                onClick={actions.showAll}
                data-testid="design-show-all"
              >
                {P.showAll}
              </Button>
            </div>
          )}
          <p className="text-[12px] leading-snug text-text-3">
            {layer.inFrame ? P.framePartHint : P.cropHint}
          </p>
          {cutOut ? (
            <RemoveBackground
              busy={cutOut.busy}
              locked={!!layer.locked}
              stopped={cutOut.stopped}
              onRun={actions.cutOut}
            />
          ) : null}
          <fieldset>
            <legend className="mb-1.5 text-[12.5px] font-medium text-text">{P.frame}</legend>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={!layer.frame || layer.frame === 'box'}
                onClick={() => actions.patch({ frame: undefined })}
                className={chipClass(!layer.frame || layer.frame === 'box')}
                data-testid="design-frame-box"
              >
                {P.frameBox}
              </button>
              <button
                type="button"
                aria-pressed={layer.frame === 'oval'}
                onClick={() => actions.patch({ frame: 'oval' })}
                className={chipClass(layer.frame === 'oval')}
                data-testid="design-frame-oval"
              >
                {P.frameOval}
              </button>
            </div>
            {canFrames ? (
              <select
                aria-label={P.frameMore}
                value={
                  layer.frame && layer.frame !== 'box' && layer.frame !== 'oval' ? layer.frame : ''
                }
                onChange={(e) => e.target.value && actions.patch({ frame: e.target.value })}
                className={cn(selectClass, 'mt-1.5')}
                data-testid="design-frame-more"
              >
                <option value="">{P.frameMorePick}</option>
                {DRAWN_SHAPE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {SHAPE_NAMES[key]}
                  </option>
                ))}
              </select>
            ) : null}
          </fieldset>
          {layer.frame && layer.frame !== 'box' ? null : (
            <Num
              label={P.corners}
              value={layer.radius}
              min={0}
              max={Math.round(Math.min(layer.width, layer.height) / 2)}
              step={1}
              onChange={(radius) => actions.patch({ radius }, 'radius')}
              testId="design-corners"
            />
          )}
          {layer.picture.from === 'stock' ? (
            <PhotoCredit by={layer.picture.by} byLink={layer.picture.byLink} />
          ) : null}
          {layer.picture.from === 'clip' ? (
            <p className="text-[12.5px] leading-snug text-text-3" data-testid="design-clip-more">
              {P.clipMore}
            </p>
          ) : null}
        </Section>
      ) : null}

      {layer.kind === 'icon' ? (
        <Section>
          <ColorPick
            label={P.color}
            value={layer.color}
            onChange={(color, key) => color && actions.patch({ color }, key)}
            brand={brandColor}
            more={moreColors}
            follows={!!layer.colorFrom}
            testId="design-color"
          />
        </Section>
      ) : null}

      {layer.kind === 'graphic' ? (
        <Section>
          <ColorPick
            label={P.color}
            value={layer.color}
            onChange={(color, key) => color && actions.patch({ color }, key)}
            brand={brandColor}
            more={moreColors}
            follows={!!layer.colorFrom}
            testId="design-color"
          />
          {/* Its other colors, as picked or as the graphic starts them. They're kept as picked: only the main one
              follows the brand kit. */}
          {graphicColors(layer.graphic) > 1 ? (
            <ColorPick
              label={P.color2}
              value={graphicInks(layer.graphic, layer.color, layer.color2, layer.color3)[1]}
              onChange={(color2, key) =>
                color2 && actions.patch({ color2 }, key ? `${key}-2` : undefined)
              }
              brand={brandColor}
              more={moreColors}
              testId="design-color-2"
            />
          ) : null}
          {graphicColors(layer.graphic) > 2 ? (
            <ColorPick
              label={P.color3}
              value={graphicInks(layer.graphic, layer.color, layer.color2, layer.color3)[2]}
              onChange={(color3, key) =>
                color3 && actions.patch({ color3 }, key ? `${key}-3` : undefined)
              }
              brand={brandColor}
              more={moreColors}
              testId="design-color-3"
            />
          ) : null}
        </Section>
      ) : null}

      {layer.kind === 'chart' ? (
        <ChartProps
          // A new one for each chart: a number half typed for one never lands in another.
          key={layer.id}
          layer={layer}
          brandColor={brandColor}
          moreColors={moreColors}
          brandFont={brandFont}
          headingFont={headingFont}
          actions={actions}
        />
      ) : null}

      {layer.kind === 'table' ? (
        <TableProps
          layer={layer}
          cell={cell}
          brandColor={brandColor}
          moreColors={moreColors}
          brandFont={brandFont}
          headingFont={headingFont}
          actions={actions}
        />
      ) : null}

      {layer.kind === 'qr' ? (
        <Section>
          <LinkBox
            // A new one for each code: what's half typed for one never lands in another.
            key={layer.id}
            value={layer.link}
            onChange={(link) => actions.patch({ link }, 'link')}
          />
          <ColorPick
            label={P.color}
            value={layer.color}
            onChange={(color, key) => color && actions.patch({ color }, key)}
            brand={brandColor}
            more={moreColors}
            follows={!!layer.colorFrom}
            testId="design-color"
          />
          <ColorPick
            label={P.behind}
            value={layer.background}
            onChange={(background, key) => actions.patch({ background }, key)}
            brand={brandColor}
            more={moreColors}
            none={P.noBehind}
            testId="design-behind"
          />
          {layer.background === null ? (
            <p className="text-[12px] leading-snug text-text-3">{P.behindHint}</p>
          ) : null}
        </Section>
      ) : null}

      <Section>
        <Labeled label={P.opacity} hint={P.opacityValue(seeThrough)}>
          {(id) => (
            <input
              id={id}
              type="range"
              min={0}
              max={95}
              step={5}
              value={seeThrough}
              onChange={(e) =>
                actions.patch(
                  { opacity: Math.round(100 - Number(e.target.value)) / 100 },
                  'opacity',
                )
              }
              className="w-full accent-[var(--accent)]"
              data-testid="design-opacity"
            />
          )}
        </Labeled>
      </Section>

      {lineUp(layer.locked)}

      <Section title={P.order}>
        <div className="grid grid-cols-4 gap-1">
          {ORDERS.map((how) => (
            <Toggle
              key={how}
              label={ORDER_WORDS[how]}
              icon={ORDER_ICONS[how]}
              disabled={!actions.canOrder(how)}
              onClick={() => actions.order(how)}
              testId={`design-order-${how}`}
            />
          ))}
        </div>
      </Section>

      {actions.canUngroup ? (
        <Section>
          <p className="text-[12px] leading-snug text-text-3">{P.inGroup}</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={actions.ungroup}
            data-testid="design-ungroup"
          >
            <Ungroup className="h-3.5 w-3.5" aria-hidden />
            {P.ungroup}
          </Button>
        </Section>
      ) : null}

      <div className="mt-auto grid grid-cols-3 gap-1.5 border-t border-border pt-4">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => actions.patch({ locked: !layer.locked })}
          data-testid="design-lock"
        >
          {layer.locked ? (
            <LockOpen className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <Lock className="h-3.5 w-3.5" aria-hidden />
          )}
          {layer.locked ? P.unlock : P.lock}
        </Button>
        <Button variant="secondary" size="sm" onClick={actions.copy} data-testid="design-copy">
          <Copy className="h-3.5 w-3.5" aria-hidden />
          {P.copy}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="text-danger-text"
          onClick={actions.remove}
          data-testid="design-remove"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          {P.remove}
        </Button>
      </div>
    </section>
  );
}

const selectClass =
  'h-8 w-full min-w-0 rounded-control border border-border-strong bg-card px-2 text-[13px] text-text focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring';

/** A slider of the 3D section: its name, what it's at said beside it, and the slider itself. */
function ThreeDSlide({
  label,
  says,
  title,
  min,
  max,
  value,
  onChange,
  testId,
}: {
  label: string;
  says: string;
  title?: string;
  min: number;
  max: number;
  value: number;
  onChange(value: number): void;
  testId: string;
}) {
  return (
    <Labeled label={label} hint={says} title={title}>
      {(id) => (
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={5}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full accent-[var(--accent)]"
          data-testid={testId}
        />
      )}
    </Labeled>
  );
}

/**
 * 3D for a shape or a box of words (docs/designstudio.md, "3D"): a switch, then how deep it is, how far it's turned
 * and tipped, its sides' color and the shadow under it. Words in 3D show without an effect, so making them 3D takes
 * their effect off.
 */
function ThreeDSection({
  layer,
  actions,
  brandColor,
  moreColors,
}: {
  layer: Extract<DesignLayer, { kind: 'text' | 'shape' }>;
  actions: PropsActions;
  brandColor: string | null;
  moreColors: readonly string[];
}) {
  const threeD = layer.threeD;
  const words = layer.kind === 'text';
  const set = (next: Partial<ThreeD>, key?: string) =>
    threeD && actions.patch({ threeD: { ...threeD, ...next } }, key);
  const depth = Math.round((threeD?.depth ?? 0) * 100);
  const shadow = Math.round((threeD?.shadow ?? 0) * 100);
  const shade = threeDSide(threeDBase(layer).own);
  return (
    <Section title={P.threeD}>
      <Checkbox
        label={P.threeDOn}
        checked={!!threeD}
        disabled={layer.locked}
        onChange={(e) =>
          actions.patch(
            e.target.checked
              ? { threeD: newThreeD(), ...(words ? { effect: undefined } : {}) }
              : { threeD: undefined },
          )
        }
        data-testid="design-3d"
      />
      {threeD ? (
        <>
          <ThreeDSlide
            label={P.threeDDepth}
            says={P.threeDDepthValue(depth)}
            min={0}
            max={100}
            value={depth}
            onChange={(v) => set({ depth: v / 100 }, '3d-depth')}
            testId="design-3d-depth"
          />
          <ThreeDSlide
            label={P.threeDTurn}
            says={P.threeDTurnValue(Math.round(threeD.turn))}
            title={P.threeDTurnHint}
            min={-THREE_D_TURN_MOST}
            max={THREE_D_TURN_MOST}
            value={Math.round(threeD.turn)}
            onChange={(turn) => set({ turn }, '3d-turn')}
            testId="design-3d-turn"
          />
          <ThreeDSlide
            label={P.threeDTilt}
            says={P.threeDTiltValue(Math.round(threeD.tilt))}
            title={P.threeDTiltHint}
            min={-THREE_D_TURN_MOST}
            max={THREE_D_TURN_MOST}
            value={Math.round(threeD.tilt)}
            onChange={(tilt) => set({ tilt }, '3d-tilt')}
            testId="design-3d-tilt"
          />
          {threeD.turn === 0 && threeD.tilt === 0 ? (
            <p className="text-[12px] leading-snug text-text-3" data-testid="design-3d-straight">
              {P.threeDStraight}
            </p>
          ) : null}
          <ColorPick
            label={P.threeDColor}
            value={threeD.color ?? shade}
            // The shade it already has, typed or tabbed past, isn't a pick: its sides go on following its own color.
            onChange={(color, key) =>
              color && (threeD.color || color !== shade) && set({ color }, key)
            }
            brand={brandColor}
            more={moreColors}
            testId="design-3d-color"
          />
          {threeD.color ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const { color: _picked, ...own } = threeD;
                actions.patch({ threeD: own });
              }}
              data-testid="design-3d-own-color"
            >
              {P.threeDUseOwn}
            </Button>
          ) : (
            <p className="text-[12px] leading-snug text-text-3">{P.threeDOwnColor}</p>
          )}
          <ThreeDSlide
            label={P.threeDShadow}
            says={P.threeDShadowValue(shadow)}
            min={0}
            max={100}
            value={shadow}
            onChange={(v) => set({ shadow: v / 100 }, '3d-shadow')}
            testId="design-3d-shadow"
          />
          {words ? <p className="text-[12px] leading-snug text-text-3">{P.threeDWords}</p> : null}
        </>
      ) : (
        <p className="text-[12px] leading-snug text-text-3">{P.threeDHint}</p>
      )}
    </Section>
  );
}

/** An effect's tile: as wide as a third of the panel, and its small picture's own shape. */
const FX_TILE = { width: 76, height: 46 } as const;
const FX_KINDS: readonly (TextEffectKind | null)[] = [null, ...TEXT_EFFECTS];

/**
 * Every effect on a tile, each a small picture of two letters in the picked words' own font and color with the
 * effect as it first comes, on the page's color: what it will look like, before it's clicked. Drawn by the page's own
 * drawing code (./shots.ts).
 */
function EffectTiles({
  layer,
  paper,
  onPick,
}: {
  layer: TextLayer;
  paper: string;
  onPick(kind: TextEffectKind | null): void;
}) {
  const { font, weight, italic, color } = layer;
  const samples = useMemo(
    () =>
      FX_KINDS.map((kind): TextLayer => ({
        ...newEffectSample(font, weight, italic, color),
        ...(kind ? { effect: newEffect(kind, color) } : {}),
      })),
    [font, weight, italic, color],
  );
  const shots = useWordsShots(
    samples,
    `${font}|${weight}|${italic}|${color}`,
    FX_TILE.width,
    FX_TILE.height,
    paper,
  );
  const on = layer.effect?.kind ?? null;
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {FX_KINDS.map((kind, i) => (
        <button
          key={kind ?? 'none'}
          type="button"
          aria-pressed={on === kind}
          onClick={() => onPick(kind)}
          className={cn(
            'flex flex-col items-stretch gap-1 rounded-control border p-1 text-center text-[11.5px] leading-tight focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
            on === kind
              ? 'border-accent bg-accent-soft font-medium text-accent-text'
              : 'border-border-strong bg-card text-text-2 hover:border-accent hover:bg-card-2 hover:text-text',
          )}
          data-testid={`design-effect-${kind ?? 'none'}`}
        >
          <span
            className="block overflow-hidden rounded-[5px] border border-border"
            style={{ aspectRatio: `${FX_TILE.width} / ${FX_TILE.height}`, backgroundColor: paper }}
          >
            {shots[i] ? (
              <img src={shots[i]} alt="" className="h-full w-full" draggable={false} />
            ) : null}
          </span>
          {kind ? TEXT_EFFECT_NAMES[kind] : P.effectNone}
        </button>
      ))}
    </div>
  );
}

/** Two letters to show an effect on: in the picked words' own font and color, sized for a tile. */
const newEffectSample = (
  font: string,
  weight: TextLayer['weight'],
  italic: boolean,
  color: string,
): TextLayer => ({
  id: 'effectsample',
  kind: 'text',
  x: 0,
  y: 0,
  rotation: 0,
  opacity: 1,
  locked: false,
  width: FX_TILE.width,
  text: 'Ag',
  font,
  size: 27,
  weight,
  italic,
  underline: false,
  align: 'center',
  color,
  lineHeight: 1,
  spacing: 0,
});

const chipClass = (on: boolean) =>
  cn(
    'h-7 rounded-full border px-2.5 text-[12.5px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
    on
      ? 'border-accent-soft bg-accent-soft text-accent-text'
      : 'border-border-strong bg-card text-text-2 hover:bg-card-2 hover:text-text',
  );

function GroupButtons({ actions }: { actions: PropsActions }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <Button
        variant="secondary"
        size="sm"
        disabled={!actions.canGroup}
        onClick={actions.group}
        data-testid="design-group"
      >
        <Group className="h-3.5 w-3.5" aria-hidden />
        {P.group}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={!actions.canUngroup}
        onClick={actions.ungroup}
        data-testid="design-ungroup"
      >
        <Ungroup className="h-3.5 w-3.5" aria-hidden />
        {P.ungroup}
      </Button>
    </div>
  );
}

/**
 * A thing's size, place and angle, to read and to type (docs/designstudio.md, "Size and place"): in pixels on a
 * design to post and inches on one to print. Keep shape ties a shape's width and height together; a lock beside X,
 * Y or the angle holds it that way while the rest stays free. A box of words has Fit box to words.
 */
function SizeAndPlace({
  layer,
  unit,
  own,
  actions,
}: {
  layer: DesignLayer;
  unit: DesignUnit;
  own: DesignUnit;
  actions: PropsActions;
}) {
  const line = layer.kind === 'shape' && layer.shape === 'line';
  const words = layer.kind === 'text';
  const off = layer.locked;
  const kept = keepsShape(layer);
  // Only a shape, a graphic, a chart, a table and a frame can be let go of their shape: a picture changes shape by
  // cropping.
  const canFree =
    (layer.kind === 'shape' && !line) ||
    layer.kind === 'graphic' ||
    layer.kind === 'chart' ||
    layer.kind === 'table' ||
    isFilledFrame(layer);
  const step = unit === 'in' ? 0.05 : 1;
  const far = shownLength(20_000, unit);
  const least = (units: number) => (unit === 'in' ? 0.01 : units);
  return (
    <Section title={P.sizePlace(unit)}>
      <div className="grid grid-cols-[minmax(0,1fr)_32px_minmax(0,1fr)_32px] items-end gap-1.5">
        <Num
          label={line ? P.length : P.width}
          value={shownLength(layer.width, unit)}
          min={least(words ? MIN_TEXT_WIDTH : line ? MIN_SIDE : 1)}
          max={far}
          step={step}
          disabled={off}
          onChange={(w) => actions.resize({ width: lengthTyped(w, unit) }, 'width')}
          testId="design-width"
        />
        {words || line ? (
          <span aria-hidden />
        ) : (
          <Toggle
            label={canFree ? P.keepShape : P.keepsShape}
            icon={kept ? Link2 : Link2Off}
            on={kept}
            disabled={off || !canFree}
            onClick={() => actions.patch({ lockRatio: kept ? undefined : true })}
            testId="design-keep-shape"
          />
        )}
        {words || line ? (
          <span aria-hidden />
        ) : (
          <Num
            label={P.height}
            value={shownLength(layer.height, unit)}
            min={least(1)}
            max={far}
            step={step}
            disabled={off}
            onChange={(h) => actions.resize({ height: lengthTyped(h, unit) }, 'height')}
            testId="design-height"
          />
        )}
        <span aria-hidden />
        <Num
          label={P.x}
          title={P.xHint}
          value={shownLength(layer.x, unit)}
          min={-far}
          max={far}
          step={step}
          disabled={off || !!layer.lockX}
          onChange={(x) => actions.patch({ x: lengthTyped(x, unit) }, 'x')}
          testId="design-x"
        />
        <Toggle
          label={P.lockX}
          icon={layer.lockX ? Lock : LockOpen}
          on={!!layer.lockX}
          disabled={off}
          onClick={() => actions.patch({ lockX: layer.lockX ? undefined : true })}
          testId="design-lock-x"
        />
        <Num
          label={P.y}
          title={P.yHint}
          value={shownLength(layer.y, unit)}
          min={-far}
          max={far}
          step={step}
          disabled={off || !!layer.lockY}
          onChange={(y) => actions.patch({ y: lengthTyped(y, unit) }, 'y')}
          testId="design-y"
        />
        <Toggle
          label={P.lockY}
          icon={layer.lockY ? Lock : LockOpen}
          on={!!layer.lockY}
          disabled={off}
          onClick={() => actions.patch({ lockY: layer.lockY ? undefined : true })}
          testId="design-lock-y"
        />
        <Num
          label={P.angle}
          title={P.angleHint}
          value={layer.rotation}
          min={-360}
          max={360}
          step={1}
          disabled={off || !!layer.lockTurn}
          onChange={(degrees) => actions.turnTo(degrees, 'turn')}
          testId="design-angle"
        />
        <Toggle
          label={P.lockTurn}
          icon={layer.lockTurn ? Lock : LockOpen}
          on={!!layer.lockTurn}
          disabled={off}
          onClick={() => actions.patch({ lockTurn: layer.lockTurn ? undefined : true })}
          testId="design-lock-turn"
        />
      </div>
      {words ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={off}
          onClick={actions.fitWords}
          title={P.fitWordsHint}
          data-testid="design-fit-words"
        >
          <MoveHorizontal className="h-3.5 w-3.5" aria-hidden />
          {P.fitWords}
        </Button>
      ) : null}
      <ShowIn unit={unit} own={own} onPick={actions.showIn} />
    </Section>
  );
}

/**
 * The same for several things picked, or a group (docs/designstudio.md, "Size and place for several things"): the
 * width, height, X and Y of the box they fill together, and their angle, to read and to type. A typed size grows or
 * shrinks every one of them in step, so they always keep their shapes; a typed angle turns them as one. A lock
 * beside X, Y or the angle holds every one of them that way.
 */
function BlockSizeAndPlace({
  block,
  unit,
  own,
  actions,
}: {
  block: BlockOf;
  unit: DesignUnit;
  own: DesignUnit;
  actions: PropsActions;
}) {
  const off = block.locked;
  const step = unit === 'in' ? 0.05 : 1;
  const far = shownLength(20_000, unit);
  const shown = (units: number) => shownLength(units, unit);
  // No smaller than the smallest of them can go, and no bigger than the biggest.
  const least = (side: number) =>
    Math.max(unit === 'in' ? 0.01 : 1, shownLength(side * block.least, unit));
  const most = (side: number) => Math.max(least(side), shownLength(side * block.most, unit));
  return (
    <Section title={P.sizePlace(unit)}>
      <div className="grid grid-cols-[minmax(0,1fr)_32px_minmax(0,1fr)_32px] items-end gap-1.5">
        <Num
          label={P.width}
          value={shown(block.box.width)}
          min={least(block.box.width)}
          max={most(block.box.width)}
          step={step}
          disabled={off || !block.box.width}
          onChange={(w) => actions.resize({ width: lengthTyped(w, unit) }, 'width')}
          testId="design-width"
        />
        <Toggle
          label={P.keepsShapeAll}
          icon={Link2}
          on
          disabled
          onClick={() => {}}
          testId="design-keep-shape"
        />
        <Num
          label={P.height}
          value={shown(block.box.height)}
          min={least(block.box.height)}
          max={most(block.box.height)}
          step={step}
          disabled={off || !block.box.height}
          onChange={(h) => actions.resize({ height: lengthTyped(h, unit) }, 'height')}
          testId="design-height"
        />
        <span aria-hidden />
        <Num
          label={P.x}
          title={P.xHintAll}
          value={shown(block.box.x)}
          min={-far}
          max={far}
          step={step}
          disabled={off || block.lockX}
          onChange={(x) => actions.moveTo({ x: lengthTyped(x, unit) }, 'x')}
          testId="design-x"
        />
        <Toggle
          label={P.lockXAll}
          icon={block.lockX ? Lock : LockOpen}
          on={block.lockX}
          disabled={off}
          onClick={() => actions.hold('lockX', !block.lockX)}
          testId="design-lock-x"
        />
        <Num
          label={P.y}
          title={P.yHintAll}
          value={shown(block.box.y)}
          min={-far}
          max={far}
          step={step}
          disabled={off || block.lockY}
          onChange={(y) => actions.moveTo({ y: lengthTyped(y, unit) }, 'y')}
          testId="design-y"
        />
        <Toggle
          label={P.lockYAll}
          icon={block.lockY ? Lock : LockOpen}
          on={block.lockY}
          disabled={off}
          onClick={() => actions.hold('lockY', !block.lockY)}
          testId="design-lock-y"
        />
        <Num
          label={P.angle}
          title={P.angleHintAll}
          value={block.rotation}
          min={-360}
          max={360}
          step={1}
          disabled={off || block.lockTurn}
          onChange={(degrees) => actions.turnTo(degrees, 'turn')}
          testId="design-angle"
        />
        <Toggle
          label={P.lockTurnAll}
          icon={block.lockTurn ? Lock : LockOpen}
          on={block.lockTurn}
          disabled={off}
          onClick={() => actions.hold('lockTurn', !block.lockTurn)}
          testId="design-lock-turn"
        />
      </div>
      {block.words ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={off}
          onClick={actions.fitWords}
          title={P.fitWordsAllHint}
          data-testid="design-fit-words"
        >
          <MoveHorizontal className="h-3.5 w-3.5" aria-hidden />
          {P.fitWordsAll}
        </Button>
      ) : null}
      <ShowIn unit={unit} own={own} onPick={actions.showIn} />
    </Section>
  );
}

/**
 * Where a QR code goes: kept as it's typed, and sent on once it's a link the code can hold. Left empty or too long,
 * it says so and the code stays as it was.
 */
function LinkBox({ value, onChange }: { value: string; onChange: (link: string) => void }) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  const link = qrLinkOf(typed);
  const wrong = !link ? P.linkBad : link.length > QR_LINK_MOST ? P.linkBad : null;
  return (
    <Labeled label={P.link}>
      {(id) => (
        <>
          <input
            id={id}
            type="text"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            value={typed}
            maxLength={QR_LINK_MOST}
            aria-invalid={!!wrong}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => {
              if (wrong) setTyped(value);
              else if (link !== value) onChange(link);
              else setTyped(value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            className={selectClass}
            data-testid="design-qr-link-now"
          />
          {wrong && typed !== value ? (
            <p className="mt-1.5 text-[12px] leading-snug text-danger-text" role="alert">
              {P.linkBad}
            </p>
          ) : null}
        </>
      )}
    </Labeled>
  );
}

/**
 * A chart's own part of the panel (docs/designstudio.md, "Charts"): the kind of chart it is; its names and numbers,
 * a row each, typed in or pasted from a spreadsheet; what a one-number chart is out of; what shows; its colors; and
 * its font. Every change is drawn on the page as it's typed.
 */
function ChartProps({
  layer,
  brandColor,
  moreColors,
  brandFont,
  headingFont,
  actions,
}: {
  layer: ChartLayer;
  brandColor: string | null;
  moreColors: readonly string[];
  brandFont: string | null;
  headingFont: string | null;
  actions: PropsActions;
}) {
  const one = isOneNumber(layer.chart);
  const dots = layer.chart === 'dots';
  // A pie and a donut say each slice's share: there's no number of the person's own to write "$" before.
  const shares = layer.chart === 'pie' || layer.chart === 'donut';
  const full = layer.data.length >= CHART_POINTS_MOST;
  /** How many rows a paste just filled in: said under the rows until something else changes. */
  const [pasted, setPasted] = useState<number | null>(null);
  /** The row to put the cursor in, once it's drawn: the one Add a row just made. */
  const [focusAt, setFocusAt] = useState<number | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusAt === null) return;
    rows.current?.querySelectorAll<HTMLInputElement>('input[data-chart-name]')[focusAt]?.focus();
    setFocusAt(null);
  }, [focusAt, layer.data.length]);

  const setData = (data: readonly ChartPoint[], key?: string) => {
    setPasted(null);
    actions.patch({ data }, key);
  };
  const setRow = (i: number, change: Partial<ChartPoint>, key: string) =>
    setData(
      layer.data.map((p, at) => (at === i ? { ...p, ...change } : p)),
      `chart-${key}-${i}`,
    );
  /** Rows copied from a spreadsheet, pasted into any box: one row fills this row, more fill the whole chart. */
  const paste = (e: ClipboardEvent<HTMLInputElement>, i: number) => {
    const text = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(text.trim())) return;
    const found = chartDataFromText(text);
    if (!found.length) return;
    e.preventDefault();
    if (found.length === 1 || one) {
      actions.patch({ data: layer.data.map((p, at) => (at === i ? found[0]! : p)) });
      setPasted(1);
    } else {
      actions.patch({ data: found });
      setPasted(found.length);
    }
  };
  const scale = Math.round((layer.scale ?? 1) * 100);
  return (
    <>
      <Section>
        <Labeled label={P.chartKind}>
          {(id) => (
            <select
              id={id}
              value={layer.chart}
              onChange={(e) => {
                if (!isChartKind(e.target.value) || e.target.value === layer.chart) return;
                setPasted(null);
                actions.patch(chartSwapped(layer, e.target.value));
              }}
              className={selectClass}
              data-testid="design-chart-kind"
            >
              <optgroup label={W.charts.lists}>
                {CHART_KINDS.filter((k) => !isOneNumber(k)).map((k) => (
                  <option key={k} value={k}>
                    {CHART_NAMES[k]}
                  </option>
                ))}
              </optgroup>
              <optgroup label={W.charts.one}>
                {CHART_KINDS.filter(isOneNumber).map((k) => (
                  <option key={k} value={k}>
                    {CHART_NAMES[k]}
                  </option>
                ))}
              </optgroup>
            </select>
          )}
        </Labeled>
      </Section>

      <Section title={P.chartData}>
        <div ref={rows} className="flex flex-col gap-1.5" data-testid="design-chart-rows">
          {layer.data.map((p, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input
                type="text"
                data-chart-name
                aria-label={P.chartNameOf(i + 1)}
                placeholder={P.chartName}
                value={p.label}
                maxLength={CHART_LABEL_MOST}
                onChange={(e) => setRow(i, { label: e.target.value }, 'name')}
                onPaste={(e) => paste(e, i)}
                className={cn(selectClass, 'flex-1')}
                data-testid={`design-chart-name-${i + 1}`}
              />
              <NumberBox
                label={P.chartNumberOf(i + 1)}
                placeholder={P.chartNumber}
                value={p.value}
                onChange={(value) => value !== null && setRow(i, { value }, 'number')}
                onPaste={(e) => paste(e, i)}
                className="w-[76px] flex-none"
                testId={`design-chart-number-${i + 1}`}
              />
              {one ? null : (
                <button
                  type="button"
                  title={P.chartRemove(i + 1)}
                  aria-label={P.chartRemove(i + 1)}
                  disabled={layer.data.length < 2}
                  onClick={() => setData(layer.data.filter((_, at) => at !== i))}
                  className="flex h-8 w-6 flex-none items-center justify-center rounded-control text-text-3 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
                  data-testid={`design-chart-remove-${i + 1}`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>
          ))}
        </div>
        {one ? (
          <>
            <Labeled label={P.chartOf}>
              {(id) => (
                <NumberBox
                  id={id}
                  placeholder={dots ? '10' : '100'}
                  value={layer.of ?? null}
                  // Dots are counted: a whole number of them, and not too many to read.
                  fits={(n) => n > 0 && (!dots || (Number.isInteger(n) && n <= CHART_DOTS_MOST))}
                  onChange={(of) => actions.patch({ of: of ?? undefined }, 'chart-of')}
                  testId="design-chart-of"
                />
              )}
            </Labeled>
            <p className="text-[12px] leading-snug text-text-3">
              {dots ? P.chartOfDots(CHART_DOTS_MOST) : P.chartOfHint}
            </p>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              disabled={full}
              onClick={() => {
                setData([...layer.data, { label: '', value: 0 }]);
                setFocusAt(layer.data.length);
              }}
              data-testid="design-chart-add-row"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {P.chartAdd}
            </Button>
            {pasted !== null ? (
              <p
                className="text-[12px] leading-snug text-text-2"
                role="status"
                data-testid="design-chart-pasted"
              >
                {P.chartPasted(pasted)}
              </p>
            ) : (
              <p className="flex gap-1.5 text-[12px] leading-snug text-text-3">
                <ClipboardPaste className="mt-px h-3.5 w-3.5 flex-none" aria-hidden />
                {full ? P.chartFull(CHART_POINTS_MOST) : P.chartPaste}
              </p>
            )}
          </>
        )}
      </Section>

      <Section title={P.chartShow}>
        <div className="flex gap-5">
          <Checkbox
            label={P.chartNames}
            checked={layer.names}
            onChange={(e) => actions.patch({ names: e.target.checked })}
            data-testid="design-chart-names"
          />
          <Checkbox
            label={P.chartNumbers}
            checked={layer.numbers}
            onChange={(e) => actions.patch({ numbers: e.target.checked })}
            data-testid="design-chart-numbers"
          />
        </div>
        {shares ? null : (
          <div className="grid grid-cols-2 gap-2.5">
            <Labeled label={P.chartBefore}>
              {(id) => (
                <input
                  id={id}
                  type="text"
                  placeholder={P.chartBeforeHint}
                  value={layer.before ?? ''}
                  maxLength={CHART_UNIT_MOST}
                  onChange={(e) =>
                    actions.patch({ before: e.target.value || undefined }, 'chart-before')
                  }
                  className={selectClass}
                  data-testid="design-chart-before"
                />
              )}
            </Labeled>
            <Labeled label={P.chartAfter}>
              {(id) => (
                <input
                  id={id}
                  type="text"
                  placeholder={P.chartAfterHint}
                  value={layer.after ?? ''}
                  maxLength={CHART_UNIT_MOST}
                  onChange={(e) =>
                    actions.patch({ after: e.target.value || undefined }, 'chart-after')
                  }
                  className={selectClass}
                  data-testid="design-chart-after"
                />
              )}
            </Labeled>
          </div>
        )}
      </Section>

      <Section>
        <ColorPick
          label={P.chartColor}
          value={layer.color}
          onChange={(color, key) => color && actions.patch({ color }, key)}
          brand={brandColor}
          more={moreColors}
          follows={!!layer.colorFrom}
          testId="design-color"
        />
        {one ? null : (
          <Checkbox
            label={P.chartMany}
            checked={!!layer.many}
            onChange={(e) => actions.patch({ many: e.target.checked || undefined })}
            data-testid="design-chart-many"
          />
        )}
        {/* Kept as picked: only a chart's main color follows the brand kit. */}
        <ColorPick
          label={P.chartInk}
          value={layer.ink}
          onChange={(ink, key) => ink && actions.patch({ ink }, key ? `${key}-ink` : undefined)}
          brand={brandColor}
          more={moreColors}
          testId="design-chart-ink"
        />
      </Section>

      <Section>
        <Labeled label={P.chartFont}>
          {(id) => (
            <FontPick
              id={id}
              value={layer.font}
              brandFont={brandFont}
              headingFont={headingFont}
              onTry={actions.tryFont}
              onPick={(font) => actions.patch({ font })}
            />
          )}
        </Labeled>
        {layer.fontFrom ? <Follows testId="design-font-follows" /> : null}
        <Labeled label={P.chartScale} hint={`${scale}%`}>
          {(id) => (
            <input
              id={id}
              type="range"
              min={50}
              max={200}
              step={10}
              value={scale}
              onChange={(e) => {
                const to = Number(e.target.value);
                actions.patch({ scale: to === 100 ? undefined : to / 100 }, 'chart-scale');
              }}
              className="w-full accent-[var(--accent)]"
              data-testid="design-chart-scale"
            />
          )}
        </Labeled>
      </Section>
    </>
  );
}

const TABLE_ALIGN_ICONS: Readonly<Record<TableAlign, LucideIcon>> = {
  left: TextAlignStart,
  center: TextAlignCenter,
  right: TextAlignEnd,
};

/**
 * A table's own part of the panel (docs/designstudio.md, "Tables"): its rows and columns, more of them or fewer;
 * how its first row, its first column, its rows and its lines look; where each column's words sit; its colors, its
 * font and the size of its words. Its words are typed on the page, in the cells themselves. While one is being
 * typed in, a row or a column can go in right there, or that one come out.
 */
function TableProps({
  layer,
  cell,
  brandColor,
  moreColors,
  brandFont,
  headingFont,
  actions,
}: {
  layer: TableLayer;
  /** The cell being typed in on the page, when one is. */
  cell: { readonly row: number; readonly col: number } | null;
  brandColor: string | null;
  moreColors: readonly string[];
  brandFont: string | null;
  headingFont: string | null;
  actions: PropsActions;
}) {
  const { rows, cols } = tableSize(layer.cells);
  const rowsFull = rows >= TABLE_ROWS_MOST;
  const colsFull = cols >= TABLE_COLS_MOST;
  const setCells = (cells: readonly (readonly string[])[], aligns?: readonly TableAlign[]) =>
    actions.patch({ cells, ...(layer.aligns ? { aligns } : {}) });
  /** A button pressed while a cell is typed in leaves the keys with the cell. */
  const keepTyping = (e: MouseEvent<HTMLButtonElement>) => e.preventDefault();
  const stepper = (
    label: string,
    count: number,
    less: { label: string; off: boolean; go: () => void },
    more: { label: string; off: boolean; go: () => void },
    testId: string,
  ) => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[12.5px] font-medium text-text">{label}</span>
      <div className="flex items-center gap-1.5">
        <Toggle
          label={less.label}
          icon={Minus}
          disabled={less.off}
          onClick={less.go}
          testId={`${testId}-less`}
        />
        <span
          className="min-w-6 text-center text-[13px] tabular-nums text-text"
          data-testid={`${testId}s`}
        >
          {count}
        </span>
        <Toggle
          label={more.label}
          icon={Plus}
          disabled={more.off}
          onClick={more.go}
          testId={`${testId}-more`}
        />
      </div>
    </div>
  );
  const here = (label: string, off: boolean, go: () => void, testId: string) => (
    <Button
      variant="secondary"
      size="sm"
      disabled={off}
      onMouseDown={keepTyping}
      onClick={go}
      data-testid={testId}
    >
      {label}
    </Button>
  );
  return (
    <>
      <Section title={P.tableCells}>
        <p className="text-[12px] leading-snug text-text-3" data-testid="design-table-hint">
          {cell ? P.tableTyping(cell.row + 1, cell.col + 1) : P.tableType}
        </p>
        {stepper(
          P.tableRows,
          rows,
          {
            label: P.tableRowLess,
            off: rows <= 1,
            go: () => setCells(tableWithoutRow(layer.cells, rows - 1), layer.aligns),
          },
          {
            label: rowsFull ? P.tableRowsFull(TABLE_ROWS_MOST) : P.tableRowMore,
            off: rowsFull,
            go: () => setCells(tableWithRow(layer.cells, rows), layer.aligns),
          },
          'design-table-row',
        )}
        {stepper(
          P.tableCols,
          cols,
          {
            label: P.tableColLess,
            off: cols <= 1,
            go: () => {
              const next = tableWithoutColumn(layer.cells, layer.aligns, cols - 1);
              setCells(next.cells, next.aligns);
            },
          },
          {
            label: colsFull ? P.tableColsFull(TABLE_COLS_MOST) : P.tableColMore,
            off: colsFull,
            go: () => {
              const next = tableWithColumn(layer.cells, layer.aligns, cols);
              setCells(next.cells, next.aligns);
            },
          },
          'design-table-col',
        )}
        {cell ? (
          <div className="grid grid-cols-1 gap-1.5" data-testid="design-table-here">
            {here(
              P.tableRowHere,
              rowsFull,
              () => setCells(tableWithRow(layer.cells, cell.row + 1), layer.aligns),
              'design-table-row-here',
            )}
            {here(
              P.tableColHere,
              colsFull,
              () => {
                const next = tableWithColumn(layer.cells, layer.aligns, cell.col + 1);
                setCells(next.cells, next.aligns);
              },
              'design-table-col-here',
            )}
            {here(
              P.tableRowOut,
              rows <= 1,
              () => setCells(tableWithoutRow(layer.cells, cell.row), layer.aligns),
              'design-table-row-out',
            )}
            {here(
              P.tableColOut,
              cols <= 1,
              () => {
                const next = tableWithoutColumn(layer.cells, layer.aligns, cell.col);
                setCells(next.cells, next.aligns);
              },
              'design-table-col-out',
            )}
          </div>
        ) : null}
      </Section>

      <Section title={P.tableLook}>
        <Labeled label={P.tableHeader}>
          {(id) => (
            <select
              id={id}
              value={layer.header}
              onChange={(e) => actions.patch({ header: e.target.value })}
              className={selectClass}
              data-testid="design-table-header"
            >
              {TABLE_HEADERS.map((h) => (
                <option key={h} value={h}>
                  {P.tableHeaders[h]}
                </option>
              ))}
            </select>
          )}
        </Labeled>
        <Checkbox
          label={P.tableSide}
          checked={!!layer.side}
          onChange={(e) => actions.patch({ side: e.target.checked || undefined })}
          data-testid="design-table-side"
        />
        <Checkbox
          label={P.tableStripes}
          checked={!!layer.stripes}
          onChange={(e) => actions.patch({ stripes: e.target.checked || undefined })}
          data-testid="design-table-stripes"
        />
        <Labeled label={P.tableLines}>
          {(id) => (
            <select
              id={id}
              value={layer.lines}
              onChange={(e) => actions.patch({ lines: e.target.value })}
              className={selectClass}
              data-testid="design-table-lines"
            >
              {TABLE_LINES.map((l) => (
                <option key={l} value={l}>
                  {P.tableLinesOf[l]}
                </option>
              ))}
            </select>
          )}
        </Labeled>
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-text">{P.tableAligns}</p>
          <div className="flex flex-wrap gap-1.5" data-testid="design-table-aligns">
            {Array.from({ length: cols }, (_, c) => {
              const now = tableAlign(layer, c);
              const next = TABLE_ALIGNS[(TABLE_ALIGNS.indexOf(now) + 1) % TABLE_ALIGNS.length]!;
              return (
                <Toggle
                  key={c}
                  label={P.tableAlignOf(c + 1, P.tableAlignNames[now])}
                  icon={TABLE_ALIGN_ICONS[now]}
                  onClick={() =>
                    actions.patch({ aligns: tableAligned(layer.cells, layer.aligns, c, next) })
                  }
                  testId={`design-table-align-${c + 1}`}
                />
              );
            })}
          </div>
        </div>
      </Section>

      <Section>
        <ColorPick
          label={P.tableColor}
          value={layer.color}
          onChange={(color, key) => color && actions.patch({ color }, key)}
          brand={brandColor}
          more={moreColors}
          follows={!!layer.colorFrom}
          testId="design-color"
        />
        {/* Kept as picked: only a table's own color follows the brand kit. */}
        <ColorPick
          label={P.tableInk}
          value={layer.ink}
          onChange={(ink, key) => ink && actions.patch({ ink }, key ? `${key}-ink` : undefined)}
          brand={brandColor}
          more={moreColors}
          testId="design-table-ink"
        />
      </Section>

      <Section>
        <Labeled label={P.tableFont}>
          {(id) => (
            <FontPick
              id={id}
              value={layer.font}
              brandFont={brandFont}
              headingFont={headingFont}
              onTry={actions.tryFont}
              onPick={(font) => actions.patch({ font })}
            />
          )}
        </Labeled>
        {layer.fontFrom ? <Follows testId="design-font-follows" /> : null}
        <Num
          label={P.tableSize}
          value={layer.size}
          min={TABLE_SIZE_LEAST}
          max={TABLE_SIZE_MOST}
          step={1}
          onChange={(size) => actions.patch({ size }, 'table-size')}
          testId="design-table-size"
        />
      </Section>
    </>
  );
}

/**
 * A number someone types as they'd write it ("1,200", "$45", "-3.5"): kept as they type, and sent on once it's a
 * number that fits. With `value` null it may be left empty, which sends null on.
 */
function NumberBox({
  id,
  label,
  placeholder,
  value,
  fits = () => true,
  onChange,
  onPaste,
  className,
  testId,
}: {
  id?: string;
  /** Said to a screen reader, for a box with no label of its own beside it. */
  label?: string;
  placeholder?: string;
  value: number | null;
  fits?: (n: number) => boolean;
  onChange: (value: number | null) => void;
  onPaste?: (e: ClipboardEvent<HTMLInputElement>) => void;
  className?: string;
  testId: string;
}) {
  const shown = value === null ? '' : String(Math.round(value * 100) / 100);
  const [typed, setTyped] = useState(shown);
  useEffect(() => setTyped(shown), [shown]);
  const read = (from: string): number | null | undefined => {
    if (from.trim() === '') return value === null ? null : undefined;
    const n = typedNumber(from);
    return n !== null && Math.abs(n) <= CHART_NUMBER_MOST && fits(n) ? n : undefined;
  };
  const wrong = read(typed) === undefined;
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={label}
      aria-invalid={wrong}
      placeholder={placeholder}
      value={typed}
      onChange={(e) => {
        setTyped(e.target.value);
        const n = read(e.target.value);
        if (n !== undefined && n !== value) onChange(n);
      }}
      onBlur={() => {
        // What isn't a number goes back to the last one that was.
        if (wrong) setTyped(shown);
      }}
      onPaste={onPaste}
      className={cn(selectClass, wrong && 'border-danger', className)}
      data-testid={testId}
    />
  );
}

/**
 * Show sizes in: pixels or inches, for the boxes above and the size said beside a thing as it's resized. It starts
 * as the page's own measure. The pick is the person's own, kept in their browser: nothing in the design changes.
 */
function ShowIn({
  unit,
  own,
  onPick,
}: {
  unit: DesignUnit;
  own: DesignUnit;
  onPick: (unit: DesignUnit) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] text-text-2">{P.showIn}</span>
        <Segmented<DesignUnit>
          value={unit}
          onChange={onPick}
          ariaLabel={P.showIn}
          options={DESIGN_UNITS.map((u) => ({
            value: u,
            label: P.units[u],
            testId: `design-unit-${u}`,
          }))}
        />
      </div>
      {unit === own ? null : (
        <p className="text-[12px] leading-snug text-text-3" data-testid="design-unit-note">
          {P.showInNote(own)}
        </p>
      )}
    </div>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      {title ? <h3 className="text-[12.5px] font-medium text-text">{title}</h3> : null}
      {children}
    </section>
  );
}

function Labeled({
  label,
  hint,
  title,
  children,
}: {
  label: string;
  hint?: string;
  /** What the label means, said on hover: for one as short as "X". */
  title?: string | undefined;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label htmlFor={id} title={title} className="text-[12.5px] font-medium text-text">
          {label}
        </label>
        {hint ? <span className="text-[12px] text-text-3">{hint}</span> : null}
      </div>
      {children(id)}
    </div>
  );
}

/** A number someone types or steps: kept as they type, and sent on once it's a number inside its limits. */
function Num({
  label,
  title,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
  testId,
}: {
  label: string;
  title?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  testId: string;
}) {
  const shown = String(Math.round(value * 100) / 100);
  const [typed, setTyped] = useState(shown);
  // Left with a number in it, the box says what the thing is now: not what was typed, when that wasn't taken as it
  // was (a table is never shorter than its words).
  const [left, setLeft] = useState(0);
  useEffect(() => setTyped(shown), [shown, left]);
  return (
    <Labeled label={label} title={title}>
      {(id) => (
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(n) && n >= min && n <= max)
              onChange(Math.round(n * 100) / 100);
          }}
          onBlur={() => {
            const n = Number(typed);
            if (typed.trim() === '' || !Number.isFinite(n)) setTyped(shown);
            else {
              const kept = Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
              setTyped(String(kept));
              if (kept !== value) onChange(kept);
              setLeft((n) => n + 1);
            }
          }}
          className={cn(selectClass, 'disabled:cursor-not-allowed disabled:opacity-60')}
          data-testid={testId}
        />
      )}
    </Labeled>
  );
}

function Toggle({
  label,
  icon: Icon,
  on,
  disabled,
  onClick,
  testId,
}: {
  label: string;
  icon: LucideIcon;
  /** Left out for a button that does something once (Line up, Bring forward). */
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-8 min-w-8 items-center justify-center rounded-control border text-text-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
        on
          ? 'border-accent-soft bg-accent-soft text-accent-text'
          : 'border-border-strong bg-card hover:bg-card-2 hover:text-text',
      )}
      data-testid={testId}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}
