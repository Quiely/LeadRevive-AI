-- LeadRevive AI: dealer performance report (ChatGPT's #2 pick, 20 Dec 2026). Read-only.
--
-- Two questions, kept apart so the numbers stay honest:
--  * received: of the enquiries that ARRIVED in the period, what has happened to them so far?
--  * activity: what was RECORDED in the period, whenever the enquiry arrived?
-- Only recorded facts count. A reply is confirmed contact (contact log or "I've sent it"), never a draft
-- or an approval. Nothing here claims LeadRevive caused a sale.
-- Dates are UK calendar days, inclusive. Security invoker: the caller's RLS decides which leads count.

-- Each enquiry keeps the reply deadline it had on arrival (two business hours), so changing opening hours
-- later can't rewrite past results (ChatGPT review). Always set by the server.
alter table public.leads add column reply_due_at timestamptz;

create function public.set_reply_due() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.received_at is distinct from old.received_at then
    new.reply_due_at := public.add_business_minutes(
      (select w.opening_hours from public.workspaces w where w.id = new.workspace_id), new.received_at, 120);
  else
    new.reply_due_at := old.reply_due_at;
  end if;
  return new;
end $$;

update public.leads l set reply_due_at = public.add_business_minutes(w.opening_hours, l.received_at, 120)
  from public.workspaces w where w.id = l.workspace_id;

create trigger leads_set_reply_due before insert or update on public.leads
  for each row execute function public.set_reply_due();

-- The queue uses the same stored deadline, so an enquiry can't be "missed" in the report but absent from
-- "Needs attention" (ChatGPT review). Otherwise unchanged from the previous migration.
create or replace function public.attention_queue(p_workspace uuid)
returns table (lead_id uuid, reasons text[], waiting_since timestamptz, reason_since jsonb)
language sql stable security invoker set search_path = public, pg_temp as $$
  with ws as (select opening_hours from public.workspaces where id = p_workspace),
       d as (select (now() at time zone 'Europe/London')::date as today),
       active as (select l.* from public.leads l
                   where l.workspace_id = p_workspace and l.opted_out_at is null and l.status not in ('won', 'lost')),
       r as (
         -- Nobody has confirmed contact within 2 business hours. Any open status counts, so changing the
         -- status by hand doesn't hide an enquiry. An upcoming appointment pauses it (something is agreed).
         select a.id as lead_id, 'unanswered' as reason, a.received_at as since
           from active a
          where a.first_response_at is null
            and not exists (select 1 from public.appointments ap
                             where ap.workspace_id = p_workspace and ap.lead_id = a.id
                               and ap.cancelled_at is null and ap.starts_at >= now())
            and a.reply_due_at <= now()
         union all
         -- The customer got back to us and nobody has replied within 2 business hours.
         select a.id, 'customer_replied', a.last_inbound_at
           from active a, ws
          where a.last_inbound_at is not null
            and a.last_inbound_at > coalesce(a.last_contact_at, '-infinity')
            and public.add_business_minutes(ws.opening_hours, a.last_inbound_at, 120) <= now()
         union all
         -- A follow-up date has passed.
         select t.lead_id, 'overdue_follow_up', min(t.due_on)::timestamp at time zone 'Europe/London'
           from public.tasks t, d
          where t.workspace_id = p_workspace and t.state = 'pending' and t.due_on < d.today
            and t.lead_id in (select id from active)
          group by t.lead_id
         union all
         -- An appointment happened (over an hour ago) and nobody recorded how it went.
         select ap.lead_id, 'appointment_outcome', min(ap.starts_at)
           from public.appointments ap
          where ap.workspace_id = p_workspace and ap.cancelled_at is null and ap.outcome is null
            and ap.starts_at < now() - interval '1 hour'
            and ap.lead_id in (select id from active)
          group by ap.lead_id
         union all
         -- Contacted before, but nothing either way for a full working day, and nothing booked.
         select a.id, 'gone_quiet', greatest(a.last_contact_at, coalesce(a.last_inbound_at, '-infinity'))
           from active a, ws, d
          where a.first_response_at is not null
            and public.add_business_minutes(ws.opening_hours,
                  greatest(a.last_contact_at, coalesce(a.last_inbound_at, '-infinity')), 540) <= now()
            and not exists (select 1 from public.tasks t
                             where t.workspace_id = p_workspace and t.lead_id = a.id
                               and t.state = 'pending' and t.due_on >= d.today)
            and not exists (select 1 from public.appointments ap
                             where ap.workspace_id = p_workspace and ap.lead_id = a.id
                               and ap.cancelled_at is null and ap.starts_at >= now())
       )
  select r.lead_id, array_agg(distinct r.reason order by r.reason), min(r.since), jsonb_object_agg(r.reason, r.since)
    from r
   group by r.lead_id
   order by min(r.since), r.lead_id;
$$;

-- Counts for one period. Same limits as performance_report if called directly: members only (RLS), reports
-- in the plan, up to a year; otherwise every figure is zero.
create function public.performance_figures(p_workspace uuid, p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  with bounds as (
         select p_from::timestamp at time zone 'Europe/London' as starts,
                (p_to + 1)::timestamp at time zone 'Europe/London' as ends
          where p_to - p_from between 0 and 365 and public.can_use_feature(p_workspace, 'basic_reports')),
       cohort as (
         select l.id, l.status, l.first_response_at, l.opted_out_at, l.reply_due_at
           from public.leads l, bounds b
          where l.workspace_id = p_workspace and l.received_at >= b.starts and l.received_at < b.ends),
       outcomes as (
         -- Each lead's last status change in the period. Corrections made within the period don't count,
         -- and reopening a deal later doesn't erase it from the period it was won in.
         select distinct on (h.lead_id) h.lead_id, h.to_status
           from public.lead_status_history h, bounds b
          where h.workspace_id = p_workspace and h.changed_at >= b.starts and h.changed_at < b.ends
          order by h.lead_id, h.changed_at desc, h.id desc)
  select jsonb_build_object(
    'received', (select jsonb_build_object(
        'enquiries', count(*),
        'replied', count(*) filter (where first_response_at is not null),
        -- Replies that were due: answered, or past the two-business-hour mark. Leaves out enquiries still
        -- within time, and people who opted out before the reply was due (not those ignored until they did).
        'reply_due', count(*) filter (where first_response_at is not null
            or (reply_due_at <= now() and (opted_out_at is null or opted_out_at > reply_due_at))),
        'replied_in_time', count(*) filter (where first_response_at <= reply_due_at),
        'awaiting_reply', count(*) filter (where first_response_at is null and opted_out_at is null and status not in ('won', 'lost')),
        'appointments', count(*) filter (where exists (
            select 1 from public.appointments a
             where a.workspace_id = p_workspace and a.lead_id = cohort.id and a.cancelled_at is null)),
        'won', count(*) filter (where status = 'won'),
        'lost', count(*) filter (where status = 'lost')) from cohort),
    'activity', jsonb_build_object(
        'contacts_made', (select count(*) from public.lead_events e, bounds b
                           where e.workspace_id = p_workspace and e.direction = 'outbound'
                             and e.occurred_at >= b.starts and e.occurred_at < b.ends),
        'attended', (select count(*) from public.appointments a, bounds b
                      where a.workspace_id = p_workspace and a.outcome = 'attended'
                        and a.starts_at >= b.starts and a.starts_at < b.ends),
        'no_show', (select count(*) from public.appointments a, bounds b
                     where a.workspace_id = p_workspace and a.outcome = 'no_show'
                       and a.starts_at >= b.starts and a.starts_at < b.ends),
        'won', (select count(*) from outcomes where to_status = 'won'),
        'lost', (select count(*) from outcomes where to_status = 'lost')));
$$;

-- The report: figures for the period, the same-length period before it, and (Growth and Pro) breakdowns.
create function public.performance_report(p_workspace uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  days     integer;
  advanced boolean;
  report   jsonb;
begin
  if not public.is_member(p_workspace) then
    raise exception 'You don''t have access to this workspace' using errcode = 'insufficient_privilege';
  end if;
  if not public.can_use_feature(p_workspace, 'basic_reports') then
    raise exception 'Your plan doesn''t include reports' using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Please choose a start date on or before the end date' using errcode = 'check_violation';
  end if;
  days := p_to - p_from + 1;
  if days > 366 then
    raise exception 'Please choose a period of up to a year' using errcode = 'check_violation';
  end if;
  advanced := public.can_use_feature(p_workspace, 'advanced_reports');

  report := jsonb_build_object('from', p_from, 'to', p_to)
    || public.performance_figures(p_workspace, p_from, p_to)
    || jsonb_build_object('previous',
         jsonb_build_object('from', p_from - days, 'to', p_from - 1)
         || public.performance_figures(p_workspace, p_from - days, p_from - 1));

  if advanced then
    report := report || jsonb_build_object(
      'by_source', (
        select coalesce(jsonb_agg(to_jsonb(s) order by s.enquiries desc, s.source), '[]'::jsonb) from (
          select lower(trim(l.source)) as source, count(*) as enquiries,
                 count(*) filter (where l.first_response_at is not null) as replied,
                 count(*) filter (where l.status = 'won') as won
            from public.leads l
           where l.workspace_id = p_workspace
             and l.received_at >= p_from::timestamp at time zone 'Europe/London'
             and l.received_at < (p_to + 1)::timestamp at time zone 'Europe/London'
           group by lower(trim(l.source)) order by count(*) desc, 1 limit 20) s),
      'lost_reasons', (
        select coalesce(jsonb_agg(to_jsonb(s) order by s.count desc, s.reason), '[]'::jsonb) from (
          select min(trim(l.lost_reason)) as reason, count(*) as count
            from public.leads l
           where l.workspace_id = p_workspace and l.status = 'lost' and l.lost_reason is not null
             and l.received_at >= p_from::timestamp at time zone 'Europe/London'
             and l.received_at < (p_to + 1)::timestamp at time zone 'Europe/London'
           group by lower(trim(l.lost_reason)) order by count(*) desc, 1 limit 10) s));
  else
    report := report || jsonb_build_object('by_source', null, 'lost_reasons', null);
  end if;
  return report;
end $$;

revoke all on function public.set_reply_due() from public, anon, authenticated;
revoke all on function public.performance_figures(uuid, date, date), public.performance_report(uuid, date, date) from public, anon;
grant execute on function public.performance_figures(uuid, date, date), public.performance_report(uuid, date, date) to authenticated;
