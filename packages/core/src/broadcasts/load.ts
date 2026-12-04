/**
 * Reading broadcasts for Admin → Broadcasts (20261027039900): a broadcast as the page shows it, its counts, and who an
 * audience names. Server-only (it reads the database); the browser-safe words are in ./words.
 */
import { rows, sql, type Tx } from '@hfos/db/client';
import { uuidArray } from '../search/server/sql';
import type { BroadcastCounts, BroadcastView } from '../schemas/admin-broadcasts';
import type { BroadcastBusinesses, BroadcastKind, BroadcastPeople, BroadcastStatus } from './words';

const iso = (d: Date | string | null): string | null =>
  d === null ? null : new Date(d).toISOString();

export type BroadcastRow = {
  id: string;
  kind: BroadcastKind;
  send_email: boolean;
  send_app: boolean;
  subject: string;
  from_name: string;
  title: string;
  notification_text: string;
  body: string;
  button_label: string;
  button_url: string;
  audience_people: BroadcastPeople;
  audience_businesses: BroadcastBusinesses;
  audience_workspace_ids: string[];
  status: BroadcastStatus;
  send_at: Date | string | null;
  paused_reason: string | null;
  started_at: Date | string | null;
  finished_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  created_by_name: string | null;
  sent_by_name: string | null;
};

const SELECT = sql`select b.id, b.kind, b.send_email, b.send_app, b.subject, b.from_name, b.title,
    b.notification_text, b.body, b.button_label, b.button_url, b.audience_people, b.audience_businesses,
    b.audience_workspace_ids, b.status,
    b.send_at, b.paused_reason, b.started_at, b.finished_at, b.created_at, b.updated_at,
    coalesce(nullif(btrim(cs.display_name), ''), nullif(btrim(cu.full_name), '')) as created_by_name,
    coalesce(nullif(btrim(ss.display_name), ''), nullif(btrim(su.full_name), '')) as sent_by_name
  from platform.broadcasts b
  left join platform.staff cs on cs.user_id = b.created_by
  left join app.users cu on cu.id = b.created_by
  left join platform.staff ss on ss.user_id = b.sent_by
  left join app.users su on su.id = b.sent_by`;

/** Broadcasts as the page shows them, the picked businesses named. */
async function viewsOf(tx: Tx, found: BroadcastRow[]): Promise<BroadcastView[]> {
  const ids = [...new Set(found.flatMap((b) => b.audience_workspace_ids ?? []))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const ws = await rows<{ id: string; name: string }>(
      tx,
      sql`select id, name from app.workspaces where id = any(${uuidArray(ids)})`,
    );
    for (const w of ws) names.set(w.id, w.name);
  }
  return found.map((b) => ({
    id: b.id,
    kind: b.kind,
    sendEmail: b.send_email,
    sendApp: b.send_app,
    subject: b.subject,
    fromName: b.from_name,
    title: b.title,
    notificationText: b.notification_text,
    body: b.body,
    buttonLabel: b.button_label,
    buttonUrl: b.button_url,
    audience: {
      people: b.audience_people,
      businesses: b.audience_businesses,
      workspaceIds: b.audience_workspace_ids ?? [],
      workspaces: (b.audience_workspace_ids ?? [])
        .filter((id) => names.has(id))
        .map((id) => ({ id, name: names.get(id)! })),
    },
    status: b.status,
    sendAt: iso(b.send_at),
    pausedReason: b.paused_reason,
    startedAt: iso(b.started_at),
    finishedAt: iso(b.finished_at),
    createdAt: iso(b.created_at)!,
    updatedAt: iso(b.updated_at)!,
    createdBy: b.created_by_name,
    sentBy: b.sent_by_name,
  }));
}

export async function loadBroadcast(tx: Tx, id: string): Promise<BroadcastView | null> {
  const found = await rows<BroadcastRow>(tx, sql`${SELECT} where b.id = ${id}`);
  const [view] = await viewsOf(tx, found);
  return view ?? null;
}

export async function loadBroadcasts(tx: Tx, limit: number): Promise<BroadcastView[]> {
  const found = await rows<BroadcastRow>(
    tx,
    sql`${SELECT} order by b.created_at desc, b.id limit ${limit}`,
  );
  return viewsOf(tx, found);
}

const NO_COUNTS: BroadcastCounts = {
  recipients: 0,
  emailed: 0,
  failed: 0,
  unsubscribed: 0,
  waiting: 0,
  notified: 0,
};

/** How each broadcast went, by id: who it's for, emails sent, failed, skipped as unsubscribed, still to go. */
export async function broadcastCounts(
  tx: Tx,
  ids: readonly string[],
): Promise<Map<string, BroadcastCounts>> {
  const out = new Map<string, BroadcastCounts>();
  if (ids.length === 0) return out;
  const found = await rows<{
    broadcast_id: string;
    recipients: string | number;
    emailed: string | number;
    failed: string | number;
    unsubscribed: string | number;
    waiting: string | number;
    notified: string | number;
  }>(
    tx,
    sql`select r.broadcast_id, count(*) as recipients,
          count(*) filter (where r.email_status = 'sent') as emailed,
          count(*) filter (where r.email_status in ('failed', 'skipped')) as failed,
          count(*) filter (where r.email_status = 'unsubscribed') as unsubscribed,
          count(*) filter (where r.email_status in ('waiting', 'sending')) as waiting,
          count(*) filter (where r.notified_at is not null) as notified
        from platform.broadcast_recipients r
        where r.broadcast_id = any(${uuidArray(ids)})
        group by r.broadcast_id`,
  );
  for (const r of found)
    out.set(r.broadcast_id, {
      recipients: Number(r.recipients),
      emailed: Number(r.emailed),
      failed: Number(r.failed),
      unsubscribed: Number(r.unsubscribed),
      waiting: Number(r.waiting),
      notified: Number(r.notified),
    });
  for (const id of ids) if (!out.has(id)) out.set(id, NO_COUNTS);
  return out;
}

/** How many people an audience names now, and how many of them unsubscribed from news emails. */
export async function audienceCount(
  tx: Tx,
  audience: {
    people: BroadcastPeople;
    businesses: BroadcastBusinesses;
    workspaceIds: readonly string[];
  },
): Promise<{ people: number; unsubscribed: number }> {
  const ids = audience.businesses === 'picked' ? audience.workspaceIds : [];
  const [r] = await rows<{ people: string | number; unsubscribed: string | number }>(
    tx,
    sql`select people, unsubscribed from private.broadcast_audience_count(
          ${audience.people}, ${audience.businesses},
          ${uuidArray(ids)})`,
  );
  return { people: Number(r?.people ?? 0), unsubscribed: Number(r?.unsubscribed ?? 0) };
}
