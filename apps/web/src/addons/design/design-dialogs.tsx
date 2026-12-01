'use client';
/** Renaming a design or a template, and removing one (docs/designstudio.md, "Designs"). */
import { DESIGN_LIMITS } from '@hfos/core/addons/design/doc';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiBrowser, unwrap } from '@/lib/api/client';
import type { DesignRow } from './types';
import { useAct } from './use-act';

const W = DESIGN_WORDS;

export function RenameDialog({
  workspaceId,
  design,
  onClose,
}: {
  workspaceId: string;
  /** The one being renamed; null while the box is shut. */
  design: DesignRow | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!design} onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogContent title={W.rename.title}>
        {design ? (
          <RenameForm key={design.id} workspaceId={workspaceId} design={design} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({
  workspaceId,
  design,
  onClose,
}: {
  workspaceId: string;
  design: DesignRow;
  onClose: () => void;
}) {
  const [name, setName] = useState(design.name);
  const { busy, errors, act } = useAct();
  const typed = name.trim();
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (typed === design.name) return onClose();
        void act(
          'rename',
          async () =>
            unwrap(
              await apiBrowser().POST('/v1/commands/design.design.rename', {
                body: { workspaceId, designId: design.id, name: typed },
              }),
            ),
          W.rename.done(typed),
        ).then((ok) => (ok ? onClose() : undefined));
      }}
    >
      <Field label={W.rename.label} htmlFor="design-rename" error={errors.name}>
        <Input
          id="design-rename"
          value={name}
          autoFocus
          maxLength={DESIGN_LIMITS.name}
          invalid={!!errors.name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.target.select()}
          data-testid="design-rename-name"
        />
      </Field>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" disabled={!!busy} onClick={onClose}>
          {W.newDesign.cancel}
        </Button>
        <Button
          type="submit"
          loading={busy === 'rename'}
          disabled={!typed}
          data-testid="design-rename-save"
        >
          {W.rename.save}
        </Button>
      </div>
    </form>
  );
}

export function RemoveDialog({
  workspaceId,
  design,
  onClose,
}: {
  workspaceId: string;
  design: DesignRow | null;
  onClose: () => void;
}) {
  const { busy, act } = useAct();
  return (
    <Dialog open={!!design} onOpenChange={(o) => (o || busy ? undefined : onClose())}>
      <DialogContent title={design ? W.remove.title(design.name) : ''} description={W.remove.body}>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" disabled={!!busy} onClick={onClose}>
            {W.newDesign.cancel}
          </Button>
          <Button
            variant="danger"
            loading={busy === 'remove'}
            onClick={() => {
              if (!design) return;
              void act(
                'remove',
                async () =>
                  unwrap(
                    await apiBrowser().POST('/v1/commands/design.design.remove', {
                      body: { workspaceId, designId: design.id },
                    }),
                  ),
                W.remove.done(design.name),
              ).then((ok) => (ok ? onClose() : undefined));
            }}
            data-testid="design-remove-confirm"
          >
            {W.remove.confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
