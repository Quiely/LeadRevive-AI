-- LeadRevive AI: an address edited while its owner is opting out (ChatGPT review, 2026-12-21).
-- lock_lead_contacts read the addresses, locked them, and only then did opt_out_lead or delete_customer lock
-- the lead. If someone changed the email in between, the opt-out held the lead while waiting for the new
-- address's lock, and a send for the new address held that lock while waiting for the lead: a deadlock, and
-- Postgres could have cancelled the opt-out.
-- Now lock_lead_contacts also locks the leads, then checks the addresses are still the ones it locked. If
-- not, it lets go of everything it took and starts again, so it never waits for an address while holding a
-- lead. Same name and arguments, so opt_out_lead and delete_customer are unchanged.
begin;

create or replace function public.lock_lead_contacts(p_workspace uuid, p_leads uuid[]) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  seen   uuid[];
  wanted text[];
  now_is text[];
  h      text;
begin
  -- Only leads the caller can see; the backend sees all.
  select array_agg(l.id) into seen from public.leads l
   where l.workspace_id = p_workspace and l.id = any (p_leads)
     and (auth.uid() is null or public.can_see_lead(p_workspace, l.id));
  if seen is null then
    return;
  end if;
  for attempt in 1..5 loop
    begin
      select coalesce(array_agg(distinct public.contact_sha256(c.address)), '{}') into wanted
        from public.leads l cross join lateral (values (l.email), (l.phone_e164)) as c(address)
       where l.workspace_id = p_workspace and l.id = any (seen) and c.address is not null;
      for h in select x from unnest(wanted) x order by 1 loop
        perform public.lock_contact(p_workspace, h);
      end loop;
      perform 1 from public.leads where workspace_id = p_workspace and id = any (seen) order by id for update;
      select coalesce(array_agg(distinct public.contact_sha256(c.address)), '{}') into now_is
        from public.leads l cross join lateral (values (l.email), (l.phone_e164)) as c(address)
       where l.workspace_id = p_workspace and l.id = any (seen) and c.address is not null;
      if now_is <@ wanted then
        return;
      end if;
      -- Leaving this block with an error releases the row and address locks taken inside it.
      raise exception 'address changed' using errcode = 'LR001';
    exception when sqlstate 'LR001' then
      null;
    end;
  end loop;
  raise exception 'This customer''s details are being changed; try again in a moment' using errcode = 'lock_not_available';
end $$;

commit;
