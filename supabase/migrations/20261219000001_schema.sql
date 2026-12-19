-- LeadRevive AI: core schema (T18). Postgres 15+ / Supabase.
-- Every table carries workspace_id and has Row Level Security on. Tenant isolation is
-- enforced inside the database, not just in app code. See ARCHITECTURE.md and SECURITY.md.
-- Assumes Supabase's auth.uid() and the roles anon / authenticated / service_role.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.division as enum ('drive', 'estates', 'partners');
create type public.tier as enum ('essential', 'growth', 'pro');
create type public.member_role as enum ('owner', 'admin', 'agent');
create type public.lead_status as enum ('new', 'contacted', 'qualified', 'appointment', 'won', 'lost');
create type public.message_status as enum ('draft', 'approved', 'sent', 'failed', 'cancelled');
create type public.task_state as enum ('pending', 'approved', 'done', 'cancelled');

-- ---------------------------------------------------------------------------
-- Membership plans: rows are GENERATED from src/shared/plans.ts (see *_plans_data.sql).
-- ---------------------------------------------------------------------------
create table public.plans (
  division            public.division not null,
  tier                public.tier not null,
  name                text not null,
  price_pence         integer not null check (price_pence > 0),
  enquiries_per_month integer not null check (enquiries_per_month > 0),
  client_limit        integer check (client_limit is null or client_limit > 0),
  review_cadence      text not null,
  primary key (division, tier)
);

create table public.plan_features (
  division public.division not null,
  tier     public.tier not null,
  feature  text not null,
  primary key (division, tier, feature),
  foreign key (division, tier) references public.plans (division, tier) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
create table public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 200),
  division   public.division not null,
  tier       public.tier not null default 'essential',
  created_at timestamptz not null default now(),
  foreign key (division, tier) references public.plans (division, tier)
);

create table public.members (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null,
  role         public.member_role not null default 'agent',
  created_at   timestamptz not null default now(),
  unique (workspace_id, user_id),
  unique (workspace_id, id)
);
create index members_user_idx on public.members (user_id);

-- Partners (agencies): the agency's own clients.
create table public.clients (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 200),
  created_at   timestamptz not null default now(),
  unique (workspace_id, id)
);

-- Which agency members may see which clients (owners/admins see all).
create table public.member_clients (
  workspace_id uuid not null,
  member_id    uuid not null,
  client_id    uuid not null,
  primary key (member_id, client_id),
  foreign key (workspace_id, member_id) references public.members (workspace_id, id) on delete cascade,
  foreign key (workspace_id, client_id) references public.clients (workspace_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Leads and everything hanging off them
-- ---------------------------------------------------------------------------
create table public.leads (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.workspaces (id) on delete cascade,
  client_id          uuid,
  -- who and how to reach them
  name               text not null check (char_length(name) between 1 and 200),
  email              text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone_e164         text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  -- attribution
  source             text not null default 'manual',
  campaign           text,
  external_ref       text,
  received_at        timestamptz not null default now(),
  -- pipeline
  status             public.lead_status not null default 'new',
  assigned_member_id uuid,
  stock_ref          text,
  last_contact_at    timestamptz,
  next_action        text,
  first_response_at  timestamptz,
  lost_reason        text,
  outcome            text,
  details            jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  -- compliance
  lawful_basis       text not null default 'legitimate_interests'
                     check (lawful_basis in ('consent', 'contract', 'legitimate_interests')),
  consent_evidence   text,
  retention_until    date,
  opted_out_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, client_id) references public.clients (workspace_id, id) on delete restrict,
  foreign key (workspace_id, assigned_member_id) references public.members (workspace_id, id) on delete set null (assigned_member_id),
  check (status <> 'lost' or lost_reason is not null)
);
create index leads_workspace_status_idx on public.leads (workspace_id, status);
create unique index leads_external_ref_uidx on public.leads (workspace_id, client_id, source, external_ref)
  nulls not distinct where external_ref is not null;

create table public.lead_status_history (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null,
  lead_id      uuid not null,
  from_status  public.lead_status,
  to_status    public.lead_status not null,
  changed_by   uuid,
  changed_at   timestamptz not null default now(),
  foreign key (workspace_id, lead_id) references public.leads (workspace_id, id) on delete cascade
);

create table public.templates (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 120),
  body         text not null check (char_length(body) between 1 and 5000),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  unique (workspace_id, id)
);

