/**
 * Moving a business here from another CRM (M11): the commands and queries. Browser-safe.
 *
 * The vocabularies are `app.*`'s enums to the word, and the category names come from core's own catalog rather
 * than being written out again, so a category added there is usable here the same day.
 */
import { z } from 'zod';
import { COUNT_QUALITIES, MIGRATION_CAPABILITIES } from '../migrations/capability';
import { isoDateTime, timezone, uuid } from './common';

// ---------- vocabularies ----------

/** The CRMs an adapter exists for, or is being written for. */
export const MIGRATION_SOURCES = [
  'gohighlevel',
  'hubspot',
  'salesforce',
  'jobber',
  'housecall_pro',
  'servicetitan',
  'follow_up_boss',
  // The owner's 3 Dec 2026 list of CRMs with an API (20261027040600).
  'pipedrive',
  'zoho',
  'keap',
  'activecampaign',
  'close',
  'freshsales',
  'copper',
] as const;
export type MigrationSourceSystem = (typeof MIGRATION_SOURCES)[number];
export const migrationSource = z.enum(MIGRATION_SOURCES);

/** What a business calls each one. */
export const SOURCE_LABELS: Record<MigrationSourceSystem, string> = {
  gohighlevel: 'GoHighLevel',
  hubspot: 'HubSpot',
  salesforce: 'Salesforce',
  jobber: 'Jobber',
  housecall_pro: 'Housecall Pro',
  servicetitan: 'ServiceTitan',
  follow_up_boss: 'Follow Up Boss',
  pipedrive: 'Pipedrive',
  zoho: 'Zoho CRM',
  keap: 'Keap',
  activecampaign: 'ActiveCampaign',
  close: 'Close',
  freshsales: 'Freshsales',
  copper: 'Copper',
};

export const MIGRATION_INSTALL_KINDS = ['agency', 'location'] as const;
export const migrationInstallKind = z.enum(MIGRATION_INSTALL_KINDS);

/**
 * The two doors onto a source (0069). `oauth` is a sign-in: the person approves what we may reach and the
 * source tells us what it granted. `private_token` is a token the business made inside one sub-account and
 * pasted here — it reaches that sub-account only, it says nothing about what it may read, and it does not
 * expire. The second door exists because a marketplace app has to be approved and installable, and neither
 * is true of every account.
 */
export const MIGRATION_AUTH_KINDS = ['oauth', 'private_token'] as const;
export type MigrationAuthKind = (typeof MIGRATION_AUTH_KINDS)[number];
export const migrationAuthKind = z.enum(MIGRATION_AUTH_KINDS);

/**
 * How a business connects one source: which doors it has, and what the connect dialog asks for at each
 * (2026-12-03). The dialog, the connect command and the lists below all read this, so a new source is one entry
 * here (beside its adapter on the worker) rather than an edit to the dialog.
 *
 * Hints are plain words; `**text**` is shown bold, for the menu names a person looks for on the other screen.
 */
export interface MigrationSourceDoors {
  /** One line under the source's name in the list of systems. */
  readonly blurb?: string;
  /**
   * A sign-in at the source (OAuth), or null when it has none to offer. `agency` is whether one sign-in can reach
   * several businesses, which is when the dialog asks what it should reach; otherwise it reaches one.
   */
  readonly signIn: null | {
    readonly agency: boolean;
    /** Said under "Sign in to …" when the source has both doors. */
    readonly blurb?: string;
  };
  /** A token the business makes in the source and pastes here, or null when it has none. */
  readonly token: null | {
    /** What the source calls it: "Private integration token", "API token". */
    readonly label: string;
    readonly placeholder?: string;
    /** Where to find or make it, under the box. */
    readonly hint: string;
    /** Said under "Paste …" when the source has both doors. */
    readonly blurb?: string;
    /**
     * The second thing the token needs beside it — GoHighLevel's Location ID, a Copper user's email, a Freshsales
     * domain — or null when the token is the whole story.
     */
    readonly account: null | {
      readonly label: string;
      readonly hint: string;
      readonly placeholder?: string;
      readonly type?: 'text' | 'email' | 'url';
    };
    /** Said when connecting for an agency: what one token reaches. */
    readonly reach?: string;
  };
}

