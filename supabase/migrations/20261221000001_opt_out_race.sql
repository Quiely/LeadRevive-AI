-- LeadRevive AI: an opt-out and an approval at the same instant (T22 live race test, 2026-12-20).
-- Before: each transaction checked the other's work before it was committed, so with 1 opt-out and
-- 5 approvals at once, all 5 replies stayed approved for someone who had opted out.
-- Now both sides use one lock per workspace and hashed address, held until commit:
--  * an opt-out takes it exclusively and waits for any approval already in progress to commit; its
--    cancel step then sees that approval and cancels it;
--  * an approval or send takes it shared and never waits: if an opt-out holds or is waiting for it, the
--    approval stops with "try again". Postgres locks the message row before this trigger runs, so an
--    approval that waited here could deadlock with the opt-out cancelling that row (ChatGPT review).
-- After the lock the approval rereads the lead and stops if the address changed meanwhile.
-- The lock is per workspace, not per client, so it also covers workspace-wide opt-outs.
-- Lock order everywhere: lead rows first, then address locks in hash order.

-- Internal: one transaction-long lock per workspace and hashed address. Opt-outs wait for it exclusively.
create function public.lock_contact(p_workspace uuid, p_contact_sha256 text) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended('contact:' || p_workspace::text || ':' || p_contact_sha256, 0));
$$;

-- Internal: approvals share it, without waiting.
create function public.try_share_contact(p_workspace uuid, p_contact_sha256 text) returns boolean
language sql volatile security definer set search_path = public, pg_temp as $$
  select pg_try_advisory_xact_lock_shared(hashtextextended('contact:' || p_workspace::text || ':' || p_contact_sha256, 0));
$$;

create function public.lock_new_suppression() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.lock_contact(new.workspace_id, new.contact_sha256);
  return new;
end $$;
create trigger suppressions_lock before insert on public.suppressions
  for each row execute function public.lock_new_suppression();

create or replace function public.guard_message() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  is_backend      boolean := auth.uid() is null;
  content_changed boolean := false;
  becoming        boolean;
  manual_send     boolean := false;
  l               record;
  address         text;
  opted           timestamptz;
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
    -- Share the address lock with other approvals; if an opt-out of this address is in progress, stop
    -- rather than wait. Then read the lead again, so the checks below use committed details.
    opted := l.opted_out_at;
    if becoming then
      if not public.try_share_contact(new.workspace_id, public.contact_sha256(address)) then
        raise exception 'An opt-out for this person is being recorded; try again in a moment'
          using errcode = 'lock_not_available';
      end if;
      select le.opted_out_at, le.email, le.phone_e164, le.client_id into l from public.leads le where le.id = new.lead_id;
      if (case new.channel when 'email' then l.email else l.phone_e164 end) is distinct from address then
        raise exception 'The lead''s % address changed while this was being approved; try again', new.channel
          using errcode = 'lock_not_available';
      end if;
      opted := l.opted_out_at;
    end if;
    if becoming and (opted is not null or exists (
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

-- Same order everywhere: lead rows first, then address locks in hash order (ChatGPT review: delete_customer
-- took address locks before lead rows, the opposite of opt_out_lead).
create or replace function public.delete_customer(p_workspace uuid, p_lead uuid, p_leads uuid[], p_stop_contact boolean) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  ids uuid[];
begin
  ids := public.check_customer_choice(p_workspace, p_lead, p_leads);
  -- Lock the enquiries first, like opt_out_lead does, so the two can't wait on each other.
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

-- However a lead is marked opted out, it queues behind any approval in progress for its addresses, then
-- cancels its open replies. Today only opt_out_lead sets it (and also lists the addresses); this covers
-- direct updates too. It does not add to the opt-out list itself, so an owner reversing the opt-out on the
-- lead isn't left with a hidden block.
create function public.lock_opted_out_lead() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h text;
begin
  for h in select public.contact_sha256(x) from unnest(array[new.email, new.phone_e164]) as x where x is not null order by 1 loop
    perform public.lock_contact(new.workspace_id, h);
  end loop;
  update public.messages set status = 'cancelled'
   where workspace_id = new.workspace_id and lead_id = new.id and direction = 'outbound' and status in ('draft', 'approved');
  return null;
end $$;
create trigger leads_lock_on_opt_out after update on public.leads
  for each row when (old.opted_out_at is null and new.opted_out_at is not null)
  execute function public.lock_opted_out_lead();

revoke all on function public.lock_contact(uuid, text), public.try_share_contact(uuid, text), public.lock_new_suppression(), public.lock_opted_out_lead() from public, anon, authenticated;