-- Messages: an AI or template draft can only become approved/sent with a recorded human approval.
create table public.messages (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null,
  lead_id             uuid not null,
  direction           text not null check (direction in ('inbound', 'outbound')),
  channel             text not null check (channel in ('email', 'sms', 'manual')),
  -- the exact address/number this message was approved for (server-set at approval)
  recipient           text,
  body                text not null check (char_length(body) between 1 and 20000),
  status              public.message_status not null default 'draft',
  template_id         uuid,
  content_version     integer not null default 1 check (content_version > 0),
  approved_by         uuid,
  approved_at         timestamptz,
  sent_at             timestamptz,
  provider_message_id text,
  failure_reason      text,
  created_at          timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, lead_id, id),
  foreign key (workspace_id, lead_id) references public.leads (workspace_id, id) on delete cascade,
  foreign key (workspace_id, template_id) references public.templates (workspace_id, id) on delete set null (template_id),
  check (direction = 'inbound' or status not in ('approved', 'sent') or (approved_by is not null and approved_at is not null)),
  check (status <> 'sent' or sent_at is not null),
  check (status <> 'failed' or failure_reason is not null)
);
create index messages_lead_idx on public.messages (lead_id);

-- Follow-up tasks are separate from appointments (ChatGPT review, T16).
create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  lead_id      uuid not null,
  kind         text not null default 'follow_up' check (kind in ('follow_up', 'call', 'other')),
  due_on       date not null,
  state        public.task_state not null default 'pending',
  message_id   uuid,
  approved_by  uuid,
  approved_at  timestamptz,
  cancelled_at timestamptz,
  created_at   timestamptz not null default now(),
  foreign key (workspace_id, lead_id) references public.leads (workspace_id, id) on delete cascade,
  -- a task's message must belong to the same lead (ChatGPT review)
  foreign key (workspace_id, lead_id, message_id) references public.messages (workspace_id, lead_id, id) on delete set null (message_id),
  check (state <> 'approved' or (approved_by is not null and approved_at is not null)),
  check (state <> 'cancelled' or cancelled_at is not null)
);

create table public.appointments (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  lead_id      uuid not null,
  kind         text not null default 'test_drive' check (kind in ('test_drive', 'viewing', 'valuation', 'call', 'meeting')),
  starts_at    timestamptz not null,
  cancelled_at timestamptz,
  created_at   timestamptz not null default now(),
  foreign key (workspace_id, lead_id) references public.leads (workspace_id, id) on delete cascade
);

-- Opt-outs. client_id NULL = the whole workspace; for agencies, scoped per client (T16).
-- Stores a SHA-256 of the normalised email, not the email itself.
create table public.suppressions (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  client_id    uuid,
  contact_sha256 text not null check (contact_sha256 ~ '^[0-9a-f]{64}$'),
  reason       text not null default 'opt_out',
  created_at   timestamptz not null default now(),
  foreign key (workspace_id, client_id) references public.clients (workspace_id, id) on delete cascade,
  unique nulls not distinct (workspace_id, client_id, contact_sha256)
);

-- ---------------------------------------------------------------------------
-- Billing and usage (written only by the backend: service_role)
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  workspace_id           uuid primary key references public.workspaces (id) on delete cascade,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  status                 text not null check (status in ('trialing', 'active', 'past_due', 'cancelled', 'incomplete')),
  current_period_start   timestamptz,
  current_period_end     timestamptz,
  cancel_at_period_end   boolean not null default false,
  updated_at             timestamptz not null default now()
);

create table public.usage_periods (
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  period_start   date not null,
  enquiries_used integer not null default 0 check (enquiries_used >= 0),
  ai_cost_pence  integer not null default 0 check (ai_cost_pence >= 0),
  primary key (workspace_id, period_start)
);

-- One row per counted enquiry. The unique key stops double counting (T16).
create table public.usage_events (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  period_start    date not null,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  quantity        integer not null check (quantity > 0),
  created_at      timestamptz not null default now(),
  unique (workspace_id, idempotency_key)
);

create table public.audit_log (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id     uuid,
  action       text not null,
  target_table text not null,
  target_id    text,
  details      jsonb not null default '{}'::jsonb,
  at           timestamptz not null default now()
);
create index audit_log_workspace_idx on public.audit_log (workspace_id, at desc);

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER so policies can read members without recursion)
-- ---------------------------------------------------------------------------
create function public.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.members m where m.workspace_id = ws and m.user_id = auth.uid());
$$;