export const MIGRATION_SOURCE_DOORS: Readonly<
  Partial<Record<MigrationSourceSystem, MigrationSourceDoors>>
> = {
  /**
   * The token only: GoHighLevel's marketplace app is being retired (the owner's call, 2026-10-06), so a business
   * connects with a private integration token, one sub-account per token. The sign-in door itself stays on the
   * worker for any connection already made through it.
   */
  gohighlevel: {
    signIn: null,
    token: {
      label: 'Private integration token',
      placeholder: 'pit-…',
      hint: 'In GoHighLevel: **Settings** → **Private Integrations** → create one, tick the **read** access (View Contacts, and whatever else you want brought across), and copy the token. It is shown once.',
      blurb:
        'For an account that can’t add an app. You make a read-only token in GoHighLevel and paste it here, with the sub-account’s Location ID. One business at a time.',
      account: {
        label: 'Location ID',
        hint: 'The sub-account this token belongs to: **Settings** → **Business Profile**, or the long code in the address bar after /location/.',
      },
      reach:
        'A token reaches one sub-account. Moving several? Connect each one with its own token, then choose where each one lands — several can share one business.',
    },
  },
  /** A sign-in only: Jobber has no tokens to paste, and one sign-in is one Jobber account (2026-12-03). */
  jobber: {
    blurb:
      'Clients, requests, quotes, jobs with their visits, and invoices, counted before anything moves.',
    signIn: { agency: false },
    token: null,
  },
  /**
   * A key only (2026-12-03): HubSpot's sign-in needs a public app listed with HubSpot, and a key needs nothing. A
   * key knows its own account, so nothing is asked beside it. A legacy private app's token works the same way.
   */
  hubspot: {
    blurb:
      'Contacts, companies, deals, notes, tasks, emails, calls and meetings, counted before anything moves.',
    signIn: null,
    token: {
      label: 'Service key',
      placeholder: 'pat-…',
      hint: 'In HubSpot: **Development** → **Keys** → **Service keys** → **Create service key**. Add the **read** access for what you want brought across (contacts, companies, deals, owners, their schemas, and files), create it, then **Show** and **Copy**. A legacy private app’s access token works too.',
      account: null,
      reach:
        'A key reaches one HubSpot account. Moving several? Connect each one with its own key, then choose where each one lands.',
    },
  },
  /**
   * An API key and the email of the Copper user it belongs to: Copper wants both on every request, and has no
   * sign-in for an app like ours. One Copper account is one business.
   */
  copper: {
    blurb:
      'People, leads, companies, opportunities, tasks and notes, counted before anything moves.',
    signIn: null,
    token: {
      label: 'API key',
      hint: 'In Copper: **Settings** → **Integrations** → **API Keys** → **Generate API Key**, and copy it. Make it as a Copper admin, so it can read everything you want brought across.',
      account: {
        label: 'Your Copper email',
        hint: 'The email address of the Copper user who made the key. Copper needs it with every API key.',
        placeholder: 'you@yourbusiness.com',
        type: 'email',
      },
    },
  },
  /**
   * The key only: Housecall Pro offers a sign-in to its own partners alone. Its API is on the MAX plan only, and
   * only an admin can make a key, so both are said before anyone goes looking (2026-12-03).
   */
  housecall_pro: {
    blurb: 'Customers, jobs and visits, estimates, invoices and notes. Needs the MAX plan.',
    signIn: null,
    token: {
      label: 'API key',
      hint: 'In Housecall Pro: **My Apps** → **All Apps** → **API Key Management** → **Generate API Key**, choose **Read-only**, and copy the key. Only an admin can make one, and Housecall Pro’s API works only on its **MAX plan**.',
      blurb:
        'You make a read-only API key in Housecall Pro and paste it here. Housecall Pro offers its API only on the MAX plan, so check your plan first.',
      account: null,
      reach:
        'One key reaches the company it was made in and every location under it. Choose where each location lands — several can share one business.',
    },
  },
  /**
   * The personal API token only (2026-12-03). Pipedrive's sign-in needs a Marketplace app, and a token reaches
   * the one company it was made in. It sees what its person may see, so an admin's is the one to use.
   */
  pipedrive: {
    blurb:
      'People, organizations, deals, leads, activities, notes, products and files, counted before anything moves.',
    signIn: null,
    token: {
      label: 'API token',
      hint: 'In Pipedrive: your **profile picture** → **Personal preferences** → **API**, and copy your personal API token. Use an admin’s, so everybody’s records come across.',
      account: null,
      reach:
        'A token reaches one Pipedrive company. Moving several? Connect each one with its own token, then choose where each one lands.',
    },
  },
  /**
   * A key only (2026-12-03): Keap's Personal Access Tokens and Service Account Keys read the whole app they were
   * made in, need no developer app of ours, and do not expire. The key is the account, so nothing else is asked.
   */
  keap: {
    blurb:
      'Once called Infusionsoft. Customers, deals, appointments, orders and the rest, counted before anything moves.',
    signIn: null,
    token: {
      label: 'Keap key',
      placeholder: 'KeapAK-…',
      hint: 'In Keap: **Settings** → **API**. An admin can make a **Service Account Key**, which reads everything; or make a **Personal Access Token** while signed in as an admin. Copy it: it is shown once.',
      account: null,
      reach: 'A key reaches one Keap account. Moving several? Connect each one with its own key.',
    },
  },
  /**
   * The key and the account's own API address, both on one screen in ActiveCampaign (2026-12-03). The key sees
   * what its user sees, so it is an admin's that brings everything.
   */
  activecampaign: {
    blurb:
      'Contacts, accounts, deals, tags, lists, tasks, notes and custom fields, counted before anything moves.',
    signIn: null,
    token: {
      label: 'API key',
      hint: 'In ActiveCampaign: **Settings** → **Developer**, and copy the **Key** under API Access. It sees what its user sees, so copy it while signed in as an admin.',
      account: {
        label: 'API URL',
        hint: 'On the same screen, just above the key. It looks like https://youraccount.api-us1.com.',
        placeholder: 'https://youraccount.api-us1.com',
        type: 'url',
      },
      reach:
        'A key reaches one ActiveCampaign account. Moving several? Connect each with its own key.',
    },
  },
  /** An API key and the account's own address (2026-12-03). Freshsales has no sign-in for an outside app to use. */
  freshsales: {
    blurb: 'Paste an API key and your Freshsales address.',
    signIn: null,
    token: {
      label: 'API key',
      hint: 'In Freshsales: click your picture → **Profile settings** → **API settings**, and copy **Your API key**. Use an admin’s key, so every record can be read.',
      account: {
        label: 'Freshsales address',
        placeholder: 'yourcompany.myfreshworks.com',
        hint: 'The start of your browser’s address bar when you’re signed in to Freshsales.',
      },
      reach: 'One key reaches one Freshsales account.',
    },
  },
  /**
   * A sign-in only: Zoho has no token a business pastes. One sign-in reaches one Zoho organization, in whichever of
   * Zoho's data centers it lives (`apps/worker/src/migrations/adapters/zoho.ts`).
   */
  zoho: {
    blurb:
      'Leads, contacts, accounts, deals, tasks, notes, calls, meetings and files, counted before anything moves.',
    signIn: { agency: false },
    token: null,
  },
  /**
   * An API key only: Close's sign-in is for apps listed with Close, and a key reaches the whole organization it
   * was made in, which Close names when asked (2026-12-03).
   */
  close: {
    blurb:
      'Leads and the people on them, deals, calls, emails, texts, notes, tasks and files, counted before anything moves.',
    signIn: null,
    token: {
      label: 'API key',
      placeholder: 'api_…',
      hint: 'In Close: **Settings** → **Developer** → **API Keys** → **New API Key**, then copy the key.',
      account: null,
      reach:
        'A key reaches the one Close organization it was made in. Moving several? Connect each one with its own key.',
    },
  },
};

