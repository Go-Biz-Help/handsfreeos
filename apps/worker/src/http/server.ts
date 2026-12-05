import { registerZoomLiveRoutes } from '../meetings/live-routes';
import { registerZoomRoutes } from '../meetings/routes';
import cors from '@fastify/cors';
import formbody from '@fastify/formbody';
import {
  BusinessProfile,
  checkChatOnSite,
  checkDraft,
  checkOptInSurface,
  checkOtherWay,
  checkPolicy,
  checkSiteForms,
  checkTerms,
  checkWebsite,
  dispositionOf,
  draftFromProfile,
  executeCommand,
  notGreen,
  registrationFingerprint,
  registrationRecordCheck,
  formatPhone,
  framedAddresses,
  HfosError,
  IrsLetterReadingSchema,
  policyAsText,
  privacyPolicy,
  readConsentBox,
  SPOKEN_VOICE_HEADER,
  termsOfService,
  type FetchedPage,
  type PreflightCheck,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { registerTeammateRoutes } from '../ai-team/routes';
import { registerAssistantRoutes } from '../assistant/routes';
import { registerBroadcastWriteRoutes } from '../broadcasts/write';
import { registerKnowledgeRoutes } from '../knowledge/routes';
import { registerMainOfferRoutes } from '../main-offer/routes';
import { registerMoneyLinkRoutes } from '../money/link-routes';
import { registerWalletCardRoutes } from '../money/wallet-card-routes';
import { registerPlanCardRoutes } from '../founding/plan-card-routes';
import { registerPartnerPayoutRoutes } from '../partners/payout-routes';
import { registerFakePaymentRoutes } from '../payments/fake-routes';
import { phoneAccountOf, rcsSendersOf } from './telephony-reads';
import { ProviderError } from '../telephony/provider';
import { renewAfterRefusal } from '../telephony/tokens';
import { systemActor, workerMeta } from '../services';
import { registerWorkflowRoutes } from '../workflows/index';
import { registerBuilderRoutes } from '../workflows/builder-routes';
import { registerPollCueRoutes } from '../forms/poll-cue-routes';
import { registerPollDraftRoutes } from '../forms/poll-draft-routes';
import { registerTemplateRoutes } from '../workflows/templates-routes';
import {
  authenticate,
  parseBody,
  recordDelivery,
  requirePermission,
  verifiedTwilio,
  type HttpDeps,
} from './common';
import { registerBookingRoutes } from './booking';
import { registerUnsubscribeRoutes } from './unsubscribe';
import { registerWebPersonRoutes } from './web-person';
import { registerSafetyRoutes } from './safety';
import { registerAiCallRoutes } from './ai-calls';
import { registerChatRoutes } from './chat';
import { registerPortalRoutes } from './portal';
import { formOrigins, registerIntakeRoutes } from './intake';
import { registerFormRoutes } from './forms';
import { registerReviewPageRoutes } from './reviews';
import { registerWebsiteStyleRoutes } from './website-style';
import { registerAboutYouRoutes } from './about-you';
import { registerReviewDraftRoutes } from './review-drafts';
import { registerAddonActionRoutes } from './addon-actions';
import { registerAddonConnectionRoutes } from './addon-connections';
import { registerAddonSealedRoutes } from './addon-sealed';
import { registerAddonPublicRoutes } from './addon-public';
import { registerAddonSignInRoutes } from './addon-sign-ins';
import { registerExtensionSignInRoutes } from './extension-sign-in';
import { registerKeyboardSignInRoutes } from './keyboard-sign-in';
import { registerAddonWebhookRoutes } from './addon-webhooks';
import { registerVideoLinkRoutes } from './video-links';
import { registerJoinRoutes } from './join';
import { registerWebinarDoorRoutes } from './webinar-door';
import { registerFoundingRoutes } from './founding';
import { registerAffiliateRoutes } from './affiliates';
import { registerAddonPriceRoutes } from './addon-prices';
import { registerLegalRoutes } from './legal';
import { registerPolicyUpdateRoutes } from './policy-update';
import { registerSiteFormsFoundRoutes } from './site-forms-found';
import { registerFunnelRoutes } from '../funnels/draft';
import { SafeFetchError } from './safe-fetch';
import { registerSiteCheckRoutes, storedSitePages, withSitePages } from './site-check';
import { scanSiteForms } from './site-forms';
import { practiceAware } from '../practice/kit';
import { practiceForRequest } from '../practice/request';
import { inPractice, practiceRunFor, type PracticeRun } from '../practice/scope';
import { isBrandedOrigin, registerSiteRoutes } from './sites';
import { registerSpeechRoutes } from './speech';
import { registerEmailRoutes } from './email';
import { registerMoneyRoutes } from './money';
import { registerMigrationRoutes } from './migrations';
import { registerNumberImportRoutes } from './number-import';
import { registerOAuthRoutes } from './oauth';
import { registerMetaRoutes } from '../social/routes';
import { registerTestRoutes } from './test-routes';
import { registerVoiceRoutes } from './voice';
import { registerVoiceAgentRoute } from './voice-agent';
import { registerLiveCallRoute } from './live-calls';
import { registerVideoCallRoutes } from '../video-calls/routes';
import { registerDocumentRoutes } from '../documents/routes';
import { registerDocumentPagesRoutes } from '../documents/pages';
import { registerPlaceFieldsRoutes } from '../documents/place';
import { registerReadCardRoutes } from '../contacts/read-card';
import { registerIrsLetterRoutes } from '../telephony/irs-letter';

export type { HttpDeps } from './common';

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

/** Stores a verified Twilio webhook; the signature is checked against the URL providers call, never the Host header. */
function twilioWebhook(
  app: FastifyInstance,
  deps: HttpDeps,
  path: string,
  opts: {
    kind: string;
    dedupeKey: (p: Record<string, string>) => string | null;
    routeByTo?: boolean;
    reply: 'twiml' | 'empty';
  },
) {
  app.post(path, async (req, reply) => {
    const v = await verifiedTwilio(deps, req, reply);
    if (!v) return reply;
    const { params } = v;
    let { workspaceId, organizationId } = v.account;
    if (opts.routeByTo && params['To']) {
      const [route] = await asWorker(deps.httpDb, {}, (tx) =>
        rows<{ workspace_id: string; organization_id: string }>(
          tx,
          sql`select workspace_id, organization_id from private.phone_route(${params['To']})`,
        ),
      );
      // Our master account's numbers go wherever they belong. A business's own account (one we opened for it, or
      // its own Twilio it connected) only ever speaks for its own numbers: anyone holding that account's token can
      // sign any `To`, and must never land a text or call in somebody else's business.
      if (
        route &&
        (v.account.organizationId === null || route.organization_id === v.account.organizationId)
      )
        ({ workspace_id: workspaceId, organization_id: organizationId } = route);
    }
    const dedupeKey = opts.dedupeKey(params);
    if (dedupeKey)
      await recordDelivery(deps, {
        provider: 'twilio',
        kind: opts.kind,
        dedupeKey,
        accountRef: params['AccountSid'] ?? null,
        url: v.url,
        params,
        workspaceId,
        organizationId,
      });
    return opts.reply === 'twiml'
      ? reply.type('text/xml').send(EMPTY_TWIML)
      : reply.code(204).send();
  });
}

/**
 * Strict on purpose. A filter this endpoint does not recognise is one a newer web app is asking for and this
 * worker has not been deployed to honour yet; stripping it quietly answers a question nobody asked, which is
 * how the city filter appeared to fail in production on 2026-09-19. Better a plain 400 than a wrong list.
 */
const AvailableNumbersInput = z
  .strictObject({
    workspaceId: z.uuid(),
    numberType: z.enum(['local', 'toll_free']),
    areaCode: z
      .string()
      .regex(/^[2-9][0-9]{2}$/, 'Use a 3-digit area code.')
      .optional(),
    // `*` stands in for any one digit, so `256***454*` pins 454 to a spot while bare `454` matches anywhere.
    contains: z
      .string()
      .regex(/^(?=.*[0-9])[0-9*]{2,10}$/, 'Use 2 to 10 digits, with * for any digit.')
      .optional(),
    city: z.string().trim().min(2).max(40).optional(),
    state: z
      .string()
      .regex(/^[A-Za-z]{2}$/, 'Use a 2-letter state, like AL.')
      .optional(),
    withinMiles: z.int().min(1).max(500).optional(),
  })
  .refine((v) => !v.city === !v.state, {
    message: 'A city needs its state with it.',
    path: ['state'],
  })
  .refine((v) => !v.withinMiles || !!v.city, {
    message: 'A distance needs a city to measure from.',
    path: ['withinMiles'],
  })
  .refine((v) => v.numberType === 'local' || !v.city, {
    message: 'Toll-free numbers have no city.',
    path: ['city'],
  });

const RcsSendersInput = z.strictObject({ workspaceId: z.uuid() });
const TelephonyAccountInput = z.strictObject({ workspaceId: z.uuid() });

/**
 * What the registration wizard asks for before it lets a business submit: the four things a carrier's
 * reviewer goes and looks at. Core decides what each page means; this only fetches them.
 */
const PreflightInput = z.strictObject({
  workspaceId: z.uuid(),
  website: z.string().trim().max(300).optional(),
  /** The privacy policy a reviewer will open: the business's own, or the one we host. */
  policyUrl: z.string().trim().max(300).nullable().optional(),
  optInPath: z.enum(['hosted', 'own_site', 'in_person']),
  /** The terms a reviewer will open: the business's own, or the ones we host. */
  termsUrl: z.string().trim().max(300).nullable().optional(),
  /** The page carrying the agreement box, when the chosen path claims one. */
  optInUrl: z.string().trim().max(300).nullable().optional(),
  /** In person: a link to a photo of the sign-up sheet or the words said on the phone. */
  optInProofUrl: z.string().trim().max(500).nullable().optional(),
  /** The ways the business is known (its name and legal name), looked for on the website and beside the box. */
  names: z.array(z.string().trim().max(120)).max(4).default([]),
  /** The name on the IRS letter: with a DBA, the website has to say it as well as the name customers know. */
  legalName: z.string().trim().max(120).optional(),
  /**
   * What our privacy policy and terms are written from, as the wizard has it. A link to ours (`/legal/<site>/…`
   * for this business) is judged from these, as the page will read once it's sent, rather than fetched: the page
   * follows the saved answers a moment behind the typing, and is kept for a minute besides.
   */
  policyBusiness: z
    .strictObject({
      legalName: z.string().trim().max(120).optional(),
      website: z.string().trim().max(300).optional(),
      email: z.string().trim().max(254).optional(),
      phone: z.string().trim().max(40).optional(),
      offers: z.boolean().optional(),
      address: z
        .strictObject({
          line1: z.string().trim().max(200).optional(),
          city: z.string().trim().max(100).optional(),
          state: z.string().trim().max(20).optional(),
          postalCode: z.string().trim().max(20).optional(),
        })
        .optional(),
    })
    .optional(),
  /** Every other way customers agree, each with its page or proof: each is opened and checked like the main one. */
  otherWays: z
    .array(
      z.strictObject({
        path: z.enum(['hosted', 'own_site', 'in_person']),
        url: z.string().trim().max(500),
      }),
    )
    .max(3)
    .default([]),
  /**
   * What the texts are about, as "What you will text about" has it: a marketing box anywhere on the site is held
   * against a registration for customer care only (`checkSiteForms`).
   */
  useCase: z.enum(['customer_care', 'mixed', 'marketing']).optional(),
  /**
   * The registration exactly as Send would send it. When it reads as one, the pages checked are the ones it names, and
   * what was found is written down against its fingerprint (`registration.record_check`): `registration.submit` lets
   * through only details found all green, whoever sends them.
   */
  submission: z
    .strictObject({
      kind: z.enum(['a2p_10dlc', 'toll_free_verification']),
      business: z.unknown(),
    })
    .optional(),
});

/** Which of our hosted pages a link is, for the business whose site has this name; null for anything else. */
function hostedKind(
  raw: string | null | undefined,
  slug: string | null,
): 'privacy' | 'terms' | null {
  if (!raw || !slug) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const m = /^\/legal\/([A-Za-z0-9-]+)\/(privacy|terms)\/?$/.exec(url.pathname);
    return m && m[1]!.toLowerCase() === slug.toLowerCase() ? (m[2] as 'privacy' | 'terms') : null;
  } catch {
    return null;
  }
}