create function public.has_role(ws uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.members m
                 where m.workspace_id = ws and m.user_id = auth.uid() and m.role = any (roles));
$$;

-- Agency staff only see the clients they're assigned; owners/admins see all.
-- In an agency, records with NO client are owner/admin-only, so an agent can't "unassign"
-- a lead to expose it to colleagues (ChatGPT review). Other divisions: any member.
create function public.can_see_client(ws uuid, client uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when public.has_role(ws, array['owner', 'admin']::public.member_role[]) then true
    when client is null then public.is_member(ws)
         and not exists (select 1 from public.workspaces w where w.id = ws and w.division = 'partners')
    else exists (select 1 from public.member_clients mc
                 join public.members m on m.id = mc.member_id
                 where mc.workspace_id = ws and mc.client_id = client and m.user_id = auth.uid())
  end;
$$;

create function public.can_see_lead(ws uuid, lead uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.leads l
                 where l.workspace_id = ws and l.id = lead and public.can_see_client(ws, l.client_id));
$$;

create function public.my_member_id(ws uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id from public.members m where m.workspace_id = ws and m.user_id = auth.uid();
$$;

create function public.contact_sha256(email text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(lower(trim(email)), 'UTF8')), 'hex');
$$;

-- Only answers for workspaces you belong to (no probing other businesses' plans).
-- auth.uid() is null for the backend, which bypasses RLS and doesn't use this.
create function public.can_use_feature(ws uuid, feat text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_member(ws) and exists (
    select 1 from public.workspaces w
    join public.plan_features f on f.division = w.division and f.tier = w.tier
    where w.id = ws and f.feature = feat);
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();
create trigger templates_touch before update on public.templates for each row execute function public.touch_updated_at();

create function public.record_status_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.lead_status_history (workspace_id, lead_id, from_status, to_status, changed_by)
    values (new.workspace_id, new.id, case when tg_op = 'UPDATE' then old.status end, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger leads_status_history after insert or update of status on public.leads
  for each row execute function public.record_status_change();

-- Message integrity (ChatGPT reviews, rounds 1 and 2):
--  * approval is stamped by the server (who and when) and can't be edited while approved;
--  * the approval is bound to the exact recipient address/number at that moment; if the lead's
--    address changes, the message must be approved again before it can be sent;
--  * changing text, channel, recipient or lead voids the approval; content_version is server-set;
--  * only valid status changes are allowed, and only the backend can send or record delivery;
--  * nothing can be approved or sent to someone who has opted out (email or SMS).
create function public.guard_message() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  is_backend      boolean := auth.uid() is null;
  content_changed boolean := false;
  becoming        boolean;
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
      new.provider_message_id := null;
      new.failure_reason := null;
    end if;
  else
    content_changed := (new.body, new.channel, new.lead_id, new.direction, new.recipient)
                       is distinct from (old.body, old.channel, old.lead_id, old.direction, old.recipient);
    if content_changed and old.status not in ('draft', 'approved') then
      raise exception 'A % message cannot be edited', old.status using errcode = 'check_violation';
    end if;
    if not (
         (new.status = old.status and (old.status in ('draft', 'approved') or is_backend))
      or (old.status = 'draft' and new.status in ('approved', 'cancelled'))
      or (old.status = 'approved' and new.status in ('draft', 'cancelled'))
      or (is_backend and old.status = 'approved' and new.status in ('sent', 'failed'))
      or (is_backend and old.status = 'sent' and new.status = 'failed')
    ) then
      raise exception 'Message status cannot change from % to %', old.status, new.status
        using errcode = 'insufficient_privilege';
    end if;
    if not is_backend then
      new.sent_at := old.sent_at;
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
create trigger messages_guard before insert or update on public.messages
  for each row execute function public.guard_message();

-- Leads: only owners/admins (or the backend) can reverse an opt-out or move a lead between agency clients.
create function public.guard_lead() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.has_role(new.workspace_id, array['owner', 'admin']::public.member_role[]) then
    if old.opted_out_at is not null and new.opted_out_at is null then
      raise exception 'Only an owner or admin can reverse an opt-out' using errcode = 'insufficient_privilege';
    end if;
    if new.client_id is distinct from old.client_id then
      raise exception 'Only an owner or admin can move a lead to another client' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end $$;
create trigger leads_guard before update of opted_out_at, client_id on public.leads
  for each row execute function public.guard_lead();

-- Every workspace keeps at least one owner (unless the whole workspace is being deleted).
create function public.keep_an_owner() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from public.workspaces w where w.id = old.workspace_id)
     and not exists (select 1 from public.members m
                     where m.workspace_id = old.workspace_id and m.role = 'owner' and m.id <> old.id) then
    raise exception 'A workspace must keep at least one owner' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger members_keep_owner before update of role or delete on public.members
  for each row execute function public.keep_an_owner();

-- Records never move between workspaces (stops e.g. moving clients into a full agency).
create function public.forbid_workspace_move() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'Records cannot be moved to another workspace' using errcode = 'check_violation';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['members', 'clients', 'member_clients', 'leads', 'lead_status_history', 'templates',
                           'messages', 'tasks', 'appointments', 'suppressions', 'usage_periods', 'usage_events',
                           'subscriptions', 'audit_log'] loop
    execute format('create trigger %I before update of workspace_id on public.%I
                    for each row execute function public.forbid_workspace_move()', t || '_no_move', t);
  end loop;
end $$;

-- Audit trail: membership, opt-outs (added, removed, reversed), every message status change
-- (including approvals voided by edits), with before/after values and who did it.
create function public.audit_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  rec  jsonb := to_jsonb(coalesce(new, old));
  ws   uuid := (rec ->> 'workspace_id')::uuid;
  info jsonb;
begin
  -- Skip when the whole workspace is being deleted (cascade): nothing left to audit against.
  if not exists (select 1 from public.workspaces w where w.id = ws) then
    return null;
  end if;
  if tg_table_name = 'messages' then
    if tg_op = 'UPDATE' and new.status is not distinct from old.status then return null; end if;
    if tg_op = 'INSERT' and new.status = 'draft' then return null; end if;
    info := jsonb_build_object('from', case when tg_op = 'UPDATE' then old.status end, 'to', new.status,
                               'content_version', new.content_version, 'recipient_set', new.recipient is not null);
  elsif tg_table_name = 'leads' then
    if tg_op = 'INSERT' and new.opted_out_at is null then return null; end if;
    if tg_op = 'UPDATE' and new.opted_out_at is not distinct from old.opted_out_at then return null; end if;
    info := jsonb_build_object('from', case when tg_op = 'UPDATE' then old.opted_out_at end, 'to', new.opted_out_at);
  elsif tg_table_name = 'members' then
    info := jsonb_build_object('user_id', rec ->> 'user_id',
                               'from_role', case when tg_op <> 'INSERT' then old.role end,
                               'to_role', case when tg_op <> 'DELETE' then new.role end);
  else
    info := jsonb_build_object('client_id', rec ->> 'client_id');
  end if;
  insert into public.audit_log (workspace_id, actor_id, action, target_table, target_id, details)
  values (ws, auth.uid(), lower(tg_op), tg_table_name, rec ->> 'id', info);
  return null;
end $$;
create trigger members_audit after insert or update or delete on public.members
  for each row execute function public.audit_change();
create trigger suppressions_audit after insert or delete on public.suppressions
  for each row execute function public.audit_change();
-- Plain 'update' (not 'update of status'): status can also be changed by guard_message, and
-- column-specific triggers only fire when the column is named in the query.
create trigger messages_audit after insert or update on public.messages
  for each row execute function public.audit_change();
create trigger leads_audit_opt_out after insert or update on public.leads
  for each row execute function public.audit_change();

-- Agencies can't exceed their plan's client limit.
create function public.enforce_client_limit() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  lim integer;
  used integer;
begin
  select p.client_limit into lim
  from public.workspaces w join public.plans p on p.division = w.division and p.tier = w.tier
  where w.id = new.workspace_id
  for update of w;  -- serialise concurrent inserts for this workspace
  if lim is null then
    raise exception 'This plan does not include client accounts' using errcode = 'check_violation';
  end if;
  select count(*) into used from public.clients where workspace_id = new.workspace_id;
  if used >= lim then
    raise exception 'Client limit of % reached for this plan', lim using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger clients_limit before insert on public.clients
  for each row execute function public.enforce_client_limit();

-- ---------------------------------------------------------------------------
-- Usage metering (T15). Atomic: locks the period row, so concurrent calls can't overspend.
-- Idempotent: use the lead id as the key, so an enquiry already counted stays allowed
-- (AI keeps working on existing conversations at the limit, ChatGPT review T16); only NEW
-- enquiries are refused once the allowance is used up. Fails closed on bad input.
-- Callable only by the backend (service_role).
-- ---------------------------------------------------------------------------
create function public.consume_enquiry_allowance(ws uuid, key text, n integer default 1, at_time timestamptz default now())
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  lim integer;
  used integer;
  period date := date_trunc('month', at_time at time zone 'Europe/London')::date;
begin
  if ws is null or key is null or char_length(key) = 0 or n is null or n <= 0 then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_input');
  end if;

  select p.enquiries_per_month into lim
  from public.workspaces w join public.plans p on p.division = w.division and p.tier = w.tier
  where w.id = ws;
  if lim is null then
    return jsonb_build_object('allowed', false, 'reason', 'no_plan');
  end if;

  insert into public.usage_periods (workspace_id, period_start) values (ws, period)
  on conflict do nothing;
  select u.enquiries_used into used from public.usage_periods u
  where u.workspace_id = ws and u.period_start = period
  for update;

  if exists (select 1 from public.usage_events e where e.workspace_id = ws and e.idempotency_key = key) then
    return jsonb_build_object('allowed', true, 'duplicate', true, 'limit', lim, 'used', used,
                              'remaining', greatest(lim - used, 0), 'warn', used >= lim * 0.8);
  end if;

  if used + n > lim then
    return jsonb_build_object('allowed', false, 'reason', 'limit_reached', 'limit', lim, 'used', used,
                              'remaining', greatest(lim - used, 0), 'warn', true);
  end if;

  insert into public.usage_events (workspace_id, period_start, idempotency_key, quantity) values (ws, period, key, n);
  update public.usage_periods set enquiries_used = enquiries_used + n
  where workspace_id = ws and period_start = period;
  used := used + n;
  return jsonb_build_object('allowed', true, 'duplicate', false, 'limit', lim, 'used', used,
                            'remaining', lim - used, 'warn', used >= lim * 0.8);
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.plans enable row level security;
alter table public.plan_features enable row level security;
alter table public.workspaces enable row level security;
alter table public.members enable row level security;
alter table public.clients enable row level security;
alter table public.member_clients enable row level security;
alter table public.leads enable row level security;
alter table public.lead_status_history enable row level security;
alter table public.templates enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
alter table public.appointments enable row level security;
alter table public.suppressions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_periods enable row level security;
alter table public.usage_events enable row level security;
alter table public.audit_log enable row level security;

-- Plans are public price-list data: readable by signed-in users, writable by nobody (service_role bypasses RLS).
create policy plans_read on public.plans for select to authenticated using (true);
create policy plan_features_read on public.plan_features for select to authenticated using (true);

-- Workspaces: members read; owners/admins may rename. Tier/division only change via the backend.
create policy workspaces_read on public.workspaces for select to authenticated using (public.is_member(id));
create policy workspaces_rename on public.workspaces for update to authenticated
  using (public.has_role(id, array['owner', 'admin']::public.member_role[]))
  with check (public.has_role(id, array['owner', 'admin']::public.member_role[]));

-- Members: everyone in the workspace sees the team; owners/admins manage it.
create policy members_read on public.members for select to authenticated using (public.is_member(workspace_id));
-- Owner rows are untouchable from the app (ownership changes go through the backend),
-- so an admin can't remove or demote the owner and take over the workspace.
create policy members_manage on public.members for all to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]) and role <> 'owner')
  with check (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]) and role <> 'owner');

