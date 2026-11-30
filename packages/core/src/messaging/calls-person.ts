/**
 * Whose Where calls ring for you a request sees in a business (call_rings.get and call_rings.set): the person's own,
 * or, for the founder working in a customer's business as its owner (20261013002100), that business owner's. The
 * owner, 30 Nov 2026: "i should be seeing what the user sees", and on the card: their owner's picks, which the founder
 * can change for them. The founder is never one of the business's people, so their own pick rings nothing there.
 */
import { desc, eq } from 'drizzle-orm';
import { rows, sql, type Tx } from '@hfos/db/client';
import { userPhones, users } from '@hfos/db/schema';
import { callRingsOf, type CallRings } from '../inbox/call-rings';

export interface CallsPerson {
  readonly userId: string;
  /** Their name as the team list says it. */
  readonly name: string;
  /** False when the founder sees the business owner's in their place. */
  readonly yours: boolean;
  readonly rings: CallRings;
  /** Whether they set a pick at all for this business. */
  readonly picked: boolean;
  /** Their cell: a confirmed one, otherwise the one waiting to be confirmed; null when there is none. */
  readonly cell: { readonly e164: string; readonly verifiedAt: string | null } | null;
}

const nameOf = (fullName: string | null) => fullName?.trim() || 'A teammate';

/**
 * The business owner the founder stands in for here, or null: anyone else, the founder outside the business they have
 * open, and support's read-only look.
 */
export async function founderStandsInFor(tx: Tx, workspaceId: string): Promise<string | null> {
  const [r] = await rows<{ user_id: string | null }>(
    tx,
    sql`select private.founder_stands_in_for(${workspaceId}::uuid) as user_id`,
  );
  return r?.user_id ?? null;
}

/** The person whose calls `me` sees in this business: themselves, or the owner the founder stands in for. */
export async function callsPersonOf(tx: Tx, workspaceId: string, me: string): Promise<CallsPerson> {
  const [standIn] = await rows<{
    user_id: string;
    full_name: string | null;
    calls: unknown;
    cell_e164: string | null;
    cell_verified_at: string | Date | null;
  }>(tx, sql`select * from private.founder_owner_calls(${workspaceId}::uuid)`);
  if (standIn && standIn.user_id !== me)
    return {
      userId: standIn.user_id,
      name: nameOf(standIn.full_name),
      yours: false,
      rings: callRingsOf({ calls: { [workspaceId]: standIn.calls } }, workspaceId),
      picked: standIn.calls !== null && standIn.calls !== undefined,
      cell: standIn.cell_e164
        ? {
            e164: standIn.cell_e164,
            verifiedAt: standIn.cell_verified_at
              ? new Date(standIn.cell_verified_at).toISOString()
              : null,
          }
        : null,
    };
  const [mine] = await tx
    .select({ fullName: users.fullName, settings: users.settings })
    .from(users)
    .where(eq(users.id, me));
  const cells = await tx
    .select({ e164: userPhones.e164, verifiedAt: userPhones.verifiedAt })
    .from(userPhones)
    .where(eq(userPhones.userId, me))
    .orderBy(desc(userPhones.createdAt));
  const cell = cells.find((p) => p.verifiedAt) ?? cells[0];
  const calls = (mine?.settings as { calls?: Record<string, unknown> } | null)?.calls;
  return {
    userId: me,
    name: nameOf(mine?.fullName ?? null),
    yours: true,
    rings: callRingsOf(mine?.settings, workspaceId),
    picked: !!calls && calls[workspaceId] !== undefined,
    cell: cell ? { e164: cell.e164, verifiedAt: cell.verifiedAt?.toISOString() ?? null } : null,
  };
}
