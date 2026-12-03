import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { bookingSites, workspaces } from '@hfos/db/schema';
import type { Tx } from '@hfos/db/client';
import { isUniqueViolation } from '../kernel/pg-errors';
import { slugify } from '../slug';

/**
 * The name a business's public pages live under: `/book/<site>` and `/f/<site>/<form>` are both built from it.
 *
 * It arrived with the calendar, so only Settings → Booking site ever created one — and a business that published a
 * form without ever setting up a booking page had no public address at all. The Share tab rendered its headings with
 * nothing under them, `private.form_route` found no workspace, and the Assistant and workflows quietly skipped
 * sending the link (step 1, finding: "published a form and there is no link and no QR code").
 *
 * So publishing anything public gives the business a name if it hasn't got one. It is the workspace's own name,
 * which is what somebody would have typed anyway, and it can be changed afterwards in Settings — renaming retires
 * the old slug the way a calendar's does.
 */

/** Names the booking pages already use, mirroring `private.booking_slug_reserved`. */
const RESERVED = new Set(['manage', 'c', 'api', 'app', 'admin', 'www', 'book', 'help', 'support']);

/** A slug the `booking_sites` check constraint accepts: lowercase, 1–64, no leading or trailing dash. */
export function siteSlugFrom(name: string): string {
  const base = slugify(name)
    .slice(0, 56)
    .replace(/^-+|-+$/g, '');
  return !base || RESERVED.has(base) ? `${base || 'business'}-hq` : base;
}

/** How many businesses with one name are told apart by a number: the name itself, then `-2` to `-25`. */
const NUMBERED_TRIES = 25;
/** Tries with random letters after that. Each has 16 million names to land on, so the first nearly always does. */
const RANDOM_TRIES = 5;

/**
 * The link name to try on a given attempt: the name itself, then a number after it, and once twenty-five
 * businesses hold those, six random letters and digits. Before that the 26th business with one name got no link
 * name at all, so its chat, its contact form and any form it published failed. Always a slug `booking_sites`
 * accepts: `wanted` is 56 characters at most and never ends in a dash.
 */
export function siteSlugTry(wanted: string, attempt: number): string {
  if (attempt === 0) return wanted;
  if (attempt < NUMBERED_TRIES) return `${wanted.slice(0, 58)}-${attempt + 1}`;
  return `${wanted.slice(0, 56)}-${randomBytes(3).toString('hex')}`;
}

/**
 * The workspace's booking site, made from its name if it hasn't got one yet. A slug someone else holds gets a
 * number after it: the name is unique across HandsFreeOS, and two businesses called the same thing is ordinary.
 * Past twenty-five of them it gets random letters instead (`siteSlugTry`), so a business always gets a name.
 * Never changes a site that already exists.
 */
export async function ensureBookingSite(
  tx: Tx,
  workspaceId: string,
  createdBy: string | null,
): Promise<{ id: string; slug: string }> {
  const [existing] = await tx
    .select({ id: bookingSites.id, slug: bookingSites.slug })
    .from(bookingSites)
    .where(eq(bookingSites.workspaceId, workspaceId));
  if (existing) return { id: existing.id, slug: String(existing.slug) };

  const [ws] = await tx
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  const name = ws?.name?.trim() || 'Business';
  const wanted = siteSlugFrom(name);

  // A set number of tries rather than a loop without end: past the random ones, something else is wrong. Another
  // business's site is invisible here (row security shows only this one's), so a name that looks free can still be
  // held, and how many hold one can't be counted: the insert runs in a savepoint and a clash on the name moves on to
  // the next one to try.
  for (let attempt = 0; attempt < NUMBERED_TRIES + RANDOM_TRIES; attempt++) {
    const slug = siteSlugTry(wanted, attempt);
    try {
      const [row] = await tx.transaction((sp) =>
        sp
          .insert(bookingSites)
          // Not enabled: this names the business's pages, it does not put its calendars up for booking. The booking
          // site's own screen turns that on, and a form's page never reads it.
          .values({ workspaceId, slug, name, enabled: false, createdBy })
          .returning({ id: bookingSites.id }),
      );
      if (row) return { id: row.id, slug };
    } catch (e) {
      // Made for this business a moment ago by something else (a new business's contact form and its first chat can
      // arrive together): that one is the business's site.
      if (isUniqueViolation(e, 'booking_sites_workspace_id_key')) {
        const [made] = await tx
          .select({ id: bookingSites.id, slug: bookingSites.slug })
          .from(bookingSites)
          .where(eq(bookingSites.workspaceId, workspaceId));
        if (made) return { id: made.id, slug: String(made.slug) };
        throw e;
      }
      if (!isUniqueViolation(e, 'booking_sites_slug_key')) throw e;
    }
  }
  throw new Error(`could not find a free link name for workspace ${workspaceId}`);
}
