/**
 * Reading what a business has (server side): its installation rows, HandsFreeOS's overrides and grants, and the capability
 * context the pure rules in `./capabilities` and `./plan` work from. One query each, whatever the number of add-ons.
 */
import { rows, sql, type Tx } from '@hfos/db/client';
import type { CapabilityContext } from './capabilities';
import type { Catalog } from './graph';
import type { InstallationState } from './lifecycle';
import type { OverrideStatus } from './manifest';
import type { AddonGiftFacts, AddonOffers, AddonPeriod, AddonSubscriptionFacts } from './billing';
import type { AddonKept } from './words';

export interface InstallationRow {
  readonly addonId: string;
  readonly state: InstallationState;
  readonly installedVersion: string;
  readonly dataVersion: number;
  readonly settingsVersion: number;
  readonly generation: number;
  readonly settings: Record<string, unknown>;
  readonly flags: Record<string, boolean>;
  readonly changedAt: Date;
  readonly lastError: string | null;
  readonly verification: Record<string, unknown> | null;
}

/** Every add-on a business has ever installed, in whatever state (as the person, so row security applies). */
export async function loadInstallations(tx: Tx, workspaceId: string): Promise<InstallationRow[]> {
  const found = await rows<{
    addon_id: string;
    state: InstallationState;
    installed_version: string;
    data_version: number;
    settings_version: number;
    generation: number;
    settings: Record<string, unknown>;
    flags: Record<string, boolean>;
    changed_at: Date | string;
    last_error: string | null;
    verification: Record<string, unknown> | null;
  }>(
    tx,
    sql`select addon_id, state, installed_version, data_version, settings_version, generation, settings, flags,
          changed_at, last_error, verification
        from app.addon_installations where workspace_id = ${workspaceId} order by addon_id`,
  );
  return found.map((r) => ({
    addonId: r.addon_id,
    state: r.state,
    installedVersion: r.installed_version,
    dataVersion: r.data_version,
    settingsVersion: r.settings_version,
    generation: r.generation,
    settings: r.settings,
    flags: r.flags,
    changedAt: new Date(r.changed_at),
    lastError: r.last_error,
    verification: r.verification,
  }));
}

/** HandsFreeOS's overrides: add-ons switched off or deprecated everywhere. */
export async function loadOverrides(tx: Tx): Promise<Record<string, OverrideStatus>> {
  const found = await rows<{ addon_id: string; status: OverrideStatus }>(
    tx,
    sql`select addon_id, status from platform.addon_overrides`,
  );
  return Object.fromEntries(found.map((r) => [r.addon_id, r.status]));
}

/**
 * What staff set on Admin → Add-on prices for each add-on (`platform.addon_offers`, 20261027040200): its prices, trial,
 * sale, place in the list and badge. Anyone signed in may read them, and the worker.
 */
export async function loadAddonOffers(tx: Tx): Promise<AddonOffers> {
  const found = await rows<{
    addon_id: string;
    monthly_cents: number | null;
    yearly_cents: number | null;
    trial_days: number;
    sale_monthly_cents: number | null;
    sale_yearly_cents: number | null;
    sale_payments: number | null;
    sale_ends_at: Date | string | null;
    promoted: boolean;
    position: number;
    badge: string | null;
  }>(
    tx,
    sql`select addon_id, monthly_cents, yearly_cents, trial_days, sale_monthly_cents, sale_yearly_cents,
          sale_payments, sale_ends_at, promoted, position, badge
        from platform.addon_offers`,
  );
  return Object.fromEntries(
    found.map((r) => [
      r.addon_id,
      {
        monthlyCents: r.monthly_cents,
        yearlyCents: r.yearly_cents,
        trialDays: r.trial_days,
        sale:
          r.sale_monthly_cents !== null || r.sale_yearly_cents !== null
            ? {
                monthlyCents: r.sale_monthly_cents,
                yearlyCents: r.sale_yearly_cents,
                payments: r.sale_payments,
                endsAt: r.sale_ends_at ? new Date(r.sale_ends_at).toISOString() : null,
              }
            : null,
        promoted: r.promoted,
        position: r.position,
        badge: r.badge,
      },
    ]),
  );
}

/**
 * The add-ons whose AI HandsFreeOS lets look around and leave ideas (platform.addon_ai_switches, the add-on teamwork
 * plan's round 3). Every other add-on's AI is held: no row is off.
 */
export async function loadAiOn(tx: Tx): Promise<ReadonlySet<string>> {
  const found = await rows<{ addon_id: string }>(
    tx,
    sql`select addon_id from platform.addon_ai_switches where ai_on`,
  );
  return new Set(found.map((r) => r.addon_id));
}

/**
 * A practice business (Admin → Try onboarding, 20261027027500) is handed every add-on, the ones still being built
 * among them (the owner's pick 4a): `loadGrants` says so with this, and `capabilityContextOf` lists them all.
 */
export const EVERY_ADDON_GRANT = '*';

/**
 * The add-ons HandsFreeOS gives this business (`platform.addon_grants`): free, and installable while still being
 * built. A gift whose date has passed is left out (20261027028500). `EVERY_ADDON_GRANT` too for a practice business.
 */
export async function loadGrants(tx: Tx, workspaceId: string): Promise<string[]> {
  const found = await rows<{ addon_id: string }>(
    tx,
    sql`select addon_id from platform.addon_grants where workspace_id = ${workspaceId}::uuid
          and (free_until is null or free_until > now())
        union all
        select ${EVERY_ADDON_GRANT} where private.is_practice_workspace(${workspaceId}::uuid)
        order by addon_id`,
  );
  return found.map((r) => r.addon_id);
}

