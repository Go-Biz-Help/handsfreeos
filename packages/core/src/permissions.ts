/**
 * Fixed roles and permissions for Milestone 1. `app.role_permissions` in the database is the
 * enforcement copy (used by RLS); test/permissions-parity.test.ts asserts both stay identical.
 */
export const WORKSPACE_ROLES = ['owner', 'admin', 'member'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const ORG_ROLES = ['owner', 'admin'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

/**
 * The third axis (M13): HandsFreeOS's own support people. A staff role gives no standing in any business —
 * it opens the support desk, and lets someone look at a business read-only, with a reason, for a while.
 */
export const STAFF_ROLES = ['agent', 'lead', 'admin'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_PERMISSIONS = {
  owner: [
    'workspace.read',
    'workspace.update',
    'workspace.delete',
    'members.read',
    'members.invite',
    'members.change_role',
    'members.remove',
    // Viewing the app as a teammate below them, read-only (20261018000100).
    'members.view_as',
    'invitations.read',
    'invitations.revoke',
    'audit.read',
    'records.read',
    'records.write',
    'records.archive',
    // Deleting customers, conversations and bookings for good, through the 30-day Deleted bin (20261027000400):
    // owners only, unless an owner gives it to a role or a person.
    'records.delete',
    'records.assign',
    // Real Estate round six: putting a record on legal hold, and lifting one.
    'records.hold',
    'records.import',
    'pipelines.manage',
    'tags.manage',
    'files.delete',
    'inbox.use',
    'channels.manage',
    'assistant.use',
    'calendars.manage',
    'appointments.write',
    'workflows.manage',
    'knowledge.manage',
    // The business's main offer (20261027006100), which only shows while an add-on that uses it is on.
    'main_offer.manage',
    // Its partners and what they earn (20261027008600), the same way.
    'partners.manage',
    'ai_team.manage',
    'money.read',
    'money.bill',
    'money.manage',
    'migrations.manage',
    'forms.manage',
    // Documents to sign (20261027015200): making templates, and sending them to customers.
    'documents.manage',
    'documents.send',
    'templates.manage',
    'reviews.manage',
    'fields.manage',
    'permissions.manage',
    // Add-ons (0108): installing, turning off and uninstalling them, and permanently deleting an add-on's data,
    // which only owners do and a business can never hand out.
    'addons.manage',
    'addons.purge',
  ],
  admin: [
    'workspace.read',
    'workspace.update',
    'members.read',
    'members.invite',
    'members.change_role',
    'members.remove',
    'members.view_as',
    'invitations.read',
    'invitations.revoke',
    'audit.read',
    'records.read',
    'records.write',
    'records.archive',
    'records.assign',
    'records.hold',
    'records.import',
    'pipelines.manage',
    'tags.manage',
    'files.delete',
    'inbox.use',
    'channels.manage',
    'assistant.use',
    'calendars.manage',
    'appointments.write',
    'workflows.manage',
    'knowledge.manage',
    'main_offer.manage',
    'partners.manage',
    'ai_team.manage',
    'money.read',
    'money.bill',
    'money.manage',
    'migrations.manage',
    'forms.manage',
    'documents.manage',
    'documents.send',
    'templates.manage',
    'reviews.manage',
    'fields.manage',
    'addons.manage',
  ],
  member: [
    'workspace.read',
    'members.read',
    'records.read',
    'records.write',
    'inbox.use',
    'assistant.use',
    'appointments.write',
    'money.read',
    'documents.send',
  ],
  org_owner: [
    'org.read',
    'org.update',
    'org.delete',
    'org.members.manage',
    'workspace.create',
    'org.audit.read',
    'org.templates.manage',
    'org.migrations.manage',
  ],
  org_admin: [
    'org.read',
    'workspace.create',
    'org.audit.read',
    'org.templates.manage',
    'org.migrations.manage',
  ],
  staff_agent: [
    'support.read',
    'support.reply',
    'platform.businesses.read',
    'platform.view_as',
    // Ideas (0102): answering as the team, tidying, merging duplicates and taking down spam.
    'platform.ideas.moderate',
  ],
  staff_lead: [
    'support.read',
    'support.reply',
    'support.assign',
    'support.manage',
    'platform.businesses.read',
    'platform.view_as',
    'platform.health.read',
    'platform.ideas.moderate',
    // Moving an idea along the roadmap (which emails its followers) and writing What's new.
    'platform.ideas.manage',
  ],
  staff_admin: [
    'support.read',
    'support.reply',
    'support.assign',
    'support.manage',
    'platform.businesses.read',
    'platform.view_as',
    'platform.health.read',
    'platform.staff.manage',
    'platform.rates.manage',
    // Which model a business's calls think with (the phone model): HandsFreeOS's AI spend, like the rates.
    'platform.ai.manage',
    'platform.wallets.adjust',
    'platform.founding.manage',
    'platform.ideas.moderate',
    'platform.ideas.manage',
    // Switching an add-on off for every business, or marking it deprecated (platform.addon_overrides).
    'platform.addons.manage',
    // Marking HandsFreeOS's own business, the one that may use handsfreeos.com for its email (M19).
    'platform.own_business.manage',
    // Opening partner payouts for a business: HandsFreeOS charging its card and paying its partners (partners stage 3).
    'platform.partner_payouts.manage',
    // HandsFreeOS's own affiliate program (20261027014000): who's in, and what HandsFreeOS pays them.
    'platform.affiliates.manage',
    // Admin → Try onboarding (20261027027400): practice businesses that go through every onboarding, kept by nobody.
    'platform.practice.use',
    // Admin → Money (20261027039800): HandsFreeOS's own books, and what's left with each provider.
    'platform.money.manage',
    // Admin → Broadcasts (20261027039900): emails and notifications from HandsFreeOS to the people who use it.
    'platform.broadcasts.manage',
  ],
} as const satisfies Record<string, readonly string[]>;

export type RoleKey = keyof typeof ROLE_PERMISSIONS;
export type Permission = (typeof ROLE_PERMISSIONS)[RoleKey][number];
/** Everything anyone can do inside a business: the owner has all of it. */
export type WorkspacePermission = (typeof ROLE_PERMISSIONS)['owner'][number];

// ---------- permissions a business sets (0106) ----------

/** One permission an owner can turn on or off, in plain words, with what it stands on. */
export interface PermissionInfo {
  readonly permission: WorkspacePermission;
  readonly label: string;
  readonly description: string;
  /** What it needs to mean anything, all the way down: off whenever any of these is off. */
  readonly requires: readonly WorkspacePermission[];
}

export interface PermissionGroup {
  readonly title: string;
  readonly permissions: readonly PermissionInfo[];
}

/**
 * What an owner may turn on or off for the Admin and Member roles, or for one person, grouped as the settings page
 * shows them. `app.customizable_permissions` holds the same list and requirements (permissions-parity.test.ts).
 * Everything else stays with the role: opening the business and seeing its customers and team are never taken away,
 * and deleting the business and setting permissions are never handed out.
 */
export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    title: 'Contacts',
    permissions: [
      {
        permission: 'records.write',
        label: 'Add and edit customers',
        description: 'Customers, companies, leads, tasks and notes.',
        requires: ['records.read'],
      },
      {
        permission: 'records.assign',
        label: 'Choose who’s on a customer',
        description:
          'Who a customer is assigned to, which decides whose bills and threads members see.',
        requires: ['records.read', 'records.write'],
      },
      {
        permission: 'records.archive',
        label: 'Archive and restore',
        description: 'Customers, companies, leads and conversations.',
        requires: ['records.read', 'records.write'],
      },
      {
        permission: 'records.delete',
        label: 'Delete for good',
        description:
          'Customers, conversations and bookings, with everything about them. They wait 30 days in the Deleted bin first.',
        requires: ['records.read', 'records.write', 'records.archive'],
      },
      {
        permission: 'records.hold',
        label: 'Put records on legal hold',
        description:
          'Keep a record’s files and history exactly as they are until the hold is lifted.',
        requires: ['records.read'],
      },
      {
        permission: 'records.import',
        label: 'Import customers',
        description: 'Bring customers in from a spreadsheet.',
        requires: ['records.read', 'records.write'],
      },
      {
        permission: 'tags.manage',
        label: 'Set up tags',
        description: 'Add, rename and remove the business’s tags.',
        requires: ['records.read', 'records.write'],
      },
      {
        permission: 'pipelines.manage',
        label: 'Set up pipelines',
        description: 'The stages leads move through.',
        requires: ['records.read', 'records.write'],
      },
      {
        permission: 'fields.manage',
        label: 'Set up custom fields',
        description: 'The extra details kept on customers and other records.',
        requires: ['records.read', 'records.write'],
      },
      {
        permission: 'files.delete',
        label: 'Delete files',
        description: 'Photos and documents on any record, not only their own.',
        requires: ['records.read', 'records.write'],
      },
    ],
  },
  {
    title: 'Inbox and calls',
    permissions: [
      {
        permission: 'inbox.use',
        label: 'Use the inbox',
        description: 'Read and answer texts, email, calls and website chat.',
        requires: [],
      },
      {
        permission: 'channels.manage',
        label: 'Set up numbers and email',
        description: 'Phone numbers, email addresses and the website chat — and see every thread.',
        requires: ['inbox.use'],
      },
    ],
  },
  {
    title: 'Calendar',
    permissions: [
      {
        permission: 'appointments.write',
        label: 'Book and change visits',
        description: 'On any calendar they can see.',
        requires: [],
      },
      {
        permission: 'calendars.manage',
        label: 'Set up calendars',
        description: 'Calendars, services, hours and booking pages.',
        requires: ['appointments.write'],
      },
    ],
  },
  {
    title: 'Money',
    permissions: [
      {
        permission: 'money.read',
        label: 'See bills for their work',
        description:
          'Estimates, invoices and payments for the customers, leads and visits they’re on.',
        requires: [],
      },
      {
        permission: 'money.bill',
        label: 'Send estimates and invoices, start plans',
        description:
          'For the customers they can see bills for, paid into the accounts they may use. Take a payment by hand.',
        requires: ['money.read'],
      },
      {
        permission: 'money.manage',
        label: 'Manage all money',
        description: 'Every bill, refunds, products, money settings and payment accounts.',
        requires: ['money.bill', 'money.read'],
      },
    ],
  },
  {
    title: 'Documents',
    permissions: [
      {
        permission: 'documents.send',
        label: 'Send documents to sign',
        description: 'Send a template to the customers they can see, remind them, and void one.',
        requires: ['records.read'],
      },
      {
        permission: 'documents.manage',
        label: 'Make document templates',
        description: 'Upload PDFs, place the fields people sign and fill in, and change the words.',
        requires: [],
      },
    ],
  },
  {
    title: 'Automations and AI',
    permissions: [
      {
        permission: 'workflows.manage',
        label: 'Build automations',
        description: 'Workflows, and approving the steps that wait for a person.',
        requires: [],
      },
      {
        permission: 'forms.manage',
        label: 'Build forms',
        description: 'Forms, surveys and quizzes.',
        requires: [],
      },
      {
        permission: 'reviews.manage',
        label: 'Manage reviews',
        description: 'Review sites and asking for reviews.',
        requires: [],
      },
      {
        permission: 'templates.manage',
        label: 'Take in agency templates',
        description: 'Templates and knowledge packs the agency sends.',
        requires: [],
      },
      {
        permission: 'assistant.use',
        label: 'Use Ask HandsFreeOS',
        description: 'The assistant that answers questions and gets work done.',
        requires: [],
      },
      {
        permission: 'knowledge.manage',
        label: 'Edit the knowledge base',
        description: 'What the AI teammate and the assistant answer from.',
        requires: [],
      },
      {
        permission: 'ai_team.manage',
        label: 'Run the AI teammate',
        description: 'Its settings, and approving what it wants to send.',
        requires: [],
      },
    ],
  },
  {
    title: 'Business and team',
    permissions: [
      {
        permission: 'workspace.update',
        label: 'Change business settings',
        description: 'Name, time zone and the settings every page shares.',
        requires: [],
      },
      {
        permission: 'main_offer.manage',
        label: 'Build the main offer',
        description:
          'Who the business helps, the result, the guarantee and the price that its sales add-ons use.',
        requires: [],
      },
      {
        permission: 'partners.manage',
        label: 'Manage partners',
        description:
          'Who the business’s partners are, their share, the clients they sent and what they earned.',
        requires: [],
      },
      {
        permission: 'audit.read',
        label: 'See the audit log',
        description: 'Who changed what, and when.',
        requires: [],
      },
      {
        permission: 'migrations.manage',
        label: 'Move data in from another CRM',
        description: 'GoHighLevel and the other systems a business moves from.',
        requires: [],
      },
      {
        permission: 'addons.manage',
        label: 'Install and turn off add-ons',
        description:
          'Adding add-ons, turning them on and off, and uninstalling them. Only owners delete their data.',
        requires: [],
      },
      {
        permission: 'members.invite',
        label: 'Invite people',
        description: 'At their own role or below.',
        requires: ['invitations.read'],
      },
      {
        permission: 'invitations.read',
        label: 'See pending invitations',
        description: 'Who has been invited and not joined yet.',
        requires: [],
      },
      {
        permission: 'invitations.revoke',
        label: 'Cancel invitations',
        description: 'Before someone joins.',
        requires: ['invitations.read'],
      },
      {
        permission: 'members.change_role',
        label: 'Change people’s roles',
        description: 'Up to their own role, never an owner’s.',
        requires: [],
      },
      {
        permission: 'members.remove',
        label: 'Remove people',
        description: 'At their own role or below.',
        requires: [],
      },
      {
        permission: 'members.view_as',
        label: 'View the app as someone',
        description: 'See what a teammate below them sees, read-only.',
        requires: [],
      },
    ],
  },
];

/** Every permission an owner can set, in the order the settings page lists them. */
export const CUSTOMIZABLE_PERMISSIONS: readonly PermissionInfo[] = PERMISSION_GROUPS.flatMap(
  (g) => g.permissions,
);

export const isCustomizablePermission = (p: string): p is WorkspacePermission =>
  CUSTOMIZABLE_PERMISSIONS.some((c) => c.permission === p);

/**
 * Why a permission that is turned on still does nothing, as Settings → Permissions and a person's permissions say it:
 * the first thing it stands on that is off, in words ("Off until “Add and edit customers” is on"). Null when it
 * works, or when it is off anyway.
 */
export function permissionHeldBack(
  info: PermissionInfo,
  on: boolean,
  effective: readonly string[],
): string | null {
  if (!on || effective.includes(info.permission)) return null;
  const missing = info.requires.find((r) => !effective.includes(r));
  const name = missing
    ? (CUSTOMIZABLE_PERMISSIONS.find((c) => c.permission === missing)?.label ?? null)
    : null;
  return name ? `Off until “${name}” is on` : 'Off until what it needs is on';
}

/** The roles whose permissions a business may change. Owners always keep everything. */
export const CUSTOMIZABLE_ROLES = ['admin', 'member'] as const;
export type CustomizableRole = (typeof CUSTOMIZABLE_ROLES)[number];

/** A business's own answer for one permission: on, off, or (absent) the level above it. */
export type PermissionSettings = Readonly<Partial<Record<string, boolean>>>;

/**
 * What someone with this role may do here, given the business's setting for the role and (for one person) their
 * own: their setting wins, then the role's, then the default; a permission whose requirements are off is off; an
 * owner has everything. private.user_permissions() in the database says the same, and is the one that decides —
 * this is for showing what a setting will do before it is saved.
 */
export function effectivePermissions(
  role: WorkspaceRole,
  roleSettings: PermissionSettings = {},
  personSettings: PermissionSettings = {},
): WorkspacePermission[] {
  const defaults = ROLE_PERMISSIONS[role] as readonly string[];
  if (role === 'owner') return [...(defaults as readonly WorkspacePermission[])].sort();
  const candidates = new Set<string>([
    ...defaults,
    ...CUSTOMIZABLE_PERMISSIONS.map((c) => c.permission),
  ]);
  const settable = new Set<string>(CUSTOMIZABLE_PERMISSIONS.map((c) => c.permission));
  const base = new Map<string, boolean>();
  for (const p of candidates)
    base.set(
      p,
      settable.has(p)
        ? (personSettings[p] ?? roleSettings[p] ?? defaults.includes(p))
        : defaults.includes(p),
    );
  const requirements = new Map(CUSTOMIZABLE_PERMISSIONS.map((c) => [c.permission, c.requires]));
  return [...candidates]
    .filter(
      (p) =>
        base.get(p) && (requirements.get(p as WorkspacePermission) ?? []).every((q) => base.get(q)),
    )
    .sort() as WorkspacePermission[];
}

/**
 * Who is asking, as far as permissions go: their role, and what the business lets them do when that is known (0106)
 * — the API gives it, the phone's access row holds it. Code that only has a role still works, with the defaults.
 */
export interface Grants {
  readonly role: WorkspaceRole | null;
  readonly permissions?: readonly string[] | null;
}

/** Whether they may: by what the business lets them do when known, else by their role's defaults. */
export function holds(who: Grants, permission: Permission): boolean {
  if (who.permissions) return who.permissions.includes(permission);
  return hasWorkspacePermission(who.role, permission);
}

/** Whether a list of permissions — someone's, as the API or the phone's copy gives it — includes one. */
export const can = (
  permissions: readonly string[] | null | undefined,
  permission: WorkspacePermission,
): boolean => !!permissions?.includes(permission);

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  agent: 'Support agent',
  lead: 'Support lead',
  admin: 'Support admin',
};
export const STAFF_ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  agent:
    'Answers tickets, answers ideas as the team, and can look at a business read-only to see what the customer sees.',
  lead: 'Everything an agent does, plus assigning tickets, saved replies, the health page, the roadmap and What’s new.',
  admin: 'Everything a lead does, plus inviting and removing support people.',
};

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
};
export const ROLE_DESCRIPTIONS: Record<WorkspaceRole, string> = {
  owner: 'Full control, including deleting the workspace and managing other Owners.',
  admin: 'Manages people and settings. Cannot change or remove Owners.',
  member: 'Works in the workspace. Cannot invite or manage people.',
};