-- Clients (agencies): visible per assignment; owners/admins manage.
create policy clients_read on public.clients for select to authenticated using (public.can_see_client(workspace_id, id));
create policy clients_manage on public.clients for all to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]))
  with check (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[])
              and public.can_use_feature(workspace_id, 'multi_client'));
-- Agents only see their own assignments; owners/admins see all.
create policy member_clients_read on public.member_clients for select to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[])
         or member_id = public.my_member_id(workspace_id));
create policy member_clients_manage on public.member_clients for all to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]))
  with check (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]));

-- Leads: any member who can see the client; delete is owners/admins only.
create policy leads_read on public.leads for select to authenticated using (public.can_see_client(workspace_id, client_id));
create policy leads_insert on public.leads for insert to authenticated
  with check (public.can_see_client(workspace_id, client_id) and public.can_use_feature(workspace_id, 'lead_capture'));
create policy leads_update on public.leads for update to authenticated
  using (public.can_see_client(workspace_id, client_id)) with check (public.can_see_client(workspace_id, client_id));
create policy leads_delete on public.leads for delete to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]));

create policy history_read on public.lead_status_history for select to authenticated
  using (public.can_see_lead(workspace_id, lead_id));

-- Templates: custom templates are a Growth+ feature.
create policy templates_read on public.templates for select to authenticated using (public.is_member(workspace_id));
create policy templates_write on public.templates for all to authenticated
  using (public.is_member(workspace_id))
  with check (public.is_member(workspace_id) and public.can_use_feature(workspace_id, 'custom_templates'));

