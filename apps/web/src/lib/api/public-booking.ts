/**
 * The public booking page's calls to the worker's /public routes. No token: customers are signed out.
 *
 * The page's shell (the site and a calendar's settings) is read on the server, cached for 30 seconds in
 * production so a busy page doesn't spend the worker's per-address limits. Open times, bookings and the
 * change-or-cancel page are asked from the customer's own browser, so those limits count per customer.
 */
import type {
  BusinessPageParts,
  CustomerFooter,
  FormDesign,
  PictureRef,
  PollOnScreen,
} from '@hfos/core';
import { notFound } from 'next/navigation';
import { publicEnv } from '../env';
import type { PayPalButtonsConfig } from '../payments/provider-scripts';
import { ApiError } from './errors';

export interface PublicBusiness {
  readonly name: string;
  readonly phone: string | null;
  readonly phoneDisplay: string | null;
  /** The separate box for offers under "Text me", for a business that sends them. */
  readonly offersConsent?: { readonly title: string; readonly detail: string } | null;
  /** The "OK to call" box under those, for a business that asks for one. */
  readonly callConsent?: { readonly title: string; readonly detail: string } | null;
  /**
   * Its logo and colour (the worker's look/public.ts); a page without them draws the initials in HandsFreeOS's
   * blue.
   */
  readonly look?: {
    readonly logo: { readonly url: string; readonly width: number; readonly height: number } | null;
    /** As picked (#rrggbb); the buttons are worked out from it (`brandLook`). */
    readonly color: string | null;
    /** The brand kit's font and corners, which a design leaving them unset follows. */
    readonly font?: string | null;
    /** The font of headings, when the kit has one that isn't its font. */
    readonly headingFont?: string | null;
    readonly corners?: 'square' | 'slight' | 'round' | null;
  };
  /**
   * The bottom of a customer's page (design tools, part 7): the license number, address, phone, website and social
   * links. On their invoice, estimate, payment plan, document to sign and appointment; null when there's nothing.
   */
  readonly footer?: CustomerFooter | null;
}

export interface PublicSite {
  readonly business: PublicBusiness;
  readonly site: {
    readonly slug: string;
    readonly name: string;
    readonly intro: string | null;
    readonly enabled: boolean;
  };
  readonly timezone: string;
  readonly timezoneLabel: string;
  readonly calendars: readonly {
    readonly slug: string;
    readonly name: string;
    readonly description: string | null;
  }[];
  /** The simple page, while the business has it on: the booking page grown into a one-page site. */
  readonly page: PublicBusinessPage | null;
}

/**
 * What the simple page shows (the worker's booking/page.ts), all from what the business keeps: Knowledge → Business
 * profile, its open hours and address, and its privacy policy and terms.
 */
export type PublicBusinessPage = BusinessPageParts;

export type LocationKind = 'customer_address' | 'business' | 'virtual' | 'phone' | 'meetup';

export interface IntakeQuestion {
  readonly id: string;
  readonly label: string;
  readonly kind:
    'short_text' | 'long_text' | 'select' | 'multi_select' | 'checkbox' | 'number' | 'date';
  readonly required: boolean;
  readonly options: readonly string[];
}

export interface PublicService {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  /** For display only. */
  readonly priceCents: number | null;
  readonly durations: readonly number[];
  /** Set when the service has its own video choice: whether its online calls are recorded. */
  readonly recorded?: boolean;
  /** Set when the service has its own video choice: whether its online calls are HandsFreeOS calls the AI hears. */
  readonly aiNotes?: boolean;
}

