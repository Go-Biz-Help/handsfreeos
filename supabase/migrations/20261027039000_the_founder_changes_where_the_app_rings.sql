-- Calls that ring the phone app (call_rings.set gets `app`, app 1.0.1): the founder working in a customer's business
-- as its owner changes that owner's whole pick, the app included (20261027038900; the owner, 30 Nov 2026: "i should be
-- seeing what the user sees").
--
-- The three-switch version writes the business's pick whole. The two-switch one stays for the code running now, and
-- from here keeps whatever else the pick holds (the app's switch), rather than writing over it.

create or replace function private.founder_set_owner_calls(
  p_ws uuid, p_computer boolean, p_app boolean, p_cell boolean
)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.founder_stands_in_for(p_ws);
begin
  if v_user is null then
    raise exception 'Only the founder, working in this business as its owner, changes where its owner''s calls ring'
      using errcode = '42501';
  end if;
  if p_computer is null or p_app is null or p_cell is null then
    raise exception 'Say whether a computer, the app and the cell ring' using errcode = '22004';
  end if;
  update app.users u
     set settings = coalesce(u.settings, '{}'::jsonb) || jsonb_build_object(
           'calls',
           (case when jsonb_typeof(u.settings -> 'calls') = 'object' then u.settings -> 'calls' else '{}'::jsonb end)
             || jsonb_build_object(
                  p_ws::text,
                  (case when jsonb_typeof(u.settings -> 'calls' -> p_ws::text) = 'object'
                        then u.settings -> 'calls' -> p_ws::text else '{}'::jsonb end)
                    || jsonb_build_object('computer', p_computer, 'app', p_app, 'cell', p_cell)))
   where u.id = v_user;
  return v_user;
end $$;
revoke all on function private.founder_set_owner_calls(uuid, boolean, boolean, boolean) from public;
grant execute on function private.founder_set_owner_calls(uuid, boolean, boolean, boolean) to authenticated;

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
             || jsonb_build_object(
                  p_ws::text,
                  (case when jsonb_typeof(u.settings -> 'calls' -> p_ws::text) = 'object'
                        then u.settings -> 'calls' -> p_ws::text else '{}'::jsonb end)
                    || jsonb_build_object('computer', p_computer, 'cell', p_cell)))
   where u.id = v_user;
  return v_user;
end $$;
revoke all on function private.founder_set_owner_calls(uuid, boolean, boolean) from public;
grant execute on function private.founder_set_owner_calls(uuid, boolean, boolean) to authenticated;