/** The practice business each request is about, once its pre-handler has looked (null for a real one). */
const practiceOf = new WeakMap<FastifyRequest, PracticeRun | null>();

/** The business a request names: its body's, its address's or its path's `workspaceId` or `organizationId`. */
function idsNamedIn(req: FastifyRequest): { organizationId?: unknown; workspaceId?: unknown } {
  const pick = (v: unknown, key: 'workspaceId' | 'organizationId'): unknown =>
    v && typeof v === 'object' ? (v as Record<string, unknown>)[key] : undefined;
  return {
    organizationId: pick(req.body, 'organizationId') ?? pick(req.query, 'organizationId'),
    workspaceId:
      pick(req.body, 'workspaceId') ??
      pick(req.query, 'workspaceId') ??
      pick(req.params, 'workspaceId'),
  };
}

/** Whether this person practises in this practice organization: the staff member practising, or anyone in it. */
async function practisesIn(
  db: HttpDeps['httpDb'],
  userId: string,
  organizationId: string,
): Promise<boolean> {
  const [row] = await asWorker(db, { organizationId }, (tx) =>
    rows<{ ok: boolean }>(
      tx,
      sql`select exists (
            select 1 from app.organizations o where o.id = ${organizationId} and o.practice_by = ${userId}
          ) or exists (
            select 1 from app.workspaces w
            where w.organization_id = ${organizationId}
              and private.asker_has_permission(${userId}, w.id, 'workspace.read')
          ) as ok`,
    ),
  );
  return !!row?.ok;
}

