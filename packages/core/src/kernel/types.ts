import type { Tx, UserClaims } from '@hfos/db/client';
import type { z } from 'zod';
import type { OfflineClass } from '../mobile';
import type { OrgRole, Permission, StaffRole, WorkspaceRole } from '../permissions';
import type { requestChannel } from '../schemas/audit';

export type { OfflineClass } from '../mobile';

/** Blueprint action levels: 0 read, 1 safe, 2 external, 3 sensitive, 4 admin. Used by the assistant in M4. */
export type RiskLevel = 0 | 1 | 2 | 3 | 4;
/**
 * 'web' | 'api' | 'worker' | 'cli' | 'sms' | 'assistant' | 'booking_page' | 'workflow' | 'ai_employee' |
 * 'chat_widget' | 'mobile' | 'contact_ai' | 'portal' | 'test' (one list, shared with the audit filter).
 */
export type Channel = z.infer<typeof requestChannel>;

export interface HumanActor {
  readonly type: 'human';
  readonly userId: string;
  readonly email: string;
  readonly claims: UserClaims;
}
/**
 * What part of HandsFreeOS is acting when the system works on its own (M8): the Action Center sending a
 * confirmation request or a follow-up nudge for one attention item. Recorded as `payload._attention` on every
 * event and `meta.actionCenter` on timeline entries, so the work reads as "HandsFreeOS" with the item it was for.
 */
export interface ActionCenterVia {
  readonly kind: 'action_center';
  readonly itemId: string;
  /** The item's kind (core's AttentionKind). */
  readonly itemKind: string;
}
/**
 * The AI keeping a customer's tags and details up to date (0107): after something happened with them
 * (`activity`), or on a pass over the whole list (`sweep`). Recorded as `payload._contactAi` on every event, beside
 * channel `contact_ai` and the AI's reason on the audit row, so the log reads "HandsFreeOS AI" with its why.
 */
export interface ContactAiVia {
  readonly trigger: 'activity' | 'sweep';
  /** The pass, on a sweep. */
  readonly sweepId: string | null;
}
/**
 * The add-on an operation belongs to, or that work is done for (0108), as its manifest names it. The kernel refuses
 * the operation, for every kind of actor, while the add-on isn't on in the business, and stamps it on every event and
 * audit row the work causes, so history says which add-on did what even after it is gone.
 */
export interface AddonRef {
  readonly id: string;
  readonly name: string;
  readonly version: string;
}

/**
 * How an operation may be offered to the AI as a tool (0108). Only add-on operations carry it today; the Assistant
 * derives the tool from the operation itself (its input schema, permission and risk), so an add-on never writes
 * separate glue for the AI.
 */
export interface OperationAi {
  /** The name the model sees: `<addon>_<verb>_<noun>`, letters, digits and underscores. */
  readonly tool: string;
  /** What the model reads to decide when to use it. Defaults to the operation's description. */
  readonly description?: string;
  /**
   * Stricter than the operation's risk allows, never looser: risk 0–1 may run on their own, 2–3 wait for the
   * person's OK, 4 is never offered (packages/core/src/addons/ai.ts).
   */
  readonly autonomy?: 'auto' | 'confirm' | 'never';
  /** Extra words tool search should match on. */
  readonly keywords?: readonly string[];
  /**
   * An id the call takes from the screen it's asked from when the model leaves it out: when the screen's address holds
   * an id of the kind `id` names (as the screen's place names it: `design` for Design Studio's editor), the call gets
   * it as its `input`, unless the model set `unless` true (they asked for a new one). So "make me a flyer", asked beside
   * the open editor, is made on the design that's open whichever way the model wrote the call
   * (`withScreenId` in packages/core/src/addons/ai.ts). The kernel still checks the id is the business's own.
   */
  readonly fromScreen?: {
    readonly id: string;
    readonly input: string;
    readonly unless?: string;
  };
  /**
   * The What line on the card that waits for the person's OK, in the screen's words ("Mark them as a client"), from
   * the input it was given, when the description says more for the model than the person needs. Left out: the
   * description's first sentence, without the argument names it gives in brackets.
   */
  readonly what?: string | ((input: unknown) => string | null);
  /**
   * What the model reads of the answer, when it should differ from what the screens get: a link the screens build
   * written out whole, the short facts ahead of the long lists. It only reshapes the answer the kernel gave the person,
   * so it never shows more than they may see. `input` is the operation's own, the business's ids on it.
   */
  readonly answer?: (output: unknown, input: unknown) => unknown;
  /**
   * The words a confirmed change's card ends with, from its answer and the input it ran with, as its screens' toast
   * says them ("Ann Lee is in Contacts now."), and a page of the business's to open, under its address
   * (`customers/people/<id>`). Null, or left out: "Done in <add-on>".
   */
  readonly outcome?: (
    output: unknown,
    input: unknown,
  ) => { readonly words: string; readonly path?: string | null } | null;
  /**
   * What the card that waits for the person's OK says, from what the change answered when it was tried and rolled back
   * (its rehearsal) and the input it was given: its title ("Email 42 people about 12 Oak St?") and its lines, in place
   * of a line for each part of the input, so the person sees what it would do rather than the ids it was given. Up to
   * nine short lines; a `body` for the exact words that go out (an email's or a text's), shown whole below them; a
   * `warning` when it reaches people or can't be taken back. Null, or left out: "Do this in <add-on>?" and the input's
   * lines.
   */
  readonly card?: (
    output: unknown,
    input: unknown,
  ) => {
    readonly title: string;
    readonly lines: readonly { readonly label: string; readonly value: string }[];
    readonly body?: string;
    readonly warning?: string;
  } | null;
}