/** The adapters that actually work today: the ones with a way in. The rest are named so the seam is the same. */
export const LIVE_SOURCES: readonly MigrationSourceSystem[] = MIGRATION_SOURCES.filter(
  (s) => !!MIGRATION_SOURCE_DOORS[s],
);

/** The sources a private token can be pasted for. GoHighLevel calls its own "private integrations". */
export const PRIVATE_TOKEN_SOURCES: readonly MigrationSourceSystem[] = LIVE_SOURCES.filter(
  (s) => !!MIGRATION_SOURCE_DOORS[s]?.token,
);

/** The sources the screens offer a sign-in for. */
export const SIGN_IN_SOURCES: readonly MigrationSourceSystem[] = LIVE_SOURCES.filter(
  (s) => !!MIGRATION_SOURCE_DOORS[s]?.signIn,
);

export const MIGRATION_CONNECTION_STATUSES = [
  'pending',
  'active',
  'reauth_required',
  'error',
  'disconnected',
] as const;
export const migrationConnectionStatus = z.enum(MIGRATION_CONNECTION_STATUSES);

export const MIGRATION_STATUSES = [
  'draft',
  'connected',
  'scanning',
  'scanned',
  'ready',
  'importing',
  'paused',
  'verifying',
  'imported',
  'transition',
  'finalizing',
  'completed',
  'needs_attention',
  'failed',
  'cancelling',
  'cancelled',
  'rolling_back',
  'rolled_back',
] as const;
export type MigrationLifecycle = (typeof MIGRATION_STATUSES)[number];
export const migrationStatus = z.enum(MIGRATION_STATUSES);