export interface BookingInfo {
  readonly services: readonly PublicService[];
  /** Lengths when there are no services. */
  readonly durations: readonly number[];
  /** Filled when customers pick who comes. */
  /** Who customers can pick, each with their photo when the calendar's Design gives them one. */
  readonly people: readonly {
    readonly id: string;
    readonly name: string;
    readonly picture?: PictureRef | null;
  }[];
  readonly locations: readonly {
    readonly kind: LocationKind;
    readonly label: string;
    readonly address: string | null;
    /** The call is recorded and transcribed; the page says so before booking. */
    readonly recorded?: boolean;
    /** A HandsFreeOS video call, whose AI takes notes; the page says so before booking. */
    readonly aiNotes?: boolean;
  }[];
  readonly customerChoosesLocation: boolean;
  readonly intake: readonly IntakeQuestion[];
  readonly policies: {
    readonly text: string;
    readonly cancel: { readonly allowed: boolean; readonly cutoffHours: number };
    readonly reschedule: {
      readonly allowed: boolean;
      readonly cutoffHours: number;
      readonly maxTimes: number;
    };
  };
  /**
   * The ZIP codes it comes to, when it routes by service area. `byAddress` (M18): some areas go by distance or
   * a drawn map area, so the page asks for the street address instead and the times show whether it's served.
   */
  readonly zipRouting: {
    readonly postalCodes: readonly string[];
    readonly byAddress?: boolean;
  } | null;
  /**
   * Leave time to drive between visits (decision 179 in docs/outreach.md): the times depend on how far the address
   * is from the team's other visits, so the page asks for it before showing them.
   */
  readonly drives?: boolean;
  readonly mode: 'hours' | 'sessions';
  readonly capacity: {
    readonly seats: number;
    readonly maxPartySize: number;
    readonly showSeatsLeft: boolean;
  };
  readonly waitlist: { readonly enabled: boolean };
  readonly window: {
    readonly minNoticeMinutes: number;
    readonly maxDaysAhead: number;
    readonly dateFrom: string | null;
    readonly dateTo: string | null;
  };
  readonly confirmation: { readonly text: boolean; readonly email: boolean };
  /**
   * What this calendar asks for before it will hold a time. Null when it asks for nothing, so the booking
   * page can say what is due before anyone types their details.
   */
  readonly payment: {
    readonly mode: 'deposit' | 'full';
    readonly amountCents: number;
    readonly priceCents: number;
    readonly dueAfterCents: number;
    /** False when no connected account could take it. */
    readonly canPay: boolean;
  } | null;
  /** Present when the worker checks for bots; its site key, or null to use this app's own. */
  readonly botCheck: { readonly siteKey: string | null } | null;
}

export interface PublicCalendarPage {
  readonly state: 'open' | 'off';
  /** The calendar's current address: old names and /book/c/<id> redirect here. */
  readonly canonical: { readonly site: string; readonly calendar: string };
  readonly business: PublicBusiness;
  readonly timezone: string;
  readonly timezoneLabel: string;
  readonly calendar: {
    readonly id: string;
    readonly name: string;
    readonly description: string | null;
    /** How the page looks (the calendar's Design section); null: the business's colour, as before. */
    readonly design: FormDesign | null;
  };
  readonly booking: BookingInfo | null;
}

export interface PublicSlot {
  readonly startsAt: string;
  readonly endsAt: string;
  readonly seatsLeft: number | null;
  /** Joining this session or group time. */
  readonly sessionId: string | null;
  readonly people: readonly string[];
}

export interface FullSession {
  readonly sessionId: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly waiting: number;
}

export interface OpenTimes {
  readonly timezone: string;
  readonly durationMinutes: number;
  readonly slots: readonly PublicSlot[];
  readonly full?: readonly FullSession[];
}

export interface PublicAppointment {
  readonly title: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly durationMinutes: number;
  readonly timezone: string;
  readonly timezoneLabel: string;
  readonly where: string | null;
  readonly with: readonly string[];
  readonly seats: number;
  readonly kind: 'booking' | 'session';
}

export interface ManagePolicies {
  readonly text: string;
  readonly reschedule: {
    readonly allowed: boolean;
    readonly reason: 'not_allowed' | 'cutoff' | 'limit' | 'calendar_off' | null;
    readonly until: string;
    readonly cutoffHours: number;
    readonly movesLeft: number;
  };
  readonly cancel: {
    readonly allowed: boolean;
    readonly reason: 'not_allowed' | 'cutoff' | null;
    readonly until: string;
    readonly cutoffHours: number;
  };
}

export interface Booked {
  readonly booking: PublicAppointment;
  readonly manageToken: string;
  readonly manageUrl: string;
  readonly policies: ManagePolicies;
  readonly contact: {
    readonly email: string | null;
    readonly phoneDisplay: string | null;
    readonly texts: boolean;
  };
  readonly joined: boolean;
  readonly duplicate: boolean;
}

/**
 * How a customer may pay a deposit. Bank transfer leads: it is the cheap rail. `paypal` is PayPal's buttons,
 * beside the card box or alone when PayPal is the calendar's account.
 */
export type PayMethod = 'ach' | 'card' | 'paypal';

/** What the account behind a deposit can take, and the public keys the browser needs. Never a secret. */
export interface HoldPaySession {
  readonly provider: string;
  readonly flow: 'client_confirm' | 'server_charge';
  readonly publishableKey: string;
  readonly accountId: string;
  readonly locationId: string | null;
}

