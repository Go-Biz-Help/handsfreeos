/**
 * Money's queries (M9): the catalogue, the estimate and invoice lists and pages, payments, plans, the
 * business's money summary, and the panel on a lead, a customer or a visit.
 *
 * **Every query applies the member rule in its own `where`, not just in RLS.** A member sees a document, its
 * lines, its payments and its refunds when they are staffed on the appointment it is linked to, they own the
 * lead it is linked to, or the customer it is for is assigned to them (0104); a document tied to none of those is
 * owner business. The predicate is
 * `private.money_member_sees`, the same definer helper the RLS policies call, so a query layer can never widen
 * the rule and a missing clause can never leak. Whoever manages money (money.manage: owners and admins unless the
 * business says otherwise, 0106) skips it entirely — they match the money.manage policies and never pay for the
 * lookup. Someone who bills without managing money (money.bill) is held to the same rule, plans included.
 *
 * `money.summary` is for whoever manages money only: a total of the whole business's receivables is exactly what
 * the member rule withholds, so it is refused rather than half-answered.
 */
import { and, asc, desc, eq, inArray, ne, sql as dsql, type SQL } from 'drizzle-orm';
import { rows, sql, type Tx } from '@hfos/db/client';
import { paymentConnections, subscriptions } from '@hfos/db/schema';
import { ADDON_CATALOG } from '../addons/catalog';
import { workspaceTimezone } from '../crm/records';
import { HfosError } from '../errors';
import { defineQuery } from '../kernel/define';
import { decodeTimeCursor, encodeCursor } from '../kernel/pagination';
import type { QueryContext } from '../kernel/types';
import { moneySettingsOf, numberPreview, productOptionsOf, wasMarkedPaid } from '../money/index';
import {
  EstimateGetInput,
  EstimateGetOutput,
  EstimateListInput,
  EstimateListOutput,
  InvoiceGetInput,
  InvoiceGetOutput,
  InvoiceListInput,
  InvoiceListOutput,
  MoneyForRecordInput,
  MoneyForRecordOutput,
  MoneySettingsGetInput,
  MoneySettingsGetOutput,
  MoneySummaryInput,
  MoneySummaryOutput,
  PaymentConnectionListInput,
  PaymentConnectionListOutput,
  PaymentListInput,
  PaymentListOutput,
  PlanListInput,
  PlanListOutput,
  ProductListInput,
  ProductListOutput,
  SubscriptionGetInput,
  SubscriptionGetOutput,
  SubscriptionListInput,
  SubscriptionListOutput,
} from '../schemas/money';
import {
  countersOf,
  isoAt,
  moneyIso,
  estimateOptionsOf,
  estimateOptionsOut,
  estimateOut,
  estimateSelect,
  invoiceOut,
  invoiceSelect,
  invoiceStateColumns,
  invoiceStateOf,
  linesFor,
  linesOut,
  paymentOut,
  paymentsFor,
  refundOut,
  refundsFor,
  subscriptionOut,
  subscriptionSelect,
  type DocumentKind,
  type EstimateRow,
  type InvoiceRow,
  type InvoiceStateRow,
  type PaymentRow,
  type SubscriptionRow,
} from '../commands/money-shared';
import { scopeCan } from '../kernel/execute';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

/** Whoever manages money sees it all; anyone else with money.read is held to the jobs they are on (0106). */
const isMember = (ctx: QueryContext): boolean => !scopeCan(ctx.scope, 'money.manage');

/**
 * The member rule for an estimate, as this query's own `where`. Estimates have no booking, so a member's reach
 * on one is the lead they own, or the customer they are assigned to (0104). Search holds money to it too
 * (`search/server/kinds/money.ts`), aliasing estimates `e`.
 */
export const estimateMemberClause = (ctx: QueryContext) =>
  isMember(ctx)
    ? sql` and private.money_member_sees(e.workspace_id, e.lead_id, null, e.person_id)`
    : sql``;

/** A plan, for someone who bills without managing money (0106): the customers they bill. */
const subscriptionMemberClause = (ctx: QueryContext) =>
  isMember(ctx)
    ? sql` and private.money_member_sees(s.workspace_id, s.lead_id, null, s.person_id)`
    : sql``;

/** The same rule for an invoice, which also reaches the visit they worked. Search uses it too, aliasing invoices `i`. */
export const invoiceMemberClause = (ctx: QueryContext) =>
  isMember(ctx)
    ? sql` and private.money_member_sees(i.workspace_id, i.lead_id, i.attendee_id, i.person_id)`
    : sql``;

/**
 * "Paid into this account" (0105): the connection named, and every other connection of the same account at the
 * provider — a reconnect is a new row, and an invoice sent before it still went to the same place. Null asks for
 * the ones with no account at all.
 */
