/**
 * Installing, turning on and off, uninstalling and permanently deleting an add-on's data, and saving its settings
 * (0108, docs/addon-architecture.md).
 *
 * Each move is planned first from the catalogue (`planTransition`): an add-on can't be installed unless it is
 * available here, and a move that would break a required dependency is refused with the other add-ons to ask about
 * (`addon_needs`, `addon_required_by`) until the person agrees to move them too (`include`) — the owner's decision
 * (2026-09-28): offer to turn off both, never remove silently. Then each move goes through private.addon_move, which
 * checks it again in the database, and emits its event. The slow part (seeding its kinds of records, releasing what
 * it holds outside, deleting data) is the worker's, which answers the event (apps/worker/src/addons).
 *
 * Made by a factory over a catalogue, so the tests can run the real commands over a made-up catalogue; the registry's
 * are made over the real one (`ADDON_CATALOG`).
 */
import { rows, sql } from '@hfos/db/client';
import { addonSuggestionDismissals, addonUserSettings } from '@hfos/db/schema';
import { HfosError } from '../errors';
import { findAddon, type Catalog } from '../addons/graph';
import type { LifecycleAction } from '../addons/lifecycle';
import {
  capabilityContextOf,
  loadAddonOffers,
  loadGrants,
  loadInstallations,
  loadKept,
  loadOverrides,
} from '../addons/load';
import { addonDataHeldMessage } from '../addons/words';
import { addonPriceOf, addonStartTerms, type AddonPeriod } from '../addons/billing';
import { grantedHere } from '../addons/capabilities';
import type { AddonManifest } from '../addons/manifest';
import { addonSettingsShapes, type AddonServerModule } from '../addons/server';
import { planTransition } from '../addons/plan';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import type { CommandContext } from '../kernel/types';
import {
  AddonMoveInput,
  AddonMoveOutput,
  AddonPurgeInput,
  AddonSaveMySettingsInput,
  AddonSaveSettingsInput,
  AddonSettingsSaved,
  AddonSuggestionDismissInput,
  AddonSuggestionDismissOutput,
} from '../schemas/addon';
import type { z } from 'zod';

/** The event each move emits. The worker finishes installing, uninstalling and purging, and says so itself. */
export const ADDON_MOVE_EVENTS: Readonly<Record<LifecycleAction, string>> = {
  install: 'addon.install_started',
  enable: 'addon.enabled',
  disable: 'addon.disabled',
  uninstall: 'addon.uninstall_started',
  purge: 'addon.purge_started',
};

type Moved = z.input<typeof AddonMoveOutput>['moved'][number];

/**
 * Plans a move and makes it, with every other move it needs that the person agreed to, in order. `agreed` runs once
 * the plan stands, before anything moves (deleting data checks the name typed there, so a move that can't be made
 * says why first).
 */