/**
 * A non-human actor (the worker today; the assistant and AI employees later). Runs inside the worker's
 * tenant scope with the `service_actor` policies, so it is root within one workspace and nothing outside it.
 */
export interface SystemActor {
  readonly type: 'system';
  readonly workspaceId: string;
  readonly organizationId: string;
  /** The person whose request this work fulfils (for example the importer). Recorded, never impersonated. */
  readonly onBehalfOf?: string | null;
  /** The part of HandsFreeOS doing it (the Action Center), when it acts on its own. */
  readonly via?: ActionCenterVia | null;
  /** The AI keeping customers' tags and details up to date, when it's the one acting. */
  readonly contactAi?: ContactAiVia | null;
  /**
   * The add-on this work is for (0108): its jobs and event deliveries run as the system on its behalf. Refused, like
   * the add-on's own operations, while it isn't on, and stamped on everything the work does.
   */
  readonly addon?: AddonRef | null;
}
/**
 * A workflow step (M6). Runs exactly like the system (no permission check, `service_actor` bound to its
 * workspace) but is recorded as itself: actor_type 'workflow' with actor_id the workflow, channel 'workflow',
 * the run on every event (`payload._workflow`) and on timeline entries (`meta.workflow`). That keeps a
 * workflow's work apart from other system work, for the loop guards and for "Workflow: Speed to lead".
 */
export interface WorkflowActor {
  readonly type: 'workflow';
  readonly workspaceId: string;
  readonly organizationId: string;
  readonly workflowId: string;
  /** The published version the run is on; null for a test run of the draft. */
  readonly versionId: string | null;
  readonly runId: string;
  /** The step being run (`stepId#visit`). */
  readonly stepKey: string;
  /** How deep in a chain of workflows this run is (a run started by another run's event is one deeper). */
  readonly depth: number;
  /** The first run of that chain; null when this run is the first. */
  readonly originRunId: string | null;
  readonly workflowName: string;
  /** A test run (Simulate or Send to me). */
  readonly test: boolean;
}
/** The workflow run that handed the conversation to the teammate: its loop guard, carried on the AI's events. */
export interface AiEmployeeOrigin {
  readonly runId: string;
  readonly workflowId: string;
  readonly depth: number;
  readonly originRunId: string | null;
}
/**
 * The business's AI teammate (M7), serving one customer. Runs like the system (no permission check,
 * `service_actor` bound to its workspace) but is recorded as itself: actor_type 'ai_employee' with actor_id
 * the teammate, `payload._ai` on every event, and `meta.aiTeammate` on timeline entries ("Ava (AI)"). It may
 * run only the commands in AI_EMPLOYEE_COMMANDS, and those commands keep it to its own conversation.
 */
export interface AiEmployeeActor {
  readonly type: 'ai_employee';
  readonly workspaceId: string;
  readonly organizationId: string;
  readonly teammateId: string;
  /** The name customers see ("Ava"). */
  readonly teammateName: string;
  /** The run doing the work; null only when it was pruned before an approved draft went out. */
  readonly runId: string | null;
  /** The conversation it's answering; null for a first message to a new lead (sending it starts one). */
  readonly conversationId: string | null;
  /** The person whose OK sends this (an approved draft); null when it acts on its own. */
  readonly approvedBy: string | null;
  /** Set when a workflow step handed it the conversation, so the workflow loop guards still apply. */
  readonly origin: AiEmployeeOrigin | null;
  /** The test console: look-ups are real, and it never calls a command that changes anything. */
  readonly test: boolean;
}
/** Work nobody signed in for: root within one workspace and never a permission check (see `isMachine`). */
export type MachineActor = SystemActor | WorkflowActor | AiEmployeeActor;
/**
 * A customer signed in to their portal (Real Estate round two, core), on one device. They may run only the
 * operations that list 'customer' (named `portal.*`, or `<addon>.portal.*`), and nothing else, whatever they send.
 * Their look-ups read under row security as `portal_actor`: only themselves, and the records they're on through a
 * portal-visible relationship. Their changes run as the service actor in their business, which the operation's own
 * handler keeps to what is theirs, recorded as actor_type 'customer' with actor_id the person, on channel 'portal'.
 * Either way the database checks the device is still signed in, in the same transaction.
 */
