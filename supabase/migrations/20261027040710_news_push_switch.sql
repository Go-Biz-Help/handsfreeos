-- HandsFreeOS news on people's phones (the owner, 4 Dec 2026): a news broadcast from Admin → Broadcasts goes to the
-- phones of the people who said yes to HandsFreeOS news, and to nobody else's. Apple allows a promotional push only to
-- people who opted in, so the switch, `news`, is off until it's turned on: by the phone's one-time ask on Home, or in
-- Settings → Notifications on the phone or the web. An important notice still goes to every phone, switch or not.

-- ---------- the switch ----------
create or replace function private.push_on(p_settings jsonb, p_key text)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if p_key = 'safety' then
    return true;
  end if;
  if p_key is null or p_key not in ('customerWaiting', 'missedCall', 'urgent', 'approval', 'booking', 'assigned',
                                    'payment', 'wallet', 'jobs', 'connections', 'addons', 'supportTickets',
                                    'qualifying', 'documents', 'stock', 'tasks', 'assistant', 'news') then
    raise exception 'Unknown push switch: %', p_key using errcode = '22023', detail = 'push_switch_unknown';
  end if;
  if jsonb_typeof(p_settings -> 'push' -> p_key) = 'boolean' then
    return (p_settings -> 'push' ->> p_key)::boolean;
  end if;
  -- Payments and HandsFreeOS news are off until turned on.
  return p_key not in ('payment', 'news');
end $$;

comment on column app.users.settings is
  'Per-person choices, each top-level key saved whole: theme; notifications, the email switches (unansweredEmail, attentionDigest, aiHandoff, bookingEmail, paymentEmail, agencyDigest, eveningSummary, addonEmail), each on unless false; push, the phone''s switches (customerWaiting, missedCall, urgent, approval, booking, assigned, payment, wallet, jobs, connections, addons, supportTickets, qualifying, documents, stock, tasks, assistant, news), each on unless false except payment and news: private.push_on; newsAsked, true once the phone asked about HandsFreeOS news and they answered.';

-- ---------- a person's own phones, under a switch ----------
-- The phones that are on of these people (accounts not deleted) whose switch for the kind is on: `safety` for a
-- sign-in prompt or an important notice (always on), `news` for HandsFreeOS news. Like private.own_push_devices(uuid[]),
-- which stays for the worker that runs until this one replaces it.
create or replace function private.own_push_devices(p_key text, p_users uuid[])
returns table (device_id uuid, user_id uuid, platform text, token text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.user_id, d.platform::text, d.expo_push_token
  from app.push_devices d
  join app.users u on u.id = d.user_id
  where d.user_id = any (p_users)
    and d.disabled_at is null
    and u.deleted_at is null
    and private.push_on(u.settings, p_key)
  order by d.user_id, d.created_at, d.id
$$;

revoke all on function private.own_push_devices(text, uuid[]) from public;
grant execute on function private.own_push_devices(text, uuid[]) to service_actor;
