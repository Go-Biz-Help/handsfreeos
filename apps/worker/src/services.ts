import { randomUUID } from 'node:crypto';
import type { AiProvider } from '@hfos/ai';
import type { RequestMeta, SystemActor } from '@hfos/core/server';
import type { Db } from '@hfos/db/client';
import type { Logger } from 'pino';
import type { AuthAdmin } from './account/auth-admin';
import type { AssistantServices } from './assistant/routes';
import type { AiSwitchboard } from './ai/switch';
import type { BookingLinks } from './booking/links';
import type { CalendarServices } from './calendar/index';
import type { Sealer } from './crypto';
import type { EmailServices } from './email/index';
import type { SafeFetch } from './http/safe-fetch';
import type { MailboxServices } from './mailbox/index';
import type { Mailer } from './mailer';
import type { UnsubscribeLinks } from './email/unsubscribe';
import type { MoneyLinks } from './money/links';
import type { PortalLinks } from './portal/links';
import type { WalletDeps } from './money/wallet';
import type { PaymentServices } from './payments/index';
import type { PushServices } from './push/index';
import type { ReviewServices } from './reviews/index';
import type { MetaServices } from './social/index';
import type { ObjectStore } from './storage';
import type { SiteHost } from './hosting';
import type { Opinly } from './opinly';
import type { PracticeKit } from './practice/kit';
import type { ProviderBalanceReader } from './money/provider-balances';
import type { PlatformChargeReader } from './money/platform-charges';
import type { PictureMaker } from './pictures';
import type { MigrationAdapters } from './migrations/adapters/registry';
import type { TelephonyProvider } from './telephony/provider';
import type { DriveTimer } from './geo/driving';
import type { PlaceFinder } from './geo/places';
import type { Geocoder } from './geo/geocoder';
import type { Transcriber } from './telephony/transcriber';
import type { VideoConverter } from './telephony/video';
import type { VideoCallProvider } from './video-calls/provider';
import type { SpeechServices } from './voice-agent/speech';

/** HandsFreeOS's own support desk (M13): where its mail arrives and who it comes from. */
export interface SupportServices {
  /** The bare domain support mail arrives on, kept apart from the businesses' sending subdomain. */
  readonly mailDomain: string;
  /** The local parts that open a ticket, the first of which is the one we send from. */
  readonly addresses: readonly string[];
  readonly fromName: string;
  /** Always support admins, whatever the database says: there is always a way back in. */
  readonly ownerEmails: readonly string[];
}