const accountClause = (column: SQL, connectionId: string | null | undefined) =>
  connectionId === undefined
    ? sql``
    : connectionId === null
      ? sql` and ${column} is null`
      : sql` and ${column} in (
          select k.id from app.payment_connections k
          join app.payment_connections c on c.id = ${connectionId}::uuid and k.workspace_id = c.workspace_id
          where k.id = c.id
            or (c.external_account_id is not null and k.external_account_id = c.external_account_id
              and k.provider = c.provider and k.environment = c.environment))`;

const like = (search: string | undefined): string | null =>
  search?.trim() ? `%${search.trim().toLowerCase()}%` : null;

/**
 * A real Postgres array for `= any(...)`. Interpolating the list itself spreads it into one parameter each,
 * which Postgres reads as a row constructor and refuses ("op ANY/ALL (array) requires array on right side").
 * The knowledge queries have the same helper for the same reason.
 */
const textArray = (values: readonly string[]) =>
  sql`array[${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )}]::text[]`;

/** Lists are keyed on (created_at, id), newest first, as every other list here is. */
function cursorClause(cursor: string | undefined, alias: 'e' | 'i' | 'p' | 's') {
  const c = decodeTimeCursor(cursor);
  if (!c) return sql``;
  const key =
    alias === 'e'
      ? sql`(e.created_at, e.id)`
      : alias === 'i'
        ? sql`(i.created_at, i.id)`
        : alias === 'p'
          ? sql`(p.created_at, p.id)`
          : sql`(s.created_at, s.id)`;
  return sql` and ${key} < (${c.sort}::timestamptz, ${c.id}::uuid)`;
}

/**
 * The key a page's cursor carries, to the microsecond: a `Date` keeps milliseconds, and the rows between the
 * truncated key and the real one would be skipped.
 */
const SORT_KEY = (column: ReturnType<typeof sql>) =>
  sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** A list query of `select` (already ordered and limited), with each row's cursor key alongside. */
const keyed = (select: ReturnType<typeof sql>) =>
  sql`select l.*, ${SORT_KEY(sql`l.created_at`)} as sort_key from (${select}) l
      order by l.created_at desc, l.id desc`;

function paged<T extends { id: string; sort_key: string }>(list: T[], limit: number) {
  const more = list.length > limit;
  const items = more ? list.slice(0, limit) : list;
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: more && last ? encodeCursor({ sort: last.sort_key, id: last.id }) : null,
  };
}

// ---------- the catalogue ----------

export const productList = defineQuery({
  name: 'product.list',
  description:
    'The things a business sells: parts, work and charges, with their unit price, what a unit is called and whether it is taxed. Archived ones are left out unless you ask for them.',
  input: ProductListInput,
  output: ProductListOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const search = like(input.search);
    const list = await rows<{
      id: string;
      name: string;
      description: string | null;
      sku: string | null;
      kind: 'product' | 'service' | 'fee';
      unit_price_cents: number;
      unit_label: string;
      taxable: boolean;
      service_id: string | null;
      options: unknown;
      archived_at: Date | string | null;
      stock_tracked: boolean;
      stock_option_id: string | null;
      low_stock_at: number | null;
      stock_counts: Record<string, number> | null;
    }>(
      ctx.tx,
      sql`select p.id, p.name, p.description, p.sku, p.kind::text as kind,
            p.unit_price_cents::float8 as unit_price_cents, p.unit_label, p.taxable, p.service_id, p.options,
            p.archived_at, p.stock_tracked, p.stock_option_id, p.low_stock_at,
            case when p.stock_tracked then
              (select jsonb_object_agg(s.choice_id, s.on_hand) from app.stock_counts s where s.product_id = p.id)
            end as stock_counts
          from app.products p
          where p.workspace_id = ${ctx.scope.workspaceId!}
            ${input.includeArchived ? sql`` : sql`and p.archived_at is null`}
            ${input.kind ? sql`and p.kind::text = ${input.kind}` : sql``}
            ${search ? sql`and (lower(p.name) like ${search} or lower(coalesce(p.sku, '')) like ${search})` : sql``}
          order by lower(p.name), p.id
          limit 500`,
    );
    return {
      products: list.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        sku: p.sku,
        kind: p.kind,
        unitPriceCents: Number(p.unit_price_cents),
        unitLabel: p.unit_label,
        taxable: p.taxable,
        serviceId: p.service_id,
        options: productOptionsOf(p).map((o) => ({
          id: o.id,
          name: o.name,
          choices: o.choices.map((c) => ({ id: c.id, label: c.label, priceCents: c.priceCents })),
        })),
        archivedAt: moneyIso(p.archived_at),
        stock: p.stock_tracked
          ? { optionId: p.stock_option_id, lowAt: p.low_stock_at, counts: p.stock_counts ?? {} }
          : null,
      })),
    };
  },
});