async function makeMoves(
  ctx: CommandContext,
  catalog: Catalog,
  addonId: string,
  action: LifecycleAction,
  include: readonly string[],
  agreed?: () => void | Promise<void>,
  period: AddonPeriod = 'month',
): Promise<{ moved: Moved[] }> {
  const workspaceId = ctx.scope.workspaceId!;
  const [installations, overrides, grants, offers] = await Promise.all([
    loadInstallations(ctx.tx, workspaceId),
    loadOverrides(ctx.tx),
    loadGrants(ctx.tx, workspaceId),
    loadAddonOffers(ctx.tx),
  ]);
  const cctx = capabilityContextOf(
    catalog,
    installations,
    overrides,
    ctx.scope.workspacePermissions ?? [],
    grants,
  );
  const plan = planTransition(cctx, addonId, action, include);
  if (plan.kind === 'already') return { moved: [] };
  if (plan.kind === 'refused')
    throw HfosError.rule(plan.rule, plan.rule === 'addon_unknown' ? 404 : 409, plan.message);
  if (plan.kind === 'needs')
    throw new HfosError('rule_violation', 409, plan.message, { addons: plan.addons }, plan.rule);
  await agreed?.();
  // A paid add-on coming on starts its trial or its monthly charge, unless HandsFreeOS gives it free; one going off
  // stops charging (20261027028500). Adding one spends money, so it's for whoever manages money here.
  const priceOf = (mv: (typeof plan.moves)[number]) =>
    (mv.action === 'install' || mv.action === 'enable') && !grantedHere(cctx, mv.addonId)
      ? addonPriceOf(findAddon(catalog, mv.addonId), offers)
      : null;
  // Monthly or yearly is the person's pick for the add-on they asked for; any it brings along go monthly.
  const periodOf = (mv: (typeof plan.moves)[number]): AddonPeriod =>
    mv.addonId === addonId ? period : 'month';
  if (
    plan.moves.some((mv) => priceOf(mv)) &&
    !(ctx.scope.workspacePermissions ?? []).includes('money.manage')
  )
    throw HfosError.forbidden(
      'Only someone who manages money in this business can add a paid add-on. Ask an owner to give you that in Settings → Permissions, or to add it for you.',
      'addon_billing_not_yours',
    );
  const moved: Moved[] = [];
  for (const mv of plan.moves) {
    // Undefined only for a retired add-on on its way out, whose versions matter to nothing but installing.
    const m = findAddon(catalog, mv.addonId);
    const price = priceOf(mv);
    const terms = price ? addonStartTerms(price, periodOf(mv)) : null;
    if (price && !terms)
      throw HfosError.rule(
        'addon_no_yearly',
        409,
        `${m?.name ?? mv.addonId} is sold monthly only. Pick monthly to add it.`,
      );
    if (price && terms) {
      const [started] = await rows<{
        status: string;
        trial_ends_at: Date | string | null;
        next_charge_at: Date | string | null;
        charge_now: boolean;
      }>(
        ctx.tx,
        sql`select * from private.addon_billing_start(${workspaceId}::uuid, ${mv.addonId},
              ${terms.priceCents}::integer, ${price.trialDays}::integer, ${periodOf(mv)}::text,
              ${terms.specialCents}::integer, ${terms.specialPayments}::integer)`,
      );
      if (started)
        await ctx.emit({
          type: 'addon_billing.started',
          entityType: 'addon',
          payload: {
            addonId: mv.addonId,
            name: m?.name ?? mv.addonId,
            status: started.status,
            trialEndsAt: started.trial_ends_at
              ? new Date(started.trial_ends_at).toISOString()
              : null,
            nextChargeAt: started.next_charge_at
              ? new Date(started.next_charge_at).toISOString()
              : null,
            chargeNow: started.charge_now,
          },
        });
    }
    const [row] = await rows<{
      state: Moved['to'];
      generation: number;
      previous_state: Moved['from'];
    }>(
      ctx.tx,
      sql`select * from private.addon_move(${workspaceId}::uuid, ${mv.addonId}, ${mv.to},
            ${m?.version ?? null}::text, ${m?.dataVersion ?? null}::integer, ${m?.settings?.version ?? 1}::integer)`,
    );
    if (!row) throw HfosError.internal();
    if (mv.action === 'disable' || mv.action === 'uninstall')
      await ctx.tx.execute(
        sql`select private.addon_billing_stop(${workspaceId}::uuid, ${mv.addonId})`,
      );
    await ctx.emit({
      type: ADDON_MOVE_EVENTS[mv.action],
      entityType: 'addon',
      payload: {
        addonId: mv.addonId,
        name: m?.name ?? mv.addonId,
        version: m?.version ?? null,
        from: row.previous_state,
        to: row.state,
        generation: row.generation,
      },
    });
    moved.push({
      addonId: mv.addonId,
      action: mv.action,
      from: row.previous_state,
      to: row.state,
      generation: row.generation,
    });
  }
  return { moved };
}

const known = (catalog: Catalog, addonId: string): AddonManifest => {
  const m = findAddon(catalog, addonId);
  if (!m)
    throw HfosError.rule(
      'addon_unknown',
      404,
      'HandsFreeOS doesn’t have that add-on. Refresh Add-ons (at the bottom of the side menu) and pick one from the list.',
    );
  return m;
};

/** Settings belong to an add-on that is on: while it's off they're kept, and out of reach (hidden until it's back). */
async function assertOn(ctx: CommandContext, m: AddonManifest): Promise<void> {
  const [row] = await rows<{ ok: boolean }>(
    ctx.tx,
    sql`select private.addon_in_use(${ctx.scope.workspaceId!}::uuid, ${m.id}, false) as ok`,
  );
  if (!row?.ok) throw HfosError.addonInactive(m);
}

