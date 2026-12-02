'use client';
/**
 * New design (docs/designstudio.md, "Sizes"): pick a ready size, drawn in its own shape, or type one in inches or
 * pixels. It starts as a blank page of that size and opens in the editor. Starting from a template is on Templates.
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
import { DESIGN_LIMITS } from '@hfos/core/addons/design/doc';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { LayoutTemplate } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, ButtonLink } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, FieldError, Hint } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { fieldErrors } from '@/lib/api/field-errors';
import { cn } from '@/lib/utils';
import { editorHref, templatesHref } from './bits';

const W = DESIGN_WORDS.newDesign;
const GROUP_WORDS: Readonly<Record<DesignGroup, string>> = { post: W.toPost, print: W.toPrint };
type Pick = DesignSizeKey | 'own';

export function NewDesignDialog({
  open,
  onOpenChange,
  workspaceId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={W.title}
        description={W.sub}
        className="max-h-[92dvh] w-[min(840px,calc(100vw-32px))] overflow-y-auto"
      >
        {open ? (
          <NewDesignForm workspaceId={workspaceId} onClose={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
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

function NewDesignForm({ workspaceId, onClose }: { workspaceId: string; onClose: () => void }) {
  const router = useRouter();
  const [pick, setPick] = useState<Pick>('flyer');
  const [unit, setUnit] = useState<DesignUnit>('in');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const picked = DESIGN_SIZES.find((s) => s.key === pick) ?? null;

  const start = async () => {
    const typed = name.trim();
    let size: { sizeKey: DesignSizeKey } | { unit: DesignUnit; width: number; height: number };
    if (pick === 'own') {
      const own = tidyMeasure({ unit, width: Number(width), height: Number(height) });
      const problem = !width.trim() || !height.trim() ? W.ownHint(unit) : ownSizeProblem(own);
      if (problem) {
        setErrors({ size: problem });
        return;
      }
      size = own;
    } else size = { sizeKey: pick };
    setBusy(true);
    setErrors({});
    try {
      const made = unwrap(
        await apiBrowser().POST('/v1/commands/design.design.create', {
          body: { workspaceId, ...size, ...(typed ? { name: typed } : {}) },
        }),
      );
      onClose();
      router.push(editorHref(workspaceId, made.designId));
    } catch (e) {
      const fe = fieldErrors(e);
      if (fe.name) setErrors({ name: fe.name });
      else if (fe.width || fe.height) setErrors({ size: (fe.width ?? fe.height)! });
      else toast.error(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <fieldset disabled={busy}>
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
                      onChange={() => {
                        setPick(s.key);
                        setErrors({});
                      }}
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
          <div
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
              invalid={!!errors.size}
              onFocus={() => setPick('own')}
              onChange={(e) => {
                setPick('own');
                setWidth(e.target.value);
              }}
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
              invalid={!!errors.size}
              onFocus={() => setPick('own')}
              onChange={(e) => {
                setPick('own');
                setHeight(e.target.value);
              }}
              data-testid="design-own-height"
            />
            <Select
              className="w-[130px]"
              aria-label={W.unit}
              value={unit}
              onChange={(e) => {
                setPick('own');
                setUnit(e.target.value as DesignUnit);
              }}
              data-testid="design-own-unit"
            >
              <option value="in">{W.units.in}</option>
              <option value="px">{W.units.px}</option>
            </Select>
          </div>
          {errors.size ? (
            <FieldError>{errors.size}</FieldError>
          ) : pick === 'own' ? (
            <Hint>{W.ownHint(unit)}</Hint>
          ) : null}
        </div>

        <Field label={W.name} htmlFor="design-name" hint={W.nameHint} error={errors.name}>
          {/* Click, then type: the cursor starts here. In Width it would pick "Your own size" before anyone asked. */}
          <Input
            id="design-name"
            data-autofocus
            value={name}
            maxLength={DESIGN_LIMITS.name}
            placeholder={W.untitled(picked?.name ?? null)}
            onChange={(e) => setName(e.target.value)}
            data-testid="design-new-name"
          />
        </Field>
      </fieldset>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {W.cancel}
        </Button>
        <ButtonLink href={templatesHref(workspaceId)} data-testid="design-from-template">
          <LayoutTemplate className="h-4 w-4" aria-hidden />
          {W.fromTemplate}
        </ButtonLink>
        <Button type="submit" loading={busy} data-testid="design-start">
          {W.start}
        </Button>
      </div>
    </form>
  );
}
