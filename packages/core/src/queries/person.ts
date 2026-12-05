import { rows, sql } from '@hfos/db/client';
import { personIsClient } from '../crm/clients';
import { otherAddressesOut, otherEmailsOut, otherPhonesOut } from '../crm/contact-points';
import { addressOut, fullName, personGone, phoneOut, tagsByRecord } from '../crm/records';
import { defineQuery } from '../kernel/define';
import { decodeCursor, decodeTimeCursor, page } from '../kernel/pagination';
import {
  PersonGetInput,
  PersonGetOutput,
  PersonListInput,
  PersonListOutput,
  type PersonSummary,
} from '../schemas/person';

type Row = {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone_e164: string | null;
  phone_alt: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string;
  other_emails: unknown;
  other_phones: unknown;
  other_addresses: unknown;
  source: string | null;
  notes: string | null;
  owner_user_id: string | null;
  owner_name: string | null;
  owner_email: string | null;
  team: { id: string; fullName: string | null }[] | null;
  company_id: string | null;
  company_name: string | null;
  company_archived: Date | null;
  open_leads: number;
  client: boolean;
  last_activity_at: Date | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
  sort_key: string;
};

function summary(r: Row, tags: PersonSummary['tags']): PersonSummary {
  const otherPhones = otherPhonesOut(r.other_phones);
  return {
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    fullName: fullName(r.first_name, r.last_name),
    email: r.email,
    phone: phoneOut(r.phone_e164),
    phoneE164: r.phone_e164,
    phoneAlt: otherPhones[0]?.phone ?? r.phone_alt,
    address: addressOut({
      addressLine1: r.address_line1,
      addressLine2: r.address_line2,
      city: r.city,
      state: r.state,
      postalCode: r.postal_code,
      country: r.country,
    }),
    otherEmails: otherEmailsOut(r.other_emails),
    otherPhones,
    otherAddresses: otherAddressesOut(r.other_addresses),
    source: r.source,
    company: r.company_id
      ? { id: r.company_id, name: r.company_name ?? '', archived: !!r.company_archived }
      : null,
    owner: r.owner_user_id
      ? { id: r.owner_user_id, fullName: r.owner_name || r.owner_email || 'Former member' }
      : null,
    team: (r.team ?? []).map((m) => ({ id: m.id, fullName: m.fullName || 'Former member' })),
    tags,
    openLeads: Number(r.open_leads),
    lastActivityAt: r.last_activity_at ? new Date(r.last_activity_at).toISOString() : null,
    archivedAt: r.archived_at ? new Date(r.archived_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

/**
 * The rest of the team on a customer (0104) as JSON, in the order they were added, with each person's name; somebody
 * whose account is gone has none, and reads "Former member".
 */
export const TEAM = (alias: 'p' | 'c') => sql`(
  select coalesce(json_agg(json_build_object('id', t.id,
      'fullName', coalesce(nullif(tu.full_name, ''), tu.email::text)) order by t.n), '[]'::json)
  from unnest(${sql.raw(alias)}.team_user_ids) with ordinality as t(id, n)
  left join app.users tu on tu.id = t.id)`;

type PersonSort = 'name' | 'recent' | 'newest' | 'activity';

/** When someone was last heard from or written to: their newest timeline entry (one index probe). */
const LAST_ACTIVITY = sql`(select max(a.occurred_at) from app.activities a where a.workspace_id = p.workspace_id and a.person_id = p.id)`;
/** A time as text that sorts the way the time does. */
const sortableTime = (t: ReturnType<typeof sql>) =>
  sql`to_char(${t} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const sortKey = (sort: PersonSort) =>
  sort === 'name'
    ? sql`lower(p.last_name || ' ' || p.first_name)`
    : sort === 'recent'
      ? sortableTime(sql`p.updated_at`)
      : sort === 'newest'
        ? sortableTime(sql`p.created_at`)
        : // Never heard from sorts after everyone who has been.
          sortableTime(sql`coalesce(${LAST_ACTIVITY}, '1970-01-01'::timestamptz)`);

const base = (workspaceId: string, sort: PersonSort) => sql`
  select p.id, p.first_name, p.last_name, p.email::text as email, p.phone_e164, p.phone_alt, p.address_line1, p.address_line2, p.city, p.state, p.postal_code, p.country,
    p.other_emails, p.other_phones, p.other_addresses, p.source, p.notes, p.owner_user_id, u.full_name as owner_name, u.email::text as owner_email,
    ${TEAM('p')} as team,
    p.company_id, c.name as company_name, c.archived_at as company_archived,
    (select count(*) from app.leads l where l.person_id = p.id and l.status = 'open' and l.archived_at is null)::int as open_leads,
    ${personIsClient('p')} as client,
    -- workspace_id first so activities_person_idx serves it as one index probe, not a platform-wide scan
    ${LAST_ACTIVITY} as last_activity_at,
    p.archived_at, p.created_at, p.updated_at,
    ${sortKey(sort)} as sort_key
  from app.people p
  left join app.users u on u.id = p.owner_user_id
  left join app.companies c on c.id = p.company_id
  where p.workspace_id = ${workspaceId}
    -- Not in the Deleted bin, nor the name a deleted customer's bills keep (20261027000400).
    and p.bin_item_id is null and p.erased_at is null`;

export const personList = defineQuery({
  name: 'person.list',
  description:
    'People in the workspace: search by name, phone, email or street, filter by tag, company or owner, or to leads or clients.',
  input: PersonListInput,
  output: PersonListOutput,
  permission: 'records.read',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const recent = input.sort === 'recent';
    // Newest added and last heard from: newest first, by their time as text (it sorts the way the time does).
    const latest = input.sort === 'newest' || input.sort === 'activity';
    const cursor = recent ? decodeTimeCursor(input.cursor) : decodeCursor(input.cursor);
    const q = input.q ? `%${input.q.toLowerCase()}%` : null;
    const list = await rows<Row>(
      ctx.tx,
      sql`select * from (${base(input.workspaceId, input.sort)}
          ${input.includeArchived ? sql`` : sql`and p.archived_at is null`}
          ${q ? sql`and p.search_text like ${q}` : sql``}
          ${input.companyId ? sql`and p.company_id = ${input.companyId}` : sql``}
          ${input.ownerUserId ? sql`and p.owner_user_id = ${input.ownerUserId}` : sql``}
          ${input.assignedUserId ? sql`and (p.owner_user_id = ${input.assignedUserId} or p.team_user_ids @> array[${input.assignedUserId}::uuid])` : sql``}
          ${input.tagId ? sql`and exists (select 1 from app.record_tags rt where rt.record_type = 'person' and rt.record_id = p.id and rt.tag_id = ${input.tagId})` : sql``}
          ${input.withoutTagId ? sql`and not exists (select 1 from app.record_tags rt where rt.record_type = 'person' and rt.record_id = p.id and rt.tag_id = ${input.withoutTagId})` : sql``}
          ${input.standing === 'client' ? sql`and ${personIsClient('p')}` : input.standing === 'lead' ? sql`and not ${personIsClient('p')}` : sql``}
        ) x
        ${cursor ? (recent ? sql`where (x.updated_at, x.id) < (${cursor.sort}::timestamptz, ${cursor.id}::uuid)` : latest ? sql`where (x.sort_key, x.id) < (${cursor.sort}, ${cursor.id}::uuid)` : sql`where (x.sort_key, x.id) > (${cursor.sort}, ${cursor.id}::uuid)`) : sql``}
        order by ${recent ? sql`x.updated_at desc, x.id desc` : latest ? sql`x.sort_key desc, x.id desc` : sql`x.sort_key, x.id`}
        limit ${input.limit + 1}`,
    );
    const tags = await tagsByRecord(
      ctx.tx,
      input.workspaceId,
      'person',
      list.map((r) => r.id),
    );
    const result = page(list, input.limit, (r) => ({ sort: r.sort_key, id: r.id }));
    return {
      items: result.items.map((r) => ({ ...summary(r, tags.get(r.id) ?? []), client: r.client })),
      nextCursor: result.nextCursor,
    };
  },
});

export const personGet = defineQuery({
  name: 'person.get',
  description: 'One person with company, owner, tags and counts (the Customer 360 header).',
  input: PersonGetInput,
  output: PersonGetOutput,
  permission: 'records.read',
  // The add-on’s AI reads it too, as the system (the add-on teamwork plan, round 6).
  actors: ['human', 'system'],
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const [row] = await rows<Row>(
      ctx.tx,
      sql`${base(input.workspaceId, 'name')} and p.id = ${input.personId}`,
    );
    if (!row) throw await personGone(ctx.tx, input.workspaceId, input.personId);
    const tags = await tagsByRecord(ctx.tx, input.workspaceId, 'person', [row.id]);
    // The fields this business invented, only here: a list of fifty customers needn't carry them.
    const [values] = await rows<{
      custom: Record<string, unknown>;
      call_consent: 'unknown' | 'opted_in' | 'opted_out';
      call_consent_source: string | null;
      merged_into_id: string | null;
      merged_into_name: string | null;
    }>(
      ctx.tx,
      sql`select p.custom, p.call_consent::text as call_consent, p.call_consent_source, p.merged_into_id,
            trim(k.first_name || ' ' || k.last_name) as merged_into_name
          from app.people p
          left join app.people k on k.id = p.merged_into_id
          where p.id = ${row.id}`,
    );
    return {
      person: {
        ...summary(row, tags.get(row.id) ?? []),
        notes: row.notes,
        custom: values?.custom ?? {},
        callConsent: {
          consent: values?.call_consent ?? 'unknown',
          source: values?.call_consent_source ?? null,
        },
        mergedInto: values?.merged_into_id
          ? { id: values.merged_into_id, fullName: values.merged_into_name ?? '' }
          : null,
      },
    };
  },
});
