/**
 * What the HandsFreeOS keyboard asks for once the person lets it go online (docs/phone-keyboard.md, "Going online").
 *
 * `keyboard.search` is Search everything, shaped for a keyboard: the same search, as the same person under the same
 * row security and the same gates, answered as a short strip of rows with the details a tap can type. Like
 * `search.everything` it is a look-up for people only: nothing typed is stored, and it writes nothing.
 *
 * `keyboard.business` is one business's templates and links, as the phone gathers them for the business it has open,
 * for the ones it doesn't: the app asks it for each other business the person is in, so the keyboard's switcher has
 * them all (the owner, 1 December 2026).
 */
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  bookingSites,
  brandedDomains,
  calendars,
  companies,
  emailAddresses,
  forms,
  messageTemplates,
  people,
  phoneNumbers,
  workspaces,
} from '@hfos/db/schema';
import type { AddressParts } from '../crm/format';
import { HfosError } from '../errors';
import { scopeCan } from '../kernel/execute';
import { defineQuery } from '../kernel/define';
import { KEYBOARD_LIMITS } from '../keyboard/data';
import { KEYBOARD_SEARCH_LIMITS, keyboardAddressIds, keyboardSearchRows } from '../keyboard/search';
import {
  KeyboardBusinessGetInput,
  KeyboardBusinessGetOutput,
  KeyboardSearchInput,
  KeyboardSearchOutput,
} from '../schemas/keyboard';
import { SearchEverythingInput } from '../schemas/search';
import { runSearchEverything } from '../search/server/run';
import { guarded } from './search';

const gone = () =>
  HfosError.notFound(
    'That business isn’t there, or you’re no longer in it. Pick another business on the keyboard.',
  );

export const keyboardSearch = defineQuery({
  name: 'keyboard.search',
  description:
    'Search everything in the business the person may see, for the phone keyboard: a few rows, best first, each with what a tap can type (a phone, an email, an address, a link).',
  input: KeyboardSearchInput,
  output: KeyboardSearchOutput,
  permission: 'workspace.read',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  handler: (ctx, input) =>
    guarded('keyboard', async () => {
      const [business] = await ctx.tx
        .select({ name: workspaces.name, timezone: workspaces.timezone })
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId));
      if (!business) throw gone();
      const answer = await runSearchEverything(
        ctx,
        SearchEverythingInput.parse({
          workspaceId: input.workspaceId,
          q: input.q,
          perKind: KEYBOARD_SEARCH_LIMITS.perKind,
        }),
      );
      // A hit carries the street and the city; the keyboard types the whole address. Read as the person, by id: a
      // contact search shows is one row security already let them read.
      const ids = keyboardAddressIds(answer);
      const addresses = new Map<string, AddressParts>();
      const websites = new Map<string, string>();
      if (ids.people.length)
        for (const p of await ctx.tx
          .select({
            id: people.id,
            line1: people.addressLine1,
            line2: people.addressLine2,
            city: people.city,
            state: people.state,
            postalCode: people.postalCode,
          })
          .from(people)
          .where(and(eq(people.workspaceId, input.workspaceId), inArray(people.id, ids.people))))
          if (p.line1 || p.city) addresses.set(p.id, p);
      if (ids.companies.length)
        for (const c of await ctx.tx
          .select({
            id: companies.id,
            line1: companies.addressLine1,
            line2: companies.addressLine2,
            city: companies.city,
            state: companies.state,
            postalCode: companies.postalCode,
            website: companies.website,
          })
          .from(companies)
          .where(
            and(eq(companies.workspaceId, input.workspaceId), inArray(companies.id, ids.companies)),
          )) {
          if (c.line1 || c.city) addresses.set(c.id, c);
          if (c.website?.trim()) websites.set(c.id, c.website.trim());
        }
      return keyboardSearchRows(
        answer,
        {
          addresses,
          websites,
          mayBill: scopeCan(ctx.scope, 'money.bill'),
          timeZone: business.timezone,
        },
        business.name,
      );
    }),
});

