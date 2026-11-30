-- =============================================================================
-- The founder sees where calls ring for the business's owner, and changes it.
--
--        Each person picks where a customer's call rings for them: HandsFreeOS
--        on a computer, their own confirmed cell, or both (call_rings.set,
--        30 Nov 2026). The pick is theirs alone, kept in their own settings
--        (`app.users.settings -> 'calls' -> <business id>`), and their cell is
--        theirs too (`app.user_phones`), so the rules let only them read or
--        change either.
--
--        The founder works in a customer's business as its owner
--        (20261013002100) but is never one of its people, so Where calls ring
--        for you showed the founder's own pick and own cell, which ring
--        nothing there. The owner, 30 Nov 2026: "i should be seeing what the
--        user sees", and on the card: the business owner's picks, which the
--        founder can change for them.
--
--        **Whose.** The business's owner: its first owner, or its
--        organization's first owner when nobody holds the business itself.
--        Only while the founder has that business open as its owner
--        (founder_acting_workspace); support's read-only look gets nothing
--        here, and neither does anyone else.
--
--        **What it reads and changes.** That one business's pick, and
--        whether their cell is confirmed. Nothing else of theirs: their other
--        businesses' picks, their name and their cell stay theirs. Who made
--        the change is the founder, in the audit log, as with anything else
--        they change while the session is open.
-- =============================================================================

-- The person whose calls the founder sees in this business, or null when the founder doesn't have it open.
create or replace function private.founder_stands_in_for(p_ws uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  if p_ws is null or private.founder_acting_workspace() is distinct from p_ws then
    return null;
  end if;
  select wm.user_id into v_user
    from app.workspace_memberships wm
   where wm.workspace_id = p_ws and wm.role = 'owner'
   order by wm.created_at, wm.id
   limit 1;
  if v_user is null then
    select om.user_id into v_user
      from app.organization_memberships om
      join app.workspaces w on w.organization_id = om.organization_id
     where w.id = p_ws and om.role = 'owner'
     order by om.created_at, om.id
     limit 1;
  end if;
  return v_user;
end $$;
revoke all on function private.founder_stands_in_for(uuid) from public;
grant execute on function private.founder_stands_in_for(uuid) to authenticated;

-- Their pick for this business and their cell, as their own Where calls ring for you shows them.
create or replace function private.founder_owner_calls(p_ws uuid)
returns table (user_id uuid, full_name text, calls jsonb, cell_e164 text, cell_verified_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := private.founder_stands_in_for(p_ws);
begin
  if v_user is null then
    return;
  end if;
  return query
    select u.id, u.full_name, u.settings -> 'calls' -> p_ws::text, p.e164, p.verified_at
      from app.users u
      -- A confirmed cell is the one that rings; otherwise the one waiting to be confirmed (as user_phone.get).
      left join lateral (
        select up.e164, up.verified_at from app.user_phones up
         where up.user_id = u.id
         order by up.verified_at is null, up.created_at desc
         limit 1) p on true
     where u.id = v_user;
end $$;
revoke all on function private.founder_owner_calls(uuid) from public;
grant execute on function private.founder_owner_calls(uuid) to authenticated;

-- Changing it for them. Only this business's pick moves; the rest of their settings stay as they were.
create or replace function private.founder_set_owner_calls(p_ws uuid, p_computer boolean, p_cell boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.founder_stands_in_for(p_ws);
begin
  if v_user is null then
    raise exception 'Only the founder, working in this business as its owner, changes where its owner''s calls ring'
      using errcode = '42501';
  end if;
  if p_computer is null or p_cell is null then
    raise exception 'Say whether a computer and the cell ring' using errcode = '22004';
  end if;
  update app.users u
     set settings = coalesce(u.settings, '{}'::jsonb) || jsonb_build_object(
           'calls',
           (case when jsonb_typeof(u.settings -> 'calls') = 'object' then u.settings -> 'calls' else '{}'::jsonb end)
             || jsonb_build_object(p_ws::text, jsonb_build_object('computer', p_computer, 'cell', p_cell)))
   where u.id = v_user;
  return v_user;
end $$;
revoke all on function private.founder_set_owner_calls(uuid, boolean, boolean) from public;
grant execute on function private.founder_set_owner_calls(uuid, boolean, boolean) to authenticated;