export interface CustomerActor {
  readonly type: 'customer';
  readonly workspaceId: string;
  readonly organizationId: string;
  readonly personId: string;
  /** The signed-in device (app.portal_sessions); null when the AI teammate looks up what their portal shows. */
  readonly sessionId: string | null;
  /**
   * Round seven: the AI teammate's run answering them, in place of a device. It reads what their portal shows them
   * while the run is answering, and the kernel refuses it every command.
   */
  readonly teammateRunId?: string | null;
}
/**
 * Someone on one of an add-on's public pages, signed in to nothing (Real Estate round three, core): a listing's page,
 * an open house's sign-in. They may run only the operations that list 'public' (named `<addon>.public.*`), and only
 * in the business whose page they're on, found from its booking site's name. Everything they do runs as the service
 * actor in that business, as forms and booking pages do, so each operation's own handler keeps them to what the
 * business has published. Recorded as the system with `_public` on the event: the site and a hash of their address.
 */
export interface PublicActor {
  readonly type: 'public';
  readonly workspaceId: string;
  readonly organizationId: string;
  /** The booking site's name the page is under (`/a/<site>/…`). */
  readonly site: string;
  /** A hash of the visitor's address, for the record; never the address itself. */
  readonly visitor: string;
}
/** Who runs in the worker's own transaction: machines, a customer's changes, and a visitor to a public page. */
export type WorkerActor = MachineActor | CustomerActor | PublicActor;
export type Actor = HumanActor | MachineActor | CustomerActor | PublicActor;
export type ActorKind = Actor['type'];

export interface RequestMeta {
  readonly correlationId: string;
  readonly causationId?: string | null;
  readonly channel: Channel;
  readonly ip?: string | null;
  readonly userAgent?: string | null;
  readonly reason?: string | null;
  /**
   * The app's own id for this command (M10): the phone makes it when the person acts, and a repeat of it gets
   * the first answer back. Every command from the app has one; the web's have none.
   */
  readonly commandId?: string | null;
  /**
   * When the person really did it, already on the server's clock (`onServerClock`: corrected for the phone's own
   * clock, never later than now). Every command from the app has one; for everything else it is now.
   */
  readonly occurredAt?: Date | null;
  /** When the app sent the request, by the phone's own clock, as it said. */
  readonly sentAt?: Date | null;
  /** When the person answered "Still send?" yes, on the server's clock like `occurredAt`. */
  readonly confirmedAt?: Date | null;
  /** The app build that sent it. */
  readonly appVersion?: string | null;
  /**
   * The view the request is in (20261018000100), from the `x-hfos-view-as` header: a look-up in that view's business
   * is read as the teammate while the view holds, and a change there is refused. Anywhere else it changes nothing.
   */
  readonly viewAs?: string | null;
  /**
   * The add-on that asked another add-on for this change (add-on teamwork, HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md):
   * set by `askAddonCommand`, written on every event it causes as `_askedBy`, beside `_addon` (the add-on whose
   * command ran). Never from a request: only code asking another add-on sets it.
   */
  readonly askedBy?: AddonRef | null;
}

export type ScopeRef =
  | { readonly kind: 'workspace'; readonly workspaceId: string }
  | { readonly kind: 'organization'; readonly organizationId: string }
  /** The support desk and the admin side (M13): checked against a staff role, not against any business. */
  | { readonly kind: 'platform' }
  | { readonly kind: 'account' }
  | { readonly kind: 'none' };

export interface ResolvedScope {
  readonly organizationId: string | null;
  readonly workspaceId: string | null;
  readonly workspaceRole: WorkspaceRole | null;
  /**
   * What this person may do in the business (0106): their role's permissions with the business's settings for the
   * role and for them applied, as app.workspace_access stores them. Null outside a business, and for the system.
   */
  readonly workspacePermissions?: readonly string[] | null;
  readonly orgRole: OrgRole | null;
  /** Set when the person is HandsFreeOS support staff (M13); null for everyone else. */
  readonly staffRole?: StaffRole | null;
  /**
   * Set when a staff member is looking at a business they have no standing in, under an open view-as
   * session. Look-ups only: a command never runs in one, and nothing here can write.
   */
  readonly viewAs?: { readonly sessionId: string } | null;
  /**
   * Set when the request is read through a view (20261018000100): the scope, the actor and every rule are the
   * teammate's, and `viewerId` is who is looking. Look-ups only: a command never runs in one.
   */
  readonly teammateView?: { readonly viewId: string; readonly viewerId: string } | null;
}

