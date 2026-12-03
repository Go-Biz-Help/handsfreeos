'use client';
/**
 * The Add-ons page (0108): what this business has added to HandsFreeOS and where each one stands, what it could
 * add, and what's coming. Owners and admins (`addons.manage`) install, turn on and off and uninstall; only owners
 * (`addons.purge`) delete an add-on's data, after typing its name (the owner's decisions, 2026-09-28).
 *
 * Everything shown comes from the page's one look-up (`addon.list`), handed down again whenever the page is read
 * again: after this person's own moves, when a teammate or the worker moves an add-on (the shell reads the page
 * again on every `addon` event), and every few seconds while one is on its way somewhere, in case the live channel
 * is down. The words for states, moves and checks are the ones the phone uses (`@hfos/core`'s add-on words).
 */
import {
  ADDON_BILLING_WORDS as B,
  ADDON_CATALOG,
  ADDON_PAGE_WORDS,
  addonBlockedWords,
  addonMovedLine,
  addonMovesFor,
  addonOffer,
  addonOfferNote,
  addonStandingLine,
  addonStartWords,
  addonStopsAt,
  type AddonManifest,
  type AddonOffer,
  type AddonPeriod,
  type AddonStanding,
  findAddon,
  isBusyState,
  isInstalledState,
  type InstallationState,
  type LifecycleAction,
} from '@hfos/core';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { addonPageItems, menuAddons } from '@/components/shell/nav-links';
import { useWorkspaceShell } from '@/components/shell/workspace-shell';
import { EmptyState } from '@/components/ui/empty-state';
import { apiBrowser, ApiError, errorMessage, unwrap } from '@/lib/api/client';
import { fieldErrors } from '@/lib/api/field-errors';
import { Badge } from '@/components/ui/badge';
import type { AddonList, AddonRoadmap, InstalledAddon } from '@/lib/api/types';
import { AddonCard, type CardBilling, type CardCapability } from './addon-card';
import { AddonSettingsSheet, hasSettings } from './addon-settings-sheet';
import {
  AskMoveDialog,
  ConfirmMoveDialog,
  StartPayingDialog,
  type MakeMove,
  type MoveTarget,
  type StartTarget,
  type TakingBilling,
  type TakingTarget,
} from './move-dialogs';
import { PlannedList } from './planned-list';
import { addonName } from './words';

/** The rules a move comes back with when other add-ons have to move with it: asked about, then sent again. */
const ASK_RULES: ReadonlySet<string> = new Set(['addon_needs', 'addon_required_by']);
/** The rules adding a paid add-on comes back with, said in its dialog: no card yet, or not this person's to pay. */
const START_RULES: ReadonlySet<string> = new Set(['addon_needs_card', 'addon_billing_not_yours']);

/** A paid add-on's standing as the turn-off question needs it: whether it can run to the end of what's paid. */
function takingBilling(standing: AddonStanding | undefined): TakingBilling | null {
  if (!standing || (standing.kind !== 'trial' && standing.kind !== 'paid')) return null;
  return { kind: standing.kind, stopsAt: addonStopsAt(standing) };
}
const W = ADDON_PAGE_WORDS;
const sectionTitle = 'text-lg font-semibold leading-[1.3] tracking-[-0.005em]';

/** The add-ons a refusal asks about (`details.addons`). */
const askedAbout = (details: unknown): string[] => {
  const addons = (details as { addons?: unknown } | null)?.addons;
  return Array.isArray(addons) ? addons.filter((a): a is string => typeof a === 'string') : [];
};

/** A move's request: one path per move, all taking the same body. */
function send(
  action: Exclude<LifecycleAction, 'purge'>,
  body: { workspaceId: string; addonId: string; include: string[] },
  period?: AddonPeriod,
) {
  const api = apiBrowser();
  switch (action) {
    case 'install':
      return api.POST('/v1/commands/addon.install', { body: { ...body, period } });
    case 'enable':
      return api.POST('/v1/commands/addon.enable', { body: { ...body, period } });
    case 'disable':
      return api.POST('/v1/commands/addon.disable', { body });
    case 'uninstall':
      return api.POST('/v1/commands/addon.uninstall', { body });
  }
}

