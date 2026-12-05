/**
 * The business's own review page (/r/<site>, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1). Signed out, like a
 * form: everything runs as the system actor, scoped by `private.review_route`.
 *
 * What stops abuse is what stops it on a form (http/forms.ts): per-address limits, a honeypot the page hides and a
 * person never fills in, and Cloudflare's "are you a person" check before anything is kept. A robot that fills in the
 * honeypot is told it worked, and nothing is written.
 *
 * Google is offered to everyone who picks stars, whatever they picked (the owner's pick, 2026-12-04): the page reads
 * the business's review link from here and shows it on every path. With none typed in Settings → Workspace, it's the
 * link Google gave for the place when it was connected (part 3).
 *
 * A customer asked for a review (part 2) comes with their personal link, `/r/<site>/<public_ref><code>`: its code is
 * signed the way a booking's change-or-cancel link is (booking/links.ts). The page greets them by first name, says
 * when they opened it and when they went on to Google, and ties what they write to the ask. A link that doesn't check
 * out still opens the page: it's just not tied to anyone.
 */
import { randomUUID } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import {
  countReviewWidgetSeen,
  executeCommand,
  googleReviewLinkOf,
  HfosError,
  loadReviewWidget,
  pickWidgetReviews,
  reviewAskNote,
  reviewSubmitOwn,
  reviewWidgetCandidates,
  reviewWidgetOf,
  reviewWidgetTotals,
  widgetSummaryOf,
  type RequestMeta,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { people, reviewAsks, reviewConnections, workspaces } from '@hfos/db/schema';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { passThroughBotCheck } from '../booking/bot-check';
import { parseLinkToken, verifyReviewAskCode } from '../booking/links';
import { publicLookOf } from '../look/public';
import { systemActor } from '../services';
import type { HttpDeps } from './common';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ReviewRouteRow extends Record<string, unknown> {
  readonly workspace_id: string;
  readonly organization_id: string;
  readonly timezone: string;
  readonly site_name: string | null;
  readonly site_slug: string;
}

const pageNotFound = () =>
  HfosError.notFound(
    'There’s no review page at this address. Check the link, or contact the business.',
  );

const widgetNotFound = () =>
  HfosError.notFound(
    'These reviews aren’t here anymore. The business may have taken them down from its website.',
  );

const SubmitBody = z.object({
  rating: z.int().min(1).max(5),
  body: z.string().max(5000).nullable().default(null),
  name: z.string().max(120).nullable().default(null),
  /** False: told privately, for the business alone. */
  shared: z.boolean().default(true),
  email: z.string().max(320).nullable().default(null),
  phone: z.string().max(40).nullable().default(null),
  /** Hidden on the page. Anything in it is a robot. */
  website: z.string().max(200).optional(),
  turnstileToken: z.string().max(2048).optional(),
  /** The customer's personal link, when they came through one: what they write is tied to that ask. */
  ask: z.string().max(40).optional(),
});

const SeenBody = z.object({ what: z.enum(['view', 'click']) });

const AskBody = z.object({
  ask: z.string().max(40),
  what: z.enum(['opened', 'google']),
});

interface AskFound {
  readonly id: string;
  readonly firstName: string | null;
}

/** A body the page should never send: the boxes it was about, and words for a person who can only refresh. */
function sentWrong(error: z.ZodError): HfosError {
  return HfosError.validation(
    error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    'Something on the page didn’t send right. Refresh it and try again.',
  );
}

export async function registerReviewPageRoutes(
  app: FastifyInstance,
  deps: HttpDeps,
): Promise<void> {
  // The same limits and bot check as a form's page: a review page is a one-question form.
  const factor = deps.forms?.limitFactor ?? 1;
  const botCheck = deps.forms?.botCheck ?? passThroughBotCheck;
  const limits = {
    read: { max: Math.ceil(120 * factor), timeWindow: '1 minute' },
    write: { max: Math.ceil(10 * factor), timeWindow: '1 minute' },
    // A layout's views and clicks: a page full of them is still one visitor's handful.
    seen: { max: Math.ceil(60 * factor), timeWindow: '1 minute' },
  };
  const meta = (): RequestMeta => ({ correlationId: randomUUID(), channel: 'booking_page' });

  async function findPage(site: string): Promise<ReviewRouteRow> {
    if (!SLUG_RE.test(site)) throw pageNotFound();
    const [row] = await asWorker(deps.httpDb, {}, (tx) =>
      rows<ReviewRouteRow>(tx, sql`select * from private.review_route(${site}::text)`),
    );
    if (!row) throw pageNotFound();
    return row;
  }

  /** The ask a personal link names, in this page's workspace, when its code checks out. */
  async function findAsk(row: ReviewRouteRow, token: string | undefined): Promise<AskFound | null> {
    const parsed = token ? parseLinkToken(token) : null;
    if (!parsed) return null;
    const scope = { workspaceId: row.workspace_id, organizationId: row.organization_id };
    const [ask] = await asWorker(deps.httpDb, scope, (tx) =>
      tx
        .select({ id: reviewAsks.id, firstName: people.firstName })
        .from(reviewAsks)
        .innerJoin(people, eq(people.id, reviewAsks.personId))
        .where(
          and(
            eq(reviewAsks.workspaceId, row.workspace_id),
            eq(reviewAsks.publicRef, parsed.publicRef),
          ),
        ),
    );
    if (!ask || !verifyReviewAskCode(deps.bookingLinks, parsed.code, ask.id)) return null;
    return { id: ask.id, firstName: ask.firstName?.trim() || null };
  }

  await app.register(async (pub) => {
    await pub.register(rateLimit, { global: false });

    /** The business's name and look, its Google link, and the bot check, for the page to draw. */
    pub.get<{ Params: { site: string }; Querystring: { ask?: string } }>(
      '/public/review/:site',
      { config: { rateLimit: limits.read } },
      async (req) => {
        const row = await findPage(req.params.site);
        const ask = await findAsk(row, req.query.ask);
        const scope = { workspaceId: row.workspace_id, organizationId: row.organization_id };
        const [[ws], [google]] = await asWorker(deps.httpDb, scope, (tx) =>
          Promise.all([
            tx
              .select({ name: workspaces.name, settings: workspaces.settings })
              .from(workspaces)
              .where(eq(workspaces.id, row.workspace_id)),
            // Google's own link for the place, kept when it was connected (part 3).
            tx
              .select({ reviewUrl: reviewConnections.reviewUrl })
              .from(reviewConnections)
              .where(
                and(
                  eq(reviewConnections.workspaceId, row.workspace_id),
                  eq(reviewConnections.provider, 'google'),
                  inArray(reviewConnections.status, ['connected', 'needs_attention']),
                ),
              )
              .orderBy(desc(reviewConnections.connectedAt))
              .limit(1),
          ]),
        );
        return {
          business: {
            name: row.site_name ?? ws?.name ?? 'This business',
            look: publicLookOf(ws?.settings, deps.storageUrl),
          },
          site: row.site_slug,
          // Settings → Workspace's review link, or else Google's own for the place.
          googleLink: googleReviewLinkOf(ws?.settings, google?.reviewUrl),
          botCheck: botCheck.enabled ? { siteKey: botCheck.siteKey } : null,
          // Only a first name, to say hello: nothing else about the customer leaves here.
          ask: ask ? { firstName: ask.firstName } : null,
        };
      },
    );

    /**
     * A layout of reviews on the business's own website (part 4): what it shows, in its look, with the true average
     * and count for the sources it shows, whatever its star filter. Never private feedback, never a review hidden from
     * the website, and never anybody's contact details. `embedOrigins` is for the web's frame rule (lib/reviews/frame.ts).
     */
    pub.get<{ Params: { site: string; id: string } }>(
      '/public/review/:site/w/:id',
      { config: { rateLimit: limits.read } },
      async (req) => {
        if (!UUID_RE.test(req.params.id)) throw widgetNotFound();
        const row = await findPage(req.params.site);
        const scope = { workspaceId: row.workspace_id, organizationId: row.organization_id };
        const found = await asWorker(deps.httpDb, scope, async (tx) => {
          const widget = await loadReviewWidget(tx, row.workspace_id, req.params.id);
          if (!widget || widget.archivedAt) return null;
          const [candidates, totals, [ws]] = await Promise.all([
            reviewWidgetCandidates(tx, row.workspace_id),
            reviewWidgetTotals(tx, row.workspace_id),
            tx
              .select({ name: workspaces.name, settings: workspaces.settings })
              .from(workspaces)
              .where(eq(workspaces.id, row.workspace_id)),
          ]);
          return { widget: reviewWidgetOf(widget), candidates, totals, ws };
        });
        if (!found) throw widgetNotFound();
        const w = found.widget;
        return {
          business: {
            name: row.site_name ?? found.ws?.name ?? 'This business',
            look: publicLookOf(found.ws?.settings, deps.storageUrl),
          },
          site: row.site_slug,
          widget: {
            id: w.id,
            name: w.name,
            layout: w.layout,
            sources: w.sources,
            minStars: w.minStars,
            wordsOnly: w.wordsOnly,
            keywords: w.keywords,
            corner: w.corner,
            leaveReview: w.leaveReview,
            design: w.design,
          },
          summary: widgetSummaryOf(found.totals, w.sources),
          // `hidden` never leaves: pickWidgetReviews never picks one.
          reviews: pickWidgetReviews(found.candidates, w).map(({ hidden: _hidden, ...r }) => r),
          embedOrigins: w.embedOrigins,
        };
      },
    );

    /**
     * A layout was seen on a website, or clicked through (Leave a review, a review on Google or Facebook, or opening
     * a badge): the day's tally, with nothing in it that says who, as a form's views are (http/forms.ts). The layout's
     * page says so from the visitor's own browser, only when it's on a website, so the editor's preview and a link
     * preview count nobody. A layout taken down counts nothing.
     */
    pub.post<{ Params: { site: string; id: string } }>(
      '/public/review/:site/w/:id/seen',
      { config: { rateLimit: limits.seen } },
      async (req) => {
        const parsed = SeenBody.safeParse(req.body ?? {});
        if (!parsed.success) throw sentWrong(parsed.error);
        if (!UUID_RE.test(req.params.id)) throw widgetNotFound();
        const row = await findPage(req.params.site);
        const scope = { workspaceId: row.workspace_id, organizationId: row.organization_id };
        const counted = await asWorker(deps.httpDb, scope, (tx) =>
          countReviewWidgetSeen(tx, row.workspace_id, req.params.id, parsed.data.what),
        );
        return { counted };
      },
    );

    /**
     * The page, once it's open in the customer's browser, says they opened their link; and that they went on to
     * Google. From the browser rather than the page's first load, so a phone's link preview doesn't count as opening.
     */
    pub.post<{ Params: { site: string } }>(
      '/public/review/:site/ask',
      { config: { rateLimit: limits.read } },
      async (req) => {
        const parsed = AskBody.safeParse(req.body ?? {});
        if (!parsed.success) throw sentWrong(parsed.error);
        const row = await findPage(req.params.site);
        const ask = await findAsk(row, parsed.data.ask);
        if (!ask) return { noted: false };
        const scope = { workspaceId: row.workspace_id, organizationId: row.organization_id };
        await executeCommand(
          deps.httpDb,
          reviewAskNote,
          { workspaceId: row.workspace_id, askId: ask.id, what: parsed.data.what },
          systemActor(scope),
          meta(),
        );
        return { noted: true };
      },
    );

    /** A review for everyone, or something told privately. */
    pub.post<{ Params: { site: string } }>(
      '/public/review/:site',
      { config: { rateLimit: limits.write } },
      async (req) => {
        const parsed = SubmitBody.safeParse(req.body ?? {});
        if (!parsed.success) throw sentWrong(parsed.error);
        const b = parsed.data;
        const row = await findPage(req.params.site);
        // A robot filled in the box a person never sees: a polite nothing, so it learns nothing.
        if (b.website) return { reviewId: randomUUID(), shared: b.shared };
        const body = b.body?.trim() || null;
        if (!b.shared && !body)
          throw HfosError.rule(
            'review_private_needs_words',
            400,
            'Tell them what happened, so they know how to make it right.',
          );
        const email = b.email?.trim() || null;
        const phone = b.phone?.trim() || null;
        if (!b.shared && !email && !phone)
          throw HfosError.rule(
            'review_private_needs_contact',
            400,
            'Add your email or phone, so they can get back to you.',
          );
        const verdict = await botCheck.verify(b.turnstileToken, req.ip);
        if (verdict === 'unavailable')
          throw HfosError.rule(
            'bot_check_unavailable',
            503,
            'We couldn’t check this just now. Try again in a minute.',
          );
        if (verdict !== 'pass')
          throw HfosError.rule(
            'bot_check_failed',
            400,
            'We couldn’t confirm you’re a person. Finish the check on this page, then try again.',
          );
        const scope = { workspaceId: row.workspace_id, organizationId: row.organization_id };
        const ask = await findAsk(row, b.ask);
        const { output } = await executeCommand(
          deps.httpDb,
          reviewSubmitOwn,
          {
            workspaceId: row.workspace_id,
            rating: b.rating,
            body,
            authorName: b.name?.trim() || null,
            shared: b.shared,
            contactEmail: email,
            contactPhone: phone,
            askId: ask?.id ?? null,
          },
          systemActor(scope),
          meta(),
        );
        return { reviewId: output.reviewId, shared: b.shared };
      },
    );
  });
}