export const planList = defineQuery({
  name: 'plan.list',
  description:
    'The maintenance plans a business sells: what each costs, how often it bills and what it includes.',
  input: PlanListInput,
  output: PlanListOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const list = await rows<{
      id: string;
      name: string;
      description: string | null;
      price_cents: number;
      interval: 'month' | 'quarter' | 'year';
      interval_count: number;
      taxable: boolean;
      includes: unknown;
      service_id: string | null;
      visit_every_months: number | null;
      archived_at: Date | string | null;
    }>(
      ctx.tx,
      sql`select pl.id, pl.name, pl.description, pl.price_cents::float8 as price_cents,
            pl.interval::text as interval, pl.interval_count, pl.taxable, pl.includes, pl.service_id,
            pl.visit_every_months, pl.archived_at
          from app.plans pl
          where pl.workspace_id = ${ctx.scope.workspaceId!}
            ${input.includeArchived ? sql`` : sql`and pl.archived_at is null`}
          order by lower(pl.name), pl.id
          limit 200`,
    );
    return {
      plans: list.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        priceCents: Number(p.price_cents),
        interval: p.interval,
        intervalCount: p.interval_count,
        taxable: p.taxable,
        includes: Array.isArray(p.includes) ? p.includes.filter((x) => typeof x === 'string') : [],
        serviceId: p.service_id,
        visitEveryMonths: p.visit_every_months,
        archivedAt: moneyIso(p.archived_at),
      })),
    };
  },
});

// ---------- connected accounts ----------

export const paymentConnectionList = defineQuery({
  name: 'payment_connection.list',
  description:
    'The payment accounts a business has connected, which one is the default, what each can do and how many plans still bill through it. Never a token: those columns are not granted to people at all.',
  input: PaymentConnectionListInput,
  output: PaymentConnectionListOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  async handler(ctx, input) {
    const where = [eq(paymentConnections.workspaceId, ctx.scope.workspaceId!)];
    if (input.environment) where.push(eq(paymentConnections.environment, input.environment));
    if (!input.includeDisconnected) where.push(ne(paymentConnections.status, 'disconnected'));
    // Named columns: `select *` would ask for the sealed token and be refused.
    const list = await ctx.tx
      .select({
        id: paymentConnections.id,
        provider: paymentConnections.provider,
        environment: paymentConnections.environment,
        status: paymentConnections.status,
        externalAccountId: paymentConnections.externalAccountId,
        locationId: paymentConnections.locationId,
        label: paymentConnections.label,
        displayName: paymentConnections.displayName,
        isDefault: paymentConnections.isDefault,
        capabilities: paymentConnections.capabilities,
        tokenExpiresAt: paymentConnections.tokenExpiresAt,
        failures: paymentConnections.failures,
        lastError: paymentConnections.lastError,
        disconnectedReason: paymentConnections.disconnectedReason,
        connectedAt: paymentConnections.connectedAt,
        disconnectedAt: paymentConnections.disconnectedAt,
        usedBy: paymentConnections.usedBy,
        userIds: paymentConnections.userIds,
        // Whether the person asking may bill into it (0105). The system never asks as anybody.
        usableByMe: dsql<boolean>`coalesce(private.payment_account_usable(${paymentConnections.workspaceId}, ${paymentConnections.id}, auth.uid()), false)`,
      })
      .from(paymentConnections)
      .where(and(...where))
      .orderBy(desc(paymentConnections.isDefault), asc(paymentConnections.createdAt));
    const counts = await liveSubscriptionCounts(ctx.tx, ctx.scope.workspaceId!);
    return {
      connections: list.map((c) => ({
        id: c.id,
        provider: c.provider,
        environment: c.environment,
        status: c.status,
        externalAccountId: c.externalAccountId,
        locationId: c.locationId,
        label: c.label,
        displayName: c.displayName,
        isDefault: c.isDefault,
        capabilities: (c.capabilities ?? {}) as Record<string, unknown>,
        tokenExpiresAt: moneyIso(c.tokenExpiresAt),
        failures: c.failures,
        lastError: c.lastError,
        disconnectedReason: c.disconnectedReason as
          'person' | 'revoked' | 'deauthorized' | 'failed' | 'replaced' | null,
        connectedAt: moneyIso(c.connectedAt),
        disconnectedAt: moneyIso(c.disconnectedAt),
        liveSubscriptions: counts.get(c.id) ?? 0,
        usedBy: c.usedBy,
        userIds: c.userIds,
        usableByMe: c.usableByMe === true,
      })),
    };
  },
});