/** member 1 < admin 2 < owner 3; anything else 0. */
export function roleRank(role: string | null | undefined): number {
  switch (role) {
    case 'owner':
      return 3;
    case 'admin':
      return 2;
    case 'member':
      return 1;
    default:
      return 0;
  }
}

/** You may grant, change to, or act on a role only at or below your own rank. */
export function canActOnRole(actorRole: WorkspaceRole | null, targetRole: WorkspaceRole): boolean {
  return roleRank(actorRole) > 0 && roleRank(targetRole) <= roleRank(actorRole);
}

/**
 * What handing someone a role would give them that whoever hands it out may not do here: empty when they may. The
 * rank alone isn't enough, or an admin a business kept from something could invite or promote somebody to the
 * role's full set. `granted` is what the role would give them (effectivePermissions with the business's settings);
 * `already` is what they hold now, so moving someone down never counts as handing anything out.
 */
export function permissionsBeyond(
  actor: Grants,
  granted: readonly string[],
  already: readonly string[] = [],
): string[] {
  return granted.filter((p) => !already.includes(p) && !holds(actor, p as Permission));
}

/**
 * Whether someone may view the app as a teammate (20261018000100): they hold members.view_as, the teammate's role is
 * below theirs, the teammate can do nothing they can't, and where the business shows people only their own threads or
 * bills, they see all of them. So a view never shows more than they could see as themselves. private.may_view_as()
 * says the same in the database and is the one that decides; this is for offering it. `inboxPerPerson` is the
 * business's setting (workspace.get); left out, the database still decides. HandsFreeOS, with a business open, views as
 * anyone in it, and its own pages offer that.
 */
