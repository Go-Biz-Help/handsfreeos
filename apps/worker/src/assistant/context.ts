import {
  ADDON_CATALOG,
  ADDON_SERVER_MODULES,
  addonAiTools,
  addonDirectory,
  addonPlaces,
  addonPlacesText,
  approvalCustomerOf,
  approvalKind,
  approvalPreviewOf,
  askableAddonAis,
  assistantTools,
  ATTENTION_KIND_LABELS,
  briefFromProfile,
  deskSectionsFor,
  executeQuery,
  groundingRules,
  holds,
  isStaffPermission,
  loadAiOn,
  quoteData,
  registry,
  ROLE_LABELS,
  STAFF_ROLE_LABELS,
  type AddonServerModule,
  type AppPlace,
  type AssistantTool,
  type AttentionKind,
  type Catalog,
  type HumanActor,
  type Permission,
  type StaffRole,
} from '@hfos/core/server';
import { asWorker, type Db } from '@hfos/db/client';
import { ADDON_WORKER_MODULES } from '../addons/modules';
import type { AddonWorkerModule } from '../addons/types';
import { loadGrounding } from '../knowledge/grounding';
import type { TenantScope } from '../services';
import { atLabel, joinAnd, rangeLabel } from './calendar-format';
import type { PromptContext } from './prompt';
import type { OfferedTool } from './runtime';
import { addonActionTools } from './tools-addons';
import { screenActionToolsFor } from './tools-screen-actions';
import { screenReadToolsFor } from './tools-screen-reads';

export interface PageRecord {
  readonly type:
    | 'person'
    | 'company'
    | 'lead'
    | 'conversation'
    | 'appointment'
    | 'workflow'
    | 'workflow_run'
    | 'custom_record';
  readonly id: string;
}

export interface QuestionContext {
  readonly prompt: PromptContext;
  /**
   * The tools this person's permissions allow: core's, then those of the add-ons running here (the commands and the
   * kernel's add-on check run again when they're used).
   */
  readonly tools: readonly OfferedTool[];
  readonly organizationId: string;
  readonly timezone: string;
  /** The pages of the add-ons running here that they may open, under the business's address (`addonPlaces`). */
  readonly places: readonly AppPlace[];
}

/** Words on one line, spaces run together, cut to `max` characters. */
const oneLine = (text: string, max: number): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** The tools a person is offered: only the ones their permissions allow, so the model never sees the rest. */
export const toolsFor = (can: (permission: Permission) => boolean): AssistantTool[] =>
  assistantTools.filter((t) => can(t.permission));

/**
 * The add-ons the Assistant knows: their operations (whose `ai` makes them tools) and the catalogue (the directory
 * line, find_capabilities). Every one HandsFreeOS ships, unless a test hands it its own.
 */
export interface AssistantAddons {
  readonly modules?: readonly AddonServerModule[] | undefined;
  readonly catalog?: Catalog | undefined;
  /** Their worker halves, whose actions with `ai` are tools too. */
  readonly workerModules?: readonly AddonWorkerModule[] | undefined;
}

/** Runs one of the person's own queries, exactly as the web app would. */
export async function personQuery<T>(
  db: Db,
  name: string,
  input: Record<string, unknown>,
  actor: HumanActor,
  correlationId: string,
): Promise<T> {
  const query = registry.query(name);
  if (!query) throw new Error(`Unknown query ${name}`);
  return (await executeQuery(db, query, input, actor, {
    correlationId,
    channel: 'assistant',
  })) as T;
}