/** Plans still billing at the provider, per connection: what disconnecting one would leave unmanaged. */
async function liveSubscriptionCounts(tx: Tx, workspaceId: string): Promise<Map<string, number>> {
  const live = await tx
    .select({ connectionId: subscriptions.connectionId, n: dsql<number>`count(*)::int` })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.workspaceId, workspaceId),
        inArray(subscriptions.status, ['active', 'past_due', 'paused']),
      ),
    )
    .groupBy(subscriptions.connectionId);
  const out = new Map<string, number>();
  for (const r of live) if (r.connectionId) out.set(r.connectionId, Number(r.n));
  return out;
}

// ---------- estimates ----------

export const estimateList = defineQuery({
  name: 'estimate.list',
  description:
    'Estimates, newest first, with what each comes to and where it stands (opened, approved, declined, expired). A member sees the ones for the customers and leads they are on; whoever manages money sees them all.',
  input: EstimateListInput,
  output: EstimateListOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const search = like(input.search);
    const list = await rows<EstimateRow & { sort_key: string }>(
      ctx.tx,
      keyed(sql`${estimateSelect}
          where e.workspace_id = ${ctx.scope.workspaceId!}
            ${input.status?.length ? sql`and e.status::text = any(${textArray(input.status)})` : sql``}
            ${input.openOnly ? sql`and e.status = 'sent'` : sql``}
            ${input.personId ? sql`and e.person_id = ${input.personId}::uuid` : sql``}
            ${input.leadId ? sql`and e.lead_id = ${input.leadId}::uuid` : sql``}
            ${search ? sql`and (lower(coalesce(e.number, '')) like ${search} or lower(coalesce(e.title, '')) like ${search} or lower(coalesce(pe.first_name, '') || ' ' || coalesce(pe.last_name, '')) like ${search})` : sql``}
            ${estimateMemberClause(ctx)}
            ${cursorClause(input.cursor, 'e')}
          order by e.created_at desc, e.id desc
          limit ${input.limit + 1}`),
    );
    const { items, nextCursor } = paged(list, input.limit);
    const now = Date.now();
    const tz = await workspaceTimezone(ctx.tx, ctx.scope.workspaceId!);
    return { estimates: items.map((r) => estimateOut(r, now, tz)), nextCursor };
  },
});

/** The add-on whose builder wrote an estimate, and whether it runs here (so it's the one to change and send it). */
async function builtByOf(ctx: QueryContext, addonId: string | null) {
  if (!addonId) return null;
  const [on] = await rows<{ ok: boolean }>(
    ctx.tx,
    sql`select private.addon_in_use(${ctx.scope.workspaceId!}::uuid, ${addonId}, false) as ok`,
  );
  return {
    addonId,
    name: ADDON_CATALOG.find((a) => a.id === addonId)?.name ?? 'An add-on',
    running: on?.ok === true,
  };
}

export const estimateGet = defineQuery({
  name: 'estimate.get',
  description:
    'One estimate: its lines, its totals, what the customer did with it (opened, approved with the name they typed, declined) and the invoices raised from it.',
  input: EstimateGetInput,
  output: EstimateGetOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const [row] = await rows<EstimateRow>(
      ctx.tx,
      sql`${estimateSelect}
          where e.workspace_id = ${ctx.scope.workspaceId!} and e.id = ${input.estimateId}::uuid
            ${estimateMemberClause(ctx)}`,
    );
    if (!row) throw notThere('estimate');
    const lines = await linesFor(ctx.tx, 'estimate', [row.id]);
    const raised = await rows<
      InvoiceStateRow & { id: string; number: string | null; purpose: string }
    >(
      ctx.tx,
      sql`select i.id, i.number, i.purpose::text as purpose, ${invoiceStateColumns}
          from app.invoices i
          where i.workspace_id = ${ctx.scope.workspaceId!} and i.estimate_id = ${row.id}::uuid
            ${invoiceMemberClause(ctx)}
          order by i.created_at desc, i.id desc`,
    );
    const now = Date.now();
    const tz = await workspaceTimezone(ctx.tx, ctx.scope.workspaceId!);
    return {
      estimate: {
        ...estimateOut(row, now, tz),
        notes: row.notes,
        revision: Math.round(Number(row.revision)),
        linkVersion: row.link_version,
        acceptedName: row.accepted_name,
        acceptedVia: (row.accepted_via as 'link' | 'staff' | null) ?? null,
        acceptedBy: row.accepted_by
          ? { id: row.accepted_by, fullName: row.accepted_by_name ?? 'Someone' }
          : null,
        acceptedWording: row.accepted_wording,
        declinedReason: row.declined_reason,
        voidReason: row.void_reason,
        lines: linesOut(lines.get(row.id) ?? [], Number(row.discount_cents)),
        options: row.option_count
          ? estimateOptionsOut(await estimateOptionsOf(ctx.tx, row.id), row)
          : [],
        builtBy: await builtByOf(ctx, row.addon_id),
      },
      invoices: raised.map((r) => ({
        id: r.id,
        number: r.number,
        status: r.status as never,
        state: invoiceStateOf(r, now, tz) as string,
        purpose: r.purpose as never,
        totalCents: Number(r.total_cents),
        balanceCents: Number(r.balance_cents),
      })),
    };
  },
});

