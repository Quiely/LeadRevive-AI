-- LeadRevive AI: lock order fix found by the live race test (2026-12-21).
-- With the backend marking replies sent while the customer opted out, one send hit "deadlock detected":
-- a send holds the shared address lock and then updates the lead (contact logging), while opt_out_lead
-- held the lead row and waited for the exclusive address lock. Postgres may cancel either side, so it
-- could have been the opt-out.
-- New order everywhere: address locks first (in hash order), then lead rows, then messages.
--  * opt_out_lead and delete_customer take every address lock before touching a lead row.
--  * Approvals and sends still never wait for an address lock (they try, and stop with "try again").
-- A direct update of leads.opted_out_at still locks the row first; the app never does that.

-- Takes the exclusive address locks for these leads, in hash order. Only leads the caller can see
-- (the backend sees all). Callable by signed-in users because opt_out_lead runs with their rights;
-- it only holds locks until their own request ends.
create function public.lock_lead_contacts(p_workspace uuid, p_leads uuid[]) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  h text;
begin
  for h in
    select distinct public.contact_sha256(c.address)
      from public.leads l cross join lateral (values (l.email), (l.phone_e164)) as c(address)
     where l.workspace_id = p_workspace and l.id = any (p_leads) and c.address is not null
       and (auth.uid() is null or public.can_see_lead(p_workspace, l.id))
     order by 1
  loop
    perform public.lock_contact(p_workspace, h);
  end loop;
end $$;

create or replace function public.opt_out_lead(p_workspace uuid, p_lead uuid) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  l record;
  contact text;
begin
  -- Address locks before the lead row (see the top of this file).
  perform public.lock_lead_contacts(p_workspace, array[p_lead]);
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

create or replace function public.delete_customer(p_workspace uuid, p_lead uuid, p_leads uuid[], p_stop_contact boolean) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  ids uuid[];
begin
  ids := public.check_customer_choice(p_workspace, p_lead, p_leads);
  -- Address locks, then the enquiries, like opt_out_lead.
  perform public.lock_lead_contacts(p_workspace, ids);
  perform 1 from public.leads where workspace_id = p_workspace and id = any (ids) order by id for update;
  insert into public.suppressions (workspace_id, client_id, contact_sha256)
  select distinct p_workspace, l.client_id, public.contact_sha256(c.address)
    from public.leads l cross join lateral (values (l.email), (l.phone_e164)) as c(address)
   where l.workspace_id = p_workspace and l.id = any (ids) and c.address is not null
     and (coalesce(p_stop_contact, false) or l.opted_out_at is not null)
   order by 3
  on conflict do nothing;
  delete from public.leads where workspace_id = p_workspace and id = any (ids);
  return cardinality(ids);
end $$;

revoke all on function public.lock_lead_contacts(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.lock_lead_contacts(uuid, uuid[]) to authenticated;
