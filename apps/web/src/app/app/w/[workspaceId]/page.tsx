import {
  addDays,
  can,
  EmailSetupGetOutput,
  emailGuidedHomeOf,
  industryLabel,
  localInstant,
  onboardingSetupHomeOf,
  onboardingSetupOf,
} from '@hfos/core';
import Link from 'next/link';
import { Plus, UserPlus } from 'lucide-react';
import { ActionCenter } from '@/components/home/action-center';
import { ActionCenterIntro } from '@/components/home/action-center-intro';
import { AddonIdeasHomeCard } from '@/components/addons/ideas';
import { AddonNewsCard } from '@/components/home/addon-news';
import { AddonSuggestionCard } from '@/components/home/addon-suggestion';
import type { MemberOption } from '@/components/home/attention-context';
import { EmailSetupCard } from '@/components/home/email-setup-card';
import { GettingStarted } from '@/components/home/getting-started';
import { PageHeader } from '@/components/shell/page-header';
import { RoleBadge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  apiServer,
  getMe,
  getWorkspace,
  getWorkspaceShell,
  unwrap,
  unwrapPage,
} from '@/lib/api/server';
import { loadOnboarding } from '@/lib/onboarding';
import type { Members, Task } from '@/lib/api/types';
import { todayIn } from '@/lib/calendar/time';