export function mayViewAs(
  viewer: Grants,
  person: { readonly role: string; readonly permissions: readonly string[] },
  business: { readonly inboxPerPerson?: boolean } = {},
): boolean {
  const has = (p: Permission) => person.permissions.includes(p);
  return (
    holds(viewer, 'members.view_as') &&
    roleRank(person.role) < roleRank(viewer.role) &&
    permissionsBeyond(viewer, person.permissions).length === 0 &&
    // Someone who sees only their own threads, or their own bills, would see the teammate's through the view.
    !(business.inboxPerPerson && !holds(viewer, 'channels.manage') && has('inbox.use')) &&
    (holds(viewer, 'money.manage') || !has('money.read'))
  );
}

export function isOrgPermission(permission: Permission): boolean {
  return permission.startsWith('org.') || permission === 'workspace.create';
}

/** Answering support and running the platform: checked against a staff role, never against a business role. */
export function isStaffPermission(permission: Permission): boolean {
  return permission.startsWith('support.') || permission.startsWith('platform.');
}

export function hasStaffPermission(role: StaffRole | null, permission: Permission): boolean {
  if (!role) return false;
  return (ROLE_PERMISSIONS[`staff_${role}`] as readonly string[]).includes(permission);
}

export function hasWorkspacePermission(
  role: WorkspaceRole | null,
  permission: Permission,
): boolean {
  if (!role) return false;
  return (ROLE_PERMISSIONS[role] as readonly string[]).includes(permission);
}