export async function buildHttpServer(deps: HttpDeps): Promise<FastifyInstance> {
  // Fly's proxy is the one hop in front, so request.ip is the caller's own address (the booking page's
  // per-address limits); signatures still use WORKER_PUBLIC_URL, never forwarded headers.
  const app = Fastify({
    logger: false,
    bodyLimit: 1_048_576,
    trustProxy: (_address: string, hop: number) => hop < 1,
  });
  // Practice businesses (Admin → Try onboarding): a request about one is answered with its stand-ins, so nothing it
  // does reaches the outside world (practice/kit.ts). The business is the one the request names; every route runs
  // inside that answer, and `deps` gives each route the practice services while it does.
  deps = practiceAware(deps);
  const httpDb = deps.httpDb;
  app.addHook('preHandler', async (req) => {
    // Only the person practising, signed in, ever gets the stand-ins: never a provider calling back, never a
    // signed-out page, never someone who just typed a practice business's id (practice/request.ts).
    practiceOf.set(
      req,
      await practiceForRequest(req.url, idsNamedIn(req), {
        runFor: (ids) => practiceRunFor(httpDb, ids),
        signedIn: async () => {
          try {
            return (await authenticate(deps, req)).userId;
          } catch {
            return null;
          }
        },
        practises: (userId, organizationId) => practisesIn(httpDb, userId, organizationId),
      }),
    );
  });
  app.addHook('onRoute', (route) => {
    const handler = route.handler;
    route.handler = function (this: FastifyInstance, req, reply) {
      return inPractice(practiceOf.get(req) ?? null, () => handler.call(this, req, reply));
    };
  });
  await app.register(formbody);
  // One CORS rule for the app's own screens, and one for a business's own website posting a lead in: a
  // form's key names the sites it may be posted from (M14 slice B), and nothing else may read its answer.
  const corsBase = {
    methods: ['GET', 'POST'] as string[],
    // last-event-id: the website chat's stream picks up where it left off.
    allowedHeaders: ['authorization', 'content-type', 'x-correlation-id', 'last-event-id'],
    // The voice a clip was said in, when it isn't the one asked for (http/speech.ts).
    exposedHeaders: [SPOKEN_VOICE_HEADER],
    maxAge: 600,
  };
  await app.register(cors, {
    delegator: (
      req: FastifyRequest,
      done: (err: Error | null, opts: Record<string, unknown>) => void,
    ) => {
      // A business's own site reading its pages for its texting registration's checks (http/site-check.ts): any
      // site may ask, holding the check's one-time code, and the route itself takes only the code's own site.
      if (req.url.startsWith('/public/site-check/'))
        return done(null, {
          ...corsBase,
          methods: ['GET', 'POST', 'OPTIONS'],
          allowedHeaders: ['content-type'],
          origin: true,
        });
      const form = /^\/intake\/f\/(ik_[A-Za-z0-9]{20})/.exec(req.url);
      // A customer's page on a business's own domain (M17) calls `/public/…` from that domain: it may, once
      // the domain is working. Everything else is the app's own screens, on our address only.
      const origin = req.headers.origin;
      if (
        !form &&
        req.url.startsWith('/public/') &&
        typeof origin === 'string' &&
        !deps.webOrigins.includes(origin)
      ) {
        void isBrandedOrigin(deps, origin).then(
          (ok) =>
            done(null, {
              ...corsBase,
              origin: ok ? [...deps.webOrigins, origin] : [...deps.webOrigins],
            }),
          () => done(null, { ...corsBase, origin: [...deps.webOrigins] }),
        );
        return;
      }
      if (!form) return done(null, { ...corsBase, origin: [...deps.webOrigins] });
      void formOrigins(deps, form[1]!).then(
        (origins) =>
          done(null, {
            ...corsBase,
            methods: ['POST', 'OPTIONS'],
            allowedHeaders: ['content-type'],
            origin: origins.length ? origins : false,
          }),
        () => done(null, { ...corsBase, origin: false }),
      );
    },
  });

  // Every error body says what a client keeping a queue should do with it (`disposition`: final, retry or ask),
  // the same shape as the API's.
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HfosError) return reply.code(err.status).send(err.toBody());
    if (err instanceof ProviderError) {
      // Twilio refusing a business's own sign-in can mean its token was rotated: the next try gets the new one.
      void renewAfterRefusal({ ...deps, db: deps.httpDb }, err);
      return reply.code(502).send({
        error: {
          code: 'internal',
          message: 'The phone carrier did not answer. Try again in a minute.',
          disposition: 'retry',
        },
      });
    }
    const { statusCode: status, message } = err as { statusCode?: number; message?: string };
    if (status && status >= 400 && status < 500)
      return reply.code(status).send({
        error: {
          code: 'validation',
          message: message ?? 'Bad request.',
          disposition: dispositionOf(status),
        },
      });
    deps.log.error({ err }, 'worker http error');
    return reply.code(500).send(HfosError.internal().toBody());
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send(HfosError.noSuchRoute().toBody()));

  app.get('/healthz', async () => ({ ok: true }));

  twilioWebhook(app, deps, '/webhooks/twilio/messaging/inbound', {
    kind: 'messaging.inbound',
    dedupeKey: (p) => p['MessageSid'] ?? null,
    routeByTo: true,
    reply: 'twiml',
  });
  twilioWebhook(app, deps, '/webhooks/twilio/messaging/status', {
    kind: 'messaging.status',
    // An RCS-first text can be `sent` twice under one sid — over RCS, then as the SMS it fell back to — and the
    // second says which way it really went (0103), so the two are kept apart rather than one dropped as a replay.
    dedupeKey: (p) =>
      p['MessageSid'] && p['MessageStatus']
        ? `${p['MessageSid']}:${p['MessageStatus']}:${p['ErrorCode'] ?? ''}${/^rcs:/i.test(p['From'] ?? '') ? ':rcs' : ''}`
        : null,
    reply: 'empty',
  });
  registerVoiceRoutes(app, deps);
  // The AI teammate answering calls live (M18 step 5): Twilio streams the call to it over a websocket.
  await registerVoiceAgentRoute(app, deps);
  // After the teammate's stream, which registers the websocket plugin it needs too.
  registerLiveCallRoute(app, deps);
  registerEmailRoutes(app, deps);
  registerOAuthRoutes(app, deps);
  await registerZoomRoutes(app, deps);
  await registerZoomLiveRoutes(app, deps);
  // Facebook Messenger and Instagram: Meta's webhook, and its deauthorize and data deletion callbacks.
  await registerMetaRoutes(app, deps);
  // Signing in to the CRM a business is leaving (M11).
  if (deps.migrationAdapters) registerMigrationRoutes(app, deps, deps.migrationAdapters);
  // The stand-in provider's own payment page; it registers nothing when the real providers are configured.
  registerFakePaymentRoutes(app, deps);
  registerAssistantRoutes(app, deps, deps.assistant ?? null);
  registerTeammateRoutes(app, deps);
  // Talking out loud: the Assistant's voice mode and the test console's calls, on the web and the phone.
  await registerSpeechRoutes(app, deps);
  await registerBookingRoutes(app, deps);
  // The customer's own estimate and invoice pages, and the two payment providers' webhooks.
  await registerMoneyRoutes(app, deps);
  // A customer's own link for the business to copy: minting one needs the worker's key.
  registerMoneyLinkRoutes(app, deps);
  await registerUnsubscribeRoutes(app, deps);
  // An outside safety contact's page (round six).
  await registerSafetyRoutes(app, deps);
  registerAiCallRoutes(app, deps);
  // Bringing a number that already lives in Twilio: a business's own account, or HighLevel's (20261010000900).
  registerNumberImportRoutes(app, deps);
  registerWalletCardRoutes(app, deps);
  registerPlanCardRoutes(app, deps);
  registerPartnerPayoutRoutes(app, deps);
  await registerChatRoutes(app, deps);
  // A customer's own portal: their private link, the code emailed to them, and the device it signs in.
  await registerPortalRoutes(app, deps);
  await registerFormRoutes(app, deps);
  // The business's own review page (/r/<site>): stars, a review for everyone, or something told privately.
  await registerReviewPageRoutes(app, deps);
  // A form's Match my website: a website's colours, font and corners, for its Design tab.
  await registerWebsiteStyleRoutes(app, deps);
  await registerAboutYouRoutes(app, deps);
  await registerReviewDraftRoutes(app, deps);
  // Documents: a signer's page (`/d/…`), their code, signing and declining, and the team's copy of a link.
  await registerDocumentRoutes(app, deps);
  // The AI placing the fields on a template's PDF, for the editor.
  await registerPlaceFieldsRoutes(app, deps);
  // A document's pages drawn for the phone, which has no PDF reader of its own.
  await registerDocumentPagesRoutes(app, deps);
  // A business card scanned on the phone: read by the AI, and straightened (Contacts → + → Scan a business card).
  await registerReadCardRoutes(app, deps);
  await registerIrsLetterRoutes(app, deps);
  // Add-ons' public pages: a listing's page, an open house's sign-in.
  await registerAddonPublicRoutes(app, deps);
  // Signing in to the browser extension with a prompt on the phone or the web (20261027002910).
  await registerExtensionSignInRoutes(app, deps);
  // The phone keyboard's own sign-in, handed to the app that asks for it (docs/phone-keyboard.md, "Going online").
  await registerKeyboardSignInRoutes(app, deps);
  // An add-on's accounts at other services: a pasted key, tried and sealed, and their updates (round five).
  registerAddonConnectionRoutes(app, deps, deps.addonConnections);
  await registerAddonWebhookRoutes(app, deps, deps.addonConnections);
  registerAddonSignInRoutes(app, deps, deps.addonConnections);
  registerAddonActionRoutes(app, deps, deps.addonConnections);
  // Values an add-on keeps sealed: sealed as they're typed, and shown again to who may (round seven).
  registerAddonSealedRoutes(app, deps, deps.addonConnections);
  // A customer sending a video at full quality through a link the business texted them (20261018000300).
  await registerVideoLinkRoutes(app, deps);
  // Joining an online session through a person's own Join link (funnels).
  await registerJoinRoutes(app, deps);
  // A webinar's link anyone can use (/live/<key>): its door form saves a seat (http/webinar-door.ts).
  await registerWebinarDoorRoutes(app, deps);
  // HandsFreeOS video calls: the team's and customers' tickets, asking to be let in, and LiveKit's webhooks.
  await registerVideoCallRoutes(app, deps);
  await registerSiteRoutes(app, deps);
  await registerLegalRoutes(app, deps);
  // A business's own policy or terms, given back with the texting section in place (20261027006500).
  await registerPolicyUpdateRoutes(app, deps);
  await registerSiteFormsFoundRoutes(app, deps);
  // "Email your web person": the files as they'd go, before they're sent (2026-11-12).
  registerWebPersonRoutes(app, deps);
  // The registration's checks reading pages in the business's own browser, or from its screenshots (2026-11-20).
  await registerSiteCheckRoutes(app, deps);
  // Teammate funnels: the AI's draft from a description (funnels/draft.ts).
  await registerFunnelRoutes(app, deps);
  await registerFoundingRoutes(app, deps);
  // A click on an affiliate's link, counted from the website (20261027014000).
  await registerAffiliateRoutes(app, deps);
  // The add-ons' prices staff set, for the website (20261027040200).
  await registerAddonPriceRoutes(app, deps);
  // A form on the business's own website, and services sending leads over (M14 slice B).
  await registerIntakeRoutes(app, deps);
  await registerKnowledgeRoutes(app, deps);
  await registerMainOfferRoutes(app, deps);
  await registerBroadcastWriteRoutes(app, deps);
  await registerWorkflowRoutes(app, deps);
  await registerBuilderRoutes(app, deps);
  await registerPollCueRoutes(app, deps);
  await registerPollDraftRoutes(app, deps);
  await registerTemplateRoutes(app, deps);
  if (deps.testRoutes) registerTestRoutes(app, deps, deps.testRoutes);

  app.post('/v1/telephony/available-numbers', async (req) => {
    const actor = await authenticate(deps, req);
    const input = parseBody(AvailableNumbersInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'channels.manage');
    const numbers = await deps.telephony.searchNumbers({
      numberType: input.numberType,
      ...(input.areaCode ? { areaCode: input.areaCode } : {}),
      ...(input.contains ? { contains: input.contains } : {}),
      ...(input.city && input.state ? { city: input.city, state: input.state.toUpperCase() } : {}),
      ...(input.withinMiles ? { withinMiles: input.withinMiles } : {}),
      limit: 10,
    });
    return { numbers: numbers.map((n) => ({ ...n, display: formatPhone(n.e164) })) };
  });

  /**
   * The RCS senders in the business's own Twilio account (0103), for Settings to offer before anything is
   * connected. Twilio makes senders only in its console, so this is how a business sees the one it made — and,
   * when there is none, which account to make it in.
   */
  app.post('/v1/telephony/rcs-senders', async (req) => {
    const actor = await authenticate(deps, req);
    const input = parseBody(RcsSendersInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'channels.manage');
    return rcsSendersOf(deps, input.workspaceId);
  });

  /**
   * Phone & texting on or off, and the business's own Twilio Account SID while it is on: what HighLevel or Twilio
   * asks for to move a number here. The SID is an identifier, not a secret, but it lives beside sealed ones, so
   * people read it through here rather than from the table.
   */
  app.post('/v1/telephony/account', async (req) => {
    const actor = await authenticate(deps, req);
    const input = parseBody(TelephonyAccountInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'channels.manage');
    return phoneAccountOf(deps, input.workspaceId);
  });

  app.post('/v1/telephony/registration-preflight', async (req) => {
    const actor = await authenticate(deps, req);
    const input = parseBody(PreflightInput, req.body);
    await requirePermission(deps, actor.userId, input.workspaceId, 'channels.manage');
    // Pages the business's own browser read on its site in the last half hour ("Finish the check on my site"), and its
    // screenshots of pages its website's security wouldn't show us (http/site-check.ts): read before, or instead of, ours.
    const fetchUrl = withSitePages(deps.fetchUrl, await storedSitePages(deps, input.workspaceId));

    // The registration as Send would send it, when it reads as one: then its own pages are the ones checked, so what
    // is written down as all green is what was looked at.
    const read = input.submission ? BusinessProfile.safeParse(input.submission.business) : null;
    const sent = read?.success ? read.data : null;
    const optInPath = sent?.optInPath ?? input.optInPath;
    const targets = sent
      ? {
          website: sent.website,
          policyUrl: sent.privacyPageUrl ?? sent.policyUrl ?? null,
          termsUrl: sent.termsPageUrl ?? sent.termsUrl ?? null,
          optInUrl: sent.optInUrl ?? null,
          optInProofUrl: sent.optInProofUrl ?? null,
          otherWays: sent.otherWays ?? [],
        }
      : input;

    /**
     * One address, fetched as forgivingly as the check allows: a reviewer would follow redirects and would
     * not mind a slow page, so neither do we. Anything that goes wrong becomes a FetchedPage saying so,
     * because "we could not open it" is itself one of the answers core knows how to read.
     */
    const open = async (raw: string | null | undefined): Promise<FetchedPage | null> => {
      const url = (raw ?? '').trim();
      if (!url) return null;
      const full = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      try {
        const res = await fetchUrl(full, { timeoutMs: 8000, maxBytes: 512_000 });
        return {
          url: full,
          status: res.status,
          html: res.body,
          finalUrl: res.finalUrl,
          headers: res.headers,
          source: res.source ?? null,
        };
      } catch (err) {
        const code = err instanceof SafeFetchError ? err.code : 'network';
        return { url: full, status: null, html: '', error: code };
      }
    };

    /**
     * A page where customers agree, and when it has no box of its own, the forms framed on it (core's
     * `framedAddresses`): a reviewer's browser shows a framed form, so the check looks inside too. The first framed
     * form with a box stands in for the page, keeping the page's address, since that is what the carrier is given.
     */
    const openWithFrames = async (raw: string | null | undefined): Promise<FetchedPage | null> => {
      const page = await open(raw);
      if (!page || page.status === null || page.status >= 400 || readConsentBox(page.html).found)
        return page;
      for (const address of framedAddresses(page.html, page.finalUrl ?? page.url)) {
        const framed = await open(address);
        if (framed?.status && framed.status < 400 && readConsentBox(framed.html).found)
          return {
            ...page,
            html: framed.html,
            framedUrl: framed.finalUrl ?? framed.url,
          };
      }
      return page;
    };

    // Our own policy and terms, as they'll read once sent: written from the wizard's answers, not fetched.
    const [site] = input.policyBusiness
      ? await asWorker(deps.httpDb, { workspaceId: input.workspaceId }, (tx) =>
          rows<{ slug: string | null; name: string }>(
            tx,
            sql`select s.slug::text as slug, coalesce(nullif(s.name, ''), w.name) as name
                from app.workspaces w left join app.booking_sites s on s.workspace_id = w.id
                where w.id = ${input.workspaceId}`,
          ),
        )
      : [];
    const hostedOr = async (raw: string | null | undefined, kind: 'privacy' | 'terms') => {
      if (!input.policyBusiness || !site || hostedKind(raw, site.slug) !== kind) return open(raw);
      const business = { name: site.name, ...input.policyBusiness };
      const doc = kind === 'privacy' ? privacyPolicy(business) : termsOfService(business);
      const url = raw!.trim();
      return { url, status: 200, html: policyAsText(doc), finalUrl: url } satisfies FetchedPage;
    };

    // Fetched together: four sequential round trips would have the business watching a spinner for
    // the better part of half a minute.
    const names = input.names.filter(Boolean);
    const [website, policy, terms, optIn, chats, others] = await Promise.all([
      open(targets.website),
      hostedOr(targets.policyUrl, 'privacy'),
      hostedOr(targets.termsUrl, 'terms'),
      optInPath === 'in_person' ? open(targets.optInProofUrl) : openWithFrames(targets.optInUrl),
      // The hosted path is the chat on their own site: its key (in the snippet) and where it was last seen open.
      optInPath === 'hosted'
        ? asWorker(deps.httpDb, { workspaceId: input.workspaceId }, (tx) =>
            rows<{ key: string; seen_origin: string | null; paused: boolean }>(
              tx,
              sql`select public_key as key, last_seen_origin as seen_origin, paused_at is not null as paused
                  from app.chat_widgets where workspace_id = ${input.workspaceId}`,
            ),
          )
        : Promise.resolve(null),
      Promise.all(
        targets.otherWays.map((w) =>
          w.path === 'in_person' ? open(w.url) : openWithFrames(w.url),
        ),
      ),
    ]);

    const checks: PreflightCheck[] = [
      checkWebsite(website, names, input.legalName ?? sent?.legalName ?? null),
      checkPolicy(policy),
      checkTerms(terms),
      checkOptInSurface(optIn, optInPath, names),
      ...(chats
        ? [
            checkChatOnSite(
              website,
              chats.map((c) => ({ key: c.key, seenOrigin: c.seen_origin, paused: c.paused })),
            ),
          ]
        : []),
      ...targets.otherWays.map((w, i) => checkOtherWay(others[i] ?? null, w, i, names)),
    ];

    // Then every other page of the site, for forms the registration doesn't name (owner, 2026-11-18: Shop Your Solar
    // was turned down over a form on /instant-quote it never mentioned). After the reads above, reusing what they got,
    // so the site isn't asked for the same pages twice at once. Not when the site didn't open: its row says so.
    if (website && website.status !== null && website.status < 400 && targets.website) {
      const scan = await scanSiteForms({ fetchUrl }, targets.website, [website, optIn, ...others]);
      const named = [
        optInPath === 'in_person' ? null : targets.optInUrl,
        optIn?.framedUrl,
        ...targets.otherWays.flatMap((w, i) =>
          w.path === 'in_person' ? [] : [w.url, others[i]?.framedUrl],
        ),
      ];
      const site = checkSiteForms(scan, { named, useCase: sent?.useCase ?? input.useCase });
      const via = scan.via?.includes('browser') ? 'browser' : scan.via?.[0];
      checks.push(...(via ? site.map((c) => ({ ...c, via })) : site));
    }
    // Which rows read a page the business gave us, said beside them (for HandsFreeOS too, on a check by hand).
    const viaOf = (page: FetchedPage | null | undefined) => page?.source ?? null;
    const pageOf: Record<string, FetchedPage | null | undefined> = {
      website,
      policy,
      terms,
      opt_in_surface: optIn,
      chat_on_site: website,
      ...Object.fromEntries(targets.otherWays.map((_, i) => [`other_way_${i}`, others[i]])),
    };
    for (const [i, check] of checks.entries()) {
      const via = check.id in pageOf ? viaOf(pageOf[check.id]) : null;
      if (via && !check.via) checks[i] = { ...check, via };
    }
    // The fixed addresses our reads come from, for the steps that let HandsFreeOS in (core's robotCheckAllow).
    const readerIps = deps.siteReaderIps ?? [];
    if (!input.submission) return { checks, notGreen: null, readerIps };

    // What stands between these details and all green: the form's own check of them (questions only the business
    // can answer are its ticks, checked at the send), and every look above that didn't pass.
    if (!sent) {
      const first = read?.error?.issues[0]?.message;
      return {
        checks,
        notGreen: [
          `Some details can’t be sent as they are${first ? `: ${first}` : '.'} Go back through the steps and fix the one marked.`,
        ],
        readerIps,
      };
    }
    const [ws] = await asWorker(deps.httpDb, { workspaceId: input.workspaceId }, (tx) =>
      rows<{ name: string; organization_id: string }>(
        tx,
        sql`select name::text as name, organization_id from app.workspaces where id = ${input.workspaceId}`,
      ),
    );
    if (!ws) throw HfosError.notFound('That business isn’t there anymore.');
    // The IRS letter the registration names, as the AI read it: the name and EIN are checked against it.
    const [letter] = sent.irsLetterId
      ? await asWorker(deps.httpDb, { workspaceId: input.workspaceId }, (tx) =>
          rows<{ reading: unknown }>(
            tx,
            sql`select reading from app.registration_letters
                where id = ${sent.irsLetterId} and workspace_id = ${input.workspaceId}`,
          ),
        )
      : [];
    const reading = letter ? IrsLetterReadingSchema.safeParse(letter.reading) : null;
    const issues = checkDraft(
      draftFromProfile(sent, reading?.success ? reading.data : null),
      sent.displayName ?? names[0] ?? ws.name,
    );
    const left = notGreen({ issues, checks, confirmations: [], confirmed: [] });
    await executeCommand(
      deps.httpDb,
      registrationRecordCheck,
      {
        workspaceId: input.workspaceId,
        fingerprint: registrationFingerprint(input.submission.kind, sent),
        notGreen: left.slice(0, 60).map((l) => l.slice(0, 2000)),
        checks: checks.map((c) => ({ ...c })),
      },
      systemActor(
        { workspaceId: input.workspaceId, organizationId: ws.organization_id },
        actor.userId,
      ),
      workerMeta(),
    );
    return { checks, notGreen: left, readerIps };
  });

  return app;
}