interface WorkspaceGet {
  workspace: {
    name: string;
    timezone: string;
    organizationId: string;
    role: 'owner' | 'admin' | 'member';
    /** What the business lets them do (0106): what the tools follow. */
    permissions: string[];
    /** The add-ons running here (0108): their tools are offered, and the model is told what they cover. */
    addons: string[];
  };
}
interface PipelineList {
  pipelines: {
    id: string;
    name: string;
    archivedAt: string | null;
    stages: { id: string; name: string; kind: string }[];
  }[];
}
interface Members {
  members: { userId: string; fullName: string; email: string; role: string }[];
  organizationAdmins: { userId: string; fullName: string; email: string; orgRole: string }[];
}
interface CalendarList {
  items: { id: string; name: string; status: string; memberIds: string[] }[];
}
interface CalendarGet {
  calendar: {
    config: { team: { assignment: string }; services: { items: { serviceId: string }[] } };
  };
}
interface ServiceList {
  items: { id: string; name: string; durations: number[]; archivedAt: string | null }[];
}
/** Whether they answer HandsFreeOS support, and what their staff role lets them do. */
interface PlatformMe {
  staff: { role: StaffRole; permissions: string[] } | null;
}
interface AppointmentLite {
  id: string;
  title: string;
  service: { name: string } | null;
  startsAt: string;
  endsAt: string;
  staff: { fullName: string }[];
  attendees: { fullName: string; status: string }[];
}

type Ask = <T>(name: string, input?: Record<string, unknown>) => Promise<T>;

interface WorkflowList {
  items: { id: string; name: string; status: string; trigger: { summary: string } }[];
}
interface ApprovalList {
  items: {
    id: string;
    workflow: { name: string };
    person: { id: string; fullName: string } | null;
    preview: Record<string, unknown>;
    expiresAt: string | null;
    canDecide: boolean;
  }[];
  nextCursor: string | null;
}
/** The AI teammate's drafts waiting for an OK, as Workflows → Approvals lists them beside the workflows'. */
interface DraftList {
  items: {
    id: string;
    kind: string;
    teammate: { name: string };
    person: { fullName: string } | null;
    expiresAt: string | null;
    canDecide: boolean;
  }[];
  nextCursor: string | null;
}

/** What a waiting draft is, in a few words: "Ava’s reply to Mike Johnson", "Ava asks about Mike Johnson". */
const DRAFT_KIND_WORDS: Readonly<Record<string, string>> = {
  reply: 'reply to',
  call: 'call to',
  approval: 'request for',
  ask: 'ask about',
};

/** Not past its expiry: an approval or draft past it can't be decided any more. */
const stillOpen = (x: { expiresAt: string | null }, now: Date) =>
  !x.expiresAt || Date.parse(x.expiresAt) > now.getTime();
interface AttentionList {
  scope: 'mine' | 'everyone';
  counts: { total: number };
  items: {
    id: string;
    kind: AttentionKind;
    title: string;
    urgent: boolean;
    reasons: { text: string }[];
    subject: { type: string; id: string };
  }[];
}

/** The Action Center's top items as Home shows them to this person, with their ids. */
const attentionFor = (list: AttentionList | null): PromptContext['attention'] =>
  list && {
    scope: list.scope,
    total: list.counts.total,
    items: list.items.slice(0, 8).map((i) => ({
      id: i.id,
      title: i.title,
      kind: ATTENTION_KIND_LABELS[i.kind],
      urgent: i.urgent,
      chips: i.reasons.slice(0, 3).map((r) => r.text),
      subject: i.subject,
    })),
  };

/** The name of the record on screen, or null when it can't be read (gone, or not this person's to see). */
async function pageLabel(
  ask: Ask,
  page: PageRecord & {
    readonly type: Exclude<PageRecord['type'], 'workflow_run' | 'conversation'>;
  },
  timezone: string,
): Promise<string | null> {
  try {
    switch (page.type) {
      case 'workflow':
        return (await ask<{ workflow: { name: string } }>('workflow.get', { workflowId: page.id }))
          .workflow.name;
      case 'person':
        return (await ask<{ person: { fullName: string } }>('person.get', { personId: page.id }))
          .person.fullName;
      case 'company':
        return (await ask<{ company: { name: string } }>('company.get', { companyId: page.id }))
          .company.name;
      case 'custom_record': {
        // A pet, vehicle or property: "Rex (dog)".
        const { record } = await ask<{
          record: { name: string; type: { singular: string } };
        }>('custom_record.get', { customRecordId: page.id });
        return `${record.name} (${record.type.singular.toLowerCase()})`;
      }
      case 'lead': {
        const { lead } = await ask<{
          lead: { title: string; person: { fullName: string } | null };
        }>('lead.get', {
          leadId: page.id,
        });
        return lead.person ? `${lead.title} (${lead.person.fullName})` : lead.title;
      }
      case 'appointment': {
        const { appointment: a } = await ask<{ appointment: AppointmentLite }>('appointment.get', {
          appointmentId: page.id,
        });
        const who = a.attendees.filter((p) => p.status !== 'cancelled').map((p) => p.fullName);
        const when = rangeLabel(Date.parse(a.startsAt), Date.parse(a.endsAt), timezone);
        return `${a.service?.name ?? a.title}${who.length ? ` with ${joinAnd(who)}` : ''}, ${when}`;
      }
    }
  } catch {
    return null;
  }
}