/** Everything the worker's loops, handlers and HTTP routes share. */
export interface WorkerServices {
  readonly db: Db;
  readonly mailer: Mailer;
  readonly store: ObjectStore;
  readonly log: Logger;
  readonly webUrl: string;
  /** Where providers reach the worker (webhooks, callbacks). */
  readonly publicUrl: string;
  /**
   * Supabase's address, for what anyone may see in its public buckets: a business's logo on its public pages and
   * in its emails (look/public.ts). Without it, they show the business's name instead.
   */
  readonly storageUrl?: string | null;
  readonly telephony: TelephonyProvider;
  /** Turns a call recording into words. Separate from the carrier: it reads our own copy of the audio. */
  readonly transcriber: Transcriber;
  /** Turns a video texted to a business into an MP4 that plays in a browser and on a phone (telephony/video.ts). */
  readonly video: VideoConverter;
  /** Where an address is, for distance and drawn service areas (M18); `off` without a key. */
  readonly geocoder: Geocoder;
  /** How long a drive takes, for On my way's arrival time (M18) and drive times between visits (decision 179). */
  readonly driving: DriveTimer;
  /** A spot to meet halfway between two people (decision 179: coffee spots); `off` without a key. */
  readonly places: PlaceFinder;
  /**
   * Hearing and speaking when the AI teammate answers a call live (M18 step 5). **Null when it's off**
   * (production with no Deepgram key): every call rings the team and goes to voicemail, as before.
   */
  readonly speech: SpeechServices | null;
  /** The model that thinks on a call (VOICE_MODEL); null, when the AI isn't Claude, uses `ai.provider`. */
  readonly voiceAi: AiProvider | null;
  /**
   * The AI thinking with a model named at run time: a business's phone model, which support picks in /admin
   * (voice-agent/index.ts callModel). Null when only the usual models can answer (the scripted stand-in).
   */
  readonly aiFor: ((model: string) => AiProvider) | null;
  /**
   * Where a business's own domain is served from (M17). **Null when nobody has turned it on**, which every
   * handler checks: the feature is absent rather than present and failing.
   */
  readonly siteHost: SiteHost | null;
  /**
   * The website's marketing analytics, told about the money it cannot see from a browser (opinly.ts). **Null
   * without OPINLY_API_KEY**, and every handler checks: nothing is queued, rather than queued and refused.
   */
  readonly opinly: Opinly | null;
  /**
   * Photo-style pictures for a business's own social posts, from OpenAI's image model (pictures.ts). Null or absent
   * without OPENAI_API_KEY: those pictures are designed instead.
   */
  readonly pictures?: PictureMaker | null;
  readonly sealer: Sealer;
  /**
   * The CRMs businesses moved here from (M11), for the one job that asks one of them to change something: stopping a
   * repeat bill once it is switched over here (migrations/stop-old-bill.ts). Absent, that job gives the person the
   * steps to stop it by hand.
   */
  readonly migrationAdapters?: MigrationAdapters | null;
  /** Tests and local demos shorten the reply reminder; production uses each workspace's setting. */
  readonly reminderOverrideMs: number | null;
  /** How often to ask the carrier about a registration under review. */
  readonly registrationPollMs: number;
  /** How often to ask the carrier about a port. Slower than a registration: these take weeks, not hours. */
  readonly portPollMs: number;
  /** How often to look for a number being brought over from Twilio or HighLevel (20261010000900). */
  readonly numberImportPollMs: number;
  /** Workspace email: the transport, workspace domains, the shared subdomain and the webhook credentials. */
  readonly email: EmailServices;
  /** Connected Outlook and Gmail mailboxes (in-memory ones locally and in tests). */
  readonly mailboxes: MailboxServices;
  /** People's own Google and Outlook calendars (in-memory ones locally and in tests). */
  readonly calendars: CalendarServices;
  /** The Google Business Profile and Facebook Page reviews are read from (a stand-in locally and in tests). */
  readonly reviews: ReviewServices;
  /**
   * Facebook Messenger and Instagram direct messages: the Meta app the Pages connect through, their webhooks and
   * replies (a stand-in locally and in tests).
   */
  readonly social: MetaServices;
  /** The accounts businesses are paid into: Stripe and Square (the stand-in locally and in tests). */
  readonly payments: PaymentServices;
  /** Signs and checks customers' change-or-cancel and waitlist-offer links (booking/links.ts). */
  readonly bookingLinks: BookingLinks;
  /** Signs and checks customers' estimate and invoice links, `/e/…` and `/i/…` (money/links.ts). */
  readonly moneyLinks: MoneyLinks;
  /** Signs and checks a client's portal link, `/c/…` (portal/links.ts). */
  readonly portalLinks: PortalLinks;
  /** Signs and checks the unsubscribe link every campaign email carries (email/unsubscribe.ts). */
  readonly unsubscribeLinks: UnsubscribeLinks;
  /**
   * Fetches addresses businesses typed in (website scans, outgoing workflow webhooks): https only, never a
   * private address, every redirect checked again (http/safe-fetch.ts).
   */
  readonly fetchUrl: SafeFetch;
  /**
   * The model behind workflow AI steps, the AI builder and the knowledge base (none without a key). Each
   * business's own daily AI limit, shared with the Assistant, is in the database (ai/budget.ts).
   */
  readonly ai: {
    readonly provider: AiProvider | null;
    /**
     * Claude with another model, on the same key and with no backup: for trying a cheaper model beside the usual one
     * before switching (outreach's people checks on Claude Haiku, 30 Nov 2026). Absent without Claude.
     */
    readonly withModel?: (model: string) => AiProvider;
  };
  /**
   * The Assistant, for the questions people ask it to ask on a schedule (reminders/questions.ts): the same model and
   * tools as Ask HandsFreeOS. Absent where it isn't set up, and those questions wait.
   */
  readonly assistant?: AssistantServices | null;
  /**
   * Which AI answers, Claude or OpenAI while Claude is in trouble (ai/switch.ts): what the 5-minute check works
   * on. Missing without OPENAI_API_KEY, and then there is no backup.
   */
  readonly aiSwitch?: AiSwitchboard | null;
  /** Push notifications to the phone app: Expo's service, or the stand-in locally and in tests (push/index.ts). */
  readonly push: PushServices;
  /**
   * HandsFreeOS video calls (video-calls/): LiveKit, or the stand-in locally and in tests. **Null before LiveKit is
   * set up** (production without its keys): Join says calls aren't ready, and nothing is asked of it.
   */
  readonly videoCalls: VideoCallProvider | null;
  /**
   * Supabase Auth with the worker's secret key: deleting an account ends its sessions and blocks sign-in
   * (account/auth-admin.ts). Missing without SUPABASE_URL and SUPABASE_SECRET_KEY; that job then waits and retries.
   */
  readonly authAdmin?: AuthAdmin;
  /** HandsFreeOS's own support desk: the addresses its mail arrives on and sends from. */
  readonly support: SupportServices;
  /**
   * The usage wallet (M16). `off` records nothing; `shadow` prices and records every event and stops nothing,
   * which is how the rate card gets proved against a real week; `on` warns and, per business, enforces.
   */
  readonly wallet: WalletDeps;
  /**
   * What add-ons connect to (round five, addons/connections.ts): whether the services are stand-ins, and
   * HandsFreeOS's own accounts there by `<add-on>.<service>`. Missing reads as stand-ins with no accounts.
   */
  readonly addonConnect?: AddonConnect;
  /**
   * The stand-ins a practice business is worked for with (Admin → Try onboarding, practice/kit.ts). Missing in some
   * tests: a practice business's email still reaches only the staff member then.
   */
  readonly practice?: PracticeKit;
  /**
   * The providers whose balance can be asked every hour (Admin → Money, money/provider-balances.ts): Twilio,
   * Deepgram and fal.ai, where the worker holds their keys. Missing reads as none.
   */
  readonly providerBalances?: readonly ProviderBalanceReader[];
  /**
   * The services whose charges are read every hour (Admin → Money, money/platform-charges.ts): Stripe's fees and
   * Vercel's charges, where the worker holds keys that can see them. Missing reads as none.
   */
  readonly platformCharges?: readonly PlatformChargeReader[];
}

export interface AddonConnect {
  /** Stand-ins (development and tests): any key but one with "wrong" in it works. */
  readonly fake: boolean;
  readonly platformKeys: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export interface TenantScope {
  readonly workspaceId: string;
  readonly organizationId: string;
}

export function systemActor(scope: TenantScope, onBehalfOf?: string | null): SystemActor {
  return {
    type: 'system',
    workspaceId: scope.workspaceId,
    organizationId: scope.organizationId,
    onBehalfOf: onBehalfOf ?? null,
  };
}

/** Request metadata for work the worker does, chained to the event or delivery that caused it. */
export function workerMeta(
  correlationId?: string | null,
  causationId?: string | null,
): RequestMeta {
  return {
    correlationId: correlationId ?? randomUUID(),
    causationId: causationId ?? null,
    channel: 'worker',
  };
}

/** Narrows a scope from the outbox or a delivery to a workspace tenant, or throws. */
export function tenantOf(scope: {
  workspaceId?: string | null;
  organizationId?: string | null;
}): TenantScope {
  if (!scope.workspaceId || !scope.organizationId)
    throw new Error('this work needs a workspace and organization scope');
  return { workspaceId: scope.workspaceId, organizationId: scope.organizationId };
}
