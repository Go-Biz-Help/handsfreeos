/**
 * Two businesses with the same name both publish a form: each gets its own public name. The second can't see the
 * first's booking site (row security shows only its own), so the name it wants looks free until the insert says
 * otherwise, and then it takes the next number instead of failing the publish.
 *
 * The numbers stop at 25. The 26th business with one name used to get no name at all (its publish, its chat and
 * its contact form failed with "Something went wrong on our side"); now it gets random letters after the name.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser } from '@hfos/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { siteSlugTry } from '../src/calendar/site';
import { formCreate, formPublish, organizationCreate } from '../src/server';
import { admin, run } from './calendar-helpers';

afterAll(closeTestDbs);

/** A new business called `businessName` publishes a form, which names its public pages: that name. */
async function publishedSlug(label: string, businessName: string): Promise<string> {
  const owner = await createTestUser(`site-name-${label}`);
  const { workspaceId } = await run(organizationCreate, { businessName }, owner);
  const made = await run(
    formCreate,
    { workspaceId, name: 'Quote request', starter: 'quote' },
    owner,
  );
  await run(formPublish, { workspaceId, formId: made.formId, baseRevision: made.revision }, owner);
  const [site] = await rows<{ slug: string }>(
    admin(),
    sql`select slug from app.booking_sites where workspace_id = ${workspaceId}`,
  );
  return site!.slug;
}

/** What `booking_sites.slug` accepts (its check constraint). */
const ACCEPTED = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

describe('a business’s public name', () => {
  it('tries the name, then numbers up to 25, then random letters, always a name the table accepts', () => {
    const longest = 'a'.repeat(56);
    for (const wanted of ['lone-star-hvac', longest]) {
      expect(siteSlugTry(wanted, 0)).toBe(wanted);
      expect(siteSlugTry(wanted, 1)).toBe(`${wanted}-2`);
      expect(siteSlugTry(wanted, 24)).toBe(`${wanted}-25`);
      const random = [25, 26, 29].map((attempt) => siteSlugTry(wanted, attempt));
      for (const slug of random) expect(slug).toMatch(new RegExp(`^${wanted}-[0-9a-f]{6}$`));
      expect(new Set(random).size).toBe(3);
      for (let attempt = 0; attempt < 30; attempt++)
        expect(siteSlugTry(wanted, attempt)).toMatch(ACCEPTED);
    }
  });

  it('numbers the second business with the same name instead of failing', async () => {
    const businessName = `Same Name ${randomUUID().slice(0, 8)} HVAC`;
    const slugs: string[] = [];
    for (const label of ['a', 'b']) slugs.push(await publishedSlug(label, businessName));
    expect(slugs[1]).toBe(`${slugs[0]}-2`);
  });

  it('still names the 26th business with the same name, with random letters after it', async () => {
    const businessName = `Many Same ${randomUUID().slice(0, 8)} HVAC`;
    const slugs: string[] = [];
    for (let n = 1; n <= 26; n++) slugs.push(await publishedSlug(`many-${n}`, businessName));
    expect(slugs[24]).toBe(`${slugs[0]}-25`);
    expect(slugs[25]).toMatch(new RegExp(`^${slugs[0]}-[0-9a-f]{6}$`));
    expect(new Set(slugs).size).toBe(26);
  }, 180_000);
});
