/**
 * Where calls ring for each person (30 Nov 2026, the owner: "it should be able to ring cells and the app. the user
 * chooses which they want."). When a customer calls the business, each person picks what rings for them:
 * HandsFreeOS on a computer, the HandsFreeOS phone app (like a normal call, app 1.0.1 and later), their own confirmed
 * cell (My cell phone), or any mix. It's kept in their own settings, `settings.calls[<business id>]`, so it follows
 * them to every device, can differ from business to business, and nobody picks for someone else. No pick yet: a
 * computer rings and nothing else does, as before; the app rings once they turn it on (on the phone, or here). The
 * number's own "Other phones" (a desk phone, anyone's cell) ring as well. The same words on the web and the phone.
 * Browser-safe.
 */
import { formatPhone } from '../crm/phone';
import { firstNameOf } from './teammate';

/** What rings for one person in one business. */
export interface CallRings {
  /** HandsFreeOS on a computer, in any browser where they turned calls on. */
  readonly computer: boolean;
  /** The HandsFreeOS app on every phone they're signed in on that can ring (1.0.1 and later). */
  readonly app: boolean;
  /** Their own confirmed cell (app.user_phones), behind the "press 1" screen. */
  readonly cell: boolean;
}

/**
 * The name the HandsFreeOS app rings under for someone (30 Nov 2026): `m` and their id's digits, apart from their
 * browsers' `u…`, so a call can ring the app without the computer and the other way round. Every phone they're signed
 * in on that turned calls on rings under it. The worker dials it; the phone checks a call is for whoever is signed in.
 */
export const appCallIdentity = (userId: string): string => `m${userId.replace(/-/g, '')}`;

/** The first version of the HandsFreeOS app that rings like a call. */
export const APP_CALLS_SINCE = '1.0.1';

/** Whether an install of the app (its version, "1.0.1") can ring for calls. */
export function appVersionRings(version: string): boolean {
  const parts = (v: string) => v.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const [a, b] = [parts(version), parts(APP_CALLS_SINCE)];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return true;
}

/**
 * The phones someone is signed in on that can ring for calls (push_device.list: the app, 1.0.1 and later), by name,
 * for the web's app row ("On Dana’s iPhone").
 */
export function ringingPhoneNames(
  devices:
    | readonly {
        readonly deviceName: string | null;
        readonly platform: string;
        readonly appVersion: string;
      }[]
    | null
    | undefined,
): string[] {
  return (devices ?? [])
    .filter((d) => appVersionRings(d.appVersion))
    .map((d) => d.deviceName?.trim() || (d.platform === 'ios' ? 'an iPhone' : 'an Android phone'));
}

/** No pick yet: what rang before anyone could pick. */
export const DEFAULT_CALL_RINGS: CallRings = { computer: true, app: false, cell: false };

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
    app: typeof r['app'] === 'boolean' ? r['app'] : DEFAULT_CALL_RINGS.app,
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
  return { ...kept, [workspaceId]: { computer: rings.computer, app: rings.app, cell: rings.cell } };
}

/** One teammate's pick, as the number's "What rings" shows it. */
export interface TeamRings extends CallRings {
  readonly userId: string;
  readonly name: string;
  /** Whether they set a pick at all; someone who hasn't rings on a computer only. */
  readonly picked: boolean;
}

/** What rings for someone, one word each: ["Computer", "App", "Cell"], or none. */
export function callRingsParts(r: CallRings): string[] {
  const parts: string[] = [];
  if (r.computer) parts.push('Computer');
  if (r.app) parts.push('App');
  if (r.cell) parts.push('Cell');
  return parts;
}

/** "Computer, app and cell", "Computer and cell", "App", "Nothing". */
export function callRingsShort(r: CallRings): string {
  const parts = callRingsParts(r);
  if (parts.length === 0) return 'Nothing';
  const [first, ...rest] = parts;
  if (!rest.length) return first!;
  const tail = rest.map((p) => p.toLowerCase());
  return `${[first!, ...tail.slice(0, -1)].join(', ')} and ${tail[tail.length - 1]}`;
}