// ---------- invoices ----------

export const invoiceList = defineQuery({
  name: 'invoice.list',
  description:
    'Invoices, newest first, with what is owed and where each stands — paying while a bank transfer settles, overdue once it is late. A member sees the ones for the visits they worked and the leads they own.',
  input: InvoiceListInput,
  output: InvoiceListOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const search = like(input.search);
    const list = await rows<InvoiceRow & { sort_key: string }>(
      ctx.tx,
      keyed(sql`${invoiceSelect}
          where i.workspace_id = ${ctx.scope.workspaceId!}
            ${input.status?.length ? sql`and i.status::text = any(${textArray(input.status)})` : sql``}
            ${input.purpose?.length ? sql`and i.purpose::text = any(${textArray(input.purpose)})` : sql``}
            ${input.openOnly ? sql`and i.status in ('sent', 'partly_paid', 'overdue')` : sql``}
            ${input.personId ? sql`and i.person_id = ${input.personId}::uuid` : sql``}
            ${input.leadId ? sql`and i.lead_id = ${input.leadId}::uuid` : sql``}
            ${input.attendeeId ? sql`and i.attendee_id = ${input.attendeeId}::uuid` : sql``}
            ${input.subscriptionId ? sql`and i.subscription_id = ${input.subscriptionId}::uuid` : sql``}
            ${accountClause(sql`i.connection_id`, input.connectionId)}
            ${search ? sql`and (lower(coalesce(i.number, '')) like ${search} or lower(coalesce(i.title, '')) like ${search} or lower(coalesce(pe.first_name, '') || ' ' || coalesce(pe.last_name, '')) like ${search})` : sql``}
            ${invoiceMemberClause(ctx)}
            ${cursorClause(input.cursor, 'i')}
          order by i.created_at desc, i.id desc
          limit ${input.limit + 1}`),
    );
    const { items, nextCursor } = paged(list, input.limit);
    const now = Date.now();
    const tz = await workspaceTimezone(ctx.tx, ctx.scope.workspaceId!);
    return { invoices: items.map((r) => invoiceOut(r, now, tz)), nextCursor };
  },
});

export const invoiceGet = defineQuery({
  name: 'invoice.get',
  description:
    'One invoice: its lines, its totals, whether it is paid outside HandsFreeOS, what has been paid and refunded, and every payment against it with its method, where a payment by hand went through, its note and where it stands.',
  input: InvoiceGetInput,
  output: InvoiceGetOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const [row] = await rows<InvoiceRow>(
      ctx.tx,
      sql`${invoiceSelect}
          where i.workspace_id = ${ctx.scope.workspaceId!} and i.id = ${input.invoiceId}::uuid
            ${invoiceMemberClause(ctx)}`,
    );
    if (!row) throw notThere('invoice');
    const lines = await linesFor(ctx.tx, 'invoice', [row.id]);
    const payments = await paymentsFor(ctx.tx, ctx.scope.workspaceId!, [row.id]);
    const refunds = await refundsFor(ctx.tx, ctx.scope.workspaceId!, [row.id]);
    const now = Date.now();
    const tz = await workspaceTimezone(ctx.tx, ctx.scope.workspaceId!);
    // Where this business's payments by hand went through before, for the Paid through box: most used first.
    const names = await rows<{ name: string }>(
      ctx.tx,
      sql`select min(p.paid_through) as name from app.payments p
          where p.workspace_id = ${ctx.scope.workspaceId!} and p.paid_through is not null
          group by lower(btrim(p.paid_through))
          order by count(*) desc, max(p.created_at) desc
          limit 8`,
    );
    return {
      invoice: {
        ...invoiceOut(row, now, tz),
        notes: row.notes,
        revision: Math.round(Number(row.revision)),
        linkVersion: row.link_version,
        voidReason: row.void_reason,
        lines: linesOut(lines.get(row.id) ?? [], Number(row.discount_cents)),
        markedPaid: wasMarkedPaid(
          row.sent_at,
          payments.map((p) => ({ createdAt: p.created_at, byHand: p.provider === null })),
        ),
      },
      payments: payments.map(paymentOut),
      refunds: refunds.map(refundOut),
      paidThroughNames: names.map((n) => n.name.trim()),
    };
  },
});

