'use client';
/**
 * Make it an email (docs/designstudio.md, "A design as an email"), from the editor: the design read into a campaign
 * email's blocks, put in an email campaign that's still being written. It asks where each button goes first, and
 * says what can't stay words before anything is kept.
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import {
  emailButtonLinkGuess,
  fillEmailSlices,
  type EmailFromDesign,
} from '@hfos/core/addons/design/email';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { EmailBlocks } from '@hfos/core';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useWorkspaceShell } from '@/components/shell/workspace-shell';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { keepSlices, readDesign, SlowPicture } from './make-email';

const L = DESIGN_WORDS.email;
/** Who may add to Your pictures (core's `canAddPictures`). */
const PICTURE_PERMISSIONS = ['workspace.update', 'forms.manage', 'calendars.manage', 'channels.manage'];
const LINK = /^(https?:\/\/[^\s<>"]+\.[^\s<>"]+|mailto:[^\s<>"]+@[^\s<>"]+|tel:\+?[0-9-]+)$/i;

interface Open {
  readonly id: string;
  readonly name: string;
}

export function MakeEmailDialog({
  open,
  onOpenChange,
  workspaceId,
  name,
  doc,
  page,
  website,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  name: string;
  doc: DesignDoc;
  page: PageSize;
  /** The business's website, as the brand kit has it ("bayouplumbing.com"), for where buttons go. */
  website: string | null;
}) {
  const { permissions } = useWorkspaceShell();
  const canChange = permissions.includes('workflows.manage');
  const canKeep = PICTURE_PERMISSIONS.some((p) => permissions.includes(p));
  const [campaigns, setCampaigns] = useState<Open[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [plan, setPlan] = useState<EmailFromDesign | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [step, setStep] = useState<string | null>(null);
  const [done, setDone] = useState<Open | null>(null);
  const reader = useRef<Awaited<ReturnType<typeof readDesign>> | null>(null);

  useEffect(() => {
    if (!open) return;
    let gone = false;
    setDone(null);
    setPlan(null);
    void (async () => {
      try {
        const [list, read] = await Promise.all([
          apiBrowser()
            .POST('/v1/queries/campaign.list', { body: { workspaceId } })
            .then((r) => unwrap(r).items),
          readDesign(workspaceId, doc, page),
        ]);
        if (gone) return read.done();
        reader.current?.done();
        reader.current = read;
        const writing = list
          .filter((c) => c.channel === 'email' && (c.status === 'review' || c.status === 'drafting'))
          .map((c) => ({ id: c.id, name: c.name }));
        setCampaigns(writing);
        setPicked((p) => p ?? writing[0]?.id ?? null);
        setPlan(read.plan);
        const site = website ? `https://${website.replace(/^https?:\/\//i, '')}` : null;
        setLinks(
          Object.fromEntries(read.plan.buttons.map((b) => [b.id, emailButtonLinkGuess(b.label, site)])),
        );
      } catch (e) {
        if (!gone) {
          toast.error(e instanceof Error && e.message.includes('picture') ? L.failed : errorMessage(e));
          onOpenChange(false);
        }
      }
    })();
    return () => {
      gone = true;
    };
    // Read again each time it opens, from the design as it is then.
  }, [open]);
  useEffect(() => () => reader.current?.done(), []);

  const badLink = plan?.buttons.find((b) => !LINK.test((links[b.id] ?? '').trim())) ?? null;
  const problem = !plan
    ? null
    : !canChange
      ? L.cantChange
      : !plan.live
        ? L.noWords
        : plan.slices.length && !canKeep
          ? L.cantKeep
          : null;

  const go = async () => {
    const read = reader.current;
    const campaign = campaigns?.find((c) => c.id === picked);
    if (!read || !plan || !campaign) return;
    if (badLink) return toast.error(L.badLink(badLink.label));
    try {
      setStep(L.measuring);
      const made = await keepSlices(workspaceId, name, plan, read.slice, (at, of) =>
        setStep(L.drawing(at, of)),
      );
      setStep(L.saving);
      const blocks = EmailBlocks.parse(fillEmailSlices(plan.blocks, made, links));
      const got = unwrap(
        await apiBrowser().POST('/v1/queries/campaign.get', {
          body: { workspaceId, campaignId: campaign.id },
        }),
      );
      unwrap(
        await apiBrowser().POST('/v1/commands/campaign.update_email', {
          body: {
            workspaceId,
            campaignId: campaign.id,
            subject: got.campaign.email?.subject?.trim() || name,
            blocks,
          },
        }),
      );
      toast.success(L.done(campaign.name));
      setDone(campaign);
    } catch (e) {
      toast.error(e instanceof SlowPicture ? L.pictureSlow : errorMessage(e) || L.failed);
    } finally {
      setStep(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (step ? undefined : onOpenChange(o))}>
      <DialogContent title={L.title} description={L.sub(name)}>
        <p className="mt-3 text-[13px] leading-snug text-text-2">{L.rows}</p>
        {done ? (
          <div className="mt-5 flex justify-end gap-2" data-testid="design-email-done">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Link
              href={`/app/w/${workspaceId}/campaigns/${done.id}`}
              className="inline-flex h-9 items-center rounded-control bg-accent px-3.5 text-sm font-medium text-white hover:bg-accent-hover"
              data-testid="design-email-open"
            >
              {L.open2}
            </Link>
          </div>
        ) : !plan || !campaigns ? (
          <p className="mt-5 text-[13px] text-text-3" data-testid="design-email-reading">
            {L.measuring}
          </p>
        ) : (
          <fieldset className="mt-4 flex flex-col gap-4" disabled={!!step}>
            {problem ? (
              <p
                className="rounded-control bg-warning-soft px-3 py-2 text-[13px] text-warning-text"
                role="alert"
                data-testid="design-email-problem"
              >
                {problem}
              </p>
            ) : null}
            <div>
              <p className="mb-1.5 text-[13px] font-medium">{L.which}</p>
              {campaigns.length ? (
                <div className="flex flex-col gap-1.5" data-testid="design-email-campaigns">
                  {campaigns.map((c) => (
                    <label
                      key={c.id}
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-control border px-3 py-2 text-sm focus-within:ring-[3px] focus-within:ring-ring',
                        picked === c.id
                          ? 'border-accent bg-accent-soft'
                          : 'border-border-strong hover:bg-card-2',
                      )}
                    >
                      <input
                        type="radio"
                        name="design-email-campaign"
                        checked={picked === c.id}
                        onChange={() => setPicked(c.id)}
                      />
                      {c.name}
                    </label>
                  ))}
                  <p className="text-[12.5px] text-text-3">{L.replaces}</p>
                </div>
              ) : (
                <div className="text-[13px] text-text-2" data-testid="design-email-no-campaigns">
                  <p>{L.none}</p>
                  <Link
                    href={`/app/w/${workspaceId}/campaigns`}
                    className="mt-1 inline-block font-medium text-accent-text underline"
                  >
                    {L.toCampaigns}
                  </Link>
                </div>
              )}
            </div>
            {plan.buttons.length ? (
              <div data-testid="design-email-links">
                <p className="mb-1.5 text-[13px] font-medium">{L.links}</p>
                <div className="flex flex-col gap-2">
                  {plan.buttons.map((b) => (
                    <label key={b.id} className="flex flex-col gap-1 text-[13px] sm:flex-row sm:items-center">
                      <span className="w-40 flex-none truncate text-text-2">{b.label}</span>
                      <Input
                        inputSize="sm"
                        value={links[b.id] ?? ''}
                        maxLength={500}
                        invalid={!!(links[b.id] ?? '').trim() && !LINK.test((links[b.id] ?? '').trim())}
                        onChange={(e) => setLinks((l) => ({ ...l, [b.id]: e.target.value }))}
                        placeholder="https://"
                        data-testid="design-email-link"
                      />
                    </label>
                  ))}
                  <p className="text-[12.5px] text-text-3">{L.linkHint}</p>
                </div>
              </div>
            ) : null}
            {plan.blanks ? (
              <p className="text-[12.5px] text-text-3" data-testid="design-email-blanks">
                {L.blanks}
              </p>
            ) : null}
            {plan.slices.length ? (
              <p className="text-[12.5px] text-text-3" data-testid="design-email-pictures">
                {L.pictures(plan.slices.length)}
              </p>
            ) : null}
            <div className="flex items-center justify-end gap-2">
              {step ? <span className="text-[12.5px] text-text-3">{step}</span> : null}
              <Button
                loading={!!step}
                disabled={!!step || !!problem || !picked}
                onClick={() => void go()}
                data-testid="design-email-go"
              >
                {L.go}
              </Button>
            </div>
          </fieldset>
        )}
      </DialogContent>
    </Dialog>
  );
}