-- Messages: members who can see the lead. Sending happens only in the backend.
create policy messages_read on public.messages for select to authenticated using (public.can_see_lead(workspace_id, lead_id));
-- Whoever approves must be the signed-in user: nobody can record an approval in someone else's name.
create policy messages_write on public.messages for insert to authenticated
  with check (public.can_see_lead(workspace_id, lead_id) and status in ('draft', 'approved')
              and (approved_by is null or approved_by = auth.uid()));
create policy messages_update on public.messages for update to authenticated
  using (public.can_see_lead(workspace_id, lead_id) and status in ('draft', 'approved'))
  with check (public.can_see_lead(workspace_id, lead_id) and status in ('draft', 'approved', 'cancelled')
              and (approved_by is null or approved_by = auth.uid()));

-- Follow-up tasks need Growth+ (automated_followups); appointments need appointment_scheduling.
create policy tasks_read on public.tasks for select to authenticated using (public.can_see_lead(workspace_id, lead_id));
create policy tasks_write on public.tasks for all to authenticated
  using (public.can_see_lead(workspace_id, lead_id))
  with check (public.can_see_lead(workspace_id, lead_id) and public.can_use_feature(workspace_id, 'automated_followups')
              and (approved_by is null or approved_by = auth.uid()));
create policy appointments_read on public.appointments for select to authenticated using (public.can_see_lead(workspace_id, lead_id));
create policy appointments_write on public.appointments for all to authenticated
  using (public.can_see_lead(workspace_id, lead_id))
  with check (public.can_see_lead(workspace_id, lead_id) and public.can_use_feature(workspace_id, 'appointment_scheduling'));

