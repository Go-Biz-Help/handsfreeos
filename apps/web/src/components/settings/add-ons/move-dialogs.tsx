'use client';
import {
  ADDON_BILLING_WORDS as B,
  ADDON_MOVE_WORDS,
  ADDON_PAGE_WORDS as W,
  addonAgreeWords,
  addonHoldsLines,
  addonOptionalLine,
  addonStartWords,
  periodCents,
  salePeriodCents,
  yearlySavingCents,
  type AddonPeriod,
  type AddonPrice,
  type AddonStanding,
  type LifecycleAction,
} from '@hfos/core';
import { useEffect, useState } from 'react';
import { Callout } from '@/components/crm/chips';
import { Button, ButtonLink } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioCard } from '@/components/ui/radio-card';
import { apiBrowser, unwrap } from '@/lib/api/client';
import type { AddonImpact } from '@/lib/api/types';
import { addonName } from './words';

/** One add-on a move is about. */
export interface MoveTarget {
  readonly addonId: string;
  readonly name: string;
}

/** The moves that take something away, confirmed first with what they'd change (`addon.impact`). */
export type TakingAction = 'disable' | 'uninstall' | 'purge';

/**
 * Where a paid add-on stands when it's turned off (20261027028500): in its free trial or a paid month that runs until
 * `stopsAt` (so Turn off on that day comes first), or paid by the month with nothing to stop on (`paid`).
 */
export interface TakingBilling {
  /** In its trial or a month already paid: it can run until then and turn off on its own. */
  readonly stopsAt: string | null;
  readonly kind: 'trial' | 'paid';
}

/** A move that takes something away, with where a paid add-on stands. */
export type TakingTarget = MoveTarget & {
  readonly action: TakingAction;
  readonly billing?: TakingBilling | null;
};

/**
 * Makes a move: the other add-ons the person agreed to move with it, and for deleting data the name they typed.
 * Resolves to a line to show under the typed name when that was what was wrong, else null (the page says the rest).
 */
export type MakeMove = (
  target: MoveTarget,
  action: LifecycleAction,
  include: readonly string[],
  confirmName?: string,
) => Promise<string | null>;

const sectionLabel = 'text-xs font-medium text-text-3';

/**
 * Before turning an add-on off, uninstalling it or deleting its data: the move's question and what it does (the words
 * the web and the phone share), then what `addon.impact` says it would change — every other add-on that has to stop
 * with it, asked about once (the owner's decision: offer to turn off both, never silently), what stops working,
 * which add-ons do less without it, and what it holds here. Deleting data is for owners, and asks for its name.
 */
export function ConfirmMoveDialog({
  workspaceId,
  target,
  busy,
  onClose,
  onMove,
  onStopLater,
}: {
  workspaceId: string;
  target: TakingTarget | null;
  busy: boolean;
  onClose: () => void;
  onMove: MakeMove;
  /** Turns a paid add-on off at the end of its trial or paid month instead (`addon_billing.stop`). */
  onStopLater: (target: MoveTarget) => Promise<void>;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? null : onClose())}>
      {target ? (
        <ConfirmBody
          key={`${target.addonId}:${target.action}`}
          workspaceId={workspaceId}
          target={target}
          busy={busy}
          onClose={onClose}
          onMove={onMove}
          onStopLater={onStopLater}
        />
      ) : null}
    </Dialog>
  );
}

