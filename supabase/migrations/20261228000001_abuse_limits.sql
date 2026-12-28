-- LeadRevive AI: one account must not be able to fill the shared database (audit, 2026-12-28).
-- Anyone can sign up and create a workspace. Free-text enquiry fields had no size limit and there was no
-- limit on rows, so a single user calling the API directly could use up the project's storage, which would
-- stop writes for every dealer. This caps field sizes and how many records a workspace can add in 24 hours.
-- The backend (no signed-in user) isn't limited. Opt-outs are never limited: refusing one would be worse.

-- Sizes. Details hold the customer's message; 24,000 bytes is about ten pages.
alter table public.leads add constraint leads_size_check check (
      octet_length(details::text) <= 24000
  and char_length(email) <= 320
  and char_length(source) <= 200
  and char_length(campaign) <= 300
  and char_length(external_ref) <= 300
  and char_length(stock_ref) <= 200
  and char_length(next_action) <= 2000
  and char_length(lost_reason) <= 1000
  and char_length(outcome) <= 1000
  and char_length(consent_evidence) <= 2000
);
alter table public.suppressions add constraint suppressions_size_check check (char_length(reason) <= 200);

-- Rolling 24-hour limit per workspace; the limit is the trigger's argument. Two requests at the same moment
-- can go over by a few rows, which doesn't matter here (the paid allowance has its own exact lock).
create function public.limit_daily_rows() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  cap  integer := tg_argv[0]::integer;
  used integer;
begin
  if auth.uid() is null then
    return new;
  end if;
  new.created_at := now(); -- the server's clock, so backdating can't dodge the limit
  execute format('select count(*) from (select 1 from public.%I where workspace_id = $1
                  and created_at > now() - interval ''24 hours'' limit $2) recent', tg_table_name)
    into used using new.workspace_id, cap;
  if used >= cap then
    raise exception 'Your workspace has reached its daily limit for new records; try again tomorrow or contact us'
      using errcode = 'program_limit_exceeded';
  end if;
  return new;
end $$;

create index leads_recent_idx on public.leads (workspace_id, created_at);
create index messages_recent_idx on public.messages (workspace_id, created_at);
create index lead_events_recent_idx on public.lead_events (workspace_id, created_at);
create index tasks_recent_idx on public.tasks (workspace_id, created_at);
create index appointments_recent_idx on public.appointments (workspace_id, created_at);

-- The largest plan allows 750 enquiries a month, so these are far above real use.
create trigger leads_daily_limit before insert on public.leads
  for each row execute function public.limit_daily_rows(500);
create trigger messages_daily_limit before insert on public.messages
  for each row execute function public.limit_daily_rows(1000);
create trigger lead_events_daily_limit before insert on public.lead_events
  for each row execute function public.limit_daily_rows(2000);
create trigger tasks_daily_limit before insert on public.tasks
  for each row execute function public.limit_daily_rows(1000);
create trigger appointments_daily_limit before insert on public.appointments
  for each row execute function public.limit_daily_rows(500);

-- Deleting an enquiry looks these up; without an index each delete reads the whole table.
create index tasks_lead_idx on public.tasks (workspace_id, lead_id, message_id);
create index appointments_lead_idx on public.appointments (workspace_id, lead_id);
create index lead_status_history_lead_idx on public.lead_status_history (workspace_id, lead_id);

-- Trigger functions are never called directly. Triggers still run without this right.
revoke all on function public.limit_daily_rows(), public.guard_lead(), public.guard_message(),
  public.keep_an_owner(), public.audit_change(), public.enforce_client_limit(), public.record_status_change(),
  public.forbid_workspace_move(), public.touch_updated_at() from public, anon, authenticated;