/** Checks settings against an add-on's schema, as a validation error the screen can show field by field. */
function checked(
  schema: z.ZodType | undefined,
  value: Record<string, unknown>,
  what: string,
  addonName: string,
): unknown {
  if (!schema)
    throw HfosError.validation(
      undefined,
      `${addonName} has no ${what} to save. Refresh the page and try again.`,
    );
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw HfosError.validation(
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  return parsed.data;
}

/**
 * The people a save newly picks for a setting that picks people (`settings.people`), each held to the permission it
 * needs: the first one who doesn't hold it here (an owner holds every one) is refused by name. Those picked before
 * stay as they are, so a save that changes something else still goes. When the person saving can't see who holds
 * what, it's left to the add-on, which only ever counts those who do.
 */
async function checkPeople(
  ctx: CommandContext,
  m: AddonManifest,
  settings: unknown,
): Promise<void> {
  const keys = Object.entries(m.settings?.people ?? {});
  if (!keys.length || !settings || typeof settings !== 'object') return;
  const ws = ctx.scope.workspaceId!;
  const [stored] = await rows<{ settings: Record<string, unknown> | null }>(
    ctx.tx,
    sql`select settings from app.addon_installations where workspace_id = ${ws}::uuid and addon_id = ${m.id}`,
  );
  const held = await rows<{ user_id: string; role: string; permissions: string[] | null }>(
    ctx.tx,
    sql`select user_id, role, permissions from private.workspace_member_permissions(${ws}::uuid)`,
  );
  if (!held.length) return;
  const ids = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
  for (const [key, need] of keys) {
    const before = new Set(ids(stored?.settings?.[key]));
    const may = new Set(
      held
        .filter((h) => h.role === 'owner' || (h.permissions ?? []).includes(need.permission))
        .map((h) => h.user_id),
    );
    const wrong = ids((settings as Record<string, unknown>)[key]).find(
      (id) => !before.has(id) && !may.has(id),
    );
    if (!wrong) continue;
    const [who] = await rows<{ name: string }>(
      ctx.tx,
      sql`select coalesce(nullif(btrim(full_name), ''), email::text) as name from app.users
          where id = ${wrong}::uuid`,
    );
    throw HfosError.rule(
      'addon_setting_person',
      409,
      `${who?.name ?? 'Someone not on this business’s team'} ${need.why}`,
    );
  }
}

/**
 * The lifecycle commands, over a catalogue. `modules` are the add-ons' server halves, where the shapes of their
 * settings are (`AddonServerModule.settings`): a save is checked against them, and refused for an add-on with none.
 */
export function addonLifecycleCommands(
  catalog: Catalog,
  modules: readonly Pick<AddonServerModule, 'manifest' | 'settings'>[],
) {
  const scope = (i: { workspaceId: string }) => ({
    kind: 'workspace' as const,
    workspaceId: i.workspaceId,
  });

  const install = defineCommand({
    name: 'addon.install',
    description:
      'Install an add-on in this business (and, with `include`, what it needs). It turns on once the worker has set it up. A paid one HandsFreeOS didn’t give free starts its free trial the first time (if it has one), or is charged to the default card from today, each month, or each year with `period: year` when it has a yearly price (the Add-ons page says its prices); it needs a card on Billing & Usage.',
    risk: 3,
    input: AddonMoveInput,
    output: AddonMoveOutput,
    permission: 'addons.manage',
    scope,
    emits: [ADDON_MOVE_EVENTS.install, ADDON_MOVE_EVENTS.enable, 'addon_billing.started'],
    handler: (ctx, input) =>
      makeMoves(ctx, catalog, input.addonId, 'install', input.include, undefined, input.period),
  });

  const enable = defineCommand({
    name: 'addon.enable',
    description:
      'Turn an installed add-on back on, with its data and settings as they were. A paid one HandsFreeOS didn’t give free starts paying again, monthly or (`period: year`) yearly when it has a yearly price; nothing more until what’s already paid runs out.',
    risk: 2,
    input: AddonMoveInput,
    output: AddonMoveOutput,
    permission: 'addons.manage',
    scope,
    emits: [ADDON_MOVE_EVENTS.enable, ADDON_MOVE_EVENTS.install, 'addon_billing.started'],
    handler: (ctx, input) =>
      makeMoves(ctx, catalog, input.addonId, 'enable', input.include, undefined, input.period),
  });

  const disable = defineCommand({
    name: 'addon.disable',
    description:
      'Turn an add-on off now: it stops, its screens and records are hidden, and its data and settings are kept. A paid one stops being charged, with no part refund; to let it run to the end of its trial or paid month instead, use addon_billing.stop.',
    risk: 2,
    input: AddonMoveInput,
    output: AddonMoveOutput,
    permission: 'addons.manage',
    scope,
    emits: [ADDON_MOVE_EVENTS.disable],
    handler: (ctx, input) => makeMoves(ctx, catalog, input.addonId, 'disable', input.include),
  });

  const uninstall = defineCommand({
    name: 'addon.uninstall',
    description:
      'Uninstall an add-on: it stops and lets go of what it holds outside HandsFreeOS; its data is kept until an owner deletes it.',
    risk: 3,
    input: AddonMoveInput,
    output: AddonMoveOutput,
    permission: 'addons.manage',
    scope,
    emits: [ADDON_MOVE_EVENTS.disable, ADDON_MOVE_EVENTS.uninstall],
    handler: (ctx, input) => makeMoves(ctx, catalog, input.addonId, 'uninstall', input.include),
  });

  const purge = defineCommand({
    name: 'addon.purge',
    description:
      'Permanently delete an uninstalled add-on’s data. Core records it touched stay; history keeps its lines without the details.',
    risk: 4,
    input: AddonPurgeInput,
    output: AddonMoveOutput,
    permission: 'addons.purge',
    scope,
    emits: [ADDON_MOVE_EVENTS.purge],
    async handler(ctx, input) {
      // A retired add-on (its code gone from HandsFreeOS) goes by its id, as `addon.list` names it.
      const name = findAddon(catalog, input.addonId)?.name ?? input.addonId;
      return makeMoves(ctx, catalog, input.addonId, 'purge', [], async () => {
        if (input.confirmName.trim().toLowerCase() !== name.trim().toLowerCase())
          throw HfosError.validation(
            [{ path: 'confirmName', message: `Type ${name} to confirm.` }],
            `Type ${name} to confirm.`,
          );
        // Records the business holds keep the add-on's data (round six); the database refuses it too.
        const held = addonDataHeldMessage(
          name,
          await loadKept(ctx.tx, ctx.scope.workspaceId!, input.addonId),
        );
        if (held) throw HfosError.rule('addon_data_held', 409, held);
      });
    },
  });

  const startFresh = defineCommand({
    name: 'addon.start_fresh',
    description:
      'Start an installed add-on fresh: permanently delete all of its data and install it again, empty, in one step. Core records it touched stay; history keeps its lines without the details.',
    risk: 4,
    input: AddonPurgeInput,
    output: AddonMoveOutput,
    permission: 'addons.purge',
    scope,
    emits: [ADDON_MOVE_EVENTS.uninstall],
    async handler(ctx, input) {
      const m = known(catalog, input.addonId);
      const [now] = await rows<{ state: string }>(
        ctx.tx,
        sql`select state from app.addon_installations
            where workspace_id = ${ctx.scope.workspaceId!}::uuid and addon_id = ${m.id}`,
      );
      if (now?.state !== 'enabled' && now?.state !== 'disabled')
        throw HfosError.rule(
          'addon_not_installed',
          409,
          `${m.name} isn’t installed here now, so there’s nothing to start fresh. Its data can be deleted, and it can be installed again, on Add-ons, at the bottom of the side menu.`,
        );
      // The moves an owner would make on Add-ons, one after another: uninstalled now, and marked, so the
      // worker deletes its data and installs it again (apps/worker/src/addons/reconcile.ts).
      const moved = await makeMoves(ctx, catalog, m.id, 'uninstall', [], async () => {
        if (input.confirmName.trim().toLowerCase() !== m.name.trim().toLowerCase())
          throw HfosError.validation(
            [{ path: 'confirmName', message: `Type ${m.name} to confirm.` }],
            `Type ${m.name} to confirm.`,
          );
        const held = addonDataHeldMessage(
          m.name,
          await loadKept(ctx.tx, ctx.scope.workspaceId!, m.id),
        );
        if (held) throw HfosError.rule('addon_data_held', 409, held);
      });
      await ctx.tx.execute(
        sql`select private.addon_start_fresh(${ctx.scope.workspaceId!}::uuid, ${m.id})`,
      );
      return moved;
    },
  });

  const saveSettings = defineCommand({
    name: 'addon.save_settings',
    description: 'Save an add-on’s settings and switches for this business.',
    risk: 2,
    input: AddonSaveSettingsInput,
    output: AddonSettingsSaved,
    // The add-on's own settings permission (its manifest's, else addons.manage), checked below and again in the
    // database: it isn't one fixed permission for every add-on.
    permission: null,
    scope,
    emits: ['addon.settings_saved'],
    async handler(ctx, input) {
      const m = known(catalog, input.addonId);
      await assertOn(ctx, m);
      const permission = m.settings?.permission ?? 'addons.manage';
      if (!(ctx.scope.workspacePermissions ?? []).includes(permission))
        throw HfosError.forbidden(
          `You don’t have permission to change ${m.name}’s settings. An owner of this business can give it to you in Settings → Permissions.`,
        );
      const settings =
        input.settings === undefined
          ? null
          : checked(
              addonSettingsShapes(modules, m.id).workspace,
              input.settings,
              'business settings',
              m.name,
            );
      await checkPeople(ctx, m, settings);
      const declared = m.settings?.flags ?? {};
      for (const key of Object.keys(input.flags ?? {}))
        if (!Object.hasOwn(declared, key))
          throw HfosError.validation(
            [{ path: `flags.${key}`, message: `${m.name} has no switch by that name.` }],
            `One of those switches isn’t part of ${m.name} anymore. Refresh the page and try again.`,
          );
      await rows(
        ctx.tx,
        sql`select private.save_addon_settings(${ctx.scope.workspaceId}::uuid, ${m.id}, ${permission},
              ${settings === null ? null : JSON.stringify(settings)}::jsonb, ${m.settings?.version ?? 1},
              ${input.flags === undefined ? null : JSON.stringify(input.flags)}::jsonb)`,
      );
      await ctx.emit({
        type: 'addon.settings_saved',
        entityType: 'addon',
        // Which parts changed, never their values: settings can hold anything the add-on keeps.
        payload: {
          addonId: m.id,
          settings: input.settings !== undefined,
          flags: Object.keys(input.flags ?? {}),
        },
      });
      return { addonId: m.id, saved: true as const };
    },
  });

  const saveMySettings = defineCommand({
    name: 'addon.save_my_settings',
    description: 'Save your own settings for an add-on.',
    risk: 1,
    input: AddonSaveMySettingsInput,
    output: AddonSettingsSaved,
    permission: 'workspace.read',
    scope,
    emits: [],
    async handler(ctx, input) {
      const m = known(catalog, input.addonId);
      await assertOn(ctx, m);
      const settings = checked(
        addonSettingsShapes(modules, m.id).user,
        input.settings,
        'personal settings',
        m.name,
      ) as Record<string, unknown>;
      if (ctx.actor.type !== 'human') throw HfosError.forbidden();
      // Row security keeps it to the person's own row, and only while the add-on runs here.
      await ctx.tx
        .insert(addonUserSettings)
        .values({
          workspaceId: ctx.scope.workspaceId!,
          userId: ctx.actor.userId,
          addonId: m.id,
          settings,
          settingsVersion: m.settings?.version ?? 1,
        })
        .onConflictDoUpdate({
          target: [
            addonUserSettings.workspaceId,
            addonUserSettings.userId,
            addonUserSettings.addonId,
          ],
          set: { settings, settingsVersion: m.settings?.version ?? 1 },
        });
      return { addonId: m.id, saved: true as const };
    },
  });

  const dismissSuggestion = defineCommand({
    name: 'addon.dismiss_suggestion',
    description:
      'Set aside an add-on Home suggested: not now (no suggestions for a while), or not interested in this one again.',
    risk: 0,
    input: AddonSuggestionDismissInput,
    output: AddonSuggestionDismissOutput,
    permission: 'workspace.read',
    scope,
    emits: [],
    async handler(ctx, input) {
      known(catalog, input.addonId);
      const decidedAt = new Date();
      // Row security keeps it to the person's own, in a business they work in.
      await ctx.tx
        .insert(addonSuggestionDismissals)
        .values({
          workspaceId: ctx.scope.workspaceId!,
          userId: requireHuman(ctx).userId,
          addonId: input.addonId,
          choice: input.choice,
          decidedAt,
        })
        .onConflictDoUpdate({
          target: [
            addonSuggestionDismissals.workspaceId,
            addonSuggestionDismissals.userId,
            addonSuggestionDismissals.addonId,
          ],
          set: { choice: input.choice, decidedAt },
        });
      return { addonId: input.addonId, choice: input.choice };
    },
  });

  return {
    install,
    enable,
    disable,
    uninstall,
    purge,
    startFresh,
    saveSettings,
    saveMySettings,
    dismissSuggestion,
  };
}