export function hasOrgPermission(role: OrgRole | null, permission: Permission): boolean {
  if (!role) return false;
  return (ROLE_PERMISSIONS[`org_${role}`] as readonly string[]).includes(permission);
}

/** Highest of a direct workspace role and the org role's implied workspace role. */
export function effectiveWorkspaceRole(
  direct: WorkspaceRole | null,
  orgRole: OrgRole | null,
): WorkspaceRole | null {
  const candidates: WorkspaceRole[] = [];
  if (direct) candidates.push(direct);
  if (orgRole) candidates.push(orgRole);
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => roleRank(b) - roleRank(a))[0] ?? null;
}

/** An add-on's own permission as its manifest describes it, which core's lists don't hold. */
export interface AddonPermissionWords {
  readonly label: string;
  readonly defaultRoles: readonly string[];
  readonly customizable?: boolean;
}

/**
 * What a person refused for lacking `permission` reads: what they'd need, and who can give it. `role` is theirs in
 * the business, null when they aren't in it. `addon` describes an add-on's own permission (its manifest's entry).
 */
export function missingPermissionMessage(
  permission: Permission,
  role: WorkspaceRole | null,
  addon?: AddonPermissionWords,
): string {
  if (isStaffPermission(permission))
    return 'Your support role doesn’t cover that. A support admin can change your role.';
  if (isOrgPermission(permission))
    return 'Only an owner or admin of the agency can do that. Ask one of them.';
  if (!role) return 'You’re not in this business. Ask one of its owners to invite you.';
  const label = addon
    ? addon.customizable !== false
      ? addon.label
      : null
    : CUSTOMIZABLE_PERMISSIONS.find((p) => p.permission === permission)?.label;
  if (label)
    return `You need the “${label}” permission for that. An owner of this business can turn it on for you in Settings → Permissions.`;
  if (!(addon ? addon.defaultRoles.includes('admin') : hasWorkspacePermission('admin', permission)))
    return 'Only an owner of this business can do that. Ask one of them.';
  return 'Only owners and admins of this business can do that. Ask an owner to change your role on the Members page.';
}