export const paymentList = defineQuery({
  name: 'payment.list',
  description:
    'Payments, newest first: what was taken, how, where it stands and what it was refunded. A member sees the payments on the invoices they can see.',
  input: PaymentListInput,
  output: PaymentListOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const list = await rows<
      PaymentRow & {
        first_name: string | null;
        last_name: string | null;
        person_id: string | null;
        person_email: string | null;
        person_phone: string | null;
        invoice_number: string | null;
        sort_key: string;
      }
    >(
      ctx.tx,
      sql`select p.id, p.invoice_id, p.amount_cents::float8 as amount_cents, p.method::text as method,
            p.provider::text as provider, p.connection_id, p.status::text as status, p.provider_status,
            p.failure_code, p.fee_cents::float8 as fee_cents, p.net_cents::float8 as net_cents,
            p.received_at, p.recorded_by, p.created_at, ${SORT_KEY(sql`p.created_at`)} as sort_key,
            coalesce(nullif(u.full_name, ''), u.email::text) as recorded_by_name,
            coalesce((select sum(r.amount_cents) from app.refunds r
              where r.payment_id = p.id and r.status = 'succeeded'), 0)::float8 as refunded_cents,
            p.card_brand, p.card_last4, p.paid_through, p.note,
            i.number as invoice_number, i.person_id, pe.first_name, pe.last_name,
            pe.email::text as person_email, pe.phone as person_phone
          from app.payments p
          join app.invoices i on i.id = p.invoice_id
          left join app.people pe on pe.id = i.person_id
          left join app.users u on u.id = p.recorded_by
          where p.workspace_id = ${ctx.scope.workspaceId!}
            ${input.invoiceId ? sql`and p.invoice_id = ${input.invoiceId}::uuid` : sql``}
            ${input.personId ? sql`and i.person_id = ${input.personId}::uuid` : sql``}
            ${input.status?.length ? sql`and p.status::text = any(${textArray(input.status)})` : sql``}
            ${input.method?.length ? sql`and p.method::text = any(${textArray(input.method)})` : sql``}
            ${input.succeededOnly ? sql`and p.status = 'succeeded'` : sql``}
            ${input.since ? sql`and p.created_at >= ${input.since}::timestamptz` : sql``}
            ${accountClause(sql`p.connection_id`, input.connectionId)}
            ${invoiceMemberClause(ctx)}
            ${cursorClause(input.cursor, 'p')}
          order by p.created_at desc, p.id desc
          limit ${input.limit + 1}`,
    );
    const { items, nextCursor } = paged(list, input.limit);
    return {
      payments: items.map((r) => ({
        ...paymentOut(r),
        invoiceNumber: r.invoice_number,
        person: r.person_id
          ? {
              id: r.person_id,
              fullName: [r.first_name, r.last_name].filter(Boolean).join(' ') || 'Someone',
              email: r.person_email,
              phone: r.person_phone,
            }
          : null,
      })),
      nextCursor,
    };
  },
});

// ---------- plans ----------

export const subscriptionList = defineQuery({
  name: 'subscription.list',
  description:
    'The maintenance plans customers are on: what each bills, when it next bills and where it stands. Whoever manages money sees every plan; someone who only bills sees the plans of the customers they bill.',
  input: SubscriptionListInput,
  output: SubscriptionListOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  async handler(ctx, input) {
    const list = await rows<SubscriptionRow & { sort_key: string }>(
      ctx.tx,
      keyed(sql`${subscriptionSelect}
          where s.workspace_id = ${ctx.scope.workspaceId!}
            ${subscriptionMemberClause(ctx)}
            ${input.status?.length ? sql`and s.status::text = any(${textArray(input.status)})` : sql``}
            ${input.personId ? sql`and s.person_id = ${input.personId}::uuid` : sql``}
            ${input.planId ? sql`and s.plan_id = ${input.planId}::uuid` : sql``}
            ${input.movedIn ? sql`and s.moved_from is not null` : sql``}
            ${accountClause(sql`s.connection_id`, input.connectionId)}
            ${cursorClause(input.cursor, 's')}
          order by s.created_at desc, s.id desc
          limit ${input.limit + 1}`),
    );
    const { items, nextCursor } = paged(list, input.limit);
    return { subscriptions: items.map(subscriptionOut), nextCursor };
  },
});

