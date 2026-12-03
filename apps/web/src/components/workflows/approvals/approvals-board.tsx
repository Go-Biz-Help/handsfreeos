'use client';
import {
  approvalAsked,
  approvalDecidedToast,
  approvalFieldLabel,
  APPROVALS_WORDS,
} from '@hfos/core';
import { BookOpen, Check, Clock, FileText, Info, Lock, LockOpen, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FieldError, Label } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useRingItem } from '@/lib/ring-item';
import type { TeammateDraft, TeammateGetOut } from '@/lib/ai-team/inbox-types';
import { progressShort } from '@/lib/ai-team/inbox-words';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { minutesSince, waitingFor } from '@/lib/format';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { cn, relativeTime } from '@/lib/utils';
import { KindTile } from '../chips';
import { DecidedDraftRow, TeammateDraftCard } from './teammate-draft-card';
import type { Approval } from './types';
import { approvalsChanged } from './use-waiting-approvals';
import {
  approvalTitle,
  customerOf,
  decidedLine,
  expiresIn,
  previewOf,
  segmentLabel,
} from './words';

type View = 'waiting' | 'decided';
/** All, only workflow approvals, or only the AI teammate's drafts. */
export type ApprovalsFilter = 'all' | 'workflows' | 'ai';

const SECTION = 'text-xs font-semibold uppercase tracking-[0.06em] text-text-3';

type Waiting =
  | { readonly kind: 'workflow'; readonly at: string; readonly a: Approval }
  | { readonly kind: 'ai'; readonly at: string; readonly d: TeammateDraft };
const CHIP =
  'inline-flex max-w-full items-center gap-1 rounded-[7px] bg-card-2 px-2 py-[3px] text-xs font-medium text-text-2';