export const MIGRATION_SCOPE_STATUSES = [
  'discovered',
  'skipped',
  'mapped',
  'scanning',
  'scanned',
  'ready',
  'importing',
  'paused',
  'verifying',
  'imported',
  'transition',
  'completed',
  'needs_attention',
  'failed',
  'rolling_back',
  'rolled_back',
] as const;
export const migrationScopeStatus = z.enum(MIGRATION_SCOPE_STATUSES);

export const migrationCapability = z.enum(MIGRATION_CAPABILITIES);
export const migrationCountQuality = z.enum(COUNT_QUALITIES);
export const findingSeverity = z.enum(['info', 'review', 'action', 'blocking']);

const category = z.string().trim().min(1).max(60);
const resourceId = z.string().trim().min(1).max(200);
const migrationName = z.string().trim().min(1).max(120);

const inOrg = { organizationId: uuid };
/**
 * Either door onto a migration (M11, 2026-09-18). An agency addresses one by its organization; a business
 * addresses it by itself, and then reaches only its own part. `organizationId` stays required because the
 * screens always know it, but a handler reads the organization off the resolved scope rather than off the
 * input — naming a workspace is what decides which door was used.
 */
const inOrgOrWorkspace = { organizationId: uuid, workspaceId: uuid.nullish() };

// ---------- connecting ----------