function Section({
  title,
  description,
  testId,
  children,
}: {
  title: string;
  description?: ReactNode;
  testId: string;
  children: ReactNode;
}) {
  const id = `${testId}-title`;
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id} data-testid={testId}>
      <div>
        <h2 id={id} className={sectionTitle}>
          {title}
        </h2>
        {description ? (
          <p className="mt-1 max-w-[70ch] text-[13px] text-text-2">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function AddonsSettings({
  workspaceId,
  list,
  roadmap,
  canPurge,
  focus,
}: {
  workspaceId: string;
  list: AddonList;
  /** What's coming soon, and the planned add-ons up for a vote (0109). */
  roadmap: AddonRoadmap;
  /** Only owners delete an add-on's data (`addons.purge`). */
  canPurge: boolean;
  /** An add-on to bring into view (`?addon=`, from Home's suggestion). */
  focus: string | null;
}) {
  const router = useRouter();
  const { addons: running, permissions } = useWorkspaceShell();
  const [pending, setPending] = useState<{ addonId: string; action: LifecycleAction } | null>(null);
  const [confirm, setConfirm] = useState<TakingTarget | null>(null);
  // Adding a paid add-on, or turning one back on, asks first what it costs (20261027028500).
  const [starting, setStarting] = useState<StartTarget | null>(null);
  // Monthly or yearly, as picked in that dialog: kept by add-on, so it still goes when the move is sent again with
  // the add-ons it needs.
  const periodFor = useRef<Record<string, AddonPeriod>>({});
  const [keeping, setKeeping] = useState<string | null>(null);
  const usageHref = `/app/w/${workspaceId}/settings/usage`;
  const canPay = permissions.includes('money.manage');
  const [ask, setAsk] = useState<
    (MoveTarget & { action: LifecycleAction; include: string[]; message: string }) | null
  >(null);
  const [settingsOf, setSettingsOf] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(focus);

  const stateOf = (id: string): InstallationState | null =>
    list.installed.find((i) => i.addonId === id)?.state ?? null;
  /** What an add-on costs and where this business stands paying for it, from whichever list has it. */
  const billingRow = (id: string) =>
    list.installed.find((i) => i.addonId === id) ?? list.catalog.find((c) => c.addonId === id);
  // What the server says this business could add now (available, free, and everything it needs can come too).
  const installable = new Set(list.capabilities.installable.map((c) => c.provider));
  const installedIds = new Set(list.installed.map((i) => i.addonId));
  const here = [...list.installed].sort(
    (a, b) =>
      Number(!isInstalledState(a.state)) - Number(!isInstalledState(b.state)) ||
      a.name.localeCompare(b.name),
  );
  // Available ones, and any HandsFreeOS handed this business to try while it's being built.
  const toAdd = list.catalog.filter(
    (c) => (c.status === 'available' || c.testing) && !installedIds.has(c.addonId),
  );
  const testing = new Set(list.catalog.filter((c) => c.testing).map((c) => c.addonId));
  // Picked and being built (0109): what won a week's vote, or what HandsFreeOS chose.
  const coming = roadmap.comingSoon.filter((c) => !installedIds.has(c.addonId));
  const moving = list.installed.some((i) => isBusyState(i.state));
  const pages = addonPageItems(workspaceId, permissions, menuAddons(running));

  // Installing, uninstalling and deleting finish on their own within seconds: check again every few, in case the
  // live channel is down (it usually gets there first).
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [moving, router]);

  // Opened from Home's suggestion: bring that add-on into view and mark it for a few seconds.
  useEffect(() => {
    if (!focus) return;
    document
      .getElementById(`addon-${focus}`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const timer = setTimeout(() => setHighlight(null), 4000);
    return () => clearTimeout(timer);
  }, [focus]);

  /** Why one that's available and free can't be added now, when what it needs says so. */
  const blockedBy = (m: AddonManifest | undefined, offer: AddonOffer | null) =>
    offer === 'blocked' && m
      ? addonBlockedWords(ADDON_CATALOG, m, stateOf, (id) => installable.has(id))
      : null;

  /** What each of an add-on's capabilities is: its manifest's words, or the server's for one this build lacks. */
  const capabilitiesOf = (id: string): CardCapability[] => {
    const m = findAddon(ADDON_CATALOG, id);
    if (m)
      return m.capabilities.map((c) => ({ id: c.id, label: c.label, description: c.description }));
    const { current, restricted, turnedOff, installable: canAdd, planned } = list.capabilities;
    return [...current, ...restricted, ...turnedOff, ...canAdd, ...planned].filter(
      (c) => c.provider === id,
    );
  };

  const move: MakeMove = async (target, action, include, confirmName) => {
    setPending({ addonId: target.addonId, action });
    try {
      const out =
        action === 'purge'
          ? unwrap(
              await apiBrowser().POST('/v1/commands/addon.purge', {
                body: { workspaceId, addonId: target.addonId, confirmName: confirmName ?? '' },
              }),
            )
          : unwrap(
              await send(
                action,
                { workspaceId, addonId: target.addonId, include: [...include] },
                action === 'install' || action === 'enable'
                  ? periodFor.current[target.addonId]
                  : undefined,
              ),
            );
      setConfirm(null);
      setAsk(null);
      setStarting(null);
      const said = addonMovedLine(target.addonId, target.name, action, out.moved, addonName);
      if (said) toast.success(said);
      router.refresh();
      return null;
    } catch (e) {
      // "…needs Property Management. Turn it on too?": asked once, then sent again with the ones agreed to.
      if (e instanceof ApiError && e.rule && ASK_RULES.has(e.rule)) {
        setConfirm(null);
        setStarting(null);
        setAsk({
          ...target,
          action,
          include: [...new Set([...include, ...askedAbout(e.details)])],
          message: e.message,
        });
        return null;
      }
      // No card yet, or not this person's to pay for: said in the dialog that asked, which stays open.
      if (starting && e instanceof ApiError && e.rule && START_RULES.has(e.rule)) {
        setStarting({
          ...starting,
          problem: { message: e.message, needsCard: e.rule === 'addon_needs_card' },
        });
        return null;
      }
      // The name typed didn't match: said under the field, where it was typed.
      if (action === 'purge' && e instanceof ApiError && e.code === 'validation')
        return fieldErrors(e)['confirmName'] ?? errorMessage(e);
      toast.error(errorMessage(e));
      setConfirm(null);
      setAsk(null);
      setStarting(null);
      // It may have moved since the page was drawn (busy, already installed, turned off): show where it is now.
      router.refresh();
      return null;
    } finally {
      setPending(null);
    }
  };

  function start(target: MoveTarget, action: LifecycleAction) {
    const row = billingRow(target.addonId);
    // Taking something away is confirmed first, with what else it would change, and for a paid add-on whether it
    // can run to the end of what's paid.
    if (action === 'disable' || action === 'uninstall' || action === 'purge') {
      setConfirm({ ...target, action, billing: takingBilling(row?.standing) });
      return;
    }
    // Adding a paid one that isn't given free, or turning it back on: what it costs is asked about first, and
    // monthly or yearly when it has a yearly price.
    if ((action === 'install' || action === 'enable') && row?.standing) {
      const price = row.price ?? null;
      if (addonStartWords(target.name, row.standing, price)) {
        periodFor.current[target.addonId] = 'month';
        setStarting({
          ...target,
          action,
          standing: row.standing,
          price,
          period: 'month',
          problem: null,
        });
        return;
      }
    }
    void move(target, action, []);
  }

  /** Turned off from the page while it's paid up or in its trial: it runs until then, then turns off on its own. */
  async function stopLater(target: MoveTarget) {
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/addon_billing.stop', {
          body: { workspaceId, addonId: target.addonId },
        }),
      );
      toast.success(B.stopped(target.name, out.stopAt));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setConfirm(null);
      router.refresh();
    }
  }

  /** Keep it: undo turning it off at the end of what's paid, or keep it paying after a gift ends. */
  async function keep(target: MoveTarget, afterGift: string | null) {
    setKeeping(target.addonId);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/addon_billing.keep', {
          body: { workspaceId, addonId: target.addonId },
        }),
      );
      toast.success(afterGift ? B.keptAfterGift(target.name, afterGift) : B.kept(target.name));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setKeeping(null);
      router.refresh();
    }
  }

  /** A paid add-on's line on its card, with Keep it where it applies (only for someone who manages money). */
  const billingOf = (
    target: MoveTarget,
    row: { price: AddonList['catalog'][number]['price']; standing: AddonStanding },
    on: boolean,
  ): CardBilling | null => {
    const { standing } = row;
    const line = addonStandingLine(standing, row.price ?? null);
    const giftEnding =
      standing.kind === 'gift' &&
      !!standing.until &&
      !standing.keepsAfter &&
      standing.priceCents !== null &&
      on
        ? standing
        : null;
    const stopping = (standing.kind === 'trial' || standing.kind === 'paid') && !!standing.stopAt;
    const keepIt =
      canPay && (giftEnding || stopping)
        ? {
            label:
              giftEnding && giftEnding.priceCents !== null
                ? B.keepAfterGift(giftEnding.priceCents)
                : B.keep,
            busy: keeping === target.addonId,
            onClick: () => void keep(target, giftEnding?.until ?? null),
          }
        : null;
    if (!line && !keepIt) return null;
    return { line, pastDue: standing.kind === 'past_due', usageHref, keep: keepIt };
  };

  // An add-on's settings are open only while it's on: they close when it's turned off, and stay closed after.
  const settingsAddon =
    settingsOf && stateOf(settingsOf) === 'enabled' && running.includes(settingsOf)
      ? (findAddon(ADDON_CATALOG, settingsOf) ?? null)
      : null;
  useEffect(() => {
    if (settingsOf && !settingsAddon) setSettingsOf(null);
  }, [settingsOf, settingsAddon]);

  const installedCard = (i: InstalledAddon) => {
    const m = findAddon(ADDON_CATALOG, i.addonId);
    const on = i.running;
    const canInstall = installable.has(i.addonId);
    const target = { addonId: i.addonId, name: i.name };
    const first = on ? pages.find((p) => p.key.startsWith(`addon:${i.addonId}:`)) : undefined;
    // Removed: how it could come back when that isn't Install (a retired one says so on its card).
    const offer = addonOffer(i.state, m, i.status, canInstall);
    const note = i.retired ? null : addonOfferNote(offer, blockedBy(m, offer));
    return (
      <li key={i.addonId}>
        <AddonCard
          addonId={i.addonId}
          name={i.name}
          summary={i.summary}
          manifest={m}
          capabilities={capabilitiesOf(i.addonId)}
          place="installed"
          installed={i}
          moves={addonMovesFor(i.state, {
            manage: true,
            purge: canPurge,
            installable: canInstall,
            retired: i.retired,
          })}
          pending={pending?.addonId === i.addonId ? pending.action : null}
          running={on}
          highlight={highlight === i.addonId}
          open={first?.href ?? null}
          onMove={(action) => start(target, action)}
          onSettings={
            m && on && i.state === 'enabled' && hasSettings(m)
              ? () => setSettingsOf(i.addonId)
              : undefined
          }
          note={note}
          testing={testing.has(i.addonId)}
          billing={billingOf(target, i, on && i.state === 'enabled')}
        />
      </li>
    );
  };

  const availableCard = (c: AddonList['catalog'][number]) => {
    const m = findAddon(ADDON_CATALOG, c.addonId);
    const canInstall = installable.has(c.addonId);
    const offer = addonOffer(null, m, c.status, canInstall);
    const note = addonOfferNote(offer, blockedBy(m, offer));
    return (
      <li key={c.addonId}>
        <AddonCard
          addonId={c.addonId}
          name={c.name}
          summary={c.summary}
          manifest={m}
          capabilities={capabilitiesOf(c.addonId)}
          place="available"
          installed={null}
          moves={canInstall ? ['install'] : []}
          pending={pending?.addonId === c.addonId ? pending.action : null}
          running={false}
          highlight={highlight === c.addonId}
          open={null}
          onMove={(action) => start({ addonId: c.addonId, name: c.name }, action)}
          note={note}
          testing={c.testing}
          billing={billingOf({ addonId: c.addonId, name: c.name }, c, false)}
          badge={c.badge}
        />
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-7" data-testid="addons-settings">
      <p className="max-w-[80ch] text-[13.5px] text-text-2">{W.intro}</p>

      <Section title={W.inBusiness} testId="addons-installed">
        {here.length ? (
          <ul className="flex flex-col gap-3">{here.map(installedCard)}</ul>
        ) : (
          <div data-testid="addons-installed-empty">
            <EmptyState title={W.noneHereTitle} dashed>
              {W.noneHere}
            </EmptyState>
          </div>
        )}
      </Section>

      <Section
        title={W.available}
        description={toAdd.length ? W.availableDetail : undefined}
        testId="addons-available"
      >
        {toAdd.length ? (
          <ul className="flex flex-col gap-3">{toAdd.map(availableCard)}</ul>
        ) : (
          <div data-testid="addons-available-empty">
            <EmptyState title={W.noneToAddTitle} dashed>
              {W.noneToAdd}
            </EmptyState>
          </div>
        )}
      </Section>

      {coming.length ? (
        <Section title={W.comingSoon} description={W.comingSoonDetail} testId="addons-coming-soon">
          <ul className="flex flex-col gap-3">
            {coming.map((c) => (
              <li
                key={c.addonId}
                id={`addon-${c.addonId}`}
                className={
                  'flex flex-col gap-1.5 rounded-card border bg-card p-4 transition-colors ' +
                  (highlight === c.addonId ? 'border-accent' : 'border-border')
                }
                data-testid={`coming-soon-${c.addonId}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-semibold">{c.name}</h3>
                  <Badge variant="accent">{W.comingSoon}</Badge>
                  {c.voted ? <Badge variant="ok">{W.comingSoonVoted}</Badge> : null}
                </div>
                <p className="text-[13.5px] leading-relaxed text-text-2">{c.summary}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {roadmap.planned.length ? (
        <Section title={W.vote} description={W.voteDetail} testId="addons-vote">
          <PlannedList workspaceId={workspaceId} planned={roadmap.planned} />
        </Section>
      ) : null}

      <ConfirmMoveDialog
        workspaceId={workspaceId}
        target={confirm}
        busy={pending !== null}
        onClose={() => setConfirm(null)}
        onMove={move}
        onStopLater={stopLater}
      />
      <StartPayingDialog
        start={starting}
        usageHref={usageHref}
        busy={pending !== null}
        onClose={() => setStarting(null)}
        onPeriod={(period) => {
          if (!starting) return;
          periodFor.current[starting.addonId] = period;
          setStarting({ ...starting, period, problem: null });
        }}
        onMove={move}
      />
      <AskMoveDialog ask={ask} busy={pending !== null} onClose={() => setAsk(null)} onMove={move} />
      <AddonSettingsSheet
        workspaceId={workspaceId}
        addon={settingsAddon}
        onClose={() => setSettingsOf(null)}
        onTurnedOff={() => {
          setSettingsOf(null);
          router.refresh();
        }}
      />
    </div>
  );
}
