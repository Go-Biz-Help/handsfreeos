/**
 * Where calls ring for each person (30 Nov 2026, the owner: "it should be able to ring cells and the app. the user
 * chooses which they want."). When a customer calls the business, each person picks what rings for them:
 * HandsFreeOS on a computer, their own confirmed cell (My cell phone), or both. It's kept in their own settings,
 * `settings.calls[<business id>]`, so it follows them to every device, can differ from business to business, and
 * nobody picks for someone else. No pick yet: a computer rings and the cell doesn't, as before. The number's own
 * "Other phones" (a desk phone, anyone's cell) ring as well. The same words on the web and the phone. Browser-safe.
 */
import { formatPhone } from '../crm/phone';
import { firstNameOf } from './teammate';

/** What rings for one person in one business. */
export interface CallRings {
  /** HandsFreeOS on a computer, in any browser where they turned calls on. */
  readonly computer: boolean;
  /** Their own confirmed cell (app.user_phones), behind the "press 1" screen. */
  readonly cell: boolean;
}

/** No pick yet: what rang before anyone could pick. */
export const DEFAULT_CALL_RINGS: CallRings = { computer: true, cell: false };

/** Someone's pick for a business, from their settings (`settings.calls[workspaceId]`), with the defaults filled in. */
export function callRingsOf(settings: unknown, workspaceId: string): CallRings {
  const calls = (settings as { calls?: unknown } | null | undefined)?.calls;
  const mine =
    calls && typeof calls === 'object'
      ? (calls as Record<string, unknown>)[workspaceId]
      : undefined;
  const r = (mine && typeof mine === 'object' ? mine : {}) as Record<string, unknown>;
  return {
    computer: typeof r['computer'] === 'boolean' ? r['computer'] : DEFAULT_CALL_RINGS.computer,
    cell: typeof r['cell'] === 'boolean' ? r['cell'] : DEFAULT_CALL_RINGS.cell,
  };
}

/** The whole `calls` setting with one business's pick in place, every other business's kept as it was. */
export function withCallRings(
  settings: unknown,
  workspaceId: string,
  rings: CallRings,
): Record<string, CallRings> {
  const calls = (settings as { calls?: unknown } | null | undefined)?.calls;
  const kept: Record<string, CallRings> = {};
  if (calls && typeof calls === 'object')
    for (const [id, value] of Object.entries(calls as Record<string, unknown>))
      if (id !== workspaceId && value && typeof value === 'object')
        kept[id] = callRingsOf({ calls: { [id]: value } }, id);
  return { ...kept, [workspaceId]: { computer: rings.computer, cell: rings.cell } };
}

/** One teammate's pick, as the number's "What rings" shows it. */
export interface TeamRings extends CallRings {
  readonly userId: string;
  readonly name: string;
  /** Whether they set a pick at all; someone who hasn't rings on a computer only. */
  readonly picked: boolean;
}

/** What rings for someone, one word each: ["Computer", "Cell"], or none. */
export function callRingsParts(r: CallRings): string[] {
  const parts: string[] = [];
  if (r.computer) parts.push('Computer');
  if (r.cell) parts.push('Cell');
  return parts;
}

/** "Computer and cell", "Computer", "Cell", "Nothing". */
export function callRingsShort(r: CallRings): string {
  const parts = callRingsParts(r);
  if (parts.length === 0) return 'Nothing';
  if (parts.length === 1) return parts[0]!;
  return `${parts[0]} and ${parts[1]!.toLowerCase()}`;
}

/** "Dana: computer and cell. Blake: cell. Sam: computer." for the Settings card's What rings row. */
export function teamRingsLine(team: readonly TeamRings[], myUserId: string | null): string {
  return team
    .map(
      (t) =>
        `${t.userId === myUserId ? 'You' : firstNameOf(t.name)}: ${callRingsShort(t).toLowerCase()}.`,
    )
    .join(' ');
}

/**
 * Who one number rings: its own people when it has any (phone_number_members), otherwise everyone on the team. A team
 * left out (an API from before 30 Nov 2026, in the minutes it ships after the apps) is nobody known yet.
 */
export function teamOfNumber<T extends { readonly userId: string }>(
  team: readonly T[] | null | undefined,
  memberUserIds: readonly string[] | null | undefined,
): T[] {
  const all = team ?? [];
  return memberUserIds?.length ? all.filter((t) => memberUserIds.includes(t.userId)) : [...all];
}

/** Whether anyone's own cell rings for calls (so the number doesn't ring only a computer). */
export const anyCellRings = (team: readonly TeamRings[]): boolean => team.some((t) => t.cell);

