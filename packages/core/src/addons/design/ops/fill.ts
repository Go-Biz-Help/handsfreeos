/**
 * What a design's blanks are filled with for a customer, a company, a lead or a record (../blanks.ts), read from
 * core's own tables as they are now. It reads as whoever holds the transaction: a person's read answers only what
 * they may see, and the worker's drawer reads for the business. Server-only.
 */
import { rows, sql } from '@hfos/db/client';
import { uuidArray } from '../../../calendar/load';
import { formatPhone } from '../../../crm/phone';
import type { CommandContext } from '../../../kernel/types';

type Tx = CommandContext['tx'];

/** What a design can be made for: what one can be put on. */
export type FillRecordType = 'person' | 'company' | 'lead' | 'custom_record';

/** One of them, and what its copy of a design says. */
export interface DesignFill {
  readonly recordId: string;
  /** Who or what it's for, by name: "Maria Lopez". */
  readonly name: string;
  /** By what's between a blank's braces. One they haven't got is left out. */
  readonly values: Record<string, string>;
}

type Row = {
  id: string;
  name: string | null;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  company: string | null;
  lead: string | null;
  record: string | null;
};

/** A person's columns, as `p`, with their company's name. */
const PERSON = sql`p.first_name, p.last_name, p.email::text as email, coalesce(p.phone_e164, p.phone) as phone,
  p.address_line1 as line1, p.address_line2 as line2, p.city, p.state, p.postal_code as zip`;
const NOBODY = sql`null as first_name, null as last_name, null as email, null as phone, null as line1,
  null as line2, null as city, null as state, null as zip`;

const said = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim();

function valuesOf(r: Row): Record<string, string> {
  const first = said(r.first_name);
  const last = said(r.last_name);
  const all: Record<string, string> = {
    'person.first_name': first,
    'person.last_name': last,
    'person.name': `${first} ${last}`.trim(),
    'person.email': said(r.email),
    'person.phone': r.phone ? formatPhone(r.phone) : '',
    'person.address': [said(r.line1), said(r.line2)].filter(Boolean).join(', '),
    'person.city': said(r.city),
    'person.state': said(r.state),
    'person.zip': said(r.zip),
    'company.name': said(r.company),
    'lead.title': said(r.lead),
    'record.name': said(r.record),
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
}

/**
 * What each of them fills a design's blanks with, in the order asked for. One that isn't there, is archived, or
 * isn't the reader's to see is left out, so the caller can tell by counting.
 *
 * - **A customer:** their own details, and their company's name.
 * - **A company:** its name. It has no person, so a person's blanks come out empty.
 * - **A lead:** its title, its customer's details, and its company's name (the lead's own, else the customer's).
 * - **A record:** its name.
 */
export async function readFills(
  tx: Tx,
  workspaceId: string,
  recordType: FillRecordType,
  ids: readonly string[],
): Promise<DesignFill[]> {
  if (!ids.length) return [];
  const wanted = uuidArray(ids);
  const found = await rows<Row>(
    tx,
    recordType === 'person'
      ? sql`select p.id, null as name, ${PERSON}, c.name as company, null as lead, null as record
            from app.people p
            left join app.companies c on c.id = p.company_id and c.archived_at is null
            where p.workspace_id = ${workspaceId} and p.id = any(${wanted}) and p.archived_at is null`
      : recordType === 'company'
        ? sql`select c.id, c.name, ${NOBODY}, c.name as company, null as lead, null as record
              from app.companies c
              where c.workspace_id = ${workspaceId} and c.id = any(${wanted}) and c.archived_at is null`
        : recordType === 'lead'
          ? sql`select l.id, l.title as name, ${PERSON}, coalesce(lc.name, pc.name) as company,
                  l.title as lead, null as record
                from app.leads l
                left join app.people p on p.id = l.person_id and p.archived_at is null
                left join app.companies lc on lc.id = l.company_id and lc.archived_at is null
                left join app.companies pc on pc.id = p.company_id and pc.archived_at is null
                where l.workspace_id = ${workspaceId} and l.id = any(${wanted}) and l.archived_at is null`
          : sql`select r.id, r.name, ${NOBODY}, null as company, null as lead, r.name as record
                from app.custom_records r
                where r.workspace_id = ${workspaceId} and r.id = any(${wanted}) and r.archived_at is null`,
  );
  const byId = new Map(found.map((r) => [r.id, r]));
  const out: DesignFill[] = [];
  for (const id of new Set(ids)) {
    const r = byId.get(id);
    if (!r) continue;
    const values = valuesOf(r);
    out.push({
      recordId: r.id,
      name:
        said(r.name) ||
        values['person.name'] ||
        values['person.email'] ||
        values['person.phone'] ||
        'This customer',
      values,
    });
  }
  return out;
}