export const subscriptionGet = defineQuery({
  name: 'subscription.get',
  description: 'One plan a customer is on, and the invoices its cycles have raised.',
  input: SubscriptionGetInput,
  output: SubscriptionGetOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  async handler(ctx, input) {
    const [row] = await rows<SubscriptionRow>(
      ctx.tx,
      sql`${subscriptionSelect}
          where s.workspace_id = ${ctx.scope.workspaceId!} and s.id = ${input.subscriptionId}::uuid
            ${subscriptionMemberClause(ctx)}`,
    );
    if (!row) throw notThere('plan');
    const raised = await rows<
      InvoiceStateRow & { id: string; number: string | null; created_at: Date | string }
    >(
      ctx.tx,
      sql`select i.id, i.number, i.created_at, ${invoiceStateColumns}
          from app.invoices i
          where i.workspace_id = ${ctx.scope.workspaceId!} and i.subscription_id = ${row.id}::uuid
          order by i.created_at desc, i.id desc
          limit 100`,
    );
    const now = Date.now();
    const tz = await workspaceTimezone(ctx.tx, ctx.scope.workspaceId!);
    return {
      subscription: subscriptionOut(row),
      invoices: raised.map((r) => ({
        id: r.id,
        number: r.number,
        status: r.status as never,
        // A cycle refunded in full is stored as paid; the plan's list says what the invoice's page says.
        state: invoiceStateOf(r, now, tz) as string,
        totalCents: Number(r.total_cents),
        balanceCents: Number(r.balance_cents),
        dueOn: r.due_on,
        createdAt: isoAt(r.created_at),
      })),
    };
  },
});

// ---------- the business's money ----------

export const moneySummary = defineQuery({
  name: 'money.summary',
  description:
    'What the business is owed, what is late, what is on its way, what it has collected lately, what is quoted and out, and what its plans bill each month. Only for whoever manages money: the whole business’s receivables are exactly what the member rule withholds.',
  input: MoneySummaryInput,
  output: MoneySummaryOutput,
  permission: 'money.manage',
  scope: inWorkspace,
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const since = new Date(Date.now() - input.days * 86_400_000).toISOString();
    const [r] = await rows<{
      outstanding_cents: number;
      outstanding_count: number;
      overdue_cents: number;
      overdue_count: number;
      settling_cents: number;
      collected_cents: number;
      refunded_cents: number;
      quoted_cents: number;
      quoted_count: number;
      active_plans: number;
      monthly_recurring_cents: number;
    }>(
      ctx.tx,
      sql`with open_invoices as (
            select i.id, i.balance_cents,
              (i.due_on is not null and i.due_on < current_date) as past_due,
              exists (select 1 from app.payments p where p.invoice_id = i.id and p.status = 'processing')
                as settling
            from app.invoices i
            where i.workspace_id = ${ws} and i.status in ('sent', 'partly_paid', 'overdue')
              and i.balance_cents > 0)
          select
            coalesce(sum(o.balance_cents), 0)::float8 as outstanding_cents,
            count(o.id)::int as outstanding_count,
            coalesce(sum(o.balance_cents) filter (where o.past_due and not o.settling), 0)::float8 as overdue_cents,
            count(o.id) filter (where o.past_due and not o.settling)::int as overdue_count,
            coalesce(sum(o.balance_cents) filter (where o.settling), 0)::float8 as settling_cents,
            (select coalesce(sum(p.amount_cents), 0) from app.payments p
              where p.workspace_id = ${ws} and p.status = 'succeeded'
                and p.received_at >= ${since}::timestamptz)::float8 as collected_cents,
            (select coalesce(sum(rf.amount_cents), 0) from app.refunds rf
              where rf.workspace_id = ${ws} and rf.status = 'succeeded'
                and rf.refunded_at >= ${since}::timestamptz)::float8 as refunded_cents,
            (select coalesce(sum(e.total_cents), 0) from app.estimates e
              where e.workspace_id = ${ws} and e.status = 'sent'
                and (e.expires_on is null or e.expires_on >= current_date))::float8 as quoted_cents,
            (select count(*) from app.estimates e
              where e.workspace_id = ${ws} and e.status = 'sent'
                and (e.expires_on is null or e.expires_on >= current_date))::int as quoted_count,
            (select count(*) from app.subscriptions s
              where s.workspace_id = ${ws} and s.status in ('active', 'past_due'))::int as active_plans,
            (select coalesce(sum(
                case s.interval when 'month' then s.price_cents / greatest(s.interval_count, 1)
                  when 'quarter' then s.price_cents / (3 * greatest(s.interval_count, 1))
                  else s.price_cents / (12 * greatest(s.interval_count, 1)) end), 0)
              from app.subscriptions s
              where s.workspace_id = ${ws} and s.status in ('active', 'past_due'))::float8
              as monthly_recurring_cents
          from open_invoices o`,
    );
    return {
      now: new Date().toISOString(),
      outstandingCents: Number(r?.outstanding_cents ?? 0),
      outstandingCount: Number(r?.outstanding_count ?? 0),
      overdueCents: Number(r?.overdue_cents ?? 0),
      overdueCount: Number(r?.overdue_count ?? 0),
      settlingCents: Number(r?.settling_cents ?? 0),
      // What came in, less what went back in the same window: what the headline says it is ("after $X
      // refunded"). A refund never goes back on a bill, so this is the one figure it takes money off.
      collectedCents: Number(r?.collected_cents ?? 0) - Number(r?.refunded_cents ?? 0),
      refundedCents: Number(r?.refunded_cents ?? 0),
      quotedCents: Number(r?.quoted_cents ?? 0),
      quotedCount: Number(r?.quoted_count ?? 0),
      activePlans: Number(r?.active_plans ?? 0),
      monthlyRecurringCents: Math.round(Number(r?.monthly_recurring_cents ?? 0)),
    };
  },
});

