/**
 * Everyone a business's calls can ring (they use the inbox, as private.phone_route counts them), with where calls ring
 * for each (inbox/call-rings.ts, 30 Nov 2026): you first, then by name. Someone who can't see the team (members.read)
 * sees only themselves. The founder working in a customer's business is on none of its lists: its owner is "you"
 * there, as Where calls ring for you shows the owner's picks to them (messaging/calls-person.ts).
 */
import { rows, sql, type Tx } from '@hfos/db/client';
import { callRingsOf, type TeamRings } from '../inbox/call-rings';
import { founderStandsInFor } from './calls-person';

export async function callTeamOf(
  tx: Tx,
  workspaceId: string,
  asker: string | null,
): Promise<TeamRings[]> {
  const me = (asker && (await founderStandsInFor(tx, workspaceId))) || asker;
  const people = await rows<{ user_id: string; full_name: string | null; settings: unknown }>(
    tx,
    sql`select u.id as user_id, u.full_name, u.settings
          from app.users u
         where u.id in (select p.user_id from private.workspace_member_permissions(${workspaceId}::uuid) p
                         where 'inbox.use' = any (p.permissions))
            or (u.id = ${me}::uuid and private.workspace_has_user(${workspaceId}::uuid, ${me}::uuid))
         order by u.full_name, u.id`,
  );
  return people
    .map((p) => {
      const rings = callRingsOf(p.settings, workspaceId);
      const calls = (p.settings as { calls?: Record<string, unknown> } | null)?.calls;
      return {
        userId: p.user_id,
        name: p.full_name?.trim() || 'A teammate',
        computer: rings.computer,
        app: rings.app,
        cell: rings.cell,
        picked: !!calls && calls[workspaceId] !== undefined,
      };
    })
    .sort((a, b) => Number(b.userId === me) - Number(a.userId === me));
}