/** The clock the page counts down with: the server's at first (so hydration matches), then the browser's. */
function useNow(initial: number, everyMs = 30_000): number {
  const [now, setNow] = useState(initial);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

const CHIP_BUTTON =
  'h-7 rounded-full border px-3 text-[13px] font-medium transition-colors whitespace-nowrap';

/**
 * The Approvals page: what waits for the viewer's yes, from workflows (approval steps) and from the AI
 * teammate (its drafts), with a filter between them. A workflow approval shows what will happen (the
 * AI-written text, editable; the customer and what they said; the knowledge used; the workflow; the run; the
 * time left). A teammate draft shows the conversation it answers, the message (editable) and any booking it
 * holds. The Decided view lists what was approved, rejected or expired lately. It follows both, live.
 */
export function ApprovalsBoard({
  workspaceId,
  waiting,
  decided,
  allowPrices,
  serverNow,
  drafts = [],
  decidedDrafts = [],
  teammateName = null,
  progress = null,
  timezone = 'America/Chicago',
  initialFilter = 'all',
  teammateOnly = false,
  opened = null,
}: {
  workspaceId: string;
  /** Pending approvals the viewer can decide, newest first. */
  waiting: Approval[];
  /** Approvals decided or expired lately that were the viewer's to decide. */
  decided: Approval[];
  /** The business's "AI may quote prices" switch (null when unknown). */
  allowPrices: boolean | null;
  /** When the server rendered the page. */
  serverNow: number;
  /** The AI teammate's drafts waiting for someone (discounts included, read-only for members). */
  drafts?: TeammateDraft[];
  /** Its drafts decided, expired or dropped lately. */
  decidedDrafts?: TeammateDraft[];
  /** The business's AI teammate (null when there isn't one). */
  teammateName?: string | null;
  progress?: TeammateGetOut['progress'];
  timezone?: string;
  /** From `?filter=`. */
  initialFilter?: ApprovalsFilter;
  /** The AI teammate area's Approvals tab: only its drafts, so no filter between kinds. */
  teammateOnly?: boolean;
  /**
   * The approval or draft a notification is about (`?approval=`, `?draft=`): open, brought into view and ringed. Null
   * for none.
   */
  opened?: string | null;
}) {
  useLiveRefresh(['workflow_approval', 'ai_teammate_draft']);
  useRingItem(opened);
  const now = useNow(serverNow);
  const [view, setView] = useState<View>('waiting');
  const [filter, setFilter] = useState<ApprovalsFilter>(initialFilter);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const openFlows = waiting.filter((a) => !done.has(a.id));
  const openDrafts = drafts.filter((d) => !done.has(d.id));
  const all: Waiting[] = [
    ...openFlows.map((a) => ({ kind: 'workflow' as const, at: a.createdAt, a })),
    ...openDrafts.map((d) => ({ kind: 'ai' as const, at: d.createdAt, d })),
  ].sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
  const shown = all.filter(
    (w) => filter === 'all' || (filter === 'ai' ? w.kind === 'ai' : w.kind === 'workflow'),
  );
  const decidedCount = decided.length + decidedDrafts.length;
  const name = teammateName ?? (drafts[0] ?? decidedDrafts[0])?.teammate.name ?? null;
  const tabs: readonly { id: View; label: string }[] = [
    { id: 'waiting', label: APPROVALS_WORDS.waitingTab(all.length) },
    { id: 'decided', label: APPROVALS_WORDS.decidedTab(decidedCount) },
  ];
  const filters: readonly { id: ApprovalsFilter; label: string }[] =
    name && !teammateOnly
      ? [
          { id: 'all', label: APPROVALS_WORDS.filterAll(all.length) },
          { id: 'workflows', label: APPROVALS_WORDS.filterWorkflows(openFlows.length) },
          { id: 'ai', label: APPROVALS_WORDS.filterTeammate(name, openDrafts.length) },
        ]
      : [];
  const training = progress?.status === 'training' ? progressShort(progress) : null;
  const markDone = (id: string) => setDone((s) => new Set(s).add(id));
  return (
    <div data-testid="approvals-board">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className={SECTION}>
            {view === 'waiting' ? APPROVALS_WORDS.waitingForYou : APPROVALS_WORDS.decidedLately}
          </h2>
          {view === 'waiting' && filters.length ? (
            <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
              {filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  data-testid={`approvals-filter-${f.id}`}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    CHIP_BUTTON,
                    filter === f.id
                      ? 'border-accent bg-accent-soft text-accent-text'
                      : 'border-border bg-card text-text-2 hover:text-text',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div role="tablist" aria-label="Approvals" className="flex gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={view === t.id}
              data-testid={`approvals-tab-${t.id}`}
              onClick={() => setView(t.id)}
              className={cn(
                'h-7 rounded-full border px-3 text-[13px] font-medium transition-colors',
                view === t.id
                  ? 'border-accent bg-accent-soft text-accent-text'
                  : 'border-border bg-card text-text-2 hover:text-text',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {view === 'waiting' && name && training && openDrafts.length ? (
        <p
          className="mb-3 flex items-start gap-2 rounded-[9px] bg-card-2 px-[11px] py-[9px] text-[12.5px] leading-[1.45] text-text-2"
          data-testid="approvals-training"
        >
          <Info className="mt-px h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
          {APPROVALS_WORDS.training(name, training)}
        </p>
      ) : null}
      {view === 'decided' ? (
        <DecidedList workspaceId={workspaceId} items={decided} drafts={decidedDrafts} now={now} />
      ) : shown.length ? (
        <div className="flex flex-col gap-2.5">
          {shown.map((w, i) =>
            w.kind === 'workflow' ? (
              <ApprovalCard
                key={w.a.id}
                a={w.a}
                workspaceId={workspaceId}
                now={now}
                allowPrices={allowPrices}
                startOpen={i === 0 || w.a.id === opened}
                onDone={() => markDone(w.a.id)}
              />
            ) : (
              <TeammateDraftCard
                key={w.d.id}
                d={w.d}
                workspaceId={workspaceId}
                timezone={timezone}
                now={now}
                startOpen={i === 0 || w.d.id === opened}
                onDone={() => markDone(w.d.id)}
              />
            ),
          )}
        </div>
      ) : (
        <Card data-testid="approvals-empty">
          <EmptyState title={APPROVALS_WORDS.emptyTitle}>
            {teammateOnly && name
              ? APPROVALS_WORDS.teammateEmptyBody(name)
              : APPROVALS_WORDS.emptyBody(name)}
          </EmptyState>
        </Card>
      )}
    </div>
  );
}

const fieldLabel = approvalFieldLabel;

function ApprovalCard({
  a,
  workspaceId,
  now,
  allowPrices,
  startOpen,
  onDone,
}: {
  a: Approval;
  workspaceId: string;
  now: number;
  allowPrices: boolean | null;
  startOpen: boolean;
  onDone: () => void;
}) {
  const router = useRouter();
  const p = useMemo(() => previewOf(a), [a]);
  const [open, setOpen] = useState(startOpen);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => Object.fromEntries(p.fields));
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const who = customerOf(a, p);
  const first = who.split(/\s+/)[0] || who;
  const expires = expiresIn(a.expiresAt, now);
  const expired = expires === 'Expired';
  const textOf = (key: string, original: string) => drafts[key] ?? original;
  const blank = p.fields.some(([k, v]) => !textOf(k, v).trim());
  const sends = p.fields.length > 0 && p.channel !== null;
  const asked = approvalAsked(a.approvers);
  const byline = `${a.workflow.name} · ${asked} · ${waitingFor(minutesSince(a.createdAt, now))}`;
  const hasContext = !!(p.note || p.asked || p.items.length || (sends && allowPrices !== null));

  async function decide(decision: 'approve' | 'reject') {
    setBusy(decision);
    const edits = Object.fromEntries(
      p.fields.filter(([k, v]) => textOf(k, v) !== v).map(([k, v]) => [k, textOf(k, v).trim()]),
    );
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/workflow.decide_approval', {
          body: {
            workspaceId,
            approvalId: a.id,
            decision,
            ...(decision === 'approve' && Object.keys(edits).length ? { edits } : {}),
            ...(decision === 'reject' && reason.trim() ? { reason: reason.trim() } : {}),
          },
        }),
      );
      toast.success(approvalDecidedToast(decision, sends));
      setRejecting(false);
      onDone();
      approvalsChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
      router.refresh();
    }
  }

  if (!open)
    return (
      <Card
        className="flex items-center gap-3 px-4 py-3"
        data-testid="approval-card"
        data-approval-id={a.id}
        data-item={a.id}
      >
        <KindTile tone="appr" icon={ShieldCheck} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13.5px] font-semibold">{approvalTitle(a, p)}</span>
          <span className="truncate text-xs text-text-3">{byline}</span>
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setOpen(true)}
          data-testid="approval-review"
        >
          {APPROVALS_WORDS.review}
        </Button>
      </Card>
    );

  return (
    <Card
      className="border-[color-mix(in_oklab,var(--accent)_45%,var(--border))] px-4 py-4 shadow-[0_0_0_3px_var(--accent-soft)] md:px-[18px]"
      data-testid="approval-card"
      data-approval-id={a.id}
      data-item={a.id}
    >
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <KindTile tone="appr" icon={ShieldCheck} />
        <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <h3 className="text-[15px] font-semibold leading-snug" data-testid="approval-title">
            {approvalTitle(a, p)}
          </h3>
          <span className="text-xs text-text-3">{byline}</span>
        </span>
        {expires ? (
          <span
            data-testid="approval-expires"
            className={cn(
              'inline-flex flex-none items-center gap-1 rounded-full px-2 py-1 text-xs font-medium',
              expired ? 'bg-danger-soft text-danger-text' : 'bg-warning-soft text-warning-text',
            )}
          >
            <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
            {expires}
          </span>
        ) : null}
      </div>

      <div
        className={cn(
          'mt-3.5 grid grid-cols-1 gap-4',
          hasContext && 'md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]',
        )}
      >
        {hasContext ? (
          <div className="flex min-w-0 flex-col gap-2">
            {p.note ? (
              <p className="text-[13px] text-text-2" data-testid="approval-note">
                {p.note}
              </p>
            ) : null}
            {p.asked ? (
              <>
                <span className={SECTION}>{APPROVALS_WORDS.latestMessage(first)}</span>
                <div
                  className="max-w-full whitespace-pre-wrap break-words rounded-[14px] rounded-bl-[4px] bg-card-2 px-3 py-2 text-[13.5px] leading-[1.45]"
                  data-testid="approval-asked"
                >
                  {p.asked}
                </div>
              </>
            ) : null}
            {p.items.length || (sends && allowPrices !== null) ? (
              <div className="flex flex-wrap items-center gap-1.5" data-testid="approval-knowledge">
                <span className="text-xs text-text-3">
                  {p.items.length ? APPROVALS_WORDS.knowledgeUsed : APPROVALS_WORDS.noKnowledge}
                </span>
                {p.items.map((i) => (
                  <span key={i.id} className={CHIP} title={i.title}>
                    {i.kind === 'document' ? (
                      <FileText className="h-3.5 w-3.5 flex-none" strokeWidth={1.5} />
                    ) : (
                      <BookOpen className="h-3.5 w-3.5 flex-none" strokeWidth={1.5} />
                    )}
                    <span className="truncate">{i.title}</span>
                  </span>
                ))}
                {sends && allowPrices !== null ? (
                  <span className={CHIP} data-testid="approval-prices">
                    {allowPrices ? (
                      <LockOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
                    ) : (
                      <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                    )}
                    {allowPrices ? APPROVALS_WORDS.pricesAllowed : APPROVALS_WORDS.pricesOff}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex min-w-0 flex-col gap-2">
          {p.fields.length ? (
            p.fields.map(([key, original]) => {
              const value = textOf(key, original);
              const id = `approval-${a.id}-${key}`;
              return (
                <div key={key} className="flex flex-col gap-1.5">
                  <Label htmlFor={id} className={SECTION}>
                    {fieldLabel(p, key)} · {APPROVALS_WORDS.youCanEdit}
                  </Label>
                  <Textarea
                    id={id}
                    data-testid={`approval-field-${key}`}
                    className="min-h-[104px] text-[14px]"
                    value={value}
                    maxLength={5000}
                    readOnly={busy !== null || expired}
                    invalid={!value.trim()}
                    onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-text-3">
                    <span data-testid="approval-edited">
                      {value !== original ? APPROVALS_WORDS.edited : APPROVALS_WORDS.writtenByAi}
                    </span>
                    {p.channel === 'sms' ? (
                      <span className="tabular-nums" data-testid="approval-segments">
                        {segmentLabel(value)}
                      </span>
                    ) : null}
                  </div>
                  {!value.trim() ? <FieldError>{APPROVALS_WORDS.writeOrReject}</FieldError> : null}
                </div>
              );
            })
          ) : (
            <p className="text-[13.5px] text-text-2">
              {APPROVALS_WORDS.carriesOn(a.workflow.name, who)}
            </p>
          )}
          <p className="flex items-start gap-2 rounded-[9px] bg-card-2 px-[11px] py-[9px] text-[12.5px] leading-[1.45] text-text-2">
            <Info className="mt-px h-3.5 w-3.5 flex-none" strokeWidth={1.75} />
            {expired ? APPROVALS_WORDS.expiredInfo : APPROVALS_WORDS.expiryInfo}
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
        <Button
          variant="primary"
          onClick={() => void decide('approve')}
          disabled={busy !== null || expired || blank}
          data-testid="approval-approve"
        >
          <Check className="h-4 w-4" strokeWidth={1.75} />
          {busy === 'approve'
            ? APPROVALS_WORDS.approving
            : sends
              ? APPROVALS_WORDS.approveAndSend
              : APPROVALS_WORDS.approve}
        </Button>
        <Button
          variant="secondary"
          onClick={() => setRejecting(true)}
          disabled={busy !== null || expired}
          data-testid="approval-reject"
        >
          {APPROVALS_WORDS.reject}
        </Button>
        <span className="flex-1" />
        <Link
          href={`/app/w/${workspaceId}/workflows/runs/${a.runId}`}
          className="text-[13px] font-medium text-accent-text hover:underline"
          data-testid="approval-run"
        >
          {APPROVALS_WORDS.openRun}
        </Link>
      </div>

      <Dialog
        open={rejecting}
        onOpenChange={(o) => {
          if (busy === null) setRejecting(o);
        }}
      >
        <DialogContent
          title={APPROVALS_WORDS.rejectTitle}
          description={APPROVALS_WORDS.rejectBody(a.workflow.name, who)}
        >
          <div className="mt-4 flex flex-col gap-1.5">
            <Label htmlFor={`reject-${a.id}`}>{APPROVALS_WORDS.rejectWhy}</Label>
            <Textarea
              id={`reject-${a.id}`}
              data-testid="reject-reason"
              className="min-h-[72px] text-[14px]"
              value={reason}
              maxLength={1000}
              placeholder={APPROVALS_WORDS.rejectPlaceholder}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setRejecting(false)}
              disabled={busy !== null}
            >
              {APPROVALS_WORDS.keepIt}
            </Button>
            <Button
              variant="danger"
              onClick={() => void decide('reject')}
              disabled={busy !== null}
              data-testid="reject-confirm"
            >
              {busy === 'reject' ? APPROVALS_WORDS.rejecting : APPROVALS_WORDS.rejectConfirm}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function DecidedList({
  workspaceId,
  items,
  drafts,
  now,
}: {
  workspaceId: string;
  items: Approval[];
  drafts: TeammateDraft[];
  now: number;
}) {
  if (!items.length && !drafts.length)
    return (
      <Card data-testid="approvals-decided-empty">
        <EmptyState title={APPROVALS_WORDS.decidedEmptyTitle}>
          {APPROVALS_WORDS.decidedEmptyBody}
        </EmptyState>
      </Card>
    );
  const at = (x: { decidedAt: string | null; createdAt: string }) =>
    Date.parse(x.decidedAt ?? x.createdAt);
  const rows = [
    ...items.map((a) => ({ kind: 'workflow' as const, t: at(a), a })),
    ...drafts.map((d) => ({ kind: 'ai' as const, t: at(d), d })),
  ].sort((x, y) => y.t - x.t);
  return (
    <Card className="overflow-hidden" data-testid="approvals-decided">
      <ul>
        {rows.map((row, i) => {
          if (row.kind === 'ai')
            return (
              <DecidedDraftRow
                key={row.d.id}
                d={row.d}
                workspaceId={workspaceId}
                now={now}
                first={i === 0}
              />
            );
          const a = row.a;
          const who = customerOf(a);
          return (
            <li
              key={a.id}
              data-testid="decided-row"
              data-status={a.status}
              className={cn(
                'flex items-center gap-2.5 px-4 py-2.5',
                i > 0 && 'border-t border-border',
              )}
            >
              <Avatar name={who} seed={a.person?.id ?? a.id} size="sm" />
              <span className="flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-3">
                <span className="flex min-w-0 flex-col md:w-44 md:flex-none">
                  <span className="truncate text-[13px] font-semibold">{who}</span>
                  <span className="truncate text-xs text-text-3">{a.workflow.name}</span>
                </span>
                <span className="min-w-0 break-words text-[13px] text-text-2">
                  {decidedLine(a)}
                </span>
              </span>
              <span className="flex flex-none flex-col items-end gap-0.5">
                <span className="text-xs text-text-3">
                  {relativeTime(a.decidedAt ?? a.createdAt, now)}
                </span>
                <Link
                  href={`/app/w/${workspaceId}/workflows/runs/${a.runId}`}
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  {APPROVALS_WORDS.run}
                </Link>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