/** Everyone an item can be assigned to: the workspace's members, and the organization's owners and admins. */
function memberOptions(m: Members): MemberOption[] {
  const out = new Map<string, MemberOption>();
  for (const x of m.members)
    out.set(x.userId, { id: x.userId, fullName: x.fullName || x.email, role: x.role });
  for (const x of m.organizationAdmins)
    if (!out.has(x.userId))
      out.set(x.userId, { id: x.userId, fullName: x.fullName || x.email, role: x.orgRole });
  return [...out.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export default async function WorkspaceHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { workspaceId } = await params;
  // The Assistant's cards link to one item: /app/w/<id>?item=<itemId>.
  const linked = (await searchParams)['item'];
  const { api, userId } = await apiServer();
  const workspace = getWorkspace(workspaceId);
  // What the Action Center shows, asked beside the rest and not after it: Home waited for everything above the
  // fold, then for these. Only the day's appointments wait, for the business's time zone. A brand-new business's
  // Home doesn't show them, and is none the slower for their being asked.
  const center = Promise.all([
    api.POST('/v1/queries/workspace.members', { body: { workspaceId } }).then((r) => unwrapPage(r)),
    workspace.then((w) => {
      // Today and tomorrow, for the Today card (an item carries its own appointment).
      const today = todayIn(w.workspace.timezone);
      const tomorrow = addDays(today, 1);
      return api
        .POST('/v1/queries/appointment.list', {
          body: {
            workspaceId,
            from: new Date(localInstant(today, '00:00', w.workspace.timezone)).toISOString(),
            to: new Date(localInstant(tomorrow, '24:00', w.workspace.timezone)).toISOString(),
          },
        })
        .then((r) => ({ today, tomorrow, items: unwrapPage(r).items }));
    }),
    api
      .POST('/v1/queries/task.list', {
        body: { workspaceId, scope: 'all', status: 'open', limit: 100 },
      })
      .then((r) => unwrap(r).items)
      .catch((): Task[] => []),
    api
      .POST('/v1/queries/ai_teammate.get', { body: { workspaceId } })
      .then((r) => r.data?.teammate?.name ?? null)
      .catch(() => null),
  ]);
  // Whichever way it goes, nothing is left failing unwatched.
  center.catch(() => undefined);
  const [me, got, summary, list, suggested, news, onboarding, email, ideas] = await Promise.all([
    getMe(),
    workspace,
    api.POST('/v1/queries/crm.summary', { body: { workspaceId } }).then((r) => unwrapPage(r)),
    api
      .POST('/v1/queries/attention.list', { body: { workspaceId, includeHandled: true } })
      .then((r) => unwrap(r))
      .catch(() => null),
    // Now and then an add-on that fits the business, for owners and admins only: nobody else is ever asked about
    // one (the owner's decision, 2026-09-28). A nicety: if it fails, Home carries on without it.
    workspace.then((w) =>
      can(w.workspace.permissions, 'addons.manage')
        ? api
            .POST('/v1/queries/addon.suggestion', { body: { workspaceId } })
            .then((r) => r.data?.suggestion ?? null)
            .catch(() => null)
        : null,
    ),
    // An add-on the business voted for is coming soon, or ready to add (0109): the same people, the same nicety.
    workspace.then((w) =>
      can(w.workspace.permissions, 'addons.manage')
        ? api
            .POST('/v1/queries/addon.news', { body: { workspaceId } })
            .then((r) => r.data?.news ?? null)
            .catch(() => null)
        : null,
    ),
    // Getting started: the person's guide, new business or not (Chris, 2026-09-29). A nicety too.
    loadOnboarding(api, workspaceId),
    // "Set up your business email" (the owner's 7a), for someone who can change it, outside the guided setup (which
    // asks it as its own stop): a business still sending from the address it was made with, a website name's records
    // on their way, or its mail still to bring in. A nicety too.
    workspace.then((w) => {
      const s = onboardingSetupHomeOf(
        onboardingSetupOf(w.workspace.settings as Record<string, unknown>),
        userId,
      );
      return can(w.workspace.permissions, 'channels.manage') && (s.finished || !s.started)
        ? api
            .POST('/v1/queries/email_setup.get', { body: { workspaceId } })
            .then((r) => emailGuidedHomeOf(EmailSetupGetOutput.parse(unwrap(r)).state))
            .catch(() => null)
        : null;
    }),
    // Ideas from add-ons' AIs (the add-on teamwork plan, round 2), for a business with an add-on on: the new ones this
    // person may see. A nicety too.
    getWorkspaceShell(workspaceId).then(({ current }) =>
      current.addons.length
        ? api
            .POST('/v1/queries/addon_idea.list', { body: { workspaceId, only: 'new', limit: 3 } })
            .then((r) => r.data?.ideas ?? [])
            .catch(() => [])
        : [],
    ),
  ]);
  const ws = got.workspace;
  const suggestion =
    suggested || news || email || ideas.length ? (
      <div className="flex flex-col gap-3">
        {ideas.length ? <AddonIdeasHomeCard workspaceId={ws.id} initial={ideas} /> : null}
        {email ? <EmailSetupCard workspaceId={ws.id} home={email} /> : null}
        {news ? <AddonNewsCard workspaceId={ws.id} news={news} /> : null}
        {suggested ? <AddonSuggestionCard workspaceId={ws.id} suggestion={suggested} /> : null}
      </div>
    ) : null;
  // Viewing as a teammate (20261018000100), Home greets them, as it would.
  const greeted = (await getWorkspaceShell(workspaceId)).teammateView?.person ?? me.user;
  const firstName = (greeted.fullName || greeted.email).split(/\s+/)[0];
  const canInvite = can(ws.permissions, 'members.invite');
  // The guided setup, which Getting started points at until it's finished: for the owner of a business their
  // agency set up, until they check it and finish their part.
  const setup = onboardingSetupHomeOf(
    onboardingSetupOf(ws.settings as Record<string, unknown>),
    userId,
  );
  const guide = onboarding ? (
    <GettingStarted
      workspaceId={ws.id}
      status={onboarding}
      permissions={ws.permissions}
      compact={false}
      setup={setup}
    />
  ) : null;
  // A brand-new business's Home says what it will become: no customers, and nothing needing attention. Someone
  // texting a number nobody has added to Contacts still belongs on the Action Center.
  const brandNew =
    summary.people + summary.companies === 0 &&
    (list?.counts.total ?? 0) === 0 &&
    (list?.handledToday ?? 0) === 0;

  if (brandNew)
    return (
      <>
        <PageHeader
          title={`Welcome back, ${firstName}`}
          description={`${ws.name} · ${industryLabel(ws.industry)} · ${ws.timezone}`}
          actions={
            // One primary button on a page: while the guide shows, its next step is it.
            <ButtonLink
              href={`/app/w/${ws.id}/customers`}
              variant={onboarding?.view.show ? 'secondary' : 'primary'}
            >
              <Plus className="h-[18px] w-[18px]" strokeWidth={1.5} />
              Add person
            </ButtonLink>
          }
        />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="flex flex-col gap-5 lg:col-span-2">
            {guide}
            <ActionCenterIntro
              workspaceId={ws.id}
              canImport={can(ws.permissions, 'records.import')}
            />
          </div>
          <div className="flex flex-col gap-5">
            <Card className="p-5">
              <div className="mb-3.5 flex items-center justify-between">
                <h3 className="text-[15px] font-semibold">Workspace</h3>
                <RoleBadge role={ws.role} />
              </div>
              <dl className="flex flex-col gap-2.5 text-[13px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-text-2">Business</dt>
                  <dd className="font-medium">{ws.name}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-text-2">Industry</dt>
                  <dd className="font-medium">{industryLabel(ws.industry)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-text-2">Time zone</dt>
                  <dd className="font-medium">{ws.timezone}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-text-2">People</dt>
                  <dd className="font-medium">
                    {got.counts.members} member{got.counts.members === 1 ? '' : 's'}
                    {got.counts.pendingInvitations
                      ? ` · ${got.counts.pendingInvitations} invited`
                      : ''}
                  </dd>
                </div>
              </dl>
              <div className="my-4 h-px bg-border" />
              <Link
                href={`/app/w/${ws.id}/members`}
                className="text-[13px] font-medium text-accent-text hover:underline"
              >
                Manage members
              </Link>
              {canInvite ? (
                <>
                  <span className="mx-2 text-text-3">·</span>
                  <Link
                    href={`/app/w/${ws.id}/members?invite=1`}
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    <UserPlus className="mr-1 inline h-3.5 w-3.5" strokeWidth={1.5} />
                    Invite
                  </Link>
                </>
              ) : null}
            </Card>
            {suggestion}
          </div>
        </div>
      </>
    );

  const now = new Date();
  const hour = Number(
    now.toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: ws.timezone }),
  );
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const dateLabel = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: ws.timezone,
  });
  const [members, { today: todayDate, tomorrow, items: appointments }, tasks, teammateName] =
    await center;

  return (
    <ActionCenter
      workspaceId={ws.id}
      timeZone={ws.timezone}
      myUserId={userId}
      greeting={`${greeting}, ${firstName}`}
      dateLabel={dateLabel}
      initial={list}
      members={memberOptions(members)}
      teammateName={teammateName}
      appointments={appointments}
      tasks={tasks}
      today={todayDate}
      tomorrow={tomorrow}
      newLeadHref={`/app/w/${ws.id}/pipeline`}
      highlightItem={typeof linked === 'string' ? linked : null}
      suggestion={suggestion}
      guide={
        onboarding ? (
          <GettingStarted
            workspaceId={ws.id}
            status={onboarding}
            permissions={ws.permissions}
            compact
            setup={setup}
          />
        ) : null
      }
    />
  );
}
