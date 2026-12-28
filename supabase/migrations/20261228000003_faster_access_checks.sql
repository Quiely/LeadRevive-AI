-- Same access rules, checked once per query instead of once per row.
-- Every rule below keeps its original per-row check as the fallback, so nobody sees more or less than before.
-- Rules for adding records, and what an updated record may become, are unchanged.

-- Businesses where the signed-in user can see every record: they are an owner or admin, or it isn't an
-- agency and has no clients to divide work between (so every enquiry has no client).
create function public.my_open_workspaces() returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(m.workspace_id), '{}')
    from public.members m
    join public.workspaces w on w.id = m.workspace_id
   where m.user_id = auth.uid()
     and (m.role in ('owner', 'admin')
          or (w.division <> 'partners'
              and not exists (select 1 from public.clients c where c.workspace_id = w.id)));
$$;
revoke all on function public.my_open_workspaces() from public, anon;
grant execute on function public.my_open_workspaces() to authenticated;

alter policy leads_read on public.leads
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_client(workspace_id, client_id));
alter policy leads_update on public.leads
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_client(workspace_id, client_id));

alter policy history_read on public.lead_status_history
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_lead(workspace_id, lead_id));
alter policy messages_read on public.messages
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_lead(workspace_id, lead_id));
alter policy lead_events_read on public.lead_events
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_lead(workspace_id, lead_id));
alter policy tasks_read on public.tasks
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_lead(workspace_id, lead_id));
alter policy tasks_write on public.tasks
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_lead(workspace_id, lead_id));
alter policy appointments_read on public.appointments
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_lead(workspace_id, lead_id));
alter policy appointments_write on public.appointments
  using (workspace_id = any ((select public.my_open_workspaces())::uuid[]) or public.can_see_lead(workspace_id, lead_id));

-- The inbox reads one business's enquiries newest first.
create index leads_inbox_idx on public.leads (workspace_id, received_at desc, id);
