'use client';
/**
 * New design (docs/designstudio.md, "Sizes"): pick a ready size, drawn in its own shape, or type one in inches or
 * pixels. It starts as a blank page of that size and opens in the editor. Starting from a template is on Templates.
 */
import { DESIGN_SIZES } from '@hfos/core/addons/design/sizes';
import { DESIGN_LIMITS } from '@hfos/core/addons/design/doc';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { LayoutTemplate } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, ButtonLink } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { fieldErrors } from '@/lib/api/field-errors';
import { editorHref, templatesHref } from './bits';
import { SIZE_START, sizeAsked, SizePicker, type SizeTyped } from './size-picker';

const W = DESIGN_WORDS.newDesign;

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

function NewDesignForm({ workspaceId, onClose }: { workspaceId: string; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState<SizeTyped>(SIZE_START);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const picked = DESIGN_SIZES.find((s) => s.key === typed.pick) ?? null;

  const start = async () => {
    const called = name.trim();
    const asked = sizeAsked(typed);
    if ('problem' in asked) {
      setErrors({ size: asked.problem });
      return;
    }
    const size = asked.size;
    setBusy(true);
    setErrors({});
    try {
      const made = unwrap(
        await apiBrowser().POST('/v1/commands/design.design.create', {
          body: { workspaceId, ...size, ...(called ? { name: called } : {}) },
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
        <SizePicker
          value={typed}
          onChange={(next) => {
            setTyped(next);
            setErrors({});
          }}
          error={errors.size}
        />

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
