'use client';
import {
  parseMoney,
  STAFF_PLAN_LIMITS,
  STAFF_PLAN_WORDS as W,
  staffPlanChangeWhat,
  staffPlanDayBounds,
  staffPlanMoment,
  staffPlanScheduleLines,
  type StaffPlanPeriod,
  type StaffPlanScheduleInput,
} from '@hfos/core';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Ok } from '@/lib/api/types';

type Billing = Ok<'/v1/queries/platform.billing.business'>;
type Plan = NonNullable<Billing['plan']>;
type Change = Billing['changes'][number];
type Editing = 'trial' | 'endNow' | 'payDay' | 'price' | 'special' | 'clear' | 'switch';

const dayOf = (iso: string | null) => (iso ? iso.slice(0, 10) : '');
const dollars = (cents: number) => (cents / 100).toFixed(2);

/**
 * A business's plan as staff change it, on its page under /admin/businesses (20261027037800, the owner's ask of
 * 2026-11-29): when its free trial ends, its next payment day, its regular price, a special amount for its next few
 * payments, and monthly or yearly. Each change says why (only staff see it), emails its owners unless unticked, and
 * shows what they'll pay before it's saved. Nothing is charged on the spot.
 */
export function StaffPlanBlock({
  workspaceId,
  businessName,
  billing,
}: {
  workspaceId: string;
  businessName: string;
  billing: Billing;
}) {
  const plan = billing.plan;
  const [editing, setEditing] = useState<Editing | null>(null);
  if (!plan) return null;
  return (
    <Card className="mt-5 px-[22px] py-5" data-testid="admin-staff-plan">
      <h2 className="text-lg font-semibold leading-[1.3] tracking-[-0.005em]">{W.title}</h2>
      <p className="mt-1 text-[13px] text-text-2">{W.blurb}</p>
      {plan.changeable ? (
        <>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {plan.offerName ? <Badge variant="ok">{plan.offerName}</Badge> : null}
            {plan.inTrial ? <Badge variant="pending">{W.trialBadge}</Badge> : null}
            {plan.pastDue ? <Badge variant="danger">{W.pastDueBadge}</Badge> : null}
            {!plan.renewing ? <Badge variant="gray">{W.notRenewingBadge}</Badge> : null}
          </div>
          <Rows plan={plan} cards={billing.cardCount} onEdit={setEditing} />
          {editing ? (
            <ChangeDialog
              key={editing}
              editing={editing}
              plan={plan}
              workspaceId={workspaceId}
              businessName={businessName}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </>
      ) : (
        <p className="mt-3 text-[13px]" data-testid="admin-staff-plan-none">
          {plan.every === null && plan.priceCents === 0 ? W.freePlan(plan.offerName) : W.noPlan}
        </p>
      )}
      <History changes={billing.changes} />
    </Card>
  );
}

function Row({
  label,
  value,
  hint,
  children,
  testId,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border py-3 text-[13px] md:flex-nowrap"
      data-testid={testId}
    >
      <span className="w-[140px] flex-none text-text-3">{label}</span>
      <span className="min-w-0 flex-1 font-medium">
        {value}
        {hint ? <span className="mt-0.5 block text-xs font-normal text-text-3">{hint}</span> : null}
      </span>
      {children ? <span className="flex flex-none flex-wrap gap-2">{children}</span> : null}
    </div>
  );
}

function Rows({
  plan,
  cards,
  onEdit,
}: {
  plan: Plan;
  cards: number;
  onEdit: (e: Editing) => void;
}) {
  const every = plan.every!;
  return (
    <div className="mt-3.5 border-t border-border">
      {plan.inTrial && plan.trialEndsAt ? (
        <Row
          label={W.trialRow}
          value={W.trialEnds(plan.trialEndsAt)}
          hint={W.trialStarted(plan.trialStartedAt, plan.trialEndsAt)}
          testId="admin-staff-plan-trial"
        >
          <Button size="sm" variant="secondary" onClick={() => onEdit('trial')}>
            {W.trialChange}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onEdit('endNow')}>
            {W.trialEndNow}
          </Button>
        </Row>
      ) : null}
      <Row label={W.billedRow} value={W.billed(every)} hint={plan.switchTo ? W.billedHint : null}>
        {plan.switchTo ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onEdit('switch')}
            disabled={plan.pastDue}
            data-testid="admin-staff-plan-switch"
          >
            {W.switchTo(plan.switchTo.every)}
          </Button>
        ) : null}
      </Row>
      <Row
        label={W.priceRow}
        value={W.price(plan.priceCents, every)}
        hint={plan.codeDiscountCents > 0 ? W.codeOff(plan.codeDiscountCents) : null}
      >
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onEdit('price')}
          disabled={plan.pastDue}
          data-testid="admin-staff-plan-price"
        >
          {W.priceChange}
        </Button>
      </Row>
      <Row
        label={W.nextRow}
        value={
          plan.renewing && plan.nextPaymentAt
            ? W.next(plan.nextChargeCents, plan.nextPaymentAt)
            : W.nextNotRenewing(plan.nextPaymentAt ?? '')
        }
        hint={W.card(plan.defaultCard, cards)}
        testId="admin-staff-plan-next"
      >
        {plan.inTrial ? null : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onEdit('payDay')}
            disabled={plan.pastDue || plan.payDayBusy}
            data-testid="admin-staff-plan-pay-day"
          >
            {W.nextChange}
          </Button>
        )}
      </Row>
      <Row
        label={W.specialRow}
        value={
          plan.special ? W.special(plan.special.cents, plan.special.paymentsLeft) : W.specialNone
        }
        hint={plan.special ? null : W.specialNoneHint}
        testId="admin-staff-plan-special"
      >
        {plan.special ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onEdit('special')}
              disabled={plan.pastDue}
            >
              {W.specialChange}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onEdit('clear')}
              disabled={plan.pastDue}
            >
              {W.specialClear}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            onClick={() => onEdit('special')}
            disabled={plan.pastDue}
            data-testid="admin-staff-plan-special-set"
          >
            {W.specialSet}
          </Button>
        )}
      </Row>
    </div>
  );
}

