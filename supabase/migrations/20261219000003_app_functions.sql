-- LeadRevive AI: functions the app calls (T23). Keeps multi-step operations atomic in the database,
-- so the browser only ever needs the publishable key. The local demo (PGlite) calls the same functions,
-- so one test suite covers both.

-- ---------------------------------------------------------------------------
-- Leads with their next pending follow-up. security_invoker: the caller's RLS applies.
-- ---------------------------------------------------------------------------
create view public.lead_overview with (security_invoker = true) as
select l.*,
       (select min(t.due_on)::text from public.tasks t
         where t.workspace_id = l.workspace_id and t.lead_id = l.id and t.state = 'pending') as next_follow_up,
       l.details::text as details_text
from public.leads l;

-- ---------------------------------------------------------------------------
-- First-time setup: a signed-in user creates their business (Essential) and becomes its owner.
-- Users can't insert workspaces directly; this is the only way in. Max 3 owned per user.
-- ---------------------------------------------------------------------------
create function public.create_my_workspace(p_name text, p_division public.division) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid   uuid := auth.uid();
  ws    uuid;
  owned integer;
begin
  if uid is null then
    raise exception 'Please sign in first' using errcode = 'insufficient_privilege';
  end if;
  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'Please enter your business name' using errcode = 'check_violation';
  end if;
  if p_division is null then
    raise exception 'Please choose what kind of business you are' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtext('create_my_workspace:' || uid::text));
  select count(*) into owned from public.members where user_id = uid and role = 'owner';
  if owned >= 3 then
    raise exception 'You can own up to 3 workspaces during the pilot' using errcode = 'check_violation';
  end if;
  insert into public.workspaces (name, division, tier) values (trim(p_name), p_division, 'essential') returning id into ws;
  insert into public.members (workspace_id, user_id, role) values (ws, uid, 'owner');
  return ws;
end $$;

-- ---------------------------------------------------------------------------
-- Draft a reply: reuses an open draft/approved message, otherwise counts the enquiry against the
-- allowance (once per lead) and creates the draft, all in one transaction. SECURITY DEFINER only so
-- it can call the backend-only meter; it checks the caller's access itself first.
-- Returns {ok, reused, message_id} or {ok: false, reason}.
-- ---------------------------------------------------------------------------
create function public.draft_reply(p_workspace uuid, p_lead uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l       record;
  open_id uuid;
  ch      text;
  meter   jsonb;
  new_id  uuid;
begin
  if auth.uid() is null or not public.can_see_lead(p_workspace, p_lead) then
    raise exception 'That lead couldn''t be found' using errcode = 'no_data_found';
  end if;
  if not public.can_use_feature(p_workspace, 'ai_response_drafts') then
    raise exception 'Your plan doesn''t include reply drafts' using errcode = 'insufficient_privilege';
  end if;
  if p_body is null or char_length(trim(p_body)) = 0 then
    raise exception 'The message can''t be empty' using errcode = 'check_violation';
  end if;
  select * into l from public.leads where workspace_id = p_workspace and id = p_lead for update;
  if l.opted_out_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'opted_out');
  end if;
  select m.id into open_id from public.messages m
   where m.workspace_id = p_workspace and m.lead_id = p_lead and m.direction = 'outbound'
     and m.status in ('draft', 'approved')
   order by m.created_at desc, m.id limit 1;
  if open_id is not null then
    return jsonb_build_object('ok', true, 'reused', true, 'message_id', open_id);
  end if;
  ch := case when l.email is not null then 'email' when l.phone_e164 is not null then 'sms' end;
  if ch is null then
    return jsonb_build_object('ok', false, 'reason', 'no_address');
  end if;
  meter := public.consume_enquiry_allowance(p_workspace, p_lead::text);
  if not coalesce((meter ->> 'allowed')::boolean, false) then
    return jsonb_build_object('ok', false, 'reason', 'limit_reached');
  end if;
  insert into public.messages (workspace_id, lead_id, direction, channel, body, status)
  values (p_workspace, p_lead, 'outbound', ch, p_body, 'draft') returning id into new_id;
  return jsonb_build_object('ok', true, 'reused', false, 'message_id', new_id);
