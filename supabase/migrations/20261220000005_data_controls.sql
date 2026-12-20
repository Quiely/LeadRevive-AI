-- LeadRevive AI: export and delete personal data (T34). Needed before any real customer data:
-- dealers must be able to answer access and deletion requests, and to leave with their data.
--
--  * Customer = the enquiries a person has looked at and chosen: this one, plus any others with the same
--    email or phone (within the same agency client). A shared address can belong to two people, so others
--    are never included automatically, and the request is refused if the choice no longer matches.
--  * Owners and admins only; a whole business is owner only.
--  * Deleting is permanent and removes messages, notes, contact log, tasks, appointments and history.
--    What stays: a one-way hash on the opt-out list (so an opt-out still holds), the anonymous usage
--    count, and an audit entry with the enquiry's random id, never the person's details.
-- SECURITY DEFINER so the action is always logged; each function checks the caller's role itself.

-- Is this address on the opt-out list for this client? Same rule as guard_message().
create function public.is_suppressed(p_workspace uuid, p_client uuid, p_email text, p_phone text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.suppressions s
    where s.workspace_id = p_workspace and (s.client_id is null or s.client_id is not distinct from p_client)
      and s.contact_sha256 in (public.contact_sha256(p_email), public.contact_sha256(p_phone)));
$$;

-- Checks the chosen enquiries: the caller's role, that the main one is included, and that each of the others
-- still shares its email or phone and client. Internal: never callable by the app.
create function public.check_customer_choice(p_workspace uuid, p_lead uuid, p_leads uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  chosen uuid[];
begin
  if not public.has_role(p_workspace, array['owner', 'admin']::public.member_role[]) then
    raise exception 'Only an owner or admin can export or delete customer data' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.leads where workspace_id = p_workspace and id = p_lead) then
    raise exception 'That lead couldn''t be found' using errcode = 'no_data_found';
  end if;
  select array_agg(distinct x) into chosen from unnest(p_leads) x;
  if chosen is null or not (p_lead = any (chosen)) or cardinality(chosen) <> (
       select count(*) from public.leads l, public.leads this
        where this.id = p_lead and l.workspace_id = p_workspace and l.id = any (chosen)
          and l.client_id is not distinct from this.client_id
          and (l.id = this.id or lower(l.email) = lower(this.email) or l.phone_e164 = this.phone_e164)) then
    raise exception 'These enquiries have changed since you looked. Please check the list and try again' using errcode = 'check_violation';
  end if;
  return chosen;
end $$;

-- Everything held about the customer. Staff ids and internal columns are left out.
create function public.customer_data(p_workspace uuid, p_lead uuid, p_leads uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  ids    uuid[];
  result jsonb;
begin
  ids := public.check_customer_choice(p_workspace, p_lead, p_leads);
  select jsonb_build_object(
    'business', (select w.name from public.workspaces w where w.id = p_workspace),
    'exported_at', now(),
    'enquiries', jsonb_agg(jsonb_build_object(
      'enquiry', to_jsonb(l) - array['workspace_id', 'client_id', 'assigned_member_id', 'enquiry_price_at', 'price_set_at'],
      'on_opt_out_list', public.is_suppressed(p_workspace, l.client_id, l.email, l.phone_e164),
      'messages', (select coalesce(jsonb_agg(jsonb_build_object('direction', m.direction, 'channel', m.channel, 'recipient', m.recipient,
            'status', m.status, 'body', m.body, 'created_at', m.created_at, 'approved_at', m.approved_at, 'sent_at', m.sent_at)
            order by m.created_at, m.id), '[]'::jsonb) from public.messages m where m.workspace_id = p_workspace and m.lead_id = l.id),
      'contact_log', (select coalesce(jsonb_agg(jsonb_build_object('direction', e.direction, 'channel', e.channel, 'note', e.note,
            'occurred_at', e.occurred_at) order by e.occurred_at, e.id), '[]'::jsonb)
            from public.lead_events e where e.workspace_id = p_workspace and e.lead_id = l.id),
      'follow_ups', (select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'due_on', t.due_on, 'state', t.state)
            order by t.due_on, t.id), '[]'::jsonb) from public.tasks t where t.workspace_id = p_workspace and t.lead_id = l.id),
      'appointments', (select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'starts_at', a.starts_at,
            'cancelled_at', a.cancelled_at, 'outcome', a.outcome) order by a.starts_at, a.id), '[]'::jsonb)
            from public.appointments a where a.workspace_id = p_workspace and a.lead_id = l.id),
      'status_history', (select coalesce(jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status, 'at', h.changed_at)
            order by h.id), '[]'::jsonb) from public.lead_status_history h where h.workspace_id = p_workspace and h.lead_id = l.id)
    ) order by l.received_at, l.id)) into result
    from public.leads l where l.workspace_id = p_workspace and l.id = any (ids);
  insert into public.audit_log (workspace_id, actor_id, action, target_table, target_id, details)
  values (p_workspace, auth.uid(), 'export', 'leads', p_lead::text, jsonb_build_object('enquiries', cardinality(ids)));
  return result;
end $$;