function History({ changes }: { changes: readonly Change[] }) {
  if (changes.length === 0) return null;
  return (
    <div className="mt-4" data-testid="admin-staff-plan-history">
      <h3 className="text-[13px] font-semibold">{W.historyTitle}</h3>
      <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-[12.5px] text-text-2">
        {changes.map((c) => (
          <li key={c.id}>
            {W.historyLine(
              c.at,
              c.changedBy,
              staffPlanChangeWhat(c.kind, c.before, c.after),
              c.note,
              c.emailed,
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChangeDialog({
  editing,
  plan,
  workspaceId,
  businessName,
  onClose,
}: {
  editing: Editing;
  plan: Plan;
  workspaceId: string;
  businessName: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const every = plan.every!;
  const switchTo = plan.switchTo;
  const [day, setDay] = useState(
    dayOf(editing === 'trial' ? plan.trialEndsAt : plan.nextPaymentAt),
  );
  const [price, setPrice] = useState(
    dollars(editing === 'switch' && switchTo ? switchTo.priceCents : plan.priceCents),
  );
  const [specialAmount, setSpecialAmount] = useState(
    plan.special ? dollars(plan.special.cents) : '',
  );
  const [specialCount, setSpecialCount] = useState(String(plan.special?.paymentsLeft ?? 1));
  const [note, setNote] = useState('');
  const [email, setEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bounds = staffPlanDayBounds(
    new Date(),
    editing === 'trial' ? STAFF_PLAN_LIMITS.trialMaxDays : STAFF_PLAN_LIMITS.payDayMaxDays,
  );
  const priceCents = parseMoney(price);
  const specialCents = parseMoney(specialAmount);
  const count = Number.parseInt(specialCount, 10);

  // What they'll pay, as it would be after the change.
  const base: StaffPlanScheduleInput = {
    nextPaymentAt: plan.nextPaymentAt!,
    period: every,
    regularCents: plan.regularCents,
    special: plan.special,
    creditCents: plan.creditCents,
  };
  let preview: StaffPlanScheduleInput | null = base;
  let ready = true;
  let title = '';
  let body: ReactNode = null;
  let send: (() => Promise<unknown>) | null = null;
  const post = (path: string, extra: object) => async () =>
    unwrap(
      await (apiBrowser().POST as (p: string, o: { body: unknown }) => Promise<never>)(path, {
        body: { workspaceId, note: note.trim(), email, ...extra },
      }),
    );

  switch (editing) {
    case 'trial':
    case 'payDay': {
      ready = !!day && day >= bounds.earliest && day <= bounds.latest;
      title = editing === 'trial' ? W.trialTitle(businessName) : W.payDayTitle(businessName);
      body = editing === 'trial' ? W.trialBody : W.payDayBody;
      preview = ready
        ? { ...base, nextPaymentAt: staffPlanMoment(day, plan.nextPaymentAt!) }
        : null;
      send =
        editing === 'trial'
          ? post('/v1/commands/billing.staff_set_trial_end', { endsOn: day })
          : post('/v1/commands/billing.staff_set_pay_day', { day });
      break;
    }
    case 'endNow':
      title = W.endNowTitle(businessName);
      body = W.endNowBody(plan.nextChargeCents);
      preview = null;
      send = post('/v1/commands/billing.staff_set_trial_end', { endsOn: 'now' });
      break;
    case 'price':
      ready =
        priceCents !== null &&
        priceCents >= STAFF_PLAN_LIMITS.minPriceCents &&
        priceCents <= STAFF_PLAN_LIMITS.maxPriceCents;
      title = W.priceTitle(businessName);
      body = W.priceBody(every);
      preview = ready
        ? { ...base, regularCents: Math.max(0, priceCents! - plan.codeDiscountCents) }
        : null;
      send = post('/v1/commands/billing.staff_set_price', { priceCents });
      break;
    case 'special':
      ready =
        specialCents !== null &&
        specialCents <= STAFF_PLAN_LIMITS.maxSpecialCents &&
        Number.isInteger(count) &&
        count >= 1 &&
        count <= STAFF_PLAN_LIMITS.maxSpecialPayments;
      title = W.specialTitle(businessName);
      body = W.specialBody(plan.regularCents, every);
      preview = ready ? { ...base, special: { cents: specialCents!, paymentsLeft: count } } : null;
      send = post('/v1/commands/billing.staff_set_special', {
        special: { cents: specialCents, payments: count },
      });
      break;
    case 'clear':
      title = W.clearTitle(businessName);
      body = W.clearBody(plan.regularCents, every);
      preview = { ...base, special: null };
      send = post('/v1/commands/billing.staff_set_special', { special: null });
      break;
    case 'switch': {
      const to: StaffPlanPeriod = switchTo?.every ?? (every === 'year' ? 'month' : 'year');
      ready =
        !!switchTo &&
        priceCents !== null &&
        priceCents >= STAFF_PLAN_LIMITS.minPriceCents &&
        priceCents <= STAFF_PLAN_LIMITS.maxPriceCents;
      title = W.switchTitle(businessName, to);
      body = (
        <>
          {W.switchBody(switchTo?.offerName ?? '', plan.nextPaymentAt)}
          {switchTo ? <span className="block">{W.switchSeats(switchTo.spotsLeft)}</span> : null}
          {plan.codeDiscountCents > 0 ? (
            <span className="block">{W.switchCodeGone(plan.codeDiscountCents)}</span>
          ) : null}
          {plan.special ? (
            <span className="block">
              {W.switchSpecialStays(plan.special.cents, plan.special.paymentsLeft)}
            </span>
          ) : null}
        </>
      );
      preview = ready ? { ...base, period: to, regularCents: priceCents! } : null;
      send = post('/v1/commands/billing.staff_switch_billing', { every: to, priceCents });
      break;
    }
  }

  const save = async () => {
    if (!send || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await send();
      toast.success(W.saved);
      onClose();
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent title={title} description={body}>
        <div className="mt-4 flex flex-col gap-3" data-testid="admin-staff-plan-dialog">
          {editing === 'trial' || editing === 'payDay' ? (
            <Field label={editing === 'trial' ? W.trialDay : W.payDayDay} htmlFor="staff-plan-day">
              <Input
                id="staff-plan-day"
                type="date"
                min={bounds.earliest}
                max={bounds.latest}
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="w-[180px]"
              />
            </Field>
          ) : null}
          {editing === 'price' || editing === 'switch' ? (
            <Field
              label={
                editing === 'price' ? W.priceField(every) : W.switchPrice(switchTo?.every ?? every)
              }
              htmlFor="staff-plan-price"
            >
              <Input
                id="staff-plan-price"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-[180px]"
              />
            </Field>
          ) : null}
          {editing === 'special' ? (
            <>
              <Field
                label={W.specialAmount}
                htmlFor="staff-plan-special"
                hint={W.specialAmountHint}
              >
                <Input
                  id="staff-plan-special"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={specialAmount}
                  onChange={(e) => setSpecialAmount(e.target.value)}
                  className="w-[180px]"
                />
              </Field>
              <Field label={W.specialPayments} htmlFor="staff-plan-special-count">
                <span className="flex items-center gap-2 text-[13px] text-text-2">
                  <Input
                    id="staff-plan-special-count"
                    type="number"
                    min={1}
                    max={STAFF_PLAN_LIMITS.maxSpecialPayments}
                    value={specialCount}
                    onChange={(e) => setSpecialCount(e.target.value)}
                    className="w-[88px]"
                  />
                  {W.specialPaymentsUnit(Number.isInteger(count) ? count : 2)}
                </span>
              </Field>
            </>
          ) : null}
          <Field label={W.why} htmlFor="staff-plan-note" hint={W.whyHint}>
            <Textarea
              id="staff-plan-note"
              value={note}
              maxLength={STAFF_PLAN_LIMITS.noteMax}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </Field>
          <Checkbox
            label={W.email}
            checked={email}
            onChange={(e) => setEmail(e.target.checked)}
            data-testid="admin-staff-plan-email"
          />
          {preview && plan.renewing ? (
            <div className="rounded-control bg-card-2 px-3 py-2.5 text-[12.5px] leading-relaxed text-text-2">
              <p className="font-semibold text-text">{W.preview}</p>
              {staffPlanScheduleLines(preview).map((l) => (
                <p key={l}>{l}</p>
              ))}
            </div>
          ) : null}
          {error ? <p className="text-[13px] text-danger-text">{error}</p> : null}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {W.cancel}
          </Button>
          <Button onClick={save} disabled={busy || !ready} data-testid="admin-staff-plan-save">
            {busy
              ? W.saving
              : editing === 'endNow'
                ? W.endNowConfirm
                : editing === 'clear'
                  ? W.clearConfirm
                  : W.save}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