export const moneyForRecord = defineQuery({
  name: 'money.for_record',
  description:
    'The money on one lead, customer or visit: its estimates, its invoices and the plans that customer is on, with what is still owed and what has been collected. The member rule applies here too.',
  input: MoneyForRecordInput,
  output: MoneyForRecordOutput,
  permission: 'money.read',
  scope: inWorkspace,
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const id = input.recordId;
    const estimateWhere =
      input.recordType === 'lead'
        ? sql`and e.lead_id = ${id}::uuid`
        : input.recordType === 'person'
          ? sql`and e.person_id = ${id}::uuid`
          : // A visit has no estimate of its own: an estimate is a lead's, not a booking's.
            sql`and false`;
    const invoiceWhere =
      input.recordType === 'lead'
        ? sql`and i.lead_id = ${id}::uuid`
        : input.recordType === 'person'
          ? sql`and i.person_id = ${id}::uuid`
          : sql`and i.attendee_id in (select a.id from app.appointment_attendees a
                where a.workspace_id = ${ws} and a.appointment_id = ${id}::uuid)`;
    const estimates = await rows<EstimateRow>(
      ctx.tx,
      sql`${estimateSelect}
          where e.workspace_id = ${ws} ${estimateWhere} ${estimateMemberClause(ctx)}
          order by e.created_at desc, e.id desc limit 50`,
    );
    const invoices = await rows<InvoiceRow>(
      ctx.tx,
      sql`${invoiceSelect}
          where i.workspace_id = ${ws} ${invoiceWhere} ${invoiceMemberClause(ctx)}
          order by i.created_at desc, i.id desc limit 50`,
    );
    // Plans are owners' and admins' business, like the accounts they bill through.
    const plans = isMember(ctx)
      ? []
      : await rows<SubscriptionRow>(
          ctx.tx,
          sql`${subscriptionSelect}
              where s.workspace_id = ${ws}
                ${
                  input.recordType === 'lead'
                    ? sql`and s.lead_id = ${id}::uuid`
                    : input.recordType === 'person'
                      ? sql`and s.person_id = ${id}::uuid`
                      : sql`and false`
                }
              order by s.created_at desc, s.id desc limit 50`,
        );
    const now = Date.now();
    const tz = await workspaceTimezone(ctx.tx, ws);
    const live = invoices.filter((i) => i.status !== 'void' && i.status !== 'draft');
    return {
      estimates: estimates.map((r) => estimateOut(r, now, tz)),
      invoices: invoices.map((r) => invoiceOut(r, now, tz)),
      subscriptions: plans.map(subscriptionOut),
      balanceCents: live.reduce((sum, i) => sum + Number(i.balance_cents), 0),
      collectedCents: live.reduce(
        (sum, i) => sum + Number(i.amount_paid_cents) - Number(i.amount_refunded_cents),
        0,
      ),
      quotedCents: estimates
        .filter((e) => e.status === 'sent')
        .reduce((sum, e) => sum + Number(e.total_cents), 0),
    };
  },
});

// ---------- settings ----------

export const moneySettingsGet = defineQuery({
  name: 'money.settings',
  description:
    'The money settings, every default filled in: the sales tax and what it is called, numbering with a live preview of the next number, terms and notes, how long an estimate stays good, the deposit and the reminders.',
  input: MoneySettingsGetInput,
  output: MoneySettingsGetOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  async handler(ctx) {
    const ws = ctx.scope.workspaceId!;
    const [w] = await rows<{ settings: Record<string, unknown> | null }>(
      ctx.tx,
      sql`select settings from app.workspaces where id = ${ws}`,
    );
    const settings = moneySettingsOf(w?.settings ?? null);
    // The counter row is the authority while a document is being sent; settings are the editable view of it.
    const counters = await countersOf(ctx.tx, ws);
    const preview = (kind: DocumentKind) =>
      numberPreview(counters.get(kind) ?? settings.numbering[kind]);
    return {
      settings,
      nextEstimateNumber: preview('estimate'),
      nextInvoiceNumber: preview('invoice'),
    };
  },
});

/** A document a member may not see does not exist for them: never a 403 that admits it is there. */
function notThere(what: 'estimate' | 'invoice' | 'plan'): HfosError {
  return HfosError.notFound(
    `That ${what} isn’t there anymore, or it isn’t one you can see. Refresh and try again.`,
  );
}
