'use client';
/**
 * Picking a color in the editor (docs/designstudio.md, "Colors"): the brand color first, then the brand kit's more
 * colors, then a few plain ones, then any other by its picker or its hex. "None" where a thing can go without (a shape
 * with no fill, or no outline).
 */
import { designColorOf } from '@hfos/core/addons/design/doc';
import { DESIGN_SWATCHES } from '@hfos/core/addons/design/things';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Ban, Link2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { cn } from '@/lib/utils';

const W = DESIGN_WORDS.editor.panel;

export function ColorPick({
  label,
  value,
  onChange,
  brand,
  more = [],
  follows,
  none,
  testId,
}: {
  label: string;
  value: string | null;
  /** `key` marks a change that's part of one drag of the picker, so undo takes it back in one step. */
  onChange: (color: string | null, key?: string) => void;
  /** The brand kit's color, offered first. */
  brand: string | null;
  /** The brand kit's more colors, offered after it. A color picked from them is kept as picked. */
  more?: readonly string[];
  /** Whether this color follows the brand kit: said under it. */
  follows?: boolean;
  /** What "no color" is called here ("No fill"); left out where there must be one. */
  none?: string;
  testId: string;
}) {
  const id = useId();
  const [typed, setTyped] = useState(value ?? '');
  useEffect(() => setTyped(value ?? ''), [value]);
  const kit = [...new Set(more)].filter((c) => c !== brand);
  const ours = [...(brand ? [brand] : []), ...kit];
  const swatches = [...ours, ...DESIGN_SWATCHES.filter((c) => !ours.includes(c))];
  const nameOf = (c: string, i: number) =>
    brand && i === 0 ? `${W.brandColor} ${c}` : i < ours.length ? `${W.kitColor} ${c}` : c;
  return (
    <fieldset data-testid={testId}>
      <legend className="mb-1.5 text-[12.5px] font-medium text-text">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {none ? (
          <button
            type="button"
            title={none}
            aria-label={none}
            aria-pressed={value === null}
            onClick={() => onChange(null)}
            className={cn(
              'flex h-7 w-7 items-center justify-center rounded-full border text-text-3 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
              value === null ? 'border-accent ring-2 ring-accent-soft' : 'border-border-strong',
            )}
            data-testid={`${testId}-none`}
          >
            <Ban className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
        {swatches.map((c, i) => (
          <button
            key={c}
            type="button"
            title={nameOf(c, i)}
            aria-label={nameOf(c, i)}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
            className={cn(
              'h-7 w-7 rounded-full border focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
              value === c ? 'border-accent ring-2 ring-accent-soft' : 'border-border-strong',
            )}
            style={{ backgroundColor: c }}
            data-testid={
              brand && i === 0 ? `${testId}-brand` : i < ours.length ? `${testId}-kit` : undefined
            }
          />
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label}: ${W.ownColor.toLowerCase()}`}
          value={value ?? '#000000'}
          onChange={(e) => onChange(e.target.value.toLowerCase(), `${id}-pick`)}
          className="h-8 w-9 flex-none cursor-pointer rounded-control border border-border-strong bg-card p-0.5"
        />
        <input
          type="text"
          aria-label={`${label}: ${W.ownColorHint}`}
          placeholder={W.ownColorHint}
          value={typed}
          spellCheck={false}
          maxLength={7}
          onChange={(e) => {
            setTyped(e.target.value);
            const color = designColorOf(e.target.value);
            if (color && e.target.value.replace(/^#/, '').length === 6)
              onChange(color, `${id}-type`);
          }}
          onBlur={() => {
            const color = designColorOf(typed);
            if (color) onChange(color, `${id}-type`);
            else setTyped(value ?? '');
          }}
          className="h-8 w-full min-w-0 rounded-control border border-border-strong bg-card px-2 text-[13px] text-text placeholder:text-placeholder focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring"
          data-testid={`${testId}-hex`}
        />
      </div>
      {follows ? <Follows testId={`${testId}-follows`} /> : null}
    </fieldset>
  );
}

/** Said under a color or a font that follows the brand kit. */
export function Follows({ testId }: { testId: string }) {
  return (
    <p
      className="mt-1.5 flex items-start gap-1.5 text-[12px] leading-snug text-text-3"
      data-testid={testId}
    >
      <Link2 className="mt-px h-3.5 w-3.5 flex-none" aria-hidden />
      {W.follows}
    </p>
  );
}
