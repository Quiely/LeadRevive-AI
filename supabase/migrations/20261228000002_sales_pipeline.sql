-- LeadRevive AI: the platform owner's private sales pipeline (T44).
-- Needs 20261222000001_owner_mfa.sql first: every call requires the owner AND a verified authenticator code.
--
--  * Our own prospects only. Nothing here reads or links to a dealer's customers.
--  * The rules in docs/outreach-rules.md are enforced here, so the screen can't be used to break them:
--    cold messages only to a checked, active company; one follow-up at most, a week later; no cold calls;
--    nothing at all after "no thanks".
--  * It records messages the owner sent. It never sends anything.
--  * An opted-out business is kept as a do-not-contact record; its notes are removed and it can't be edited or deleted.
create table private.prospects (
  id              uuid primary key default gen_random_uuid(),
  business        text not null check (char_length(btrim(business)) between 1 and 120),
  company_number  text check (company_number ~ '^[A-Z0-9]{8}$'),
  -- The day someone saw it listed as active on Companies House. Null = not checked, so no cold messages.
  checked_on      date check (checked_on <= current_date + 1),
  town            text check (char_length(town) <= 80),
  website         text check (char_length(website) <= 200),
  contact         text check (char_length(contact) <= 200),
  stage           text not null default 'research'
                  check (stage in ('research', 'ready', 'contacted', 'replied', 'demo', 'offer', 'won', 'lost')),
  offer           text not null default 'enquiry_check' check (offer in ('enquiry_check', 'essential', 'growth', 'pro')),
  value_pence     integer not null default 0 check (value_pence between 0 and 10000000),
  next_action     text check (char_length(next_action) <= 200),
  next_on         date,
  lost_reason     text check (char_length(lost_reason) <= 200),
  demo_on         date,
  offer_on        date,
  closed_on       date,
  opted_out_on    date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index prospects_company_uidx on private.prospects (company_number);
create unique index prospects_business_uidx on private.prospects (lower(btrim(business)));

create table private.prospect_contacts (
  id          uuid primary key default gen_random_uuid(),
  prospect_id uuid not null references private.prospects (id) on delete cascade,
  direction   text not null check (direction in ('outbound', 'inbound')),
  channel     text not null check (channel in ('email', 'contact_form', 'linkedin', 'phone', 'meeting')),
  happened_on date not null,
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now()
);
create index prospect_contacts_idx on private.prospect_contacts (prospect_id, happened_on);
alter table private.prospects enable row level security;         -- no policies: only the functions below
alter table private.prospect_contacts enable row level security;
revoke all on private.prospects, private.prospect_contacts from public, anon, authenticated, service_role;

create function public.sales_pipeline() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  return jsonb_build_object('today', (now() at time zone 'Europe/London')::date, 'prospects', coalesce((
    select jsonb_agg(to_jsonb(p) - 'created_at' - 'updated_at' || jsonb_build_object('contacts', coalesce((
        select jsonb_agg(jsonb_build_object('direction', c.direction, 'channel', c.channel,
                 'happened_on', c.happened_on, 'note', c.note) order by c.happened_on desc, c.created_at desc)
        from private.prospect_contacts c where c.prospect_id = p.id), '[]'::jsonb))
      order by p.next_on nulls last, p.business)
    from private.prospects p), '[]'::jsonb));
end $$;

-- p_id null = add. The whole record is sent each time.
create function public.save_prospect(p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/London')::date;
  new_stage text := coalesce(p ->> 'stage', 'research');
  was private.prospects;
  saved uuid;
begin
  perform private.require_verified_owner();
  if p_id is not null then
    select * into was from private.prospects where id = p_id for update;
    if not found then
      raise exception 'That business couldn''t be found' using errcode = 'no_data_found';
    elsif was.opted_out_on is not null then
      raise exception 'Only the do-not-contact record is kept for this business' using errcode = 'check_violation';
    end if;
  elsif (select count(*) from private.prospects) >= 2000 then
    raise exception 'Only 2,000 businesses can be kept here' using errcode = 'program_limit_exceeded';
  end if;
  if new_stage = 'lost' and nullif(btrim(p ->> 'lost_reason'), '') is null then
    raise exception 'Please say why this one was lost' using errcode = 'check_violation';
  end if;
  if exists (select 1 from private.prospects x where x.id is distinct from p_id
       and (x.company_number = upper(btrim(p ->> 'company_number')) or lower(btrim(x.business)) = lower(btrim(p ->> 'business')))) then
    raise exception 'You already have this business on the list' using errcode = 'unique_violation';
  end if;
  insert into private.prospects as t (id, business, company_number, checked_on, town, website, contact, stage, offer,
      value_pence, next_action, next_on, lost_reason, demo_on, offer_on, closed_on)
  values (coalesce(p_id, gen_random_uuid()), btrim(p ->> 'business'), nullif(upper(btrim(p ->> 'company_number')), ''),
      nullif(p ->> 'checked_on', '')::date, nullif(btrim(p ->> 'town'), ''), nullif(btrim(p ->> 'website'), ''),
      nullif(btrim(p ->> 'contact'), ''), new_stage, coalesce(p ->> 'offer', 'enquiry_check'),
      coalesce((p ->> 'value_pence')::integer, 0),
      case when new_stage not in ('won', 'lost') then nullif(btrim(p ->> 'next_action'), '') end,
      case when new_stage not in ('won', 'lost') then nullif(p ->> 'next_on', '')::date end,
      case when new_stage = 'lost' then btrim(p ->> 'lost_reason') end,
      coalesce(was.demo_on, case when new_stage = 'demo' then today end),
      coalesce(was.offer_on, case when new_stage in ('offer', 'won') then today end),
      case when new_stage in ('won', 'lost') then coalesce(was.closed_on, today) end)
  on conflict (id) do update set business = excluded.business, company_number = excluded.company_number,
      checked_on = excluded.checked_on, town = excluded.town, website = excluded.website, contact = excluded.contact,
      stage = excluded.stage, offer = excluded.offer, value_pence = excluded.value_pence,
      next_action = excluded.next_action, next_on = excluded.next_on, lost_reason = excluded.lost_reason,
      demo_on = excluded.demo_on, offer_on = excluded.offer_on, closed_on = excluded.closed_on, updated_at = now()
  returning t.id into saved;
  return saved;
end $$;

create function public.log_prospect_contact(p_id uuid, p_direction text, p_channel text, p_on date, p_note text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/London')::date;
  who private.prospects;
  sent integer;
  last_sent date;
  replied boolean;
begin
  perform private.require_verified_owner();
  select * into who from private.prospects where id = p_id for update;
  if not found then
    raise exception 'That business couldn''t be found' using errcode = 'no_data_found';
  elsif who.opted_out_on is not null then
    raise exception 'You can''t contact this business again: they said no' using errcode = 'check_violation';
  elsif p_on is null or p_on > today then
    raise exception 'Please use a date that has already happened' using errcode = 'check_violation';
  end if;
  select count(*) filter (where direction = 'outbound'), max(happened_on) filter (where direction = 'outbound'),
         coalesce(bool_or(direction = 'inbound'), false)
    into sent, last_sent, replied from private.prospect_contacts where prospect_id = p_id;
  if p_direction = 'outbound' and not replied then
    if p_channel in ('phone', 'meeting') then
      raise exception 'Please don''t cold call: wait for a reply first' using errcode = 'check_violation';
    elsif who.company_number is null or who.checked_on is null or who.checked_on < p_on - 90 then
      raise exception 'Please check they are an active company on Companies House first (within 90 days)'
        using errcode = 'check_violation';
    elsif sent >= 2 then
      raise exception 'Only one follow-up is allowed without a reply' using errcode = 'check_violation';
    elsif sent = 1 and p_on < last_sent + 7 then
      raise exception 'Please leave at least 7 days before the follow-up' using errcode = 'check_violation';
    end if;
  end if;
  insert into private.prospect_contacts (prospect_id, direction, channel, happened_on, note)
    values (p_id, p_direction, p_channel, p_on, nullif(btrim(p_note), ''));
  update private.prospects set updated_at = now(),
    stage = case when p_direction = 'inbound' and stage in ('research', 'ready', 'contacted') then 'replied'
                 when p_direction = 'outbound' and stage in ('research', 'ready') then 'contacted' else stage end,
    next_action = case when p_direction = 'outbound' and not replied
                       then case when sent = 0 then 'Send the one follow-up' end else next_action end,
    next_on = case when p_direction = 'outbound' and not replied
                   then case when sent = 0 then p_on + 7 end else next_on end
  where id = p_id;
end $$;

-- "No thanks": keep just enough to never contact them again.
create function public.opt_out_prospect(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  update private.prospects set opted_out_on = coalesce(opted_out_on, (now() at time zone 'Europe/London')::date),
    stage = 'lost', lost_reason = 'Asked not to be contacted', next_action = null, next_on = null,
    closed_on = coalesce(closed_on, (now() at time zone 'Europe/London')::date), updated_at = now()
  where id = p_id;
  if not found then
    raise exception 'That business couldn''t be found' using errcode = 'no_data_found';
  end if;
  update private.prospect_contacts set note = null where prospect_id = p_id;
end $$;

create function public.delete_prospect(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  delete from private.prospects where id = p_id and opted_out_on is null;
  if not found then
    raise exception 'You can''t delete a do-not-contact record' using errcode = 'check_violation';
  end if;
end $$;

revoke all on function public.sales_pipeline(), public.save_prospect(uuid, jsonb),
  public.log_prospect_contact(uuid, text, text, date, text), public.opt_out_prospect(uuid), public.delete_prospect(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.sales_pipeline(), public.save_prospect(uuid, jsonb),
  public.log_prospect_contact(uuid, text, text, date, text), public.opt_out_prospect(uuid), public.delete_prospect(uuid)
  to authenticated;