/** The add-ons running in one business (enabled, not switched off by HandsFreeOS). */
export async function loadActiveAddons(tx: Tx, workspaceId: string): Promise<string[]> {
  const [row] = await rows<{ ids: string[] }>(
    tx,
    sql`select private.active_addons(${workspaceId}::uuid) as ids`,
  );
  return row?.ids ?? [];
}

/** The context the capability sets and transition plans are worked out from. */
export function capabilityContextOf(
  catalog: Catalog,
  installations: readonly InstallationRow[],
  overrides: Readonly<Record<string, OverrideStatus>>,
  permissions: readonly string[] | null,
  grants: readonly string[] = [],
): CapabilityContext {
  return {
    catalog,
    installations: Object.fromEntries(installations.map((i) => [i.addonId, i.state])),
    overrides,
    permissions,
    grants: grants.includes(EVERY_ADDON_GRANT) ? catalog.map((m) => m.id) : grants,
  };
}

/**
 * What an add-on's records on hold keep in a business (round six, private.addon_holds), with what its records are
 * called. Records nobody holds any more (a hold lifted, a date passed) aren't counted.
 */
export async function loadKept(tx: Tx, workspaceId: string, addonId: string): Promise<AddonKept> {
  const [h] = await rows<{
    records: number;
    open_records: number;
    held_until: Date | string | null;
    legal: number;
    plural: string | null;
  }>(
    tx,
    sql`select h.records, h.open_records, h.held_until, h.legal,
          (select lower(t.plural) from app.custom_record_types t
           where t.workspace_id = ${workspaceId}::uuid and t.addon_id = ${addonId} and t.kept_to_team
           order by t.created_at limit 1) as plural
        from private.addon_holds(${workspaceId}::uuid, ${addonId}) h`,
  );
  return {
    records: Number(h?.records ?? 0),
    openRecords: Number(h?.open_records ?? 0),
    heldUntil: h?.held_until ? new Date(h.held_until).toISOString() : null,
    legal: Number(h?.legal ?? 0),
    plural: h?.plural ?? null,
  };
}

/** What a business pays for its add-ons, and the gifts HandsFreeOS gave it that haven't ended (20261027028500). */
export interface AddonBillingFacts {
  readonly subscriptions: Readonly<Record<string, AddonSubscriptionFacts>>;
  readonly gifts: Readonly<Record<string, AddonGiftFacts>>;
  /** A practice business is given every add-on (Admin → Try onboarding). */
  readonly everyGift: boolean;
}

const isoOrNull = (d: Date | string | null): string | null =>
  d ? new Date(d).toISOString() : null;

/** Reads `app.addon_subscriptions` and the gifts that haven't ended, as the person (row security applies). */
export async function loadAddonBilling(tx: Tx, workspaceId: string): Promise<AddonBillingFacts> {
  const [subs, gifts] = await Promise.all([
    rows<{
      addon_id: string;
      status: AddonSubscriptionFacts['status'];
      price_cents: number;
      trial_started_at: Date | string | null;
      trial_ends_at: Date | string | null;
      paid_through: Date | string | null;
      next_charge_at: Date | string | null;
      stop_at: Date | string | null;
      failed_at: Date | string | null;
      problem: string | null;
      next_retry_at: Date | string | null;
      period: AddonPeriod;
      special_cents: number | null;
      special_payments_left: number | null;
    }>(
      tx,
      sql`select addon_id, status, price_cents, trial_started_at, trial_ends_at, paid_through, next_charge_at,
            stop_at, failed_at, problem, next_retry_at, period, special_cents, special_payments_left
          from app.addon_subscriptions where workspace_id = ${workspaceId}::uuid`,
    ),
    rows<{ addon_id: string; free_until: Date | string | null; practice: boolean }>(
      tx,
      sql`select addon_id, free_until, false as practice from platform.addon_grants
          where workspace_id = ${workspaceId}::uuid and (free_until is null or free_until > now())
          union all
          select ${EVERY_ADDON_GRANT}, null, true where private.is_practice_workspace(${workspaceId}::uuid)`,
    ),
  ]);
  return {
    subscriptions: Object.fromEntries(
      subs.map((r) => [
        r.addon_id,
        {
          status: r.status,
          priceCents: r.price_cents,
          trialStartedAt: isoOrNull(r.trial_started_at),
          trialEndsAt: isoOrNull(r.trial_ends_at),
          paidThrough: isoOrNull(r.paid_through),
          nextChargeAt: isoOrNull(r.next_charge_at),
          stopAt: isoOrNull(r.stop_at),
          failedAt: isoOrNull(r.failed_at),
          problem: r.problem,
          nextRetryAt: isoOrNull(r.next_retry_at),
          period: r.period,
          specialCents: r.special_cents,
          specialPaymentsLeft: r.special_payments_left,
        },
      ]),
    ),
    gifts: Object.fromEntries(
      gifts.filter((g) => !g.practice).map((g) => [g.addon_id, { until: isoOrNull(g.free_until) }]),
    ),
    everyGift: gifts.some((g) => g.practice),
  };
}

/** The gift an add-on has here, if any: its own, or a practice business's (free for good). */
export const giftOf = (facts: AddonBillingFacts, addonId: string): AddonGiftFacts | null =>
  facts.gifts[addonId] ?? (facts.everyGift ? { until: null } : null);