export const MigrationConnectInput = z.object({
  ...inOrgOrWorkspace,
  source: migrationSource,
  /**
   * An agency sign-in reaches every sub-account; a single-business sign-in reaches one. Which one is offered
   * depends on what the source supports, and the wrong choice is caught at the callback rather than guessed.
   */
  installKind: migrationInstallKind.default('agency'),
  /**
   * Which door (0069). A private token is always one sub-account, so `installKind` is ignored for it rather
   * than argued with. No token is ever sent to this command: it is pasted straight to the worker, which is
   * the only place that can seal one. The token is the default because it is the door the screens offer
   * (`SIGN_IN_SOURCES`).
   */
  authKind: migrationAuthKind.default('private_token'),
});
export const MigrationConnectOutput = z.object({
  connectionId: uuid,
  /** A one-time state. Shown once, never stored in a command's answer. */
  state: z.string().min(16).max(200),
  authKind: migrationAuthKind,
  /**
   * Where the browser goes next, on the worker. A sign-in is followed (`GET`); a private token is posted to
   * it with the state, the token and the sub-account's id, and never passes through this API.
   */
  startPath: z.string().min(1).max(400),
});

export const MigrationConnectionRefInput = z.object({ ...inOrg, connectionId: uuid });

export const MigrationConnectionRenameInput = z.object({
  ...inOrg,
  connectionId: uuid,
  displayName: z.string().trim().min(1).max(200).nullable(),
});

export const MigrationConnectionStateOutput = z.object({
  connectionId: uuid,
  status: migrationConnectionStatus,
  changed: z.boolean(),
});

/** The worker, after the sign-in comes back. */
export const MigrationConnectionActivateInput = z.object({
  connectionId: uuid,
  externalAccountId: z.string().trim().min(1).max(200),
  displayName: z.string().trim().min(1).max(200).nullish(),
  installKind: migrationInstallKind,
  scopes: z.array(z.string().min(1).max(120)).max(200).default([]),
  missingScopes: z.array(z.string().min(1).max(120)).max(200).default([]),
  adapterVersion: z.string().trim().min(1).max(40),
});

// ---------- the migration ----------

export const MigrationCreateInput = z.object({
  ...inOrgOrWorkspace,
  connectionId: uuid,
  name: migrationName,
  /** Keep catching up with the old system until cutover, or bring the history once and stop. */
  transition: z.boolean().default(true),
  /** The advanced switch: bring what the old system has in its trash too. Off by default. */
  includeDeleted: z.boolean().default(false),
});
export const MigrationCreateOutput = z.object({ migrationId: uuid });

/** Naming one migration. Either door: pause, carry on, the report and the rollback preview all take both. */
export const MigrationRefInput = z.object({ ...inOrgOrWorkspace, migrationId: uuid });

export const MigrationStateOutput = z.object({
  migrationId: uuid,
  status: migrationStatus,
  changed: z.boolean(),
});

/** Where each sub-account lands. Several may name one business: the review step says what that mixes. */
export const MigrationMapScopesInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  scopes: z
    .array(
      z.object({
        scopeId: uuid,
        /** Skip this sub-account entirely. */
        skip: z.boolean().default(false),
        /** Land it in a business that already exists. */
        workspaceId: uuid.nullish(),
        /** Or make one, with this name and time zone. */
        createWorkspace: z
          .object({ name: z.string().trim().min(1).max(120), timezone: timezone.nullish() })
          .nullish(),
      }),
    )
    .min(1)
    .max(500),
});
export const MigrationMapScopesOutput = z.object({
  migrationId: uuid,
  mapped: z.number().int().min(0),
  skipped: z.number().int().min(0),
  /** Businesses that more than one sub-account now points at, so the screen can say so plainly. */
  shared: z
    .array(z.object({ workspaceName: z.string(), scopeNames: z.array(z.string()) }))
    .default([]),
});

export const MigrationScanInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  /** Scan one sub-account again rather than all of them. */
  scopeId: uuid.nullish(),
});
export const MigrationScanOutput = z.object({ migrationId: uuid, scanId: uuid });