/** "Dana: computer and app. Blake: app and cell. Sam: computer." for the Settings card's What rings row. */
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
  app: {
    title: 'The HandsFreeOS app',
    /** On the phone itself, which is the app. */
    titleHere: 'This phone',
    hint: 'Rings like a normal call, even when the app is closed or the phone is locked.',
    hintHere: 'Rings like a normal call, even when the app is closed.',
    switchLabel: 'Ring the HandsFreeOS app',
    switchLabelHere: 'Ring this phone',
    /** "On Dana’s iPhone", "On Dana’s iPhone and 1 more" (the phones signed in that can ring). */
    onPhones: (names: readonly string[]) =>
      names.length === 0
        ? ''
        : names.length === 1
          ? `On ${names[0]}`
          : `On ${names[0]} and ${names.length - 1} more`,
    /** Turned on with no phone that can ring yet. */
    noPhone:
      'No phone can ring yet. Install the HandsFreeOS app (or update it), sign in, and turn on calls there.',
    /** The phone's own status under the switch. */
    ready: 'Ready',
    /** The phone says the microphone is off for HandsFreeOS. */
    noMic:
      'The microphone is off for HandsFreeOS, so you can’t talk on calls here. Turn it on in your phone’s Settings → HandsFreeOS.',
    /** Couldn't sign this phone up for calls (no signal, or the carrier didn't answer). */
    notReady: 'This phone isn’t ready to ring yet. It tries again when the app opens.',
    /** Signing this phone up for calls now. */
    signingUp: 'Getting this phone ready to ring…',
    /** Android: notifications are off for HandsFreeOS, so a call has nowhere to show. */
    noNotifications:
      'Notifications are off for HandsFreeOS, so calls can’t ring this phone. Turn them on in Settings → Notifications.',
    /** Settings → Calls on the phone: call the number to see what rings. */
    tryIt: {
      title: 'Try it',
      body: 'Call your business number from another phone and see what rings.',
    },
    /** The phone's call screen, once a call is answered here. */
    call: {
      /** "Bella’s Salon line". */
      line: (businessName: string) => `${businessName} line`,
      recording: 'Recording',
      connecting: 'Connecting…',
      reconnecting: 'Reconnecting…',
      ended: 'Call ended',
      /** A call this phone placed, until the customer picks up. */
      calling: 'Calling…',
      /** No name and no number came with the call. */
      unknown: 'A customer',
      mute: 'Mute',
      unmute: 'Unmute',
      keypad: 'Keypad',
      hideKeypad: 'Hide keypad',
      speaker: 'Speaker',
      hangUp: 'Hang up',
      /** "Open Jane’s page". */
      openPage: (firstName: string) => `Open ${firstName}’s page`,
      /** The bar over other screens while the call goes on. */
      back: 'Back to the call',
    },
    /**
     * The keypad (the owner, 30 Nov 2026: "need a dialer in the phone app"): calls any number from the business number,
     * over the internet like a call that rings the app, so the customer sees the business and it's recorded and saved.
     */
    dial: {
      /** The Inbox's top-bar button, and the screen's name. */
      title: 'Keypad',
      close: 'Close',
      /** "Calls from (719) 623-2211". */
      from: (e164: string) => `Calls from ${formatPhone(e164)}`,
      call: 'Call',
      erase: 'Delete',
      noNumber:
        'This business doesn’t have a phone number yet, so calls can’t go out. Get one on the web under Settings → Texting & calls.',
      notReady:
        'The business number is still being set up, so calls can’t go out yet. Try again in a few minutes.',
      notANumber: 'That isn’t a whole phone number yet. Check it and try again.',
      offline: 'Calls need a connection. Try again when this phone is back online.',
      micDenied:
        'HandsFreeOS can’t use the microphone, so you couldn’t talk on the call. Turn it on in your phone’s Settings, under HandsFreeOS.',
      openSettings: 'Open Settings',
      /** The calling kit refused to start the call. */
      failed: 'The call couldn’t start. Try again in a moment.',
    },
    /** The turn-on screen, shown once a business has a number. */
    turnOn: {
      title: 'Calls can ring this phone now',
      body: (businessName: string) =>
        `When a customer calls ${businessName}, this phone rings like a normal call, even when the app is closed.`,
      micTitle: 'It asks for the microphone',
      micBody: 'So you can talk on calls. Nothing is heard unless you’re on one.',
      savedTitle: 'Every call is still saved',
      savedBody: 'Recorded, written out and added to the customer’s timeline, like today.',
      cellTitle: 'Your cell keeps ringing too',
      cellBody: 'You picked it before. Change what rings any time in Settings → Calls.',
      go: 'Turn on calls',
      later: 'Not now',
    },
  },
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
  /** Everything off. */
  nothing:
    'Nothing rings for you. Calls still ring for the rest of your team, then go to voicemail or your AI teammate.',
  saved: {
    computerOn: 'HandsFreeOS on a computer rings for calls again',
    computerOff: 'Calls won’t ring HandsFreeOS on a computer for you',
    appOn: 'The HandsFreeOS app rings for calls now',
    appOnHere: 'This phone rings for calls now',
    appOff: 'Calls won’t ring the HandsFreeOS app for you',
    cellOn: (e164: string) => `${formatPhone(e164)} rings for calls now`,
    cellOff: 'Your cell won’t ring for calls',
  },
  /** The browser's calls control when this person turned the computer off. */
  offHere: 'Calls don’t ring on a computer for you',
  /** The number's "What rings": everyone on the team, each with their own pick. */
  team: {
    title: 'Your team',
    always: 'Always on',
    hint: 'Each person picks where calls ring for them: HandsFreeOS on a computer, the HandsFreeOS app, their own cell, or any mix. They pick under Where calls ring for you.',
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
    appHint: (first: string) =>
      `Rings like a normal call on the phones where ${first} is signed in to the HandsFreeOS app and turned calls on.`,
    cellTitle: (first: string) => `${first}’s cell`,
    cellHint: (first: string) =>
      `Rings like any call. ${first} presses 1 to take it, so their cell’s voicemail can’t grab it.`,
    addHint: (first: string) =>
      `${first} hasn’t added a cell. They add it under My cell phone in their account, and press 1 on the call HandsFreeOS makes.`,
    confirmHint: (first: string, e164: string) =>
      `${formatPhone(e164)} isn’t confirmed yet. ${first} confirms it under My cell phone in their account: HandsFreeOS calls it once, and they press 1.`,
    computerSwitch: (first: string) => `Ring HandsFreeOS on a computer for ${first}`,
    appSwitch: (first: string) => `Ring the HandsFreeOS app for ${first}`,
    cellSwitch: (first: string) => `Ring ${first}’s cell`,
    nothing: (first: string) =>
      `Nothing rings for ${first}. Calls still ring for the rest of the team, then go to voicemail or the AI teammate.`,
    saved: {
      computerOn: (first: string) => `HandsFreeOS on a computer rings for ${first} again`,
      computerOff: (first: string) => `Calls won’t ring HandsFreeOS on a computer for ${first}`,
      appOn: (first: string) => `The HandsFreeOS app rings for ${first} now`,
      appOff: (first: string) => `Calls won’t ring the HandsFreeOS app for ${first}`,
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