function ConfirmBody({
  workspaceId,
  target,
  busy,
  onClose,
  onMove,
  onStopLater,
}: {
  workspaceId: string;
  target: TakingTarget;
  busy: boolean;
  onClose: () => void;
  onMove: MakeMove;
  onStopLater: (target: MoveTarget) => Promise<void>;
}) {
  const { action, name } = target;
  const words = ADDON_MOVE_WORDS[action];
  const [impact, setImpact] = useState<AddonImpact | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const purge = action === 'purge';
  const typedRight = typed.trim().toLowerCase() === name.trim().toLowerCase();

  useEffect(() => {
    let cancelled = false;
    apiBrowser()
      .POST('/v1/queries/addon.impact', {
        body: { workspaceId, addonId: target.addonId, action },
      })
      .then((r) => {
        if (!cancelled) setImpact(unwrap(r));
      })
      .catch(() => {
        // The move itself checks again, and asks about any other add-on it would take with it.
        if (!cancelled) setFailed(W.impactFailed);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, target.addonId, action]);

  const others = (impact?.needsAgreement ?? []).map(addonName);
  const settled = impact !== null || failed !== null;
  // What would stop working (none from an add-on that's already off: the server leaves those out).
  const stops = impact?.outcome === 'plan' ? impact.capabilitiesLost : [];
  const lessWithout =
    impact?.outcome === 'plan' ? addonOptionalLine(impact.optionalFor.map((o) => o.name)) : null;
  const holds = impact?.outcome === 'plan' ? addonHoldsLines(action, impact.holds) : [];
  const canGo = impact ? impact.outcome === 'plan' : failed !== null;
  // A paid add-on in its trial or a paid month: turned off from here, it runs until then (the owner's pick 5a).
  const billing = target.billing ?? null;
  const later = action === 'disable' && billing?.stopsAt ? billing.stopsAt : null;
  const [stopping, setStopping] = useState(false);

  async function stopLater() {
    setStopping(true);
    try {
      await onStopLater(target);
    } finally {
      setStopping(false);
    }
  }

  async function go() {
    setNameError(null);
    if (purge && !typedRight) {
      setNameError(`${W.typeName(name)}.`);
      return;
    }
    const wrong = await onMove(target, action, impact?.needsAgreement ?? [], typed.trim());
    if (wrong) setNameError(wrong);
  }

  return (
    <DialogContent
      title={words.confirm?.(name) ?? `${words.button}?`}
      description={words.consequence ?? undefined}
      className="max-h-[calc(100vh-32px)] w-[min(520px,calc(100vw-32px))] overflow-y-auto"
    >
      <div className="mt-4 flex flex-col gap-4" data-testid="addon-confirm" data-action={action}>
        {later && billing ? (
          <Callout tone="info" data-testid="addon-confirm-later-detail">
            {billing.kind === 'trial' ? B.stopTrial(later) : B.stopPaid(later)}
          </Callout>
        ) : null}
        {billing?.kind === 'paid' && action !== 'purge' ? (
          <p className="text-[13px] text-text-2" data-testid="addon-confirm-no-refund">
            {B.stopNowNote}
          </p>
        ) : null}
        {!settled ? (
          <p className="text-[13px] text-text-3" role="status">
            {W.checking}
          </p>
        ) : null}
        {failed ? <p className="text-[13px] text-text-2">{failed}</p> : null}
        {impact?.outcome === 'already' ? (
          <p className="text-[13px] text-text-2" data-testid="addon-confirm-already">
            {W.already}
          </p>
        ) : null}
        {impact?.outcome === 'refused' && impact.refusal ? (
          <Callout data-testid="addon-confirm-refused">{impact.refusal.message}</Callout>
        ) : null}
        {impact?.question ? (
          <Callout data-testid="addon-confirm-question">{impact.question}</Callout>
        ) : null}
        {stops.length ? (
          <div>
            <h3 className={sectionLabel}>{W.whatStops}</h3>
            <ul className="mt-1.5 flex list-disc flex-col gap-0.5 pl-5 text-[13px]">
              {stops.map((c) => (
                <li key={c.id}>{c.label}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {lessWithout ? <p className="text-[13px] text-text-2">{lessWithout}</p> : null}
        {holds.length ? (
          <div data-testid="addon-confirm-holds">
            <h3 className={sectionLabel}>{W.whatItHolds}</h3>
            {holds.map((line) => (
              <p key={line} className="mt-1 text-[13px] text-text-2">
                {line}
              </p>
            ))}
          </div>
        ) : null}
        {purge && canGo ? (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void go();
            }}
          >
            <Field label={W.typeName(name)} htmlFor="addon-purge-name" error={nameError}>
              <Input
                id="addon-purge-name"
                autoComplete="off"
                autoFocus
                placeholder={name}
                value={typed}
                invalid={!!nameError}
                aria-describedby={nameError ? 'addon-purge-name-error' : undefined}
                onChange={(e) => setTyped(e.target.value)}
                data-testid="addon-purge-name"
              />
            </Field>
          </form>
        ) : null}
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {canGo ? 'Cancel' : 'Close'}
        </Button>
        {canGo ? (
          <Button
            variant={later ? 'secondary' : action === 'disable' ? 'primary' : 'danger'}
            loading={busy && !stopping}
            disabled={(purge && !typedRight) || stopping}
            onClick={() => void go()}
            data-testid="addon-confirm-yes"
          >
            {others.length ? addonAgreeWords(action, others) : later ? B.stopNow : words.button}
          </Button>
        ) : null}
        {canGo && later ? (
          <Button
            variant="primary"
            loading={stopping}
            disabled={busy && !stopping}
            onClick={() => void stopLater()}
            data-testid="addon-confirm-later"
          >
            {B.stopLater(later)}
          </Button>
        ) : null}
      </div>
    </DialogContent>
  );
}

/**
 * The question a move comes back with when it needs other add-ons moved too ("Rent Collection needs Property
 * Management. Turn it on too?", rules `addon_needs` and `addon_required_by`), and the yes that sends it again with
 * them (`include`).
 */
export function AskMoveDialog({
  ask,
  busy,
  onClose,
  onMove,
}: {
  ask:
    | (MoveTarget & {
        readonly action: LifecycleAction;
        readonly include: readonly string[];
        readonly message: string;
      })
    | null;
  busy: boolean;
  onClose: () => void;
  onMove: MakeMove;
}) {
  const words = ask ? ADDON_MOVE_WORDS[ask.action] : null;
  const others = ask ? ask.include.filter((id) => id !== ask.addonId).map(addonName) : [];
  return (
    <Dialog open={ask !== null} onOpenChange={(open) => (open ? null : onClose())}>
      {ask && words ? (
        <DialogContent
          title={words.confirm?.(ask.name) ?? `${words.button} ${ask.name}?`}
          description={ask.message}
        >
          <div className="mt-6 flex flex-wrap justify-end gap-2" data-testid="addon-ask">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant={ask.action === 'uninstall' ? 'danger' : 'primary'}
              loading={busy}
              onClick={() => void onMove(ask, ask.action, ask.include)}
              data-testid="addon-ask-yes"
            >
              {others.length ? addonAgreeWords(ask.action, others) : words.button}
            </Button>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** Adding a paid add-on, or turning one back on, that isn't given free: what the dialog asks about. */
export type StartTarget = MoveTarget & {
  readonly action: 'install' | 'enable';
  readonly standing: AddonStanding;
  readonly price: AddonPrice | null;
  /** Monthly or yearly: asked when it has a yearly price (20261027040200), else monthly. */
  readonly period: AddonPeriod;
  /** Why it couldn't start, said in the dialog: no card yet, or not this person's to pay for. */
  readonly problem: { readonly message: string; readonly needsCard: boolean } | null;
};

/** Whether the dialog asks monthly or yearly: a yearly price, and nothing already paid to run out first. */
export const asksPeriod = (start: Pick<StartTarget, 'standing' | 'price'>): boolean =>
  start.price?.yearlyCents != null &&
  start.standing.kind === 'unpaid' &&
  !start.standing.paidThrough;

/**
 * Before adding a paid add-on, or turning one back on, that isn't given free (20261027028500): what it costs and when
 * it's charged (a free trial, a charge today, or nothing until what's already paid runs out), and the yes that adds
 * it. With a yearly price it asks monthly or yearly first (the owner's pick of 2026-12-03). Without a card it says
 * where to add one (rule `addon_needs_card`), and stays open.
 */
export function StartPayingDialog({
  start,
  usageHref,
  busy,
  onClose,
  onPeriod,
  onMove,
}: {
  start: StartTarget | null;
  /** Settings → Billing & Usage, where cards are added. */
  usageHref: string;
  busy: boolean;
  onClose: () => void;
  onPeriod: (period: AddonPeriod) => void;
  onMove: MakeMove;
}) {
  const words = start
    ? addonStartWords(start.name, start.standing, start.price, start.period)
    : null;
  const pick = start && start.price && asksPeriod(start) ? start.price : null;
  return (
    <Dialog open={start !== null} onOpenChange={(open) => (open ? null : onClose())}>
      {start && words ? (
        <DialogContent title={B.startTitle(start.name)} className="w-[min(480px,calc(100vw-32px))]">
          <div
            className="mt-3 flex flex-col gap-3"
            data-testid="addon-start"
            data-action={start.action}
          >
            {pick ? (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-text-3">{B.periodPick}</span>
                <div
                  role="radiogroup"
                  aria-label={B.periodPick}
                  className="flex flex-col gap-2 sm:flex-row"
                >
                  {(['month', 'year'] as const).map((p) => {
                    const cents = salePeriodCents(pick, p) ?? periodCents(pick, p) ?? 0;
                    const saves = p === 'year' ? yearlySavingCents(pick) : 0;
                    return (
                      <RadioCard
                        key={p}
                        selected={start.period === p}
                        onSelect={() => onPeriod(p)}
                        title={B.periodLabel[p]}
                        description={
                          <>
                            {B.periodPrice(cents, p)}
                            {saves > 0 ? (
                              <span className="block font-medium text-accent">
                                {B.periodSaves(saves)}
                              </span>
                            ) : null}
                          </>
                        }
                        testId={`addon-start-${p}`}
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}
            <p className="text-[13.5px] leading-relaxed text-text-2" data-testid="addon-start-body">
              {words.body}
            </p>
            <p className="text-[13px] text-text-3">{B.perBusiness}</p>
            {start.problem ? (
              <Callout
                data-testid="addon-start-problem"
                action={
                  start.problem.needsCard ? (
                    <ButtonLink
                      href={usageHref}
                      size="sm"
                      variant="secondary"
                      data-testid="addon-start-add-card"
                    >
                      {B.addCardLink}
                    </ButtonLink>
                  ) : undefined
                }
              >
                {start.problem.message}
              </Callout>
            ) : null}
          </div>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => void onMove(start, start.action, [])}
              data-testid="addon-start-yes"
            >
              {words.button}
            </Button>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
