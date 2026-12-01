'use client';
/**
 * A campaign email in blocks (HANDSFREEOS_DESIGN_TOOLS_IMPLEMENTATION_PLAN.md, part 5): words, a picture from Your
 * pictures, a button, a line, a space and columns, top to bottom. A block moves by dragging its handle or by its arrows
 * (for a keyboard or a phone), and lines up on the left, in the centre or on the right, like a form's items.
 *
 * Each block has a look of its own if wanted (docs/forms.md, "A block's own look"): words their size, boldness, colour and font, a
 * button its colour and whether it's filled, a line its colour, and any block a band of colour behind it. Columns hold
 * words, pictures, buttons and spaces side by side, and stack on a phone.
 */
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  EMAIL_BLOCK_NAMES,
  EMAIL_BLOCK_WORDS_MAX,
  EMAIL_BLOCKS_MAX,
  EMAIL_BUTTON_LABEL_MAX,
  EMAIL_CELL_BLOCK_KINDS,
  EMAIL_CELL_BLOCKS_MAX,
  EMAIL_COLUMNS_MAX,
  EMAIL_COLUMNS_MIN,
  EMAIL_SPACE_SIZES,
  EMAIL_TEXT_SIZE,
  EMAIL_TEXT_SIZES,
  FORM_FONTS,
  ITEM_ALIGN_LABELS,
  ITEM_ALIGNS,
  newEmailBlockId,
  PICTURE_SIZE_LABELS,
  PICTURE_SIZES,
  typedColor,
  type EmailBlock,
  type EmailBlockKind,
  type EmailCellBlock,
  type EmailCellBlockKind,
  type ItemAlign,
  type PictureRef,
} from '@hfos/core';
import {
  Bold,
  ChevronDown,
  ChevronUp,
  Columns2,
  GripVertical,
  Image as ImageIcon,
  Italic,
  Minus,
  MousePointerClick,
  MoveVertical,
  Plus,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useId } from 'react';
import { PicturePicker } from '@/components/look/picture-picker';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type Picturable<T> = Omit<T, 'picture'> & { picture: PictureRef | null };
type ColumnsBlock = Extract<EmailBlock, { kind: 'columns' }>;
/** What a column holds as it's being written: a picture may have no picture yet. */
export type DraftCellBlock =
  | Exclude<EmailCellBlock, { kind: 'picture' }>
  | Picturable<Extract<EmailCellBlock, { kind: 'picture' }>>;
/** A block as it's being written: a picture block (in a column too) may have no picture yet. */
export type DraftBlock =
  | Exclude<EmailBlock, { kind: 'picture' } | { kind: 'columns' }>
  | Picturable<Extract<EmailBlock, { kind: 'picture' }>>
  | (Omit<ColumnsBlock, 'cells'> & { cells: { blocks: DraftCellBlock[] }[] });
type AnyDraft = DraftBlock | DraftCellBlock;

const ICONS: Record<EmailBlockKind, typeof Type> = {
  words: Type,
  picture: ImageIcon,
  button: MousePointerClick,
  line: Minus,
  space: MoveVertical,
  columns: Columns2,
};
const SPACE_WORDS: Record<(typeof EMAIL_SPACE_SIZES)[number], string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
};

function newCellBlock(kind: EmailCellBlockKind, id: string): DraftCellBlock {
  switch (kind) {
    case 'words':
      return { id, kind, text: '', align: 'left' };
    case 'picture':
      return { id, kind, picture: null, size: 'full', align: 'center', words: '', link: '' };
    case 'button':
      return { id, kind, label: '', url: 'https://', align: 'left' };
    case 'space':
      return { id, kind, size: 'medium' };
  }
}

function newBlock(kind: EmailBlockKind, blocks: readonly DraftBlock[]): DraftBlock {
  const id = newEmailBlockId(blocks);
  switch (kind) {
    case 'line':
      return { id, kind };
    case 'columns': {
      const first = newEmailBlockId([...blocks, { id }]);
      return {
        id,
        kind,
        cells: [
          { blocks: [newCellBlock('words', first)] },
          { blocks: [newCellBlock('words', newEmailBlockId([...blocks, { id }, { id: first }]))] },
        ],
      };
    }
    default:
      return newCellBlock(kind, id);
  }
}