-- Other enquiries with this person's email or phone, for someone to look at and choose from.
create function public.related_enquiries(p_workspace uuid, p_lead uuid)
returns table (id uuid, name text, email text, phone_e164 text, interest text, received_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_role(p_workspace, array['owner', 'admin']::public.member_role[]) then
    raise exception 'Only an owner or admin can do that' using errcode = 'insufficient_privilege';
  end if;
  return query
    select l.id, l.name, l.email, l.phone_e164,
           coalesce(l.details ->> 'vehicle', l.details ->> 'property', l.details ->> 'campaign'), l.received_at
      from public.leads l join public.leads this on this.workspace_id = p_workspace and this.id = p_lead
     where l.workspace_id = p_workspace and l.id <> this.id and l.client_id is not distinct from this.client_id
       and (lower(l.email) = lower(this.email) or l.phone_e164 = this.phone_e164)
     order by l.received_at desc, l.id;
end $$;

-- Permanently deletes the customer. p_stop_contact also records an opt-out first. Returns how many
-- enquiries went. People who had already opted out always stay on the opt-out list.
create function public.delete_customer(p_workspace uuid, p_lead uuid, p_leads uuid[], p_stop_contact boolean) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  ids uuid[];
begin
  ids := public.check_customer_choice(p_workspace, p_lead, p_leads);
  insert into public.suppressions (workspace_id, client_id, contact_sha256)
  select distinct p_workspace, l.client_id, public.contact_sha256(c.address)
    from public.leads l cross join lateral (values (l.email), (l.phone_e164)) as c(address)
   where l.workspace_id = p_workspace and l.id = any (ids) and c.address is not null
     and (coalesce(p_stop_contact, false) or l.opted_out_at is not null)
  on conflict do nothing;
  delete from public.leads where workspace_id = p_workspace and id = any (ids);
  return cardinality(ids);
end $$;

-- Every deletion is logged, however it's done (the enquiry's id only).
create trigger leads_audit_delete after delete on public.leads
  for each row execute function public.audit_change();

-- Everything a business holds, for leaving or keeping a copy. Owner only.
create function public.business_data(p_workspace uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  result jsonb;
begin
  if not public.has_role(p_workspace, array['owner']::public.member_role[]) then
    raise exception 'Only the owner can export the whole business' using errcode = 'insufficient_privilege';
  end if;
  select jsonb_build_object('exported_at', now(), 'business', to_jsonb(w),
    'clients', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.id), '[]'::jsonb) from public.clients x where x.workspace_id = w.id),
    'enquiries', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id'
        || jsonb_build_object('on_opt_out_list', public.is_suppressed(w.id, x.client_id, x.email, x.phone_e164))
        order by x.received_at, x.id), '[]'::jsonb) from public.leads x where x.workspace_id = w.id),
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.created_at, x.id), '[]'::jsonb) from public.messages x where x.workspace_id = w.id),
    'contact_log', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.occurred_at, x.id), '[]'::jsonb) from public.lead_events x where x.workspace_id = w.id),
    'follow_ups', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.due_on, x.id), '[]'::jsonb) from public.tasks x where x.workspace_id = w.id),
    'appointments', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.starts_at, x.id), '[]'::jsonb) from public.appointments x where x.workspace_id = w.id),
    'status_history', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.id), '[]'::jsonb) from public.lead_status_history x where x.workspace_id = w.id),
    'templates', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.name, x.id), '[]'::jsonb) from public.templates x where x.workspace_id = w.id),
    'opt_out_hashes', (select coalesce(jsonb_agg(jsonb_build_object('contact_sha256', x.contact_sha256, 'client_id', x.client_id, 'created_at', x.created_at) order by x.created_at, x.id), '[]'::jsonb) from public.suppressions x where x.workspace_id = w.id),
    'team', (select coalesce(jsonb_agg(jsonb_build_object('user_id', x.user_id, 'role', x.role, 'joined', x.created_at) order by x.created_at, x.id), '[]'::jsonb) from public.members x where x.workspace_id = w.id),
    'activity_log', (select coalesce(jsonb_agg(to_jsonb(x) - 'workspace_id' order by x.id), '[]'::jsonb) from public.audit_log x where x.workspace_id = w.id)
  ) into result from public.workspaces w where w.id = p_workspace;
  insert into public.audit_log (workspace_id, actor_id, action, target_table, target_id)
  values (p_workspace, auth.uid(), 'export', 'workspaces', p_workspace::text);
  return result;
end $$;

-- Deletes a business and everything in it, opt-out list and logs included. Owner only, and the caller
-- must give the exact name, so a stray click or a wrong id can't do it.
create function public.delete_business(p_workspace uuid, p_confirm_name text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  actual text;
begin
  if not public.has_role(p_workspace, array['owner']::public.member_role[]) then
    raise exception 'Only the owner can delete the business' using errcode = 'insufficient_privilege';
  end if;
  select w.name into actual from public.workspaces w where w.id = p_workspace for update;
  if p_confirm_name is null or trim(p_confirm_name) <> trim(actual) then
    raise exception 'Please type the business name exactly to confirm' using errcode = 'check_violation';
  end if;
  delete from public.leads where workspace_id = p_workspace; -- before its clients (on delete restrict)
  delete from public.workspaces where id = p_workspace;
end $$;

revoke all on function public.check_customer_choice(uuid, uuid, uuid[]), public.is_suppressed(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.customer_data(uuid, uuid, uuid[]), public.related_enquiries(uuid, uuid),
  public.delete_customer(uuid, uuid, uuid[], boolean), public.business_data(uuid), public.delete_business(uuid, text) from public, anon;
grant execute on function public.customer_data(uuid, uuid, uuid[]), public.related_enquiries(uuid, uuid),
  public.delete_customer(uuid, uuid, uuid[], boolean), public.business_data(uuid), public.delete_business(uuid, text) to authenticated;