/**
 * A time held while a deposit is paid. `state` is the whole story: 'held' while they pay, 'booked' once the
 * deposit is in hand, 'gone' if the time went — and then nothing was charged, because a card is only ever held.
 */
export interface Held {
  readonly state: 'held' | 'booked' | 'gone';
  readonly business: PublicBusiness;
  readonly calendar: { readonly name: string; readonly bookingPath: string | null };
  readonly appointment: PublicAppointment;
  readonly deposit: {
    /** 'deposit': part now, the rest on the invoice for the job. 'full': the whole price now. */
    readonly mode: 'deposit' | 'full';
    readonly what: string;
    readonly amountCents: number;
    readonly priceCents: number;
    readonly dueAfterCents: number;
    readonly paidCents: number;
    readonly number: string | null;
    readonly method: string | null;
    readonly cardBrand: string | null;
    readonly cardLast4: string | null;
    readonly receivedAt: string | null;
  };
  readonly pay: {
    readonly canPay: boolean;
    readonly reason: 'gone' | 'paid' | 'no_account' | null;
    readonly methods: readonly PayMethod[];
    readonly session: HoldPaySession | null;
    /** PayPal's buttons, which hold the deposit like a card. Left out by a worker from before PayPal. */
    readonly payPal?: PayPalButtonsConfig | null;
  };
  readonly holdToken: string;
  readonly expiresAt: string | null;
  readonly holdMinutes: number;
  /** Filled once the deposit is paid: the booking, exactly as a booking without one answers. */
  readonly booked: Booked | null;
}

export interface DepositPayRequest {
  /** One per press, kept across the trip to the provider: a retry is answered, never charged again. */
  readonly clientId: string;
  readonly method?: PayMethod;
  readonly providerPaymentId?: string;
  readonly sourceToken?: string;
  readonly website?: string;
}

export interface PreparedPay {
  readonly stage: 'prepared';
  readonly payment: {
    readonly status: 'requires_payment';
    readonly amountCents: number;
    readonly method: PayMethod;
    /** Whose fields the page shows. Left out by a worker from before it was sent: the hold's session says. */
    readonly provider?: string;
    readonly flow: 'client_confirm' | 'server_charge';
    readonly publishableKey: string;
    readonly accountId: string;
    readonly locationId: string | null;
    readonly clientSecret: string | null;
    readonly providerPaymentId: string | null;
    /** The stand-in's own page; null with the real providers, which run in the browser. */
    readonly hostedUrl: string | null;
    readonly returnUrl: string;
  };
  readonly hold: Held;
}

export interface RecordedPay {
  readonly stage: 'recorded';
  /** Set only when the time went while they were paying. */
  readonly state?: 'gone';
  readonly payment?: {
    readonly status: string;
    readonly amountCents: number;
    readonly method: PayMethod;
    readonly failureCode: string | null;
    readonly failureMessage: string | null;
    /** On a lost time: nothing was taken, and whether a bank transfer had to be sent back. */
    readonly charged?: boolean;
    readonly refunded?: boolean;
  };
  readonly hold: Held;
  /** Other times to pick from, when this one went. */
  readonly times?: readonly PublicSlot[];
}

/** How a booking was confirmed: a text (C, or YES while asked), the Confirm button, staff, or the AI teammate. */
export type ConfirmedVia = 'sms' | 'link' | 'staff' | 'ai';

/** Whether the customer confirmed a one-on-one booking, and whether the business asked them to (M8). */
export interface ManageConfirmation {
  readonly confirmedAt: string | null;
  readonly confirmedVia: ConfirmedVia | null;
  /** When the business asked (the day-before reminder or HandsFreeOS's request), or null. */
  readonly askedAt: string | null;
}

export interface ManageView {
  readonly state: 'booked' | 'cancelled' | 'past';
  readonly business: PublicBusiness;
  readonly calendar: { readonly name: string; readonly bookingPath: string | null };
  readonly appointment: PublicAppointment;
  readonly policies: ManagePolicies;
  readonly manageToken: string;
  readonly manageUrl: string;
  /** After a reschedule: a seat moved to another session has a new link. */
  readonly newLink?: boolean;
  /** Confirmed yet, and asked to (M8). Null for a group time or a session seat, which don't confirm. */
  readonly confirmation: ManageConfirmation | null;
}

