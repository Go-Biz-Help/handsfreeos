'use client';
import {
  BIN_WORDS,
  BULK_WORDS,
  invoiceDueLabel,
  invoicesEmpty,
  money,
  PAY_OUTSIDE_LABEL,
  purposeLabel,
} from '@hfos/core';
import { MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { DeleteDialog } from '@/components/bin/delete-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { apiBrowser, unwrap } from '@/lib/api/client';
import type { InvoiceListOut, InvoiceSummary } from '@/lib/api/types';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { useTicks } from '@/lib/ticks';
import { cn } from '@/lib/utils';
import { CustomerCell, ListNote, listState, RowLink, ShowMore, Td, Th, useMore } from './list-bits';
import type { MoneyFilters } from './list-options';
import { invoiceListBody } from './list-options';
import { StatusBadge } from './status-badge';

/** What the "Due" column says: core's `invoiceDueLabel`, so the phone's list reads the same. */
const dueLabel = (inv: InvoiceSummary, now: number, timeZone: string): string =>
  invoiceDueLabel(inv, now, timeZone);

/** The row opens the invoice: a click or key inside its menu, portal and all, stays in the menu. */
const stay = (e: SyntheticEvent) => e.stopPropagation();

function PurposePill({ purpose }: { purpose: string }) {
  const label = purposeLabel(purpose);
  return label ? <Badge variant="gray">{label}</Badge> : null;
}

export function InvoicesList({
  workspaceId,
  initial,
  filters,
  canBill,
  canDelete = false,
  timeZone,
  now,
  accountNames,
}: {
  workspaceId: string;
  initial: InvoiceListOut;
  filters: MoneyFilters;
  /** Whether they may write one, for the empty list's button. */
  canBill: boolean;
  /**
   * Delete one, paid ones too, through the 30-day Deleted bin: owners, unless one gives it out (records.delete,
   * 20261027037500). Each row gets a menu with Delete…, and the box says what waits.
   */
  canDelete?: boolean;
  timeZone: string;
  now: number;
  /** Each account's name, for a business with more than one to tell apart (0105). */
  accountNames?: Readonly<Record<string, string>> | null;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<{ ids: string[]; names: string[] } | null>(null);
  useLiveRefresh(['invoice', 'payment', 'refund']);
  const key = JSON.stringify({
    filters,
    first: initial.invoices[0]?.id,
    n: initial.invoices.length,
  });
  const more = useMore<InvoiceSummary>(key, initial.nextCursor);
  const items = [...initial.invoices, ...more.items];
  // Ticked to delete several at once (Shift-click ticks a run); only those still shown count.
  const ticks = useTicks(items.map((inv) => inv.id));
  const picked = items.filter((inv) => ticks.ticked.has(inv.id));
  const nameOf = (inv: InvoiceSummary) => inv.number ?? inv.title ?? 'This draft';
  const href = (inv: InvoiceSummary) => `/app/w/${workspaceId}/money/invoices/${inv.id}`;
  const paidInto = (inv: InvoiceSummary) =>
    inv.payOutside
      ? PAY_OUTSIDE_LABEL
      : inv.connectionId
        ? (accountNames?.[inv.connectionId] ?? '—')
        : 'No account';

  if (items.length === 0) {
    const filtered = !!(filters.q || filters.status || filters.account);
    const empty = invoicesEmpty(filtered);
    return (
      <Card>
        <EmptyState
          title={empty.title}
          actions={
            filtered || !canBill ? undefined : (
              <ButtonLink href={`/app/w/${workspaceId}/money/invoices/new`} size="sm">
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                New invoice
              </ButtonLink>
            )
          }
        >
          {empty.body}
        </EmptyState>
      </Card>
    );
  }

  return (
    <>
      {picked.length > 0 ? (
        <div
          className="mb-2 hidden items-center gap-2 rounded-card border border-border bg-card px-3.5 py-2 text-[13px] shadow-1 md:flex"
          data-testid="invoices-picked"
        >
          <span className="font-medium">{BULK_WORDS.selected(picked.length)}</span>
          <span className="flex-1" />
          <Button
            variant="secondary"
            size="sm"
            className="text-danger-text hover:text-danger-text"
            onClick={() => setDeleting({ ids: picked.map((i) => i.id), names: picked.map(nameOf) })}
            data-testid="invoices-delete-picked"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            {BIN_WORDS.menu}
          </Button>
          <Button variant="ghost" size="sm" onClick={ticks.clear}>
            {BULK_WORDS.done}
          </Button>
        </div>
      ) : null}
      <Card className="overflow-hidden">
        <table className="hidden w-full text-[13px] md:table" data-testid="invoices-table">
          <thead>
            <tr>
              {canDelete ? (
                <Th className="w-10 pr-0">
                  <input
                    type="checkbox"
                    checked={ticks.all}
                    onChange={(e) => ticks.setAll(e.target.checked)}
                    aria-label={BULK_WORDS.selectAll}
                    className="h-4 w-4 cursor-pointer accent-accent"
                    data-testid="invoices-select-all"
                  />
                </Th>
              ) : null}
              <Th>Invoice</Th>
              <Th>Customer</Th>
              <Th>What</Th>
              <Th>Status</Th>
              <Th>Due</Th>
              {accountNames ? <Th>Paid into</Th> : null}
              <Th align="right">Total</Th>
              <Th align="right">Balance</Th>
              {canDelete ? (
                <Th className="w-12">
                  <span className="sr-only">Actions</span>
                </Th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((inv) => (
              <tr
                key={inv.id}
                tabIndex={0}
                role="link"
                onClick={() => router.push(href(inv))}
                onKeyDown={(e) => e.key === 'Enter' && router.push(href(inv))}
                data-testid={`invoice-row-${inv.number ?? inv.id}`}
                // J and K move through the invoices, ↵ opens one (keyboard-shortcuts.tsx).
                data-nav-row
                className="cursor-pointer hover:bg-card-2 focus-visible:bg-card-2 focus-visible:outline-none"
              >
                {canDelete ? (
                  <Td className="w-10 py-0 pr-0">
                    <span onClick={stay} onKeyDown={stay} className="flex items-center">
                      <input
                        type="checkbox"
                        checked={ticks.ticked.has(inv.id)}
                        onChange={ticks.onTick(inv.id)}
                        aria-label={`Select ${nameOf(inv)}`}
                        className="h-4 w-4 cursor-pointer accent-accent"
                        data-testid={`invoice-select-${inv.id}`}
                      />
                    </span>
                  </Td>
                ) : null}
                <Td className="whitespace-nowrap font-mono text-[12.5px]">{inv.number ?? '—'}</Td>
                <Td>
                  <CustomerCell person={inv.person} />
                </Td>
                <Td className="max-w-[260px]">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-text-2">{inv.title ?? '—'}</span>
                    <PurposePill purpose={inv.purpose} />
                  </span>
                </Td>
                <Td>
                  <StatusBadge
                    kind="invoice"
                    state={listState(inv.state)}
                    testId="invoice-status"
                  />
                </Td>
                <Td className={cn('text-text-2', inv.state === 'overdue' && 'text-text')}>
                  {dueLabel(inv, now, timeZone)}
                </Td>
                {accountNames ? (
                  <Td className="max-w-[200px] truncate text-text-2">{paidInto(inv)}</Td>
                ) : null}
                <Td align="right">{money(inv.totals.totalCents)}</Td>
                <Td
                  align="right"
                  className={cn(
                    'font-semibold',
                    inv.balanceCents === 0 && 'font-normal text-text-3',
                    inv.state === 'overdue' && 'text-danger-text',
                  )}
                >
                  {money(inv.balanceCents)}
                </Td>
                {canDelete ? (
                  <Td className="w-12 py-0 pl-0 pr-2">
                    <span onClick={stay} onKeyDown={stay}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Actions for ${inv.number ?? inv.title ?? 'this draft'}`}
                            data-testid="invoice-row-menu"
                          >
                            <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.5} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem
                            danger
                            onSelect={() => setDeleting({ ids: [inv.id], names: [nameOf(inv)] })}
                            data-testid="invoice-row-delete"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                            {BIN_WORDS.invoiceMenu}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </span>
                  </Td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>

        <ul className="md:hidden" data-testid="invoices-cards">
          {items.map((inv) => (
            <li key={inv.id} className="border-t border-border first:border-t-0">
              <RowLink
                href={href(inv)}
                testId={`invoice-card-${inv.number ?? inv.id}`}
                className="flex flex-col gap-1.5 px-4 py-3.5 active:bg-card-2"
              >
                <span className="flex items-center gap-2">
                  <span className="flex-1 truncate font-mono text-[12.5px] text-text-2">
                    {inv.number ?? 'Draft'}
                  </span>
                  <StatusBadge kind="invoice" state={listState(inv.state)} />
                </span>
                <CustomerCell person={inv.person} className="text-[15px]" />
                {inv.title ? (
                  <span className="truncate text-[13px] text-text-2">{inv.title}</span>
                ) : null}
                {accountNames ? (
                  <span className="truncate text-[13px] text-text-3">
                    {inv.connectionId ? `Paid into ${paidInto(inv)}` : paidInto(inv)}
                  </span>
                ) : null}
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] text-text-3">{dueLabel(inv, now, timeZone)}</span>
                  <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums">
                    {money(inv.balanceCents || inv.totals.totalCents)}
                  </span>
                </span>
              </RowLink>
            </li>
          ))}
        </ul>

        {more.cursor ? (
          <ShowMore
            busy={more.busy}
            onClick={() =>
              void more.load(async (cursor) => {
                const out = unwrap(
                  await apiBrowser().POST('/v1/queries/invoice.list', {
                    body: { ...invoiceListBody(workspaceId, filters), cursor },
                  }),
                );
                return { items: out.invoices, nextCursor: out.nextCursor };
              })
            }
          />
        ) : null}
      </Card>
      <ListNote>
        Members see only the invoices for jobs they are on. Owners and admins see them all.
      </ListNote>
      {canDelete ? (
        <DeleteDialog
          workspaceId={workspaceId}
          kind="invoice"
          ids={deleting?.ids ?? []}
          names={deleting?.names ?? []}
          open={deleting !== null}
          onOpenChange={(next) => !next && setDeleting(null)}
          onDeleted={() => {
            ticks.clear();
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