export const keyboardBusiness = defineQuery({
  name: 'keyboard.business',
  description:
    'One business’s templates, booking pages, live forms, review link and website, for the phone keyboard’s copy of a business the phone hasn’t opened.',
  input: KeyboardBusinessGetInput,
  output: KeyboardBusinessGetOutput,
  permission: 'workspace.read',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const ws = input.workspaceId;
    const [business] = await ctx.tx
      .select({ name: workspaces.name, settings: workspaces.settings })
      .from(workspaces)
      .where(eq(workspaces.id, ws));
    if (!business) throw gone();
    const [site] = await ctx.tx
      .select({ slug: bookingSites.slug, name: bookingSites.name, enabled: bookingSites.enabled })
      .from(bookingSites)
      .where(eq(bookingSites.workspaceId, ws))
      .limit(1);
    const [domain] = await ctx.tx
      .select({
        domain: brandedDomains.domain,
        status: brandedDomains.status,
        ready: brandedDomains.certificateReady,
      })
      .from(brandedDomains)
      .where(eq(brandedDomains.workspaceId, ws));
    // The business's own number and address, as the worker's {{business.phone}} and {{business.email}} pick them, and
    // as the phone picks them from its own copy (apps/mobile/src/keyboard/keep-fresh.tsx).
    const [phone] = await ctx.tx
      .select({ e164: phoneNumbers.e164 })
      .from(phoneNumbers)
      .where(and(eq(phoneNumbers.workspaceId, ws), eq(phoneNumbers.status, 'active')))
      .orderBy(desc(phoneNumbers.createdAt))
      .limit(1);
    const [email] = await ctx.tx
      .select({ address: emailAddresses.address })
      .from(emailAddresses)
      .where(eq(emailAddresses.workspaceId, ws))
      .orderBy(desc(emailAddresses.isDefault), asc(emailAddresses.createdAt))
      .limit(1);
    const calendarRows = await ctx.tx
      .select({
        name: calendars.name,
        slug: calendars.slug,
        status: calendars.status,
        public: calendars.public,
        createdAt: calendars.createdAt,
      })
      .from(calendars)
      .where(eq(calendars.workspaceId, ws));
    // Only live forms have a link to send, as only live ones reach the phone.
    const formRows = await ctx.tx
      .select({ name: forms.name, slug: forms.slug, mode: forms.mode })
      .from(forms)
      .where(and(eq(forms.workspaceId, ws), eq(forms.status, 'live')));
    // Templates are for people who can use the Inbox there, as `template.list` asks: without it, links only.
    const templates = scopeCan(ctx.scope, 'inbox.use')
      ? await ctx.tx
          .select({
            id: messageTemplates.id,
            name: messageTemplates.name,
            channel: messageTemplates.channel,
            body: messageTemplates.body,
            folder: messageTemplates.folder,
          })
          .from(messageTemplates)
          .where(and(eq(messageTemplates.workspaceId, ws), isNull(messageTemplates.archivedAt)))
          .orderBy(desc(messageTemplates.usedCount), asc(sql`lower(${messageTemplates.name})`))
          .limit(KEYBOARD_LIMITS.templates)
      : null;
    return {
      id: ws,
      name: business.name,
      settings: business.settings ?? {},
      site: site ? { slug: site.slug, name: site.name, enabled: site.enabled } : null,
      domain: domain && domain.status === 'verified' && domain.ready ? domain.domain : null,
      phoneE164: phone?.e164 ?? null,
      email: email?.address ?? null,
      calendars: calendarRows.map((c) => ({
        name: c.name,
        slug: c.slug,
        status: c.status,
        public: c.public,
        createdAt: c.createdAt?.toISOString() ?? null,
      })),
      forms: formRows,
      templates,
    };
  },
});
