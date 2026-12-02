'use client';
/**
 * Picking a size (docs/designstudio.md, "Sizes"): the ready sizes, each drawn in its own shape, or one typed in inches
 * or pixels. New design and Make it another size both ask with it.
 */
import {
  DESIGN_GROUPS,
  DESIGN_SIZES,
  measureWords,
  ownSizeProblem,
  tidyMeasure,
  type DesignGroup,
  type DesignSizeKey,
  type DesignUnit,
} from '@hfos/core/addons/design/sizes';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { FieldError, Hint } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const W = DESIGN_WORDS.newDesign;
const GROUP_WORDS: Readonly<Record<DesignGroup, string>> = { post: W.toPost, print: W.toPrint };

/** What's picked and typed: a ready size by its key, or `own` with the typed one. */
export interface SizeTyped {
  readonly pick: DesignSizeKey | 'own';
  readonly unit: DesignUnit;
  readonly width: string;
  readonly height: string;
}
/** A size as the commands take one. */
export type SizeAsked =
  { sizeKey: DesignSizeKey } | { unit: DesignUnit; width: number; height: number };

export const SIZE_START: SizeTyped = { pick: 'flyer', unit: 'in', width: '', height: '' };

/** What was picked, as the commands take a size; or what's wrong with a typed one, in words. */
export function sizeAsked(typed: SizeTyped): { size: SizeAsked } | { problem: string } {
  if (typed.pick !== 'own') return { size: { sizeKey: typed.pick } };
  const own = tidyMeasure({
    unit: typed.unit,
    width: Number(typed.width),
    height: Number(typed.height),
  });
  const problem =
    !typed.width.trim() || !typed.height.trim() ? W.ownHint(typed.unit) : ownSizeProblem(own);
  return problem ? { problem } : { size: own };
}

/** What was picked, measured: null while a typed size isn't one yet. */
export function sizeMeasured(
  typed: SizeTyped,
): { unit: DesignUnit; width: number; height: number } | null {
  if (typed.pick !== 'own') {
    const ready = DESIGN_SIZES.find((s) => s.key === typed.pick);
    return ready ? { unit: ready.unit, width: ready.width, height: ready.height } : null;
  }
  const asked = sizeAsked(typed);
  return 'size' in asked && 'unit' in asked.size ? asked.size : null;
}

/** A size's shape, small: as tall or as wide as its tile lets it be. */
function Shape({ width, height, on }: { width: number; height: number; on: boolean }) {
  const most = 52;
  const k = most / Math.max(width, height);
  return (
    <span className="flex h-[58px] items-center justify-center" aria-hidden>
      <span
        className={cn(
          'block rounded-[3px] border',
          on ? 'border-accent bg-card' : 'border-border-strong bg-card-2',
        )}
        style={{
          width: Math.max(18, Math.round(width * k)),
          height: Math.max(18, Math.round(height * k)),
        }}
      />
    </span>
  );
}

export function SizePicker({
  value,
  onChange,
  error,
}: {
  value: SizeTyped;
  /** What's picked or typed now. Whoever holds it clears what was wrong with the last one. */
  onChange: (next: SizeTyped) => void;
  /** What's wrong with the size, said under it. */
  error?: string;
}) {
  const { pick, unit, width, height } = value;
  const own = (patch: Partial<SizeTyped>) => onChange({ ...value, ...patch, pick: 'own' });
  return (
    <>
      {DESIGN_GROUPS.map((group) => (
        <div key={group} className="mb-4">
          <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-text-3">
            {GROUP_WORDS[group]}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
            {DESIGN_SIZES.filter((s) => s.group === group).map((s) => {
              const on = pick === s.key;
              return (
                <label
                  key={s.key}
                  className={cn(
                    'cursor-pointer rounded-control border px-2 pb-2.5 pt-2 text-center focus-within:ring-[3px] focus-within:ring-ring',
                    on ? 'border-accent bg-accent-soft' : 'border-border-strong hover:bg-card-2',
                  )}
                >
                  <input
                    type="radio"
                    name="design-size"
                    className="sr-only"
                    checked={on}
                    onChange={() => onChange({ ...value, pick: s.key })}
                    data-testid={`design-size-${s.key}`}
                  />
                  <Shape width={s.width} height={s.height} on={on} />
                  <span className="mt-1 block text-[13.5px] font-medium text-text">{s.name}</span>
                  <span className="block text-[12.5px] text-text-2">{measureWords(s)}</span>
                </label>
              );
            })}
          </div>
        </div>
      ))}

      <div className="mb-4">
        <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-text-3">
          {W.own}
        </div>
        {/* Click, then type leaves these out: the cursor in Width would pick a size of your own before anyone asked. */}
        <div
          data-no-autofocus
          className={cn(
            'flex flex-wrap items-center gap-2 rounded-control border p-2.5',
            pick === 'own' ? 'border-accent bg-accent-soft' : 'border-border-strong',
          )}
        >
          <Input
            className="w-[110px]"
            inputMode="decimal"
            aria-label={W.width}
            placeholder={W.width}
            value={width}
            invalid={!!error && pick === 'own'}
            onFocus={() => pick !== 'own' && own({})}
            onChange={(e) => own({ width: e.target.value })}
            data-testid="design-own-width"
          />
          <span className="text-text-3" aria-hidden>
            ×
          </span>
          <Input
            className="w-[110px]"
            inputMode="decimal"
            aria-label={W.height}
            placeholder={W.height}
            value={height}
            invalid={!!error && pick === 'own'}
            onFocus={() => pick !== 'own' && own({})}
            onChange={(e) => own({ height: e.target.value })}
            data-testid="design-own-height"
          />
          <Select
            className="w-[130px]"
            aria-label={W.unit}
            value={unit}
            onChange={(e) => own({ unit: e.target.value as DesignUnit })}
            data-testid="design-own-unit"
          >
            <option value="in">{W.units.in}</option>
            <option value="px">{W.units.px}</option>
          </Select>
        </div>
        {error ? (
          <FieldError>{error}</FieldError>
        ) : pick === 'own' ? (
          <Hint>{W.ownHint(unit)}</Hint>
        ) : null}
      </div>
    </>
  );
}