/** Every block, with each column's in place of its Columns block. */
function flatDrafts(blocks: readonly DraftBlock[]): AnyDraft[] {
  const out: AnyDraft[] = [];
  for (const b of blocks)
    if (b.kind === 'columns') for (const c of b.cells) out.push(...c.blocks);
    else out.push(b);
  return out;
}

/** What's still to do before the blocks can be saved, in words; null when they're ready. */
export function blocksProblem(blocks: readonly DraftBlock[]): string | null {
  if (!blocks.length) return 'Add something to the email.';
  if (blocks.some((b) => b.kind === 'columns' && b.cells.some((c) => !c.blocks.length)))
    return 'Put something in each column, or take the column out.';
  const all = flatDrafts(blocks);
  if (all.some((b) => b.kind === 'picture' && !b.picture))
    return 'Pick a picture for each picture block, or take it out.';
  if (all.some((b) => b.kind === 'words' && !b.text.trim()))
    return 'Write something in each block of words, or take it out.';
  if (
    all.some((b) => b.kind === 'button' && (!b.label.trim() || !/^https?:\/\/\S+\.\S+/.test(b.url)))
  )
    return 'Give each button its words and the web address it opens (starting https://).';
  if (!all.some((b) => b.kind === 'words' || b.kind === 'button'))
    return 'Add some words or a button: an email of only pictures often lands in spam.';
  return null;
}

/** Blocks as kept, from blocks being written: a picture not picked yet is left out, in a column too. */
export function keptBlocks(blocks: readonly DraftBlock[]): EmailBlock[] {
  const ready = <B extends AnyDraft>(b: B) => b.kind !== 'picture' || !!b.picture;
  return blocks
    .filter(ready)
    .map((b) =>
      b.kind === 'columns'
        ? ({ ...b, cells: b.cells.map((c) => ({ blocks: c.blocks.filter(ready) })) } as EmailBlock)
        : (b as EmailBlock),
    );
}

