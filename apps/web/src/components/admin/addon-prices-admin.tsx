'use client';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ADDON_OFFER_WORDS as W,
  centsToTyped,
  parseMoney,
  priceSummary,
  type AddonSelling,
} from '@hfos/core';
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import { askFirst } from '@/components/ui/ask-first';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { RadioCard } from '@/components/ui/radio-card';
import { Switch } from '@/components/ui/switch';
import { apiBrowser, ApiError, errorMessage, unwrap } from '@/lib/api/client';
import type { AddonOfferList } from '@/lib/api/types';
import { cn } from '@/lib/utils';

type Row = AddonOfferList['addons'][number];

const DAY_MS = 86_400_000;

/** The last day a sale runs, as the date box shows it: it ends at the next midnight (UTC). */
const lastDay = (endsAt: string): string =>
  new Date(Date.parse(endsAt) - DAY_MS).toISOString().slice(0, 10);

/** A refused save's words by the box they're about ("sale.monthlyCents"), so each shows under its own. */
function pathErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || e.code !== 'validation' || !Array.isArray(e.details)) return {};
  const out: Record<string, string> = {};
  for (const d of e.details as { path?: unknown; message?: unknown }[]) {
    const path = Array.isArray(d.path)
      ? d.path.join('.')
      : String(d.path ?? '')
          .replace(/^\//, '')
          .replace(/\//g, '.');
    if (typeof d.message === 'string' && !(path in out)) out[path] = d.message;
  }
  return out;
}

/**
 * Admin → Add-on prices (20261027040200): every built add-on, in the order every business's Add-ons page lists them
 * (promoted first). Each says who can add it, what it costs and how it shows, how many businesses use, try and pay
 * for it, and who changed it last. Staff change who can add it (confirmed first), its prices, its promotion and
 * its place. Nothing here is put on sale except by a person pressing Put it on sale.
 */
export function AddonPricesAdmin({ list }: { list: AddonOfferList }) {
  const router = useRouter();
  const [order, setOrder] = useState<string[]>(() => list.addons.map((a) => a.addonId));
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // A new read of the page (after a save, or someone else's change) brings the order the server has.
  const fresh = list.addons.map((a) => a.addonId).join(',');
  useEffect(() => setOrder(fresh ? fresh.split(',') : []), [fresh]);

  const byId = new Map(list.addons.map((a) => [a.addonId, a]));
  const rows = order.map((id) => byId.get(id)).filter((r): r is Row => !!r);

  async function run(addonId: string, call: () => Promise<string | null>) {
    if (busy) return;
    setBusy(addonId);
    try {
      const said = await call();
      if (said) toast.success(said);
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function changeSelling(r: Row, selling: AddonSelling) {
    const line = r.monthlyCents === null ? null : r.shownAs;
    const ask =
      selling === 'on_sale'
        ? {
            title: W.confirmOnSaleTitle(r.name),
            body: `${W.confirmOnSale(r.name, line)}${r.stillBuilding ? ` ${W.stillBuildingDetail}` : ''}`,
            yes: W.confirmOnSaleButton,
          }
        : selling === 'stopped'
          ? {
              title: W.confirmStopTitle(r.name),
              body: W.confirmStop,
              yes: W.confirmStopButton,
              danger: true,
            }
          : { title: W.confirmHideTitle(r.name), body: W.confirmHide, yes: W.confirmHideButton };
    if (!(await askFirst(ask))) return;
    await run(r.addonId, async () => {
      unwrap(
        await apiBrowser().POST('/v1/commands/addon_offer.set_selling', {
          body: { addonId: r.addonId, selling },
        }),
      );
      return W.sellingSaid(r.name, selling);
    });
  }

  const promote = (r: Row, promoted: boolean) =>
    run(r.addonId, async () => {
      unwrap(
        await apiBrowser().POST('/v1/commands/addon_offer.promote', {
          body: { addonId: r.addonId, promoted },
        }),
      );
      return promoted ? W.promotedSaid(r.name) : W.unpromotedSaid(r.name);
    });

  /** Its AI, for every business at once: turning it on is confirmed first, holding it isn't. */
  async function setAi(r: Row, on: boolean) {
    if (
      on &&
      !(await askFirst({
        title: W.confirmAiOnTitle(r.name),
        body: W.confirmAiOn,
        yes: W.confirmAiOnButton,
      }))
    )
      return;
    await run(r.addonId, async () => {
      unwrap(
        await apiBrowser().POST('/v1/commands/addon_offer.set_ai', {
          body: { addonId: r.addonId, on },
        }),
      );
      return W.aiSaid(r.name, on);
    });
  }

  /** A new order, kept at once; promoted ones stay above the rest, so a move stays within its own group. */
  async function arrange(next: string[]) {
    const before = order;
    setOrder(next);
    setBusy('order');
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/addon_offer.arrange', { body: { order: next } }),
      );
      toast.success(W.orderSaved);
      router.refresh();
    } catch (e) {
      setOrder(before);
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const sameGroup = (a: string, b: string) => byId.get(a)?.promoted === byId.get(b)?.promoted;
  const moveTo = (id: string, to: number) => {
    const from = order.indexOf(id);
    const target = order[to];
    if (from < 0 || target === undefined || !sameGroup(id, target)) return;
    const next = [...order];
    next.splice(from, 1);
    next.splice(to, 0, id);
    void arrange(next);
  };
  function onDragEnd(e: DragEndEvent) {
    const id = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    if (!over || over === id) return;
    moveTo(id, order.indexOf(over));
  }

  return (
    <div className="mx-auto w-full max-w-5xl" data-testid="addon-prices-admin">
      <h1 className="text-xl font-semibold md:text-2xl">{W.title}</h1>
      <p className="mt-1 max-w-[75ch] text-[13.5px] text-text-2">{W.intro}</p>
      <p className="mt-1 max-w-[75ch] text-[13px] text-text-3">{W.phoneNote}</p>

      <h2 className="mt-8 text-base font-semibold">{W.order}</h2>
      <p className="mt-1 max-w-[75ch] text-[13px] text-text-3">{W.orderHint}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-[13px] text-text-3">{W.empty}</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={order} strategy={verticalListSortingStrategy}>
            <ul className="mt-3 flex flex-col gap-3">
              {rows.map((r, i) => (
                <OfferRow
                  key={r.addonId}
                  row={r}
                  busy={busy === r.addonId}
                  ordering={busy === 'order'}
                  canUp={i > 0 && sameGroup(r.addonId, order[i - 1]!)}
                  canDown={i < order.length - 1 && sameGroup(r.addonId, order[i + 1]!)}
                  onUp={() => moveTo(r.addonId, i - 1)}
                  onDown={() => moveTo(r.addonId, i + 1)}
                  onSelling={(s) => void changeSelling(r, s)}
                  onPromote={(p) => void promote(r, p)}
                  onAi={(on) => void setAi(r, on)}
                  onEdit={() => setEditing(r)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <EditPricesDialog
        row={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          router.refresh();
        }}
      />
    </div>
  );
}

/** One add-on's row: its place, who can add it, its prices and counts, and its buttons. */
function OfferRow({
  row: r,
  busy,
  ordering,
  canUp,
  canDown,
  onUp,
  onDown,
  onSelling,
  onPromote,
  onAi,
  onEdit,
}: {
  row: Row;
  busy: boolean;
  ordering: boolean;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onSelling: (selling: AddonSelling) => void;
  onPromote: (promoted: boolean) => void;
  onAi: (on: boolean) => void;
  onEdit: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: r.addonId, disabled: ordering });
  const priced = {
    monthlyCents: r.monthlyCents,
    yearlyCents: r.yearlyCents,
    trialDays: r.trialDays,
    sale: r.sale,
    promoted: r.promoted,
    position: r.position,
    badge: r.badge,
  };
  const selectId = `addon-selling-${r.addonId}`;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex gap-3 rounded-card border border-border bg-card p-4',
        isDragging && 'relative z-10 shadow-2',
      )}
      data-testid={`addon-offer-${r.addonId}`}
      data-selling={r.selling}
    >
      <div className="flex flex-none flex-col items-center gap-0.5 pt-0.5">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={W.dragHandle(r.name)}
          className="flex h-7 w-6 touch-none cursor-grab items-center justify-center rounded text-text-3 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        </button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={W.moveUp(r.name)}
          disabled={!canUp || ordering}
          onClick={onUp}
          className="h-7 w-7"
          data-testid={`addon-offer-up-${r.addonId}`}
        >
          <ChevronUp className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={W.moveDown(r.name)}
          disabled={!canDown || ordering}
          onClick={onDown}
          className="h-7 w-7"
          data-testid={`addon-offer-down-${r.addonId}`}
        >
          <ChevronDown className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        </Button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[15px] font-semibold tracking-tight">{r.name}</h3>
            {r.promoted ? <Badge variant="accent">{W.promoted}</Badge> : null}
            {r.badge ? <Badge variant="gray">{W.badgeShown(r.badge)}</Badge> : null}
            {r.stillBuilding ? (
              <Badge variant="pending" title={W.stillBuildingDetail}>
                {W.stillBuilding}
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-[13px] text-text-2">{r.summary}</p>
          <p className="mt-2 text-[13.5px] font-medium text-text" data-testid="addon-offer-price">
            {priceSummary(priced)}
          </p>
          <p className="mt-0.5 text-[13px] text-text-2">
            {W.shownAs}: {r.shownAs}
          </p>
          <p className="mt-1.5 text-[13px] text-text-2" data-testid="addon-offer-counts">
            {W.counts(r.counts)}
            {r.counts.monthlyCents > 0 ? ` · ${W.brings(r.counts.monthlyCents)}` : ''}
          </p>
          {r.changedAt ? (
            <p className="mt-1 text-xs text-text-3">{W.changed(r.changedAt, r.changedBy)}</p>
          ) : null}
        </div>

        <div className="flex flex-none flex-col gap-2.5 md:w-[230px]">
          <div>
            <label htmlFor={selectId} className="text-xs font-medium text-text-3">
              {W.sellingLabel}
            </label>
            <Select
              id={selectId}
              selectSize="sm"
              value={r.selling}
              disabled={busy}
              onChange={(e) => onSelling(e.target.value as AddonSelling)}
              className="mt-1"
              data-testid={`addon-offer-selling-${r.addonId}`}
            >
              {r.selling === 'off' ? (
                <option value="off" disabled>
                  {W.selling.off}
                </option>
              ) : null}
              <option value="hidden">{W.selling.hidden}</option>
              <option value="on_sale">{W.selling.on_sale}</option>
              <option value="stopped">{W.selling.stopped}</option>
            </Select>
            <p className="mt-1 text-xs text-text-3">{W.sellingDetail[r.selling]}</p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-text-2">{W.promote}</span>
            <Switch
              checked={r.promoted}
              onChange={onPromote}
              label={r.promoted ? W.unpromote : W.promote}
              busy={busy}
              testId={`addon-offer-promote-${r.addonId}`}
            />
          </div>
          {r.hasAi ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-text-2">{W.ai}</span>
                <Switch
                  checked={r.aiOn}
                  onChange={onAi}
                  label={W.aiLabel(r.name, r.aiOn)}
                  busy={busy}
                  testId={`addon-offer-ai-${r.addonId}`}
                />
              </div>
              <p className="mt-1 text-xs text-text-3">{W.aiDetail(r.aiOn)}</p>
            </div>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            onClick={onEdit}
            disabled={busy}
            data-testid={`addon-offer-edit-${r.addonId}`}
          >
            {W.edit}
          </Button>
        </div>
      </div>
    </li>
  );
}

interface Draft {
  monthly: string;
  yearly: string;
  trial: string;
  badge: string;
  saleOn: boolean;
  saleMonthly: string;
  saleYearly: string;
  saleForever: boolean;
  salePayments: string;
  saleEnds: string;
}

const draftOf = (r: Row): Draft => ({
  monthly: centsToTyped(r.monthlyCents),
  yearly: centsToTyped(r.yearlyCents),
  trial: String(r.trialDays),
  badge: r.badge ?? '',
  saleOn: !!r.sale && r.saleRunning,
  saleMonthly: centsToTyped(r.sale?.monthlyCents ?? null),
  saleYearly: centsToTyped(r.sale?.yearlyCents ?? null),
  saleForever: !!r.sale && r.sale.payments === null,
  salePayments: String(r.sale?.payments ?? 3),
  saleEnds: r.sale?.endsAt && r.saleRunning ? lastDay(r.sale.endsAt) : '',
});

const TYPE_AMOUNT = 'Type an amount, like 47 or 47.50.';
const TYPE_DAYS = 'Type a whole number of days, like 14.';
const TYPE_PAYMENTS = 'Type a whole number of payments, like 3.';

/** An amount box's cents: null when empty, NaN when it isn't an amount. */
const centsOf = (typed: string): number | null => {
  if (typed.trim() === '') return null;
  const c = parseMoney(typed);
  return c === null ? Number.NaN : c;
};
const wholeOf = (typed: string): number =>
  /^\s*\d{1,4}\s*$/.test(typed) ? Number(typed.trim()) : Number.NaN;

/** Edit prices: monthly, yearly, the free trial, a badge and a sale, saved whole. */
function EditPricesDialog({
  row,
  onClose,
  onSaved,
}: {
  row: Row | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [d, setD] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setD(row ? draftOf(row) : null);
    setErrors({});
    setProblem(null);
  }, [row]);

  const set = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch } : x));

  async function save() {
    if (!row || !d || saving) return;
    const monthlyCents = centsOf(d.monthly);
    const yearlyCents = centsOf(d.yearly);
    const trialDays = d.trial.trim() === '' ? 0 : wholeOf(d.trial);
    const saleMonthly = centsOf(d.saleMonthly);
    const saleYearly = centsOf(d.saleYearly);
    const salePayments = d.saleForever ? null : wholeOf(d.salePayments);
    const typed: Record<string, string> = {};
    if (Number.isNaN(monthlyCents)) typed['monthlyCents'] = TYPE_AMOUNT;
    if (Number.isNaN(yearlyCents)) typed['yearlyCents'] = TYPE_AMOUNT;
    if (Number.isNaN(trialDays)) typed['trialDays'] = TYPE_DAYS;
    if (d.saleOn && Number.isNaN(saleMonthly)) typed['sale.monthlyCents'] = TYPE_AMOUNT;
    if (d.saleOn && Number.isNaN(saleYearly)) typed['sale.yearlyCents'] = TYPE_AMOUNT;
    if (d.saleOn && salePayments !== null && Number.isNaN(salePayments))
      typed['sale.payments'] = TYPE_PAYMENTS;
    setErrors(typed);
    setProblem(null);
    if (Object.keys(typed).length) return;

    setSaving(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/addon_offer.save', {
          body: {
            addonId: row.addonId,
            monthlyCents,
            yearlyCents: monthlyCents === null ? null : yearlyCents,
            trialDays: monthlyCents === null ? 0 : trialDays,
            sale:
              d.saleOn && monthlyCents !== null
                ? {
                    monthlyCents: saleMonthly,
                    yearlyCents: saleYearly,
                    payments: salePayments,
                    endsOn: d.saleEnds || null,
                  }
                : null,
            badge: d.badge.trim() || null,
          },
        }),
      );
      toast.success(
        out.priceMoved === 'paid'
          ? W.madePaid(row.name, out.businesses)
          : out.priceMoved === 'free'
            ? W.madeFree(row.name, out.businesses)
            : W.saved(row.name),
      );
      onSaved();
    } catch (e) {
      const byBox = pathErrors(e);
      if (Object.keys(byBox).length) setErrors(byBox);
      else setProblem(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const monthly = d ? centsOf(d.monthly) : null;
  const yearly = d ? centsOf(d.yearly) : null;
  const free = monthly === null;
  const wasPaid = row?.monthlyCents !== null;
  const saves =
    monthly !== null && yearly !== null && !Number.isNaN(monthly) && !Number.isNaN(yearly)
      ? monthly * 12 - yearly
      : 0;
  const err = (key: string) => errors[key];

  return (
    <Dialog open={row !== null} onOpenChange={(open) => (open ? null : onClose())}>
      {row && d ? (
        <DialogContent
          title={W.editTitle(row.name)}
          className="max-h-[calc(100dvh-32px)] w-[min(560px,calc(100vw-32px))] overflow-y-auto"
        >
          <form
            className="mt-4 flex flex-col gap-4"
            data-testid="addon-offer-edit"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={W.monthly}
                htmlFor="offer-monthly"
                hint={W.monthlyHint}
                error={err('monthlyCents')}
              >
                <DollarBox
                  id="offer-monthly"
                  value={d.monthly}
                  onChange={(v) => set({ monthly: v })}
                  invalid={!!err('monthlyCents')}
                />
              </Field>
              <Field
                label={W.yearly}
                htmlFor="offer-yearly"
                hint={saves > 0 ? W.yearlySaves(saves) : W.yearlyHint}
                error={err('yearlyCents')}
              >
                <DollarBox
                  id="offer-yearly"
                  value={d.yearly}
                  onChange={(v) => set({ yearly: v })}
                  invalid={!!err('yearlyCents')}
                  disabled={free}
                />
              </Field>
              <Field
                label={W.trial}
                htmlFor="offer-trial"
                hint={W.trialHint}
                error={err('trialDays')}
              >
                <div className="flex items-center gap-2">
                  <Input
                    id="offer-trial"
                    inputMode="numeric"
                    value={d.trial}
                    onChange={(e) => set({ trial: e.target.value })}
                    invalid={!!err('trialDays')}
                    disabled={free}
                    className="w-24"
                  />
                  <span className="text-[13px] text-text-2">{W.days}</span>
                </div>
              </Field>
              <Field label={W.badge} htmlFor="offer-badge" hint={W.badgeHint} error={err('badge')}>
                <Input
                  id="offer-badge"
                  value={d.badge}
                  maxLength={24}
                  onChange={(e) => set({ badge: e.target.value })}
                  invalid={!!err('badge')}
                />
              </Field>
            </div>

            {free && wasPaid ? (
              <Callout data-testid="addon-offer-paid-to-free">{W.paidToFreeWarning}</Callout>
            ) : null}
            {!free && !wasPaid ? (
              <Callout tone="info" data-testid="addon-offer-free-to-paid">
                {W.freeToPaidWarning}
              </Callout>
            ) : null}

            {!free ? (
              <section className="flex flex-col gap-3 rounded-menu border border-border p-3.5">
                <Checkbox
                  label={W.saleToggle}
                  checked={d.saleOn}
                  onChange={(e) => set({ saleOn: e.target.checked })}
                  data-testid="addon-offer-sale"
                />
                <p className="-mt-1 text-[13px] text-text-3">{W.saleHint}</p>
                {d.saleOn ? (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label={W.saleMonthly}
                        htmlFor="offer-sale-monthly"
                        error={err('sale.monthlyCents')}
                      >
                        <DollarBox
                          id="offer-sale-monthly"
                          value={d.saleMonthly}
                          onChange={(v) => set({ saleMonthly: v })}
                          invalid={!!err('sale.monthlyCents')}
                        />
                      </Field>
                      <Field
                        label={W.saleYearly}
                        htmlFor="offer-sale-yearly"
                        error={err('sale.yearlyCents')}
                      >
                        <DollarBox
                          id="offer-sale-yearly"
                          value={d.saleYearly}
                          onChange={(v) => set({ saleYearly: v })}
                          invalid={!!err('sale.yearlyCents')}
                          disabled={yearly === null}
                        />
                      </Field>
                    </div>
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-medium text-text-3">{W.salePayments}</span>
                      <div
                        role="radiogroup"
                        aria-label={W.salePayments}
                        className="flex flex-col gap-2"
                      >
                        <RadioCard
                          selected={!d.saleForever}
                          onSelect={() => set({ saleForever: false })}
                          title={
                            <span className="font-normal">
                              {W.salePaymentsFor} {wholeOf(d.salePayments) || 'a few'}{' '}
                              {W.salePaymentsCount}
                            </span>
                          }
                          testId="addon-offer-sale-count"
                        />
                        <RadioCard
                          selected={d.saleForever}
                          onSelect={() => set({ saleForever: true })}
                          title={<span className="font-normal">{W.salePaymentsForever}</span>}
                          testId="addon-offer-sale-forever"
                        />
                      </div>
                      {!d.saleForever ? (
                        <div className="flex items-center gap-2">
                          <label htmlFor="offer-sale-payments" className="text-[13px] text-text-2">
                            {W.salePaymentsHowMany}
                          </label>
                          <Input
                            id="offer-sale-payments"
                            inputSize="sm"
                            inputMode="numeric"
                            value={d.salePayments}
                            onChange={(e) => set({ salePayments: e.target.value })}
                            invalid={!!err('sale.payments')}
                            className="w-20"
                          />
                        </div>
                      ) : null}
                      {err('sale.payments') ? (
                        <p role="alert" className="text-[12.5px] text-danger-text">
                          {err('sale.payments')}
                        </p>
                      ) : null}
                    </div>
                    <Field
                      label={W.saleEnds}
                      htmlFor="offer-sale-ends"
                      hint={W.saleEndsHint}
                      error={err('sale.endsOn')}
                    >
                      <Input
                        id="offer-sale-ends"
                        type="date"
                        value={d.saleEnds}
                        min={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => set({ saleEnds: e.target.value })}
                        invalid={!!err('sale.endsOn')}
                        className="w-48"
                      />
                    </Field>
                  </>
                ) : null}
              </section>
            ) : null}

            {problem ? <Callout tone="danger">{problem}</Callout> : null}

            <div className="mt-2 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={saving} data-testid="addon-offer-save">
                {W.save}
              </Button>
            </div>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** A dollar amount box, with the $ in front. */
function DollarBox({
  id,
  value,
  onChange,
  invalid,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
}): ReactNode {
  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-text-3"
      >
        $
      </span>
      <Input
        id={id}
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        invalid={invalid}
        disabled={disabled}
        className="pl-6"
      />
    </div>
  );
}