-- Suppressions: any member can record an opt-out for contacts they can see (never blocked by plan);
-- agency staff are scoped to their clients; only owners/admins can remove one.
create policy suppressions_read on public.suppressions for select to authenticated
  using (public.can_see_client(workspace_id, client_id));
create policy suppressions_add on public.suppressions for insert to authenticated
  with check (public.can_see_client(workspace_id, client_id));
create policy suppressions_remove on public.suppressions for delete to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]));

-- Billing and usage: members may read their own; only the backend writes.
create policy subscriptions_read on public.subscriptions for select to authenticated using (public.is_member(workspace_id));
create policy usage_periods_read on public.usage_periods for select to authenticated using (public.is_member(workspace_id));
create policy usage_events_read on public.usage_events for select to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]));
create policy audit_read on public.audit_log for select to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]));

-- ---------------------------------------------------------------------------
-- Grants. Supabase grants broad table rights by default; tighten them here.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon;
revoke create on schema public from public, anon, authenticated;
-- TRUNCATE skips Row Level Security entirely, so signed-in users must never have it (ChatGPT review).
-- Any future migration that creates a table must repeat this; tests/db.test.ts checks every table.
revoke truncate, trigger, references on all tables in schema public from authenticated;

revoke insert, update, delete on public.plans, public.plan_features, public.subscriptions,
  public.usage_periods, public.usage_events, public.audit_log, public.lead_status_history from authenticated;
revoke insert, delete on public.workspaces from authenticated;
revoke update on public.workspaces from authenticated;
grant update (name) on public.workspaces to authenticated;

grant execute on function public.is_member(uuid), public.has_role(uuid, public.member_role[]),
  public.can_see_client(uuid, uuid), public.can_see_lead(uuid, uuid), public.can_use_feature(uuid, text),
  public.my_member_id(uuid), public.contact_sha256(text)
  to authenticated;
revoke execute on function public.consume_enquiry_allowance(uuid, text, integer, timestamptz) from authenticated;
grant execute on function public.consume_enquiry_allowance(uuid, text, integer, timestamptz) to service_role;