export function EmailBlocksEditor({
  workspaceId,
  blocks,
  onChange,
  disabled,
}: {
  workspaceId: string;
  blocks: DraftBlock[];
  onChange: (next: DraftBlock[]) => void;
  disabled?: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const at = (id: string) => blocks.findIndex((b) => b.id === id);
  const set = (id: string, patch: Partial<DraftBlock>) =>
    onChange(blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as DraftBlock) : b)));
  const move = (id: string, by: -1 | 1) => {
    const i = at(id);
    const to = i + by;
    if (to >= 0 && to < blocks.length) onChange(arrayMove(blocks, i, to));
  };
  function onDragEnd(e: DragEndEvent) {
    const from = at(String(e.active.id));
    const to = e.over ? at(String(e.over.id)) : -1;
    if (from >= 0 && to >= 0 && from !== to) onChange(arrayMove(blocks, from, to));
  }

  return (
    <div className="flex flex-col gap-2" data-testid="email-blocks">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          {blocks.map((b, i) => (
            <BlockRow
              key={b.id}
              block={b}
              all={blocks}
              first={i === 0}
              last={i === blocks.length - 1}
              disabled={disabled}
              workspaceId={workspaceId}
              onChange={(patch) => set(b.id, patch)}
              onMove={(by) => move(b.id, by)}
              onRemove={() => onChange(blocks.filter((x) => x.id !== b.id))}
            />
          ))}
        </SortableContext>
      </DndContext>
      {blocks.length < EMAIL_BLOCKS_MAX && !disabled ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-1" data-testid="email-blocks-add">
          <span className="mr-1 text-[12.5px] text-text-3">Add</span>
          {(Object.keys(EMAIL_BLOCK_NAMES) as EmailBlockKind[]).map((kind) => {
            const Icon = ICONS[kind];
            return (
              <Button
                key={kind}
                size="sm"
                variant="secondary"
                onClick={() => onChange([...blocks, newBlock(kind, blocks)])}
                data-testid={`email-blocks-add-${kind}`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                {EMAIL_BLOCK_NAMES[kind]}
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function AlignPicker({
  value,
  onChange,
  disabled,
}: {
  value: ItemAlign;
  onChange: (a: ItemAlign) => void;
  disabled?: boolean;
}) {
  return (
    <Segmented
      ariaLabel="Line up"
      value={value}
      onChange={(a) => !disabled && onChange(a)}
      options={ITEM_ALIGNS.map((a) => ({
        value: a,
        label: ITEM_ALIGN_LABELS[a],
        testId: `email-block-align-${a}`,
      }))}
    />
  );
}

/**
 * A colour of a block's own, or none (the email's own): a round swatch to pick one, its hex to type, and × to go
 * back to none.
 */
function ColorSwatch({
  label,
  value,
  shown,
  onChange,
  disabled,
  testId,
}: {
  label: string;
  value: string | null | undefined;
  /** What the swatch shows while there's none. */
  shown: string;
  onChange: (next: string | null) => void;
  disabled?: boolean;
  testId: string;
}) {
  const id = useId();
  return (
    <div className="inline-flex items-center gap-1.5" data-testid={testId}>
      <span id={id} className="text-[12.5px] text-text-3">
        {label}
      </span>
      <label
        className={cn(
          'relative inline-flex h-6 w-6 flex-none cursor-pointer overflow-hidden rounded-full border border-[color-mix(in_oklab,var(--text)_16%,transparent)] focus-within:ring-[3px] focus-within:ring-ring',
          !value &&
            'bg-[repeating-linear-gradient(45deg,transparent_0_3px,color-mix(in_oklab,var(--text)_14%,transparent)_3px_4px)]',
          disabled && 'cursor-not-allowed opacity-60',
        )}
        style={value ? { background: value } : undefined}
        title={value ?? 'None'}
      >
        <input
          type="color"
          value={value ?? shown}
          disabled={disabled}
          onChange={(e) => onChange(typedColor(e.target.value))}
          // A colour box keeps its own size unless told, and would cover the buttons beside it.
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-labelledby={id}
          data-testid={`${testId}-input`}
        />
      </label>
      {value && !disabled ? (
        <button
          type="button"
          className="rounded p-0.5 text-text-3 hover:text-text"
          onClick={() => onChange(null)}
          aria-label={`No ${label.toLowerCase()}`}
          data-testid={`${testId}-clear`}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

/** A small on-or-off button, like Bold. */
function Toggle({
  on,
  label,
  icon: Icon,
  onChange,
  disabled,
  testId,
}: {
  on: boolean;
  label: string;
  icon: typeof Bold;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  testId: string;
}) {
  return (
    <Button
      size="icon"
      variant={on ? 'secondary' : 'ghost'}
      className={cn(on && 'bg-card-2')}
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      data-testid={testId}
    >
      <Icon className="h-4 w-4" strokeWidth={on ? 2.5 : 1.75} aria-hidden />
    </Button>
  );
}

/** The fonts words can be in: the email's own, then the brand kit's list, and one a design brought if it isn't there. */
function fontsFor(font: string | null | undefined): string[] {
  const names = FORM_FONTS.map((f) => f.name);
  return font && !names.includes(font) ? [...names, font] : names;
}

/** A block's own fields: the same for one at the top level and one in a column. */
function BlockFields({
  block: b,
  workspaceId,
  onChange,
  disabled,
}: {
  block: AnyDraft;
  workspaceId: string;
  onChange: (patch: Partial<AnyDraft>) => void;
  disabled?: boolean;
}) {
  if (b.kind === 'words') {
    const size = b.size ?? EMAIL_TEXT_SIZE;
    const named = EMAIL_TEXT_SIZES.some((s) => s.px === size);
    return (
      <div className="mt-2 flex flex-col gap-2">
        <Textarea
          value={b.text}
          onChange={(e) => onChange({ text: e.target.value })}
          maxLength={EMAIL_BLOCK_WORDS_MAX}
          disabled={disabled}
          className="min-h-[96px] text-[13.5px]"
          aria-label="Words"
          data-testid="email-block-words"
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <Select
            selectSize="sm"
            value={String(size)}
            disabled={disabled}
            onChange={(e) => {
              const px = Number(e.target.value);
              onChange({ size: px === EMAIL_TEXT_SIZE ? undefined : px });
            }}
            aria-label="Size"
            className="w-auto"
            data-testid="email-block-text-size"
          >
            {EMAIL_TEXT_SIZES.map((s) => (
              <option key={s.px} value={s.px}>
                {s.name}
              </option>
            ))}
            {!named ? <option value={size}>{size} px</option> : null}
          </Select>
          <Toggle
            on={!!b.bold}
            label="Bold"
            icon={Bold}
            disabled={disabled}
            onChange={(bold) => onChange({ bold: bold || undefined })}
            testId="email-block-bold"
          />
          <Toggle
            on={!!b.italic}
            label="Italic"
            icon={Italic}
            disabled={disabled}
            onChange={(italic) => onChange({ italic: italic || undefined })}
            testId="email-block-italic"
          />
          <Select
            selectSize="sm"
            value={b.font ?? ''}
            disabled={disabled}
            onChange={(e) => onChange({ font: e.target.value || undefined })}
            aria-label="Font"
            className="w-auto max-w-[11rem]"
            data-testid="email-block-font"
          >
            <option value="">The email’s font</option>
            {fontsFor(b.font).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
          <ColorSwatch
            label="Color"
            value={b.color}
            shown="#191d25"
            disabled={disabled}
            onChange={(color) => onChange({ color: color ?? undefined })}
            testId="email-block-text-color"
          />
        </div>
        {b.font ? (
          <p className="text-[12px] text-text-3">
            iPhones and Apple Mail show this font. Gmail and Outlook show a common one like it.
          </p>
        ) : null}
        <AlignPicker
          value={b.align}
          onChange={(align) => onChange({ align })}
          disabled={disabled}
        />
      </div>
    );
  }
  if (b.kind === 'picture')
    return (
      <div className="mt-2 flex flex-col gap-2.5">
        <PicturePicker
          workspaceId={workspaceId}
          value={b.picture}
          onChange={(picture) => onChange({ picture })}
          disabled={disabled}
          canUpload
          label="Picture in the email"
          testId="email-block-picture"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Select
            selectSize="sm"
            value={b.width ? 'own' : b.size}
            disabled={disabled}
            onChange={(e) =>
              e.target.value !== 'own' &&
              onChange({ size: e.target.value as (typeof PICTURE_SIZES)[number], width: undefined })
            }
            aria-label="Size"
            className="w-auto"
            data-testid="email-block-size"
          >
            {PICTURE_SIZES.map((s) => (
              <option key={s} value={s}>
                {PICTURE_SIZE_LABELS[s]}
              </option>
            ))}
            {b.width ? <option value="own">As designed ({b.width} px)</option> : null}
          </Select>
          <AlignPicker
            value={b.align}
            onChange={(align) => onChange({ align })}
            disabled={disabled}
          />
        </div>
        <Input
          inputSize="sm"
          value={b.words}
          maxLength={200}
          disabled={disabled}
          onChange={(e) => onChange({ words: e.target.value })}
          placeholder="Words under it (also read out to people who can’t see it)"
          aria-label="Words under the picture"
          data-testid="email-block-caption"
        />
        <Input
          inputSize="sm"
          value={b.link}
          maxLength={500}
          disabled={disabled}
          onChange={(e) => onChange({ link: e.target.value })}
          placeholder="A web address it opens when pressed (or leave blank)"
          aria-label="Web address the picture opens"
          data-testid="email-block-link"
        />
      </div>
    );
  if (b.kind === 'button')
    return (
      <div className="mt-2 flex flex-col gap-2">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            inputSize="sm"
            value={b.label}
            maxLength={EMAIL_BUTTON_LABEL_MAX}
            disabled={disabled}
            onChange={(e) => onChange({ label: e.target.value })}
            placeholder="Book now"
            aria-label="Button words"
            className="sm:w-[40%]"
            data-testid="email-block-button-label"
          />
          <Input
            inputSize="sm"
            value={b.url}
            maxLength={500}
            disabled={disabled}
            onChange={(e) => onChange({ url: e.target.value })}
            placeholder="https://"
            aria-label="Web address the button opens"
            data-testid="email-block-button-url"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            selectSize="sm"
            value={b.look ?? ''}
            disabled={disabled}
            onChange={(e) =>
              onChange({ look: (e.target.value || undefined) as 'filled' | 'outline' | undefined })
            }
            aria-label="Filled or outline"
            className="w-auto"
            data-testid="email-block-button-look"
          >
            <option value="">Filled if it’s the first</option>
            <option value="filled">Filled</option>
            <option value="outline">Outline</option>
          </Select>
          <ColorSwatch
            label="Color"
            value={b.color}
            shown="#2d69d8"
            disabled={disabled}
            onChange={(color) => onChange({ color: color ?? undefined })}
            testId="email-block-button-color"
          />
          <AlignPicker
            value={b.align}
            onChange={(align) => onChange({ align })}
            disabled={disabled}
          />
        </div>
      </div>
    );
  if (b.kind === 'space')
    return (
      <div className="mt-2">
        <Segmented
          ariaLabel="Space"
          value={b.height ? 'own' : b.size}
          onChange={(size) => !disabled && size !== 'own' && onChange({ size, height: undefined })}
          options={[
            ...EMAIL_SPACE_SIZES.map((s) => ({ value: s, label: SPACE_WORDS[s] })),
            ...(b.height ? [{ value: 'own' as const, label: `${b.height} px` }] : []),
          ]}
        />
      </div>
    );
  if (b.kind === 'line')
    return (
      <div className="mt-2">
        <ColorSwatch
          label="Color"
          value={b.color}
          shown="#e5e7eb"
          disabled={disabled}
          onChange={(color) => onChange({ color: color ?? undefined })}
          testId="email-block-line-color"
        />
      </div>
    );
  return null;
}

/** A Columns block's columns, side by side where there's room: each with its blocks, and Add under them. */
function ColumnsFields({
  block: b,
  all,
  workspaceId,
  onChange,
  disabled,
}: {
  block: Extract<DraftBlock, { kind: 'columns' }>;
  all: readonly DraftBlock[];
  workspaceId: string;
  onChange: (patch: Partial<DraftBlock>) => void;
  disabled?: boolean;
}) {
  const setCells = (cells: { blocks: DraftCellBlock[] }[]) => onChange({ cells });
  const setCell = (i: number, blocks: DraftCellBlock[]) =>
    setCells(b.cells.map((c, j) => (j === i ? { blocks } : c)));
  // Ids are unique across the whole email, these columns as they are now included.
  const others = all.map((x) => (x.id === b.id ? b : x));
  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className={cn('grid gap-2', b.cells.length === 3 ? 'lg:grid-cols-3' : 'md:grid-cols-2')}>
        {b.cells.map((cell, i) => (
          <div
            key={i}
            className="rounded-control border border-dashed border-border p-2"
            data-testid="email-column"
          >
            <div className="flex items-center gap-1">
              <span className="flex-1 text-[12.5px] font-medium text-text-2">Column {i + 1}</span>
              {b.cells.length > EMAIL_COLUMNS_MIN && !disabled ? (
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setCells(b.cells.filter((_, j) => j !== i))}
                  aria-label={`Take out column ${i + 1}`}
                  data-testid="email-column-remove"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </Button>
              ) : null}
            </div>
            {cell.blocks.map((x, k) => (
              <div
                key={x.id}
                className="mt-2 border-t border-border pt-2"
                data-testid="email-column-block"
                data-kind={x.kind}
              >
                <div className="flex items-center gap-1">
                  <span className="flex-1 text-[12.5px] text-text-3">
                    {EMAIL_BLOCK_NAMES[x.kind]}
                  </span>
                  {!disabled ? (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={k === 0}
                        onClick={() => setCell(i, arrayMove(cell.blocks, k, k - 1))}
                        aria-label={`Move ${EMAIL_BLOCK_NAMES[x.kind].toLowerCase()} up`}
                      >
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={k === cell.blocks.length - 1}
                        onClick={() => setCell(i, arrayMove(cell.blocks, k, k + 1))}
                        aria-label={`Move ${EMAIL_BLOCK_NAMES[x.kind].toLowerCase()} down`}
                      >
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() =>
                          setCell(
                            i,
                            cell.blocks.filter((y) => y.id !== x.id),
                          )
                        }
                        aria-label={`Take out this ${EMAIL_BLOCK_NAMES[x.kind].toLowerCase()}`}
                        data-testid="email-column-block-remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </Button>
                    </>
                  ) : null}
                </div>
                <BlockFields
                  block={x}
                  workspaceId={workspaceId}
                  disabled={disabled}
                  onChange={(patch) =>
                    setCell(
                      i,
                      cell.blocks.map((y) =>
                        y.id === x.id ? ({ ...y, ...patch } as DraftCellBlock) : y,
                      ),
                    )
                  }
                />
              </div>
            ))}
            {cell.blocks.length < EMAIL_CELL_BLOCKS_MAX && !disabled ? (
              <div className="mt-2 flex flex-wrap gap-1" data-testid="email-column-add">
                {EMAIL_CELL_BLOCK_KINDS.map((kind) => {
                  const Icon = ICONS[kind];
                  return (
                    <Button
                      key={kind}
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setCell(i, [...cell.blocks, newCellBlock(kind, newEmailBlockId(others))])
                      }
                      data-testid={`email-column-add-${kind}`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                      {EMAIL_BLOCK_NAMES[kind]}
                    </Button>
                  );
                })}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {b.cells.length < EMAIL_COLUMNS_MAX && !disabled ? (
        <div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setCells([...b.cells, { blocks: [newCellBlock('words', newEmailBlockId(others))] }])
            }
            data-testid="email-column-add-column"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Add a column
          </Button>
        </div>
      ) : null}
      <p className="text-[12px] text-text-3">
        Side by side on a computer, one under the other on a phone.
      </p>
    </div>
  );
}

function BlockRow({
  block: b,
  all,
  first,
  last,
  disabled,
  workspaceId,
  onChange,
  onMove,
  onRemove,
}: {
  block: DraftBlock;
  all: readonly DraftBlock[];
  first: boolean;
  last: boolean;
  disabled?: boolean;
  workspaceId: string;
  onChange: (patch: Partial<DraftBlock>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const sortable = useSortable({ id: b.id, disabled });
  const Icon = ICONS[b.kind];
  const name = EMAIL_BLOCK_NAMES[b.kind];
  return (
    <div
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
        ...(b.background ? { boxShadow: `inset 4px 0 0 ${b.background}` } : {}),
      }}
      className={cn(
        'rounded-control border border-border bg-card p-3',
        sortable.isDragging && 'relative z-10 shadow-lg',
      )}
      data-testid="email-block"
      data-kind={b.kind}
    >
      <div className="flex items-center gap-2">
        {!disabled ? (
          <button
            type="button"
            className="-ml-1 cursor-grab touch-none rounded p-0.5 text-text-3 hover:text-text active:cursor-grabbing"
            aria-label={`Drag ${name.toLowerCase()} to move it`}
            {...sortable.attributes}
            {...sortable.listeners}
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
        <Icon className="h-4 w-4 text-text-3" strokeWidth={1.75} aria-hidden />
        <span className="flex-1 text-[13px] font-medium">{name}</span>
        <ColorSwatch
          label="Band"
          value={b.background}
          shown="#f3f4f6"
          disabled={disabled}
          onChange={(background) => onChange({ background: background ?? undefined })}
          testId="email-block-band"
        />
        {!disabled ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onMove(-1)}
              disabled={first}
              aria-label={`Move ${name.toLowerCase()} up`}
              data-testid="email-block-up"
            >
              <ChevronUp className="h-4 w-4" aria-hidden />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onMove(1)}
              disabled={last}
              aria-label={`Move ${name.toLowerCase()} down`}
              data-testid="email-block-down"
            >
              <ChevronDown className="h-4 w-4" aria-hidden />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={onRemove}
              aria-label={`Take out this ${name.toLowerCase()}`}
              data-testid="email-block-remove"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </Button>
          </>
        ) : null}
      </div>
      {b.kind === 'columns' ? (
        <ColumnsFields
          block={b}
          all={all}
          workspaceId={workspaceId}
          onChange={onChange}
          disabled={disabled}
        />
      ) : (
        <BlockFields
          block={b}
          workspaceId={workspaceId}
          disabled={disabled}
          onChange={(patch) => onChange(patch as Partial<DraftBlock>)}
        />
      )}
    </div>
  );
}