interface CustomerFields {
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly smsConsent: boolean;
  /** The separate box for offers, for a business that sends them. */
  readonly offersConsent?: boolean;
  /** The "OK to call" box, for a business that asks for one. */
  readonly callConsent?: boolean;
  /** The honeypot: always empty from a person. */
  readonly website: string;
  readonly turnstileToken?: string;
}

export interface BookingRequest extends CustomerFields {
  /** One per booking attempt: a doubled tap or a retry books once. */
  readonly clientId: string;
  readonly startsAt: string;
  readonly sessionId?: string | null;
  readonly serviceId?: string | null;
  readonly durationMinutes?: number;
  readonly partySize: number;
  readonly locationKind?: LocationKind | null;
  readonly address?: string | null;
  readonly postalCode?: string | null;
  readonly chosenUserId?: string | null;
  readonly intake: Readonly<Record<string, string | number | boolean | readonly string[] | null>>;
  readonly notes?: string | null;
  /** The `ref` the page was opened with, for whoever's link it was. */
  readonly ref?: string | null;
  /** The zone the page showed the times in, which the customer's messages then use. */
  readonly timezone?: string | null;
}

export interface WaitlistRequest extends CustomerFields {
  readonly sessionId?: string | null;
  readonly wantedFrom?: string;
  readonly wantedTo?: string;
  readonly partySize: number;
}

/** Cloudflare Turnstile's public site key for this domain, when the worker doesn't name one. */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

const PAGE_CACHE: RequestInit =
  process.env.NODE_ENV === 'production' ? { next: { revalidate: 30 } } : { cache: 'no-store' };
const FRESH: RequestInit = { cache: 'no-store' };
const PRIVATE: RequestInit = { cache: 'no-store', referrerPolicy: 'no-referrer' };