/** What a conversation on screen is, by its channel: "Texts with Dana", "Instagram messages with dana.k". */
const CONVERSATION_KINDS: Readonly<Record<string, string>> = {
  sms: 'Texts',
  email: 'Email',
  chat: 'Website chat',
  portal: 'Portal messages',
  messenger: 'Messenger messages',
  instagram: 'Instagram messages',
};

/**
 * The record on screen: its name, and for a run, the workflow and customer it belongs to; for a conversation, the
 * customer it is with, so "book her" needs no search.
 */
async function pageDetails(
  ask: Ask,
  page: PageRecord,
  timezone: string,
): Promise<{ label: string; related: string | null } | null> {
  if (page.type === 'conversation') {
    try {
      const { conversation: c } = await ask<{
        conversation: {
          channel: string;
          counterpartDisplay: string;
          person: { id: string; fullName: string } | null;
        };
      }>('conversation.get', { conversationId: page.id });
      return {
        label: `${CONVERSATION_KINDS[c.channel] ?? 'Texts'} with ${c.person?.fullName ?? c.counterpartDisplay}`,
        related: c.person
          ? `It is with ${c.person.fullName} (person id ${c.person.id}). "Him", "her" or "them" usually means this customer, and get_conversation reads the thread.`
          : 'It isn’t linked to a customer yet. get_conversation reads it, and manage_conversation with link_customer links it to one.',
      };
    } catch {
      return null;
    }
  }
  if (page.type !== 'workflow_run') {
    const label = await pageLabel(ask, { ...page, type: page.type }, timezone);
    return label ? { label, related: null } : null;
  }
  try {
    const { run } = await ask<{
      run: {
        workflow: { id: string; name: string };
        person: { id: string; fullName: string } | null;
      };
    }>('workflow.run_get', { runId: page.id });
    const who = run.person;
    return {
      label: `a run of ${run.workflow.name}${who ? ` for ${who.fullName}` : ''}`,
      related: `It belongs to ${run.workflow.name} (workflow id ${run.workflow.id})${who ? ` and is for ${who.fullName} (person id ${who.id})` : ''}. "It" usually means this workflow, and "him", "her" or "them" its customer.`,
    };
  } catch {
    return null;
  }
}

/** The business profile's brief and the grounding rules: what the Assistant may say about the business. */
async function knowledgeFor(db: Db, scope: TenantScope): Promise<PromptContext['knowledge']> {
  const g = await asWorker(db, scope, (tx) => loadGrounding(tx, scope.workspaceId));
  return {
    brief: quoteData(briefFromProfile(g.profile, g.business)),
    rules: groundingRules(g.profile, g.business),
  };
}

/** A customer's next appointment, so "move his appointment" has one to mean. */
async function nextAppointment(
  ask: Ask,
  personId: string,
  timezone: string,
): Promise<{ id: string; label: string } | null> {
  const now = Date.now();
  const { items } = await ask<{ items: AppointmentLite[] }>('appointment.list', {
    personId,
    from: new Date(now).toISOString(),
    to: new Date(now + 60 * 86_400_000).toISOString(),
    status: ['scheduled'],
  }).catch(() => ({ items: [] as AppointmentLite[] }));
  const a = items.find((x) => Date.parse(x.endsAt) > now);
  if (!a) return null;
  const staff = a.staff.map((s) => s.fullName);
  return {
    id: a.id,
    label: `${a.service?.name ?? a.title} on ${atLabel(Date.parse(a.startsAt), timezone)}${staff.length ? ` with ${joinAnd(staff)}` : ''}`,
  };
}