export const CALL_RINGS_WORDS = {
  title: 'Where calls ring for you',
  justYou: 'Just for you',
  /** "When a customer calls Bella’s Salon, these ring for you. Everyone on your team picks their own." */
  intro: (businessName: string) =>
    `When a customer calls ${businessName}, these ring for you. Everyone on your team picks their own.`,
  computer: {
    title: 'HandsFreeOS on a computer',
    hint: 'Rings while HandsFreeOS is open in a browser where you turned calls on.',
    ready: 'Ready in this browser',
    turnOn: 'Turn on calls in this browser',
    /** On the phone, which can't tell what a computer's browser does. */
    phoneHint:
      'Rings while HandsFreeOS is open in a browser on a computer, once you turn on calls there.',
    switchLabel: 'Ring HandsFreeOS on a computer',
  },
  cell: {
    title: 'Your cell',
    hint: 'Rings like any call. You press 1 to take it, so your cell’s voicemail can’t grab it.',
    switchLabel: 'Ring your cell',
    /** No cell yet. */
    add: 'Add your cell',
    addHint: 'Add your cell under My cell phone first. HandsFreeOS calls it once, and you press 1.',
    /** Entered but not confirmed. */
    confirm: 'Confirm your cell',
    confirmHint: (e164: string) =>
      `${formatPhone(e164)} isn’t confirmed yet. Confirm it under My cell phone: HandsFreeOS calls it once, and you press 1.`,
    change: 'Change number',
  },
  footer:
    'Everything you turn on rings at the same time. The first to answer takes the call. Every call is recorded and saved either way.',
  /** Both off. */
  nothing:
    'Nothing rings for you. Calls still ring for the rest of your team, then go to voicemail or your AI teammate.',
  saved: {
    computerOn: 'HandsFreeOS on a computer rings for calls again',
    computerOff: 'Calls won’t ring HandsFreeOS on a computer for you',
    cellOn: (e164: string) => `${formatPhone(e164)} rings for calls now`,
    cellOff: 'Your cell won’t ring for calls',
  },
  /** The browser's calls control when this person turned the computer off. */
  offHere: 'Calls don’t ring on a computer for you',
  /** The number's "What rings": everyone on the team, each with their own pick. */
  team: {
    title: 'Your team',
    always: 'Always on',
    hint: 'Each person picks where calls ring for them: HandsFreeOS on a computer, their own cell, or both. They pick under Where calls ring for you.',
    you: '(you)',
    notPicked: 'Hasn’t picked yet',
    changeYours: 'Change yours',
    nobody: 'Nobody on your team uses the inbox yet, so nothing of theirs rings.',
    /** The number's What rings, in one line. */
    summary: 'Your team, each where they picked',
    otherPhones: (n: number) => (n === 1 ? '1 other phone' : `${n} other phones`),
  },
  /** The cell check in the command. */
  notConfirmed: (e164: string | null) =>
    e164
      ? `${formatPhone(e164)} isn’t confirmed yet, so it can’t ring for calls. Confirm it under My cell phone in your account: HandsFreeOS calls it once, and you press 1.`
      : 'You haven’t added your cell yet, so there’s nothing to ring. Add it under My cell phone in your account: HandsFreeOS calls it once, and you press 1.',
  /**
   * The founder in a customer's business as its owner (30 Nov 2026, the owner: "i should be seeing what the user
   * sees"): the business owner's picks, which the founder changes for them. Their cell is theirs to add and confirm.
   */
  standIn: {
    /** "Blake’s picks", where Just for you is. */
    badge: (first: string) => `${first}’s picks`,
    /** "When a customer calls Bella’s Salon, these ring for Blake. You’re seeing and changing Blake’s own picks." */
    intro: (businessName: string, first: string) =>
      `When a customer calls ${businessName}, these ring for ${first}. You’re seeing and changing ${first}’s own picks.`,
    computerHint: (first: string) =>
      `Rings while HandsFreeOS is open in a browser where ${first} turned calls on.`,
    cellTitle: (first: string) => `${first}’s cell`,
    cellHint: (first: string) =>
      `Rings like any call. ${first} presses 1 to take it, so their cell’s voicemail can’t grab it.`,
    addHint: (first: string) =>
      `${first} hasn’t added a cell. They add it under My cell phone in their account, and press 1 on the call HandsFreeOS makes.`,
    confirmHint: (first: string, e164: string) =>
      `${formatPhone(e164)} isn’t confirmed yet. ${first} confirms it under My cell phone in their account: HandsFreeOS calls it once, and they press 1.`,
    computerSwitch: (first: string) => `Ring HandsFreeOS on a computer for ${first}`,
    cellSwitch: (first: string) => `Ring ${first}’s cell`,
    nothing: (first: string) =>
      `Nothing rings for ${first}. Calls still ring for the rest of the team, then go to voicemail or the AI teammate.`,
    saved: {
      computerOn: (first: string) => `HandsFreeOS on a computer rings for ${first} again`,
      computerOff: (first: string) => `Calls won’t ring HandsFreeOS on a computer for ${first}`,
      cellOn: (e164: string) => `${formatPhone(e164)} rings for calls now`,
      cellOff: (first: string) => `${first}’s cell won’t ring for calls`,
    },
    /** The cell check in the command. */
    notConfirmed: (first: string, e164: string | null) =>
      e164
        ? `${formatPhone(e164)} isn’t confirmed yet, so it can’t ring for calls. ${first} confirms it under My cell phone in their account: HandsFreeOS calls it once, and they press 1.`
        : `${first} hasn’t added a cell yet, so there’s nothing to ring. They add it under My cell phone in their account, and press 1 on the call HandsFreeOS makes.`,
  },
} as const;