export const MigrationSelectInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  /** Left out, the choice applies to every sub-account that is coming across. */
  scopeId: uuid.nullish(),
  choices: z
    .array(
      z.object({
        category,
        resourceId: resourceId.nullish(),
        selected: z.boolean(),
      }),
    )
    .min(1)
    .max(2000),
});
export const MigrationSelectOutput = z.object({
  migrationId: uuid,
  /** What was added because something chosen needs it, and who asked for it. */
  added: z
    .array(z.object({ category, requiredBy: z.array(z.string()), reason: z.string() }))
    .default([]),
  /** Chosen, but dropped because the old system will not give us what it needs. */
  blocked: z.array(z.object({ category, missing: z.array(z.string()) })).default([]),
  selectedCategories: z.array(z.string()).default([]),
});

export const MigrationStartInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  /** Findings that block have to be seen before anything is written. */
  acknowledgedFindingIds: z.array(uuid).max(200).default([]),
});

export const MigrationRetryInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  /** One category, or everything that failed. */
  category: category.nullish(),
  scopeId: uuid.nullish(),
});
export const MigrationRetryOutput = z.object({
  migrationId: uuid,
  requeued: z.number().int().min(0),
});

/** Keeping the catch-up running longer than the thirty days it starts with. */
export const MigrationExtendTransitionInput = z.object({
  ...inOrg,
  migrationId: uuid,
  days: z.number().int().min(1).max(90),
});
export const MigrationExtendTransitionOutput = z.object({
  migrationId: uuid,
  transitionEndsAt: isoDateTime,
});

export const MigrationFinalizeInput = z.object({
  ...inOrg,
  migrationId: uuid,
  /** Setup items still open are acknowledged rather than ignored. */
  acknowledgeOpenTasks: z.boolean().default(false),
});

export const MigrationRollbackPreviewInput = MigrationRefInput;
export const MigrationRollbackPreviewOutput = z.object({
  migrationId: uuid,
  /** Records this migration made and nothing here depends on: they can go. */
  removable: z.number().int().min(0),
  /** Customers who were already here and were joined: never deleted, only their fields put back. */
  restorable: z.number().int().min(0),
  /** Left alone because somebody has changed them here since. */
  protected: z.number().int().min(0),
  /** Real-world things a rollback cannot undo. */
  external: z.array(z.string()).default([]),
});

export const MigrationRollbackInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  /** Typed to confirm, because this removes records. */
  confirm: z.literal(true),
});

/**
 * Taking a move off the list (M17): one that never put anything here goes straight away, and one that did
 * has to be rolled back first, so it can be run again without the business ending up with two of everybody.
 */
export const MigrationDeleteInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  /**
   * The move's own name, typed out. Nothing else will do — but only where it guards something. A move that
   * put nothing in the business's records ends with nothing gone, so the command asks for this only when
   * there are records to finish off, and refuses a wrong one then (0088).
   */
  confirmName: z.string().trim().min(1).max(200).optional(),
});
export const MigrationDeleteOutput = z.object({
  /** Archived records this finished off, so the import can be run again cleanly. */
  removed: z.number().int().nonnegative(),
  /** Records kept because somebody has talked to, booked or billed them since. Still archived. */
  kept: z.number().int().nonnegative(),
  /** False when the move had put nothing here, so the screen can say that rather than count to zero. */
  hadRecords: z.boolean(),
});

export const MigrationMergeResolveInput = z.object({
  ...inOrgOrWorkspace,
  candidateId: uuid,
  decision: z.enum(['merge', 'separate', 'remap']),
  /** For 'remap': the customer here it should point at instead. */
  targetId: uuid.nullish(),
});
export const MigrationMergeResolveOutput = z.object({ candidateId: uuid, resolution: z.string() });

export const MigrationTaskDoneInput = z.object({
  ...inOrgOrWorkspace,
  taskId: uuid,
  done: z.boolean().default(true),
});
export const MigrationTaskDoneOutput = z.object({ taskId: uuid, state: z.string() });