/**
 * The calendars the Assistant can look up and book on, with their services and people: the first 8 by name, and how
 * many more there are, so the rest are never silently missing.
 */
async function calendarsFor(
  ask: Ask,
  names: ReadonlyMap<string, string>,
  services: ServiceList['items'],
): Promise<{ list: PromptContext['calendars']; more: number }> {
  const { items } = await ask<CalendarList>('calendar.list').catch((): CalendarList => ({
    items: [],
  }));
  const list = items.slice(0, 8);
  const details = await Promise.all(
    list.map((c) => ask<CalendarGet>('calendar.get', { calendarId: c.id }).catch((): null => null)),
  );
  const shown = list.map((c, i) => {
    const config = details[i]?.calendar.config;
    return {
      id: c.id,
      name: c.name,
      status: c.status,
      assignment: config?.team.assignment ?? 'fixed',
      services: (config?.services.items ?? []).flatMap((item) => {
        const s = services.find((x) => x.id === item.serviceId);
        return s ? [{ id: s.id, name: s.name }] : [];
      }),
      people: c.memberIds.map((u) => names.get(u) ?? 'Someone'),
    };
  });
  return { list: shown, more: items.length - list.length };
}

/** Everything the model is told about the business, the person and the page, read as that person. */
export async function questionContext(
  db: Db,
  actor: HumanActor,
  workspaceId: string,
  page: PageRecord | null,
  correlationId: string,
  now: Date = new Date(),
  addons: AssistantAddons = {},
): Promise<QuestionContext> {
  // The business id goes on last, so no input can point a look-up at another business (audit AI-3).
  const ask: Ask = (name, input = {}) =>
    personQuery(db, name, { ...input, workspaceId }, actor, correlationId);
  const [{ workspace }, { pipelines }, team, services, { staff }] = await Promise.all([
    ask<WorkspaceGet>('workspace.get'),
    ask<PipelineList>('pipeline.list'),
    ask<Members>('workspace.members'),
    ask<ServiceList>('service.list').catch((): ServiceList => ({ items: [] })),
    ask<PlatformMe>('platform.me').catch((): PlatformMe => ({ staff: null })),
  ]);
  // HandsFreeOS's own staff get the Admin area's tools too, by their staff role; nobody else ever sees them.
  const staffMay = new Set(staff?.permissions ?? []);
  const can = (p: Permission) => (isStaffPermission(p) ? staffMay.has(p) : holds(workspace, p));
  const me =
    team.members.find((m) => m.userId === actor.userId) ??
    team.organizationAdmins.find((m) => m.userId === actor.userId);
  const people = [
    ...team.members.map((m) => ({
      userId: m.userId,
      fullName: m.fullName || m.email,
      role: m.role,
    })),
    ...team.organizationAdmins
      .filter((a) => !team.members.some((m) => m.userId === a.userId))
      .map((a) => ({
        userId: a.userId,
        fullName: a.fullName || a.email,
        role: `organization ${a.orgRole}`,
      })),
  ];
  const live = services.items.filter((s) => !s.archivedAt);
  const scope = { workspaceId, organizationId: workspace.organizationId };
  const [calendars, shown, next, flows, approvals, drafts, knowledge, attention, aiOn] =
    await Promise.all([
      calendarsFor(ask, new Map(people.map((p) => [p.userId, p.fullName])), live),
      page ? pageDetails(ask, page, workspace.timezone) : Promise.resolve(null),
      page?.type === 'person'
        ? nextAppointment(ask, page.id, workspace.timezone)
        : Promise.resolve(null),
      ask<WorkflowList>('workflow.list').catch((): WorkflowList => ({ items: [] })),
      ask<ApprovalList>('workflow.approval_list', { status: 'pending', limit: 10 }).catch(
        (): ApprovalList => ({ items: [], nextCursor: null }),
      ),
      can('inbox.use')
        ? ask<DraftList>('ai_teammate.draft_list', { status: 'pending', limit: 10 }).catch(
            (): DraftList => ({ items: [], nextCursor: null }),
          )
        : Promise.resolve<DraftList>({ items: [], nextCursor: null }),
      knowledgeFor(db, scope).catch(() => null),
      ask<AttentionList>('attention.list').catch((): null => null),
      // The add-on AIs staff turned on: which of them the person may ask (ask_addon_ai).
      asWorker(db, scope, (tx) => loadAiOn(tx)).catch((): ReadonlySet<string> => new Set()),
    ]);
  const liveFlows = flows.items.filter((w) => w.status !== 'archived');
  const catalog = addons.catalog ?? ADDON_CATALOG;
  const askable = askableAddonAis(registry, catalog, workspace.addons, aiOn, workspace.permissions);
  return {
    organizationId: workspace.organizationId,
    timezone: workspace.timezone,
    places: addonPlaces(
      addons.modules ?? ADDON_SERVER_MODULES,
      workspace.addons,
      workspace.permissions,
    ),
    tools: [
      // ask_addon_ai only while some add-on's AI may answer them.
      ...toolsFor(can).filter((t) => t.name !== 'ask_addon_ai' || askable.length > 0),
      // What the person's screens show that the tools above don't read: each screen's query, as a look-up.
      ...screenReadToolsFor(can),
      // And what their screens do that the tools above don't: each screen's command, on a card for their OK.
      ...screenActionToolsFor(can),
      // Only add-ons running here, only what the person may do in them; always last, in the modules' order.
      ...addonAiTools(addons.modules ?? ADDON_SERVER_MODULES, {
        active: workspace.addons,
        permissions: workspace.permissions,
      }),
      // Then their worker actions (the buttons the worker answers), the same way.
      ...addonActionTools(addons.workerModules ?? ADDON_WORKER_MODULES, {
        active: workspace.addons,
        permissions: workspace.permissions,
      }),
    ],
    prompt: {
      businessName: workspace.name,
      personName: me?.fullName || actor.email,
      role: ROLE_LABELS[workspace.role],
      timezone: workspace.timezone,
      now,
      pipelines: pipelines
        .filter((p) => !p.archivedAt)
        .map((p) => ({
          id: p.id,
          name: p.name,
          stages: p.stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind })),
        })),
      team: people,
      calendars: calendars.list,
      ...(calendars.more ? { moreCalendars: calendars.more } : {}),
      services: live.map((s) => ({ id: s.id, name: s.name, minutes: s.durations })),
      page:
        page && shown
          ? { type: page.type, id: page.id, label: shown.label, next, related: shown.related }
          : null,
      workflows: liveFlows
        .slice(0, 25)
        .map((w) => ({ id: w.id, name: w.name, status: w.status, trigger: w.trigger.summary })),
      ...(liveFlows.length > 25 ? { workflowsTotal: liveFlows.length } : {}),
      approvals: approvals.items
        .filter((a) => a.canDecide && stillOpen(a, now))
        .map((a) => {
          const p = approvalPreviewOf(a);
          return {
            id: a.id,
            workflow: a.workflow.name,
            customer: approvalCustomerOf(a, p),
            what: approvalKind(p),
          };
        }),
      ...(approvals.nextCursor ? { moreApprovals: true } : {}),
      teammateDrafts: drafts.items
        .filter((d) => d.canDecide && stillOpen(d, now))
        .map((d) => ({
          id: d.id,
          what: `${d.teammate.name}’s ${DRAFT_KIND_WORDS[d.kind] ?? 'draft for'} ${d.person?.fullName ?? 'a new customer'}`,
        })),
      ...(drafts.nextCursor ? { moreTeammateDrafts: true } : {}),
      knowledge,
      attention: attentionFor(attention),
      addons: addonDirectory(catalog, workspace.addons),
      addonAis: askable.map((m) => `${m.name} (${m.id}): ${oneLine(m.brain!.job, 200)}`),
      addonPlaces: addonPlacesText(
        addons.modules ?? ADDON_SERVER_MODULES,
        workspace.addons,
        workspace.permissions,
      ),
      staffRole: staff ? STAFF_ROLE_LABELS[staff.role] : null,
      ...(staff ? { staffSections: deskSectionsFor(staff.permissions).map((s) => s.label) } : {}),
    },
  };
}