end $$;

-- ---------------------------------------------------------------------------
-- Opt-out: flag the lead, suppress its email/phone (scoped to its client), cancel pending
-- messages and follow-ups. SECURITY INVOKER: runs with the caller's rights, so RLS applies.
-- ---------------------------------------------------------------------------
create function public.opt_out_lead(p_workspace uuid, p_lead uuid) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  l record;
  contact text;
begin
  update public.leads set opted_out_at = coalesce(opted_out_at, now())
   where workspace_id = p_workspace and id = p_lead returning * into l;
  if not found then
    raise exception 'That lead couldn''t be found, or you can''t edit it' using errcode = 'no_data_found';
  end if;
  foreach contact in array array[l.email, l.phone_e164] loop
    continue when contact is null;
    insert into public.suppressions (workspace_id, client_id, contact_sha256)
    values (p_workspace, l.client_id, public.contact_sha256(contact)) on conflict do nothing;
  end loop;
  update public.messages set status = 'cancelled'
   where workspace_id = p_workspace and lead_id = p_lead and status in ('draft', 'approved');
  update public.tasks set state = 'cancelled', cancelled_at = now()
   where workspace_id = p_workspace and lead_id = p_lead and state = 'pending'
     and public.can_use_feature(p_workspace, 'automated_followups');
end $$;

-- ---------------------------------------------------------------------------
-- Read-only summaries (SECURITY INVOKER: RLS applies; non-members get nothing).
-- ---------------------------------------------------------------------------
create function public.workspace_usage(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'period_start', to_char(date_trunc('month', now() at time zone 'Europe/London'), 'YYYY-MM-DD'),
    'limit', p.enquiries_per_month,
    'used', coalesce((select u.enquiries_used from public.usage_periods u
                       where u.workspace_id = w.id
                         and u.period_start = date_trunc('month', now() at time zone 'Europe/London')::date), 0))
  from public.workspaces w join public.plans p on p.division = w.division and p.tier = w.tier
  where w.id = p_workspace;
$$;

create function public.today_summary(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  with d as (select (now() at time zone 'Europe/London')::date as today),
       active as (select id from public.leads
                   where workspace_id = p_workspace and opted_out_at is null and status not in ('won', 'lost'))
  select jsonb_build_object(
    'new_enquiries', (select count(*) from public.leads
                       where workspace_id = p_workspace and status = 'new' and opted_out_at is null),
    'overdue', (select count(*) from public.tasks t, d where t.workspace_id = p_workspace and t.state = 'pending'
                  and t.due_on < d.today and t.lead_id in (select id from active)),
    'due_today', (select count(*) from public.tasks t, d where t.workspace_id = p_workspace and t.state = 'pending'
                  and t.due_on = d.today and t.lead_id in (select id from active)),
    'appointments_today', (select count(*) from public.appointments a, d where a.workspace_id = p_workspace
                  and a.cancelled_at is null and (a.starts_at at time zone 'Europe/London')::date = d.today
                  and a.lead_id in (select id from active)));
$$;

-- ---------------------------------------------------------------------------
-- Grants (Supabase grants broadly by default; tighten as in the first migration).
-- ---------------------------------------------------------------------------
revoke all on public.lead_overview from anon;
revoke insert, update, delete, truncate, trigger, references on public.lead_overview from authenticated;
grant select on public.lead_overview to authenticated;

revoke all on function public.create_my_workspace(text, public.division), public.draft_reply(uuid, uuid, text),
  public.opt_out_lead(uuid, uuid), public.workspace_usage(uuid), public.today_summary(uuid) from public, anon;
grant execute on function public.create_my_workspace(text, public.division), public.draft_reply(uuid, uuid, text),
  public.opt_out_lead(uuid, uuid), public.workspace_usage(uuid), public.today_summary(uuid) to authenticated;