// ---------- reading ----------

export const MigrationListInput = z.object({ ...inOrgOrWorkspace });
export const MigrationListOutput = z.object({
  migrations: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      source: migrationSource,
      sourceLabel: z.string(),
      status: migrationStatus,
      scopes: z.number().int().min(0),
      startedAt: isoDateTime.nullable(),
      importedAt: isoDateTime.nullable(),
      transitionEndsAt: isoDateTime.nullable(),
      createdAt: isoDateTime,
    }),
  ),
  connections: z.array(
    z.object({
      id: uuid,
      source: migrationSource,
      sourceLabel: z.string(),
      installKind: migrationInstallKind,
      authKind: migrationAuthKind,
      status: migrationConnectionStatus,
      displayName: z.string().nullable(),
      /** Always empty for a private token, which never says what it may read. */
      missingScopes: z.array(z.string()),
      connectedAt: isoDateTime.nullable(),
    }),
  ),
});

const InventoryRow = z.object({
  category,
  categoryLabel: z.string(),
  blurb: z.string(),
  resourceId: z.string().nullable(),
  resourceName: z.string().nullable(),
  found: z.number().int().min(0),
  countQuality: migrationCountQuality,
  /** The words to show instead of a bare number when the count does not mean what a count means. */
  countLabel: z.string(),
  capability: migrationCapability,
  capabilityLabel: z.string(),
  estimatedBytes: z.number().int().min(0),
  dependsOn: z.array(z.string()),
  selected: z.boolean(),
  autoAdded: z.boolean(),
  requiredBy: z.array(z.string()),
  /** Whether a person may untick it (an automatically added requirement may not be). */
  locked: z.boolean(),
  notes: z.string().nullable(),
});

const FindingRow = z.object({
  id: uuid,
  code: z.string(),
  category: z.string().nullable(),
  scopeName: z.string().nullable(),
  capability: migrationCapability,
  severity: findingSeverity,
  group: z.string(),
  groupTitle: z.string(),
  summary: z.string(),
  whatImports: z.string().nullable(),
  whatChanges: z.string().nullable(),
  recommendedAction: z.string().nullable(),
  blocksImport: z.boolean(),
  affectedCount: z.number().int().min(0),
  acknowledged: z.boolean(),
});