type ErrorBody = {
  error?: { code?: string; message?: string; rule?: string; details?: unknown };
} | null;

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${publicEnv.workerUrl}${path}`, init);
  } catch {
    throw new ApiError(
      0,
      'internal',
      'We couldn’t reach the booking service. Check your connection and try again.',
    );
  }
  const json = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (json as ErrorBody)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'internal',
      err?.message ?? 'Something went wrong. Please try again.',
      err?.rule,
      err?.details,
    );
  }
  return json as T;
}

const post = <T>(path: string, body: unknown, init: RequestInit = FRESH) =>
  call<T>(path, {
    ...init,
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const seg = encodeURIComponent;
const bookPath = (site: string, calendar: string) => `/public/book/${seg(site)}/${seg(calendar)}`;
const managePath = (token: string) => `/public/manage/${seg(token)}`;
const holdPath = (token: string) => `/public/hold/${seg(token)}`;

/** A page's data, or the 404 page when the worker says there's no such page. */
export async function pageData<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
}

/** The booking site, and its simple page with the chat set up for `origin`, the address it's shown at. */
export const getSite = (site: string, origin?: string | null) =>
  call<PublicSite>(
    `/public/book/${seg(site)}${origin ? `?origin=${seg(origin)}` : ''}`,
    PAGE_CACHE,
  );

export const getCalendarPage = (site: string, calendar: string) =>
  call<PublicCalendarPage>(bookPath(site, calendar), PAGE_CACHE);

export function getOpenTimes(
  site: string,
  calendar: string,
  q: {
    from: string;
    to: string;
    serviceId?: string | null;
    durationMinutes?: number;
    partySize?: number;
    postalCode?: string | null;
    address?: string | null;
    chosenUserId?: string | null;
    locationKind?: LocationKind | null;
  },
): Promise<OpenTimes> {
  const params = new URLSearchParams({ from: q.from, to: q.to });
  if (q.serviceId) params.set('serviceId', q.serviceId);
  if (q.durationMinutes) params.set('durationMinutes', String(q.durationMinutes));
  if (q.partySize && q.partySize > 1) params.set('partySize', String(q.partySize));
  if (q.postalCode) params.set('postalCode', q.postalCode);
  if (q.address) params.set('address', q.address);
  if (q.chosenUserId) params.set('chosenUserId', q.chosenUserId);
  if (q.locationKind) params.set('locationKind', q.locationKind);
  return call<OpenTimes>(`${bookPath(site, calendar)}/slots?${params}`, FRESH);
}

/**
 * A coffee shop halfway between the customer and the person they'd meet (decision 179 in docs/outreach.md): null
 * when none can be found, and the page offers the other spots.
 */
export function getHalfway(
  site: string,
  calendar: string,
  q: { address: string; chosenUserId?: string | null },
): Promise<{ spot: { name: string; address: string } | null }> {
  const params = new URLSearchParams({ address: q.address });
  if (q.chosenUserId) params.set('chosenUserId', q.chosenUserId);
  return call(`${bookPath(site, calendar)}/halfway?${params}`, FRESH);
}

/**
 * Booking a calendar that asks for money answers with a **hold**, not a booking: the time is taken for a few
 * minutes while the customer pays, and nobody is told anything until the deposit is in hand.
 */
export const bookOnline = (site: string, calendar: string, body: BookingRequest) =>
  post<Booked | Held>(`${bookPath(site, calendar)}/bookings`, body);

export const isHeld = (answer: Booked | Held): answer is Held =>
  typeof (answer as Held).holdToken === 'string';

export const getHold = (token: string) => call<Held>(holdPath(token), PRIVATE);

export const payDeposit = (token: string, body: DepositPayRequest) =>
  post<PreparedPay | RecordedPay>(`${holdPath(token)}/pay`, body, PRIVATE);

export const joinWaitlist = (site: string, calendar: string, body: WaitlistRequest) =>
  post<{ position: number; alreadyWaiting: boolean }>(`${bookPath(site, calendar)}/waitlist`, body);

export const getManage = (token: string) => call<ManageView>(managePath(token), PRIVATE);

export const getManageTimes = (token: string, from: string, to: string) =>
  call<OpenTimes>(`${managePath(token)}/slots?${new URLSearchParams({ from, to })}`, PRIVATE);

export const rescheduleBooking = (
  token: string,
  body: { startsAt: string; sessionId?: string | null },
) => post<ManageView>(`${managePath(token)}/reschedule`, body, PRIVATE);

export const cancelBooking = (token: string, reason: string | null) =>
  post<ManageView>(`${managePath(token)}/cancel`, { reason }, PRIVATE);

/**
 * The Confirm button. Always a POST: email scanners open links, so opening one never confirms. It answers with the
 * booking as the page shows it, plus `changed` (false when it was already confirmed).
 */
export const confirmBooking = (token: string) =>
  post<ManageView & { readonly changed: boolean }>(`${managePath(token)}/confirm`, {}, PRIVATE);

/** The booking as an .ics file (Apple Calendar and anything else that opens one). */
export const calendarFileUrl = (token: string) => `${publicEnv.workerUrl}${managePath(token)}/ics`;

/** What a Join link answers (the worker's http/join.ts): on its way to the meeting, or why not yet. */
export type JoinAnswer =
  | {
      readonly state: 'open';
      readonly url: string;
      readonly title: string;
      readonly business: string;
    }
  | {
      readonly state: 'early' | 'over' | 'cancelled' | 'no_link';
      readonly title: string;
      readonly business: string;
      readonly when: string;
    }
  | {
      /** A HandsFreeOS video call, open now: the page is the call (docs/video-calls.md). */
      readonly state: 'call';
      readonly title: string;
      readonly business: string;
      readonly when: string;
      /** The name on their booking, filled in for them. */
      readonly name: string;
      readonly look: NonNullable<PublicBusiness['look']>;
      /** The AI takes notes from the call: the page says so before they join. */
      readonly aiNotes: boolean;
      /** A webinar: they join watching, so the page asks for no microphone or camera. */
      readonly webinar?: boolean;
    };

/**
 * Opening a Join link, from the person's own browser (funnels): it records that they joined. Only the page's
 * script asks this, so a text app or a mail scanner previewing the link never counts.
 */
export const joinSession = (token: string) => post<JoinAnswer>(`/public/join/${seg(token)}`, {});

// ---------- HandsFreeOS video calls (docs/video-calls.md) ----------

/** What a browser connects to LiveKit with: a ticket the worker signed, good for minutes. `fake:` is the stand-in. */
export interface VideoTicket {
  readonly url: string;
  readonly token: string;
}

/**
 * A customer on their own Join link pressed Join (the worker's video-calls/routes.ts). `in` comes with a ticket;
 * `waiting` asks again in a few seconds; `removed` asks to come back in with `ask` and a key, and is `knocking`.
 */
export interface EnterAnswer {
  readonly status: 'in' | 'waiting' | 'removed' | 'knocking' | 'full';
  readonly callId: string;
  readonly personId: string | null;
  readonly name: string;
  /** Who they're waiting for, by first name. */
  readonly host: string | null;
  /** A meeting, or a webinar: the presenter big, everyone else watching. */
  readonly format?: 'meeting' | 'webinar';
  readonly ticket: VideoTicket | null;
}

export const enterCall = (token: string, body: { name: string; ask?: boolean; key?: string }) =>
  post<EnterAnswer>(`/public/join/${seg(token)}/enter`, body, PRIVATE);

/** A call's link, as anyone on it sees it: the business, never the appointment (the link may have been passed on). */
export interface PublicCall {
  readonly business: string;
  readonly look: NonNullable<PublicBusiness['look']>;
  readonly state: 'open' | 'live' | 'ended';
  readonly host: string | null;
  /** Calls are on for the business and set up here; otherwise the page says so instead of a Join button. */
  readonly ready: boolean;
  /** The AI takes notes from the call: the page says so before they ask to join. */
  readonly aiNotes: boolean;
}

export const getPublicCall = (callId: string) =>
  call<PublicCall>(`/public/calls/${seg(callId)}`, PRIVATE);

/** Asking to be let in, from the call's link: `key` is the page's own, and only its hash is kept. */
export const knockCall = (callId: string, body: { name: string; key: string }) =>
  post<{ status: 'waiting'; personId: string; host: string | null }>(
    `/public/calls/${seg(callId)}/knock`,
    body,
    PRIVATE,
  );

export interface KnockAnswer {
  readonly status: 'waiting' | 'in' | 'turned_away' | 'removed' | 'left';
  readonly name: string;
  readonly host: string | null;
  readonly ticket: VideoTicket | null;
}

/** How a request to be let in stands, asked by the page that made it. */
export const knockStatus = (callId: string, personId: string, key: string) =>
  post<KnockAnswer>(`/public/calls/${seg(callId)}/knock/${seg(personId)}`, { key }, PRIVATE);

// ---------- a live poll in the call, on a customer's own link (webinars, part 2) ----------

/** The live poll question that's up in the call, and whether they've answered it. */
export interface CallPollNow {
  readonly poll: PollOnScreen | null;
  readonly answered: boolean;
  /** Whose answers they are, for the line under the pop-up. */
  readonly business: string;
}

export const getCallPoll = (token: string) =>
  call<CallPollNow>(`/public/join/${seg(token)}/poll`, PRIVATE);

/** Their answer to the question that's up, or the button they pressed. */
export const answerCallPoll = (token: string, body: { pollId: string; value: unknown }) =>
  post<{ status: 'saved' | 'already' | 'closed'; closed: boolean }>(
    `/public/join/${seg(token)}/poll`,
    body,
    PRIVATE,
  );

// ---------- a webinar's link anyone can use (the worker's http/webinar-door.ts) ----------

/** How a webinar stands on its link anyone can use. */
export type WebinarDoorState = 'upcoming' | 'open' | 'full' | 'over' | 'cancelled';

export interface WebinarDoor {
  readonly business: PublicBusiness;
  readonly title: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly timeZone: string;
  /** "Thursday, September 17 · 7:00–8:00 PM", where the calendar is. */
  readonly when: string;
  /** "Central Time". */
  readonly zone: string;
  readonly state: WebinarDoorState;
  /** Calls are on for the business and set up here; otherwise the page says so instead of the form. */
  readonly ready: boolean;
  readonly aiNotes: boolean;
  /** The booking site's slug, for the texting consent's policy link. */
  readonly site: string | null;
  /** It asks for payment to save a seat: the page sends them to the booking page instead. */
  readonly paid: boolean;
  /** The calendar's booking page, when it's on the booking site. */
  readonly bookingPath: string | null;
  readonly botCheck: { readonly siteKey: string | null } | null;
}

export const getWebinarDoor = (key: string) => call<WebinarDoor>(`/public/live/${seg(key)}`, FRESH);

export interface WebinarDoorBody {
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly smsConsent: boolean;
  readonly offersConsent: boolean;
  readonly callConsent: boolean;
  readonly website?: string;
  readonly turnstileToken?: string;
}

/**
 * The door form sent: `registered` (a new customer) comes with their own Join link, which opens the call while
 * `open`; `sent` means they're on file already, and their own Join link went to their phone or email.
 */
export interface WebinarDoorAnswer {
  readonly status: 'registered' | 'sent';
  readonly open: boolean;
  readonly joinUrl: string | null;
}

export const registerWebinar = (key: string, body: WebinarDoorBody) =>
  post<WebinarDoorAnswer>(`/public/live/${seg(key)}/register`, body, PRIVATE);
