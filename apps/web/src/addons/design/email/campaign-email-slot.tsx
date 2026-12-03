'use client';
/**
 * Use a design (docs/designstudio.md, "A design as an email"): Design Studio's panel in a campaign's email while it's
 * written. A design picked here is read into the email's blocks, its words still words and its buttons still buttons,
 * and put in the editor below in place of the blocks there. Nothing is saved until the person saves the email.
 */
import { pageSizeOf, pageSizeOn } from '@hfos/core/addons/design/sizes';
import { emailButtonLinkGuess, fillEmailSlices } from '@hfos/core/addons/design/email';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { Palette } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { SlotProps } from '@/addons/registry';
import { useWorkspaceShell } from '@/components/shell/workspace-shell';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { noteClipFiles } from '../editor/clip-files';
import type { DesignRow } from '../types';
import { keepSlices, readDesign, SlowPicture } from './make-email';

const L = DESIGN_WORDS.email;
/** Who may add to Your pictures (core's `canAddPictures`). */
const PICTURE_PERMISSIONS = ['workspace.update', 'forms.manage', 'calendars.manage', 'channels.manage'];

export default function CampaignEmailSlot({ workspaceId, onUse }: SlotProps<'campaign.email'>) {
  const { permissions } = useWorkspaceShell();
  const canKeep = PICTURE_PERMISSIONS.some((p) => permissions.includes(p));
  const [open, setOpen] = useState(false);
  const [designs, setDesigns] = useState<DesignRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const show = async () => {
    setOpen(true);
    setProblem(null);
    try {
      const got = unwrap(
        await apiBrowser().POST('/v1/queries/design.design.list', {
          body: { workspaceId, show: 'designs', limit: 50 },
        }),
      );
      setDesigns(got.designs);
    } catch (e) {
      toast.error(errorMessage(e));
      setOpen(false);
    }
  };

  const use = async (row: DesignRow) => {
    setBusy(row.id);
    setProblem(null);
    setStep(L.measuring);
    let read: Awaited<ReturnType<typeof readDesign>> | null = null;
    try {
      const [design, kit] = await Promise.all([
        apiBrowser()
          .POST('/v1/queries/design.design.get', { body: { workspaceId, designId: row.id } })
          .then(unwrap),
        apiBrowser().POST('/v1/queries/design.kit.get', { body: { workspaceId } }).then(unwrap),
      ]);
      noteClipFiles(design.clipFiles ?? []);
      // Its first page, which may be a size of its own.
      const doc = design.doc as unknown as DesignDoc;
      const page = pageSizeOn(
        doc.pages[0],
        pageSizeOf({ unit: design.unit, width: design.width, height: design.height }),
      );
      read = await readDesign(workspaceId, doc, page);
      const { plan } = read;
      if (!plan.live) return setProblem(L.noWords);
      if (plan.slices.length && !canKeep) return setProblem(L.cantKeep);
      const made = await keepSlices(workspaceId, design.name, plan, read.slice, (at, of) =>
        setStep(L.drawing(at, of)),
      );
      const site = kit.business.website ? `https://${kit.business.website}` : null;
      const links = Object.fromEntries(
        plan.buttons.map((b) => [b.id, emailButtonLinkGuess(b.label, site)]),
      );
      onUse(fillEmailSlices(plan.blocks, made, links));
      toast.success(L.used(design.name));
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof SlowPicture ? L.pictureSlow : errorMessage(e) || L.failed);
    } finally {
      read?.done();
      setBusy(null);
      setStep(null);
    }
  };

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => void show()}
        data-testid="campaign-email-use-design"
      >
        <Palette className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        {L.use}
      </Button>
      <Dialog open={open} onOpenChange={(o) => (busy ? undefined : setOpen(o))}>
        <DialogContent title={L.useTitle} description={L.useSub}>
          <p className="mt-3 text-[12.5px] leading-snug text-text-3">{L.rows}</p>
          {problem ? (
            <p
              className="mt-3 rounded-control bg-warning-soft px-3 py-2 text-[13px] text-warning-text"
              role="alert"
              data-testid="campaign-email-design-problem"
            >
              {problem}
            </p>
          ) : null}
          {!designs ? (
            <p className="mt-4 text-[13px] text-text-3">Loading…</p>
          ) : designs.length === 0 ? (
            <p className="mt-4 text-[13px] text-text-2">{L.useNone}</p>
          ) : (
            <ul className="mt-4 flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto" data-testid="campaign-email-designs">
              {designs.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => void use(d)}
                    className="flex w-full items-center justify-between gap-3 rounded-control border border-border-strong px-3 py-2 text-left hover:bg-card-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-60"
                    data-testid="campaign-email-design"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{d.name}</span>
                      <span className="block text-[12.5px] text-text-3">{d.size}</span>
                    </span>
                    {busy === d.id ? (
                      <span className="flex-none text-[12.5px] text-text-3">{step ?? L.using}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