export const MigrationGetInput = MigrationRefInput;
export const MigrationGetOutput = z.object({
  migration: z.object({
    id: uuid,
    name: z.string(),
    source: migrationSource,
    sourceLabel: z.string(),
    status: migrationStatus,
    transitionEnabled: z.boolean(),
    transitionEndsAt: isoDateTime.nullable(),
    includeDeleted: z.boolean(),
    startedAt: isoDateTime.nullable(),
    importedAt: isoDateTime.nullable(),
    finalizedAt: isoDateTime.nullable(),
    totals: z.record(z.string(), z.unknown()),
    lastError: z.string().nullable(),
    /**
     * Whether this move has put anything in the business's own records yet (0088). It is the journal's
     * answer, not a count of progress: what deleting the move asks for turns on this and nothing else, so
     * the screen can offer the right one of the two rather than guess from the badge.
     */
    putRecordsHere: z.boolean(),
    /**
     * On a move that was taken back: how many of its records are still here because they arrived after it
     * was taken back (a batch that was already running, before 2026-11-23). Taking it back again puts them
     * away too. Zero on every other step.
     */
    leftBehind: z.number().int(),
  }),
  connection: z.object({
    id: uuid,
    status: migrationConnectionStatus,
    installKind: migrationInstallKind,
    displayName: z.string().nullable(),
    missingScopes: z.array(z.string()),
  }),
  scopes: z.array(
    z.object({
      id: uuid,
      name: z.string(),
      externalScopeId: z.string(),
      timezone: z.string().nullable(),
      status: migrationScopeStatus,
      selected: z.boolean(),
      workspaceId: uuid.nullable(),
      workspaceName: z.string().nullable(),
      createsWorkspace: z.boolean(),
      /** Set when another sub-account lands in the same business. */
      sharesWorkspaceWith: z.array(z.string()).default([]),
      totals: z.record(z.string(), z.unknown()),
      lastError: z.string().nullable(),
    }),
  ),
  inventory: z.array(InventoryRow),
  findings: z.array(FindingRow),
  /** Setup steps left: reconnect Stripe, change the DNS, finish a port. Never counted as failures. */
  tasks: z.array(
    z.object({
      id: uuid,
      kind: z.string(),
      provider: z.string(),
      label: z.string(),
      state: z.string(),
      instructions: z.string().nullable(),
      settingsPath: z.string().nullable(),
      workspaceId: uuid.nullable(),
      blocksLiveUse: z.boolean(),
    }),
  ),
  progress: z.array(
    z.object({
      category,
      categoryLabel: z.string(),
      scopeId: uuid.nullable(),
      found: z.number().int().min(0),
      imported: z.number().int().min(0),
      merged: z.number().int().min(0),
      skipped: z.number().int().min(0),
      failed: z.number().int().min(0),
      complete: z.boolean(),
    }),
  ),
  /** How many customers are waiting on somebody to say whether they are the same person. */
  needsReview: z.number().int().min(0),
  /**
   * What "Try again" can do something about: failures worth another go, refusals of ours a fix may have
   * cured, and files that broke on every try. Trying again never duplicates anything.
   */
  retryable: z.number().int().min(0),
  /** What didn't come across: a line per kind of record and reason, with how many. */
  problems: z.array(
    z.object({
      category: z.string(),
      categoryLabel: z.string(),
      code: z.string(),
      count: z.number().int().min(0),
      /** The reason, worded to follow the count: "45 belong to a customer who didn’t come across." */
      words: z.string(),
      /** Whether "Try again" goes back to these. */
      tryable: z.boolean(),
    }),
  ),
});

export const MigrationReviewQueueInput = z.object({
  ...inOrgOrWorkspace,
  migrationId: uuid,
  limit: z.number().int().min(1).max(100).default(25),
});
export const MigrationReviewQueueOutput = z.object({
  candidates: z.array(
    z.object({
      id: uuid,
      scopeName: z.string(),
      matchRule: z.string(),
      score: z.number().int(),
      reason: z.string(),
      incoming: z.object({
        name: z.string(),
        email: z.string().nullable(),
        phone: z.string().nullable(),
      }),
      here: z
        .array(
          z.object({
            id: uuid,
            name: z.string(),
            email: z.string().nullable(),
            phone: z.string().nullable(),
          }),
        )
        .default([]),
    }),
  ),
  remaining: z.number().int().min(0),
});

export const MigrationReportInput = MigrationRefInput;
export const MigrationReportOutput = z.object({
  migrationId: uuid,
  name: z.string(),
  sourceLabel: z.string(),
  status: migrationStatus,
  /** The headline: how many records are now here. */
  recordsMigrated: z.number().int().min(0),
  byCategory: z.array(
    z.object({
      category,
      categoryLabel: z.string(),
      found: z.number().int().min(0),
      imported: z.number().int().min(0),
      merged: z.number().int().min(0),
      skipped: z.number().int().min(0),
      failed: z.number().int().min(0),
      verified: z.boolean(),
    }),
  ),
  checks: z.array(
    z.object({
      kind: z.string(),
      category: z.string().nullable(),
      result: z.string(),
      expected: z.number().nullable(),
      actual: z.number().nullable(),
      summary: z.string().nullable(),
    }),
  ),
  findings: z.array(FindingRow),
  openTasks: z.number().int().min(0),
  failedItems: z.number().int().min(0),
  /** Where the downloadable file is, once the worker has written it. */
  reportPath: z.string().nullable(),
});