export interface EmitInput {
  readonly type: string;
  readonly entityType: string;
  readonly entityId?: string | null;
  readonly payload?: Record<string, unknown>;
  readonly before?: Record<string, unknown> | null;
  readonly after?: Record<string, unknown> | null;
  /** Override the scope's ids (bootstrap paths where the scope is not known up front). */
  readonly organizationId?: string | null;
  readonly workspaceId?: string | null;
  /** false keeps the event out of the live-updates broadcast (bulk work emits one progress event instead). */
  readonly broadcast?: boolean;
}

export interface QueryContext {
  readonly tx: Tx;
  readonly actor: Actor;
  readonly scope: ResolvedScope;
  readonly meta: RequestMeta;
}

export interface CommandContext extends QueryContext {
  readonly commandName: string;
  /**
   * The add-on this command's work is for, if any (0108): its own, or that of the add-on command or job it runs
   * inside. Commands it runs within carry it on, so what an add-on causes in core is attributed to it.
   */
  readonly addon?: AddonRef | null;
  /** Writes the event, outbox and audit rows now, in this transaction. Resolves to the event id. */
  emit(event: EmitInput): Promise<string>;
}

export type CommandName = `${string}.${string}`;

export interface CommandDef<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  readonly kind: 'command';
  readonly name: CommandName;
  readonly description: string;
  readonly risk: RiskLevel;
  readonly input: I;
  readonly output: O;
  readonly permission: Permission | null;
  readonly scope: (input: z.output<I>) => ScopeRef;
  readonly emits: readonly string[];
  /**
   * Who may run this command. Defaults to humans only; the worker's paths (imports, bookings) opt in to the
   * system actor, and the actions workflow steps take opt in to 'workflow'.
   */
  readonly actors?: readonly ActorKind[];
  /**
   * How long it may wait on a phone with no signal (see OfflineClass). `defineCommand` makes it `online` unless
   * the definition says otherwise, so nothing is queued by accident.
   */
  readonly offline: OfflineClass;
  /**
   * Output keys a person is shown once and that are never kept (a one-time OAuth state): a command's stored
   * answer (command receipts, which reach the person's phone) leaves them out, as it does anything that looks
   * like a credential.
   */
  readonly shownOnce?: readonly string[];
  /**
   * false for a command whose repeat does no harm and whose lost answer is asked again with the next call (Social
   * Outreach's heartbeat, `outreach.live.beat`, where a network's day is up to, `outreach.plan.note`, and how an ask
   * is going, `outreach.ask.progress`): the app's or the extension's command id isn't claimed, so it leaves no
   * receipt, and none reaches the person's phone. Its handler must be safe to run twice.
   */
  readonly receipt?: false;
  /** The add-on it belongs to (0108), set by defineAddonCommand. Absent for core's own. */
  readonly addon?: AddonRef;
  /** How it may be offered to the AI (0108). */
  readonly ai?: OperationAi;
  readonly handler: (ctx: CommandContext, input: z.output<I>) => Promise<z.input<O>>;
}

export interface QueryDef<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  readonly kind: 'query';
  readonly name: CommandName;
  readonly description: string;
  readonly input: I;
  readonly output: O;
  readonly permission: Permission | null;
  readonly scope: (input: z.output<I>) => ScopeRef;
  /**
   * Who may run this query. Defaults to humans only; the worker's signed-out booking routes opt in to the
   * system actor (availability), which reads as root within its tenant, like a system command.
   */
  readonly actors?: readonly ActorKind[];
  /** The add-on it belongs to (0108), set by defineAddonQuery. Absent for core's own. */
  readonly addon?: AddonRef;
  /** How it may be offered to the AI (0108). */
  readonly ai?: OperationAi;
  /**
   * false for a query that only ever runs inside another (an add-on's answer to a search, run by `search.everything`
   * and `search.kind` through `executeQueryWithin`): the API never mounts it, so nobody can call it on its own,
   * around the rate limit and the slot gate of the query it runs in, and the API client never has it.
   */
  readonly route?: false;
  readonly handler: (ctx: QueryContext, input: z.output<I>) => Promise<z.input<O>>;
}

export type Operation = CommandDef | QueryDef;
