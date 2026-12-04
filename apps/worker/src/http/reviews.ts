/**
 * The business's own review page (/r/<site>, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1). Signed out, like a
 * form: everything runs as the system actor, scoped by `private.review_route`.
 *
 * What stops abuse is what stops it on a form (http/forms.ts): per-address limits, a honeypot the page hides and a
 * person never fills in, and Cloudflare's "are you a person" check before anything is kept. A robot that fills in the
 * honeypot is told it worked, and nothing is written.
 *
 * Google is offered to everyone who picks stars, whatever they picked (the owner's pick, 2026-12-04): the page reads
 * the business's review link from here and shows it on every path.
 */
import { randomUUID } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import { executeCommand, HfosError, reviewSubmitOwn, type RequestMeta } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { workspaces } from '@hfos/db/schema';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { passThroughBotCheck } from '../booking/bot-check';
import { publicLookOf } from '../look/public';
import { systemActor } from '../services';
import type { HttpDeps } from './common';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/i;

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
});

/** The business's review link (Settings → Workspace), offered to everyone on the page. Only an https link. */
function googleLinkOf(settings: unknown): string | null {
  const links = (settings as { links?: { review?: unknown } } | null)?.links;
  const raw = typeof links?.review === 'string' ? links.review.trim() : '';
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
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

  await app.register(async (pub) => {
    await pub.register(rateLimit, { global: false });

    /** The business's name and look, its Google link, and the bot check, for the page to draw. */
    pub.get<{ Params: { site: string } }>(
      '/public/review/:site',
      { config: { rateLimit: limits.read } },
      async (req) => {
        const row = await findPage(req.params.site);
        const scope = { workspaceId: row.workspace_id, organizationId: row.organization_id };
        const [ws] = await asWorker(deps.httpDb, scope, (tx) =>
          tx
            .select({ name: workspaces.name, settings: workspaces.settings })
            .from(workspaces)
            .where(eq(workspaces.id, row.workspace_id)),
        );
        return {
          business: {
            name: row.site_name ?? ws?.name ?? 'This business',
            look: publicLookOf(ws?.settings, deps.storageUrl),
          },
          site: row.site_slug,
          googleLink: googleLinkOf(ws?.settings),
          botCheck: botCheck.enabled ? { siteKey: botCheck.siteKey } : null,
        };
      },
    );

    /** A review for everyone, or something told privately. */
    pub.post<{ Params: { site: string } }>(
      '/public/review/:site',
      { config: { rateLimit: limits.write } },
      async (req) => {
        const parsed = SubmitBody.safeParse(req.body ?? {});
        if (!parsed.success)
          throw HfosError.validation(
            'Something on the page didn’t send right. Refresh it and try again.',
          );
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
          },
          systemActor(scope),
          meta(),
        );
        return { reviewId: output.reviewId, shared: b.shared };
      },
    );
  });
}
