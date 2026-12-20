-- LeadRevive AI: "Needs attention" recovery queue and confirmed-contact logging (ChatGPT's #1 + #4 picks,
-- 20 Dec 2026). Nothing here sends anything: it records what a person did and points at what's been missed.
--
-- Rules:
--  * Only CONFIRMED contact counts: a logged contact, or the dealer saying "I've sent it" on an approved
--    message. Drafting, approving or copying a reply never clears a warning.
--  * Waiting times count business hours only, in UK time, using each dealership's opening hours.
--  * Won, lost and opted-out leads never appear. Each lead appears once, with all its reasons.
--  * Security invoker throughout: the caller's row-level security decides which leads they can see.

-- ---------------------------------------------------------------------------
-- Opening hours: 7 entries, Monday..Sunday, each null (closed) or ["HH:MM", "HH:MM"] with open < close.
-- ---------------------------------------------------------------------------
create function public.valid_opening_hours(h jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  d jsonb;
begin
  if h is null or jsonb_typeof(h) <> 'array' or jsonb_array_length(h) <> 7 then
    return false;
  end if;
  for d in select value from jsonb_array_elements(h) loop
    continue when jsonb_typeof(d) = 'null';
    if jsonb_typeof(d) <> 'array' or jsonb_array_length(d) <> 2
       or jsonb_typeof(d -> 0) <> 'string' or jsonb_typeof(d -> 1) <> 'string'
       or (d ->> 0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (d ->> 1) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or (d ->> 0)::time >= (d ->> 1)::time then
      return false;
    end if;
  end loop;
  return true;
end $$;

alter table public.workspaces add column opening_hours jsonb not null
  default '[["09:00","18:00"],["09:00","18:00"],["09:00","18:00"],["09:00","18:00"],["09:00","18:00"],["09:00","17:00"],null]'
  check (public.valid_opening_hours(opening_hours));
-- Owners/admins may change their hours (workspaces_rename already limits updates to them).
grant update (opening_hours) on public.workspaces to authenticated;

-- The moment `minutes` business minutes have passed since `start` (UK time). 'infinity' if the business
-- is never open. Looks up to 4,000 days ahead: enough for 540 minutes at one minute a week.
create function public.add_business_minutes(hours jsonb, start timestamptz, minutes integer) returns timestamptz
language plpgsql stable set search_path = public, pg_temp as $$
declare
  local_start timestamp := start at time zone 'Europe/London';
  d           date := local_start::date;
  remaining   interval := make_interval(mins => greatest(minutes, 0));
  day         jsonb;
  opens       time;
  closes      time;
  from_t      time;
begin
  if minutes <= 0 then
    return start;
  end if;
  if not exists (select 1 from jsonb_array_elements(hours) h where jsonb_typeof(h.value) = 'array') then
    return 'infinity';
  end if;
  for i in 0..4000 loop
    day := hours -> (extract(isodow from d)::integer - 1);
    if day is not null and jsonb_typeof(day) = 'array' then
      opens := (day ->> 0)::time;
      closes := (day ->> 1)::time;
      from_t := case when i = 0 then greatest(opens, local_start::time) else opens end;
      if from_t < closes then
        if closes - from_t >= remaining then
          return (d + from_t + remaining) at time zone 'Europe/London';
        end if;
        remaining := remaining - (closes - from_t);
      end if;
    end if;
    d := d + 1;
  end loop;
  return 'infinity';
end $$;

-- ---------------------------------------------------------------------------
-- Contact log: append-only record of real contact, in either direction.
-- ---------------------------------------------------------------------------
alter table public.leads add column last_inbound_at timestamptz;

create table public.lead_events (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  lead_id      uuid not null,
  direction    text not null check (direction in ('outbound', 'inbound')),
  channel      text not null check (channel in ('phone', 'email', 'sms', 'whatsapp', 'in_person', 'other')),
  note         text check (note is null or char_length(note) <= 1000),
  message_id   uuid,
  occurred_at  timestamptz not null default now(),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  foreign key (workspace_id, lead_id) references public.leads (workspace_id, id) on delete cascade,
  foreign key (workspace_id, lead_id, message_id) references public.messages (workspace_id, lead_id, id)
    on delete set null (message_id)
);
create index lead_events_lead_idx on public.lead_events (workspace_id, lead_id, occurred_at desc);
create unique index lead_events_message_uidx on public.lead_events (message_id) where message_id is not null;
create trigger lead_events_no_move before update of workspace_id on public.lead_events
  for each row execute function public.forbid_workspace_move();

-- Server-side rules for every logged contact.
-- "Trusted" = inserted by our own triggers (pg_trigger_depth() > 1): "I've sent it" (already checked by
-- guard_message) and an attended appointment (a fact, not outreach). Everything else is checked here.
-- Tolerances, on purpose: 5 minutes into the future (device clocks drift) and 1 minute before the
-- enquiry (forwarded-email times are only accurate to the minute).
create function public.guard_lead_event() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  trusted boolean := pg_trigger_depth() > 1;
  l       record;
  address text;
begin
  new.created_at := now();
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  if trusted then
    return new;
  end if;
  -- Only "I've sent it" links a message (each message once: unique index below).
  if new.message_id is not null then
    raise exception 'Use "I''ve sent it" on the message instead' using errcode = 'insufficient_privilege';
  end if;
  if auth.uid() is not null then
    if new.occurred_at > now() + interval '5 minutes' then
      raise exception 'Contact can''t be logged in the future' using errcode = 'check_violation';
    end if;
    if new.occurred_at < now() - interval '30 days' then
      raise exception 'Contact can only be logged up to 30 days back' using errcode = 'check_violation';
    end if;
  end if;
  select opted_out_at, received_at, email, phone_e164, client_id into l
    from public.leads where workspace_id = new.workspace_id and id = new.lead_id;
  if new.occurred_at < l.received_at - interval '1 minute' then
    raise exception 'Contact can''t be logged before the enquiry arrived' using errcode = 'check_violation';
  end if;
  if new.direction = 'outbound' then
    if l.opted_out_at is not null then
      raise exception 'This person has opted out; don''t contact them' using errcode = 'check_violation';
    end if;
    -- The address used for this channel may be suppressed on its own (e.g. via another lead).
    address := case when new.channel = 'email' then l.email
                    when new.channel in ('phone', 'sms', 'whatsapp') then l.phone_e164 end;
    if address is not null and exists (
         select 1 from public.suppressions s
          where s.workspace_id = new.workspace_id
            and (s.client_id is null or s.client_id is not distinct from l.client_id)
            and s.contact_sha256 = public.contact_sha256(address)) then
      raise exception 'This person has opted out; don''t contact them' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger lead_events_guard before insert on public.lead_events
  for each row execute function public.guard_lead_event();

-- Keeps the lead's contact timestamps (and "new" -> "contacted") in step with the log.
create function public.apply_lead_event() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.direction = 'outbound' then
    update public.leads
       set first_response_at = least(coalesce(first_response_at, 'infinity'), new.occurred_at),
           last_contact_at   = greatest(coalesce(last_contact_at, '-infinity'), new.occurred_at),
           status            = case when status = 'new' then 'contacted'::public.lead_status else status end
     where workspace_id = new.workspace_id and id = new.lead_id;
  else
    update public.leads
       set last_inbound_at = greatest(coalesce(last_inbound_at, '-infinity'), new.occurred_at)
     where workspace_id = new.workspace_id and id = new.lead_id;
  end if;
  return null;
end $$;
create trigger lead_events_apply after insert on public.lead_events
  for each row execute function public.apply_lead_event();

-- The contact times on a lead are derived from the log only: the app can't write them directly
-- (ChatGPT review). pg_trigger_depth() = 1 means a direct statement, not apply_lead_event.
create function public.protect_contact_times() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and pg_trigger_depth() = 1 then
    if tg_op = 'INSERT' then
      new.first_response_at := null;
      new.last_contact_at := null;
      new.last_inbound_at := null;
    else
      new.first_response_at := old.first_response_at;
      new.last_contact_at := old.last_contact_at;
      new.last_inbound_at := old.last_inbound_at;
    end if;
  end if;
  return new;
end $$;
create trigger leads_protect_contact_times before insert or update on public.leads
  for each row execute function public.protect_contact_times();

-- No backfill: a lead moved past "new" before today has no evidence of real contact, so it shows as
-- unanswered until someone logs it (ChatGPT re-review).

-- A new opt-out cancels any open draft or approved message to that address straight away, so nothing
-- approved earlier can be copied and sent afterwards (ChatGPT review).
create function public.cancel_suppressed_messages() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.messages m
     set status = 'cancelled'
    from public.leads l
   where m.workspace_id = new.workspace_id and m.direction = 'outbound' and m.status in ('draft', 'approved')
     and l.workspace_id = m.workspace_id and l.id = m.lead_id
     and (new.client_id is null or l.client_id is not distinct from new.client_id)
     and public.contact_sha256(coalesce(m.recipient, case m.channel when 'sms' then l.phone_e164 else l.email end))
         = new.contact_sha256;
  return null;
end $$;
create trigger suppressions_cancel_messages after insert on public.suppressions
  for each row execute function public.cancel_suppressed_messages();

alter table public.lead_events enable row level security;
create policy lead_events_read on public.lead_events for select to authenticated
  using (public.can_see_lead(workspace_id, lead_id));
create policy lead_events_add on public.lead_events for insert to authenticated
  with check (public.can_see_lead(workspace_id, lead_id) and created_by = auth.uid());

revoke all on public.lead_events from anon;
revoke update, delete, truncate, trigger, references on public.lead_events from authenticated;
grant select, insert on public.lead_events to authenticated;

-- ---------------------------------------------------------------------------
-- "I've sent it": the dealer records that they sent an approved message themselves.
-- Same recipient binding and opt-out checks as before; the message text can't change on the way.
-- ---------------------------------------------------------------------------
alter table public.messages add column sent_by uuid;

create or replace function public.guard_message() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  is_backend      boolean := auth.uid() is null;
  content_changed boolean := false;
  becoming        boolean;
  manual_send     boolean := false;
  l               record;
  address         text;
begin
  if tg_op = 'INSERT' then
    new.content_version := 1;
    if not is_backend then
      if new.status not in ('draft', 'approved') then
        raise exception 'Only drafts and approvals can be created from the app' using errcode = 'insufficient_privilege';
      end if;
      new.sent_at := null;
      new.sent_by := null;
      new.provider_message_id := null;
      new.failure_reason := null;
    end if;
  else
    content_changed := (new.body, new.channel, new.lead_id, new.direction, new.recipient)
                       is distinct from (old.body, old.channel, old.lead_id, old.direction, old.recipient);
    if content_changed and old.status not in ('draft', 'approved') then
      raise exception 'A % message cannot be edited', old.status using errcode = 'check_violation';
    end if;
    manual_send := not is_backend and old.status = 'approved' and new.status = 'sent';
    if manual_send and content_changed then
      raise exception 'Only the approved text can be recorded as sent' using errcode = 'check_violation';
    end if;
    if manual_send and old.approved_by is distinct from auth.uid() then
      raise exception 'Only the person who approved this message can confirm it was sent'
        using errcode = 'insufficient_privilege';
    end if;
    if not (
         (new.status = old.status and (old.status in ('draft', 'approved') or is_backend))
      or (old.status = 'draft' and new.status in ('approved', 'cancelled'))
      or (old.status = 'approved' and new.status in ('draft', 'cancelled'))
      or manual_send
      or (is_backend and old.status = 'approved' and new.status in ('sent', 'failed'))
      or (is_backend and old.status = 'sent' and new.status = 'failed')
    ) then
      raise exception 'Message status cannot change from % to %', old.status, new.status
        using errcode = 'insufficient_privilege';
    end if;
    if manual_send then
      new.sent_at := now();
      new.sent_by := auth.uid();
      new.provider_message_id := null;
      new.failure_reason := null;
    elsif not is_backend then
      new.sent_at := old.sent_at;
      new.sent_by := old.sent_by;
      new.provider_message_id := old.provider_message_id;
      new.failure_reason := old.failure_reason;
    end if;
    if content_changed then
      new.content_version := old.content_version + 1;
      if old.status = 'approved' and new.status = 'approved' then
        new.status := 'draft';
      end if;
    else
      new.content_version := old.content_version;
    end if;
  end if;

  becoming := tg_op = 'INSERT' or old.status is distinct from new.status or content_changed;

  -- Approval metadata is server-controlled.
  if new.status = 'approved' then
    if becoming then
      if not is_backend then
        new.approved_by := auth.uid();
      end if;
      new.approved_at := now();
    else
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
    end if;
  elsif new.status = 'draft' then
    new.approved_by := null;
    new.approved_at := null;
  elsif tg_op = 'UPDATE' then
    new.approved_by := old.approved_by;
    new.approved_at := old.approved_at;
  end if;

  -- Recipient binding and opt-out checks for anything approved or sent.
  if new.direction = 'outbound' and new.status in ('approved', 'sent') and new.channel in ('email', 'sms') then
    select le.opted_out_at, le.email, le.phone_e164, le.client_id into l from public.leads le where le.id = new.lead_id;
    address := case new.channel when 'email' then l.email else l.phone_e164 end;
    if address is null then
      raise exception 'This lead has no % address', new.channel using errcode = 'check_violation';
    end if;
    if new.status = 'approved' and becoming then
      new.recipient := address;
    elsif new.recipient is distinct from address then
      raise exception 'The lead''s % address changed after approval; approve the message again', new.channel
        using errcode = 'check_violation';
    end if;
    if becoming and (l.opted_out_at is not null or exists (
         select 1 from public.suppressions s
         where s.workspace_id = new.workspace_id
           and (s.client_id is null or s.client_id is not distinct from l.client_id)
           and s.contact_sha256 = public.contact_sha256(address))) then
      raise exception 'This person has opted out; the message cannot be approved or sent'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

-- The app may now move its own approved message to 'sent' (the guard above checks the rest).
drop policy messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (public.can_see_lead(workspace_id, lead_id) and status in ('draft', 'approved'))
  with check (public.can_see_lead(workspace_id, lead_id) and status in ('draft', 'approved', 'cancelled', 'sent')
              and (approved_by is null or approved_by = auth.uid() or status = 'sent'));

-- A sent message (by the dealer or, later, by the backend) is confirmed outbound contact.
create function public.log_sent_message() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.direction = 'outbound' and new.status = 'sent' and old.status is distinct from 'sent' then
    insert into public.lead_events (workspace_id, lead_id, direction, channel, message_id, occurred_at)
    values (new.workspace_id, new.lead_id, 'outbound',
            case new.channel when 'email' then 'email' when 'sms' then 'sms' else 'other' end,
            new.id, coalesce(new.sent_at, now()));
  end if;
  return null;
end $$;
create trigger messages_log_sent after update on public.messages
  for each row execute function public.log_sent_message();

-- ---------------------------------------------------------------------------
-- Appointment outcomes: attended or no-show, recorded after the appointment by someone who can see it.
-- ---------------------------------------------------------------------------
alter table public.appointments
  add column outcome    text check (outcome is null or outcome in ('attended', 'no_show')),
  add column outcome_at timestamptz,
  add column outcome_by uuid;

create function public.guard_appointment() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- The app can't create or move an appointment into the past (5 minutes' tolerance for device clocks),
  -- otherwise "attended" could be recorded for something that never happened.
  if auth.uid() is not null and new.starts_at < now() - interval '5 minutes'
     and (tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at) and (tg_op = 'INSERT' or old.outcome is null)
     and new.outcome is null then
    raise exception 'Appointments need to be in the future' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then
    if new.outcome is not null then
      raise exception 'Record the outcome after the appointment' using errcode = 'check_violation';
    end if;
    new.outcome_at := null;
    new.outcome_by := null;
    return new;
  end if;
  -- Once recorded, the appointment is frozen (ChatGPT review).
  if old.outcome is not null then
    if (new.outcome, new.starts_at, new.kind, new.lead_id, new.cancelled_at)
       is distinct from (old.outcome, old.starts_at, old.kind, old.lead_id, old.cancelled_at) then
      raise exception 'The outcome has already been recorded, so this appointment can''t be changed'
        using errcode = 'check_violation';
    end if;
    new.outcome_at := old.outcome_at;
    new.outcome_by := old.outcome_by;
    return new;
  end if;
  if new.outcome is not null then
    -- Judged on the appointment as it was, and recorded on its own (no rescheduling in the same update).
    if old.cancelled_at is not null or new.cancelled_at is not null then
      raise exception 'This appointment was cancelled' using errcode = 'check_violation';
    end if;
    if old.starts_at > now() then
      raise exception 'Record the outcome after the appointment' using errcode = 'check_violation';
    end if;
    if (new.starts_at, new.kind, new.lead_id) is distinct from (old.starts_at, old.kind, old.lead_id) then
      raise exception 'Record the outcome on its own, without changing the appointment' using errcode = 'check_violation';
    end if;
    new.outcome_at := now();
    new.outcome_by := auth.uid();
  else
    new.outcome_at := null;
    new.outcome_by := null;
  end if;
  return new;
end $$;
create trigger appointments_guard before insert or update on public.appointments
  for each row execute function public.guard_appointment();

-- Turning up is real contact; a no-show isn't.
create function public.log_appointment_outcome() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.outcome = 'attended' and old.outcome is null then
    insert into public.lead_events (workspace_id, lead_id, direction, channel, note, occurred_at)
    values (new.workspace_id, new.lead_id, 'outbound', case when new.kind = 'call' then 'phone' else 'in_person' end,
            'Attended ' || replace(new.kind, '_', ' '), least(new.starts_at, now()));
  end if;
  return null;
end $$;
create trigger appointments_log_outcome after update on public.appointments
  for each row execute function public.log_appointment_outcome();

-- ---------------------------------------------------------------------------
-- The queue itself. One row per lead the caller can see, with every reason it needs attention.
-- ---------------------------------------------------------------------------
create function public.attention_queue(p_workspace uuid)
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
           from active a, ws
          where a.first_response_at is null
            and not exists (select 1 from public.appointments ap
                             where ap.workspace_id = p_workspace and ap.lead_id = a.id
                               and ap.cancelled_at is null and ap.starts_at >= now())
            and public.add_business_minutes(ws.opening_hours, a.received_at, 120) <= now()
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

-- today_summary gains the queue size.
create or replace function public.today_summary(p_workspace uuid) returns jsonb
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
                  and a.lead_id in (select id from active)),
    'needs_attention', (select count(*) from public.attention_queue(p_workspace)));
$$;

revoke all on function public.valid_opening_hours(jsonb), public.add_business_minutes(jsonb, timestamptz, integer),
  public.attention_queue(uuid) from public, anon;
grant execute on function public.valid_opening_hours(jsonb), public.add_business_minutes(jsonb, timestamptz, integer),
  public.attention_queue(uuid) to authenticated;
-- Trigger functions are never called directly.
revoke all on function public.guard_lead_event(), public.apply_lead_event(), public.log_sent_message(),
  public.guard_appointment(), public.log_appointment_outcome(), public.protect_contact_times(),
  public.cancel_suppressed_messages() from public, anon, authenticated;
