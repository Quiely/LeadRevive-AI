-- LeadRevive AI: owners and admins add their own staff (T52, launch blocker 6).
--  * An invitation belongs to an email address. Only someone signed in with that address can see or accept it;
--    sign-in proves the address with an emailed code. Knowing the invitation's id isn't enough.
--  * Nobody joins a business without accepting. Adding a member directly from the app is no longer allowed.
--  * LeadRevive sends no email. The owner tells the person to sign in.
--  * Removing someone, or leaving, takes effect on their next request, because every rule reads members.
-- Doesn't depend on any migration that isn't live yet.
begin;

create table private.staff_invites (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email        text not null check (email = lower(trim(email)) and char_length(email) <= 320),
  role         public.member_role not null check (role <> 'owner'),
  invited_by   uuid not null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '14 days',
  unique (workspace_id, email)
);
create index staff_invites_email_idx on private.staff_invites (email);
alter table private.staff_invites enable row level security;
revoke all on private.staff_invites from public, anon, authenticated;

-- So colleagues can recognise each other. Taken from the person's own sign-in, never typed in by anyone.
alter table public.members add column email text;
create function public.set_member_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null then
    if tg_op = 'UPDATE' then
      new.email := old.email;
    else
      new.email := case when new.user_id = auth.uid() then nullif(lower(trim(auth.jwt() ->> 'email')), '') end;
    end if;
  end if;
  return new;
end $$;
create trigger members_email before insert or update on public.members
  for each row execute function public.set_member_email();

-- Owners and admins still change roles and remove people, but can't add anyone who hasn't accepted.
drop policy members_manage on public.members;
create policy members_change on public.members for update to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]) and role <> 'owner')
  with check (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]) and role <> 'owner');
create policy members_remove on public.members for delete to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]) and role <> 'owner');

create function private.need_team_manager(p_workspace uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.has_role(p_workspace, array['owner', 'admin']::public.member_role[]) then
    raise exception 'Only an owner or admin can manage the team' using errcode = 'insufficient_privilege';
  end if;
end $$;

create function public.team(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  manager boolean := public.has_role(p_workspace, array['owner', 'admin']::public.member_role[]);
begin
  if auth.uid() is null or not public.is_member(p_workspace) then
    raise exception 'You don''t have access to this business' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'manage', manager,
    'people', (select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'joined', m.created_at, 'you', m.user_id = auth.uid(),
                 'email', coalesce(m.email, case when m.user_id = auth.uid() then lower(auth.jwt() ->> 'email') end)) order by m.role, m.created_at, m.id)
                 from public.members m where m.workspace_id = p_workspace),
    'invites', case when manager then (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role,
                 'expires', i.expires_at, 'expired', i.expires_at <= now()) order by i.created_at, i.id), '[]')
                 from private.staff_invites i where i.workspace_id = p_workspace) else '[]'::jsonb end);
end $$;

create function public.invite_staff(p_workspace uuid, p_email text, p_role text) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  address text := lower(trim(coalesce(p_email, '')));
begin
  perform private.need_team_manager(p_workspace);
  if address !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(address) > 320 then
    raise exception 'Please enter a full email address' using errcode = 'check_violation';
  end if;
  if p_role is null or p_role not in ('agent', 'admin') then
    raise exception 'Please choose sales staff or an admin' using errcode = 'check_violation';
  end if;
  -- One change to this team at a time, so two people inviting together can't pass the limit.
  perform pg_advisory_xact_lock(hashtextextended('team:' || p_workspace::text, 0));
  if address = lower(auth.jwt() ->> 'email')
     or exists (select 1 from public.members where workspace_id = p_workspace and email = address) then
    raise exception 'That person is already on your team' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.members where workspace_id = p_workspace)
     + (select count(*) from private.staff_invites where workspace_id = p_workspace and email <> address) >= 25 then
    raise exception 'Your team is limited to 25 people, counting open invitations. Contact us if you need more'
      using errcode = 'check_violation';
  end if;
  insert into private.staff_invites (workspace_id, email, role, invited_by) values (p_workspace, address, p_role::public.member_role, auth.uid())
  on conflict (workspace_id, email) do update
    set role = excluded.role, invited_by = excluded.invited_by, created_at = now(), expires_at = excluded.expires_at;
end $$;

create function public.cancel_invite(p_workspace uuid, p_invite uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform private.need_team_manager(p_workspace);
  delete from private.staff_invites where id = p_invite and workspace_id = p_workspace;
  if not found then
    raise exception 'That invitation is no longer available' using errcode = 'no_data_found';
  end if;
end $$;

create function public.my_invitations() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'business', w.name, 'role', i.role) order by i.created_at, i.id), '[]')
    from private.staff_invites i join public.workspaces w on w.id = i.workspace_id
   where auth.uid() is not null and i.email = lower(trim(auth.jwt() ->> 'email')) and i.expires_at > now();
$$;

-- Returns the business joined, or null when declined.
create function public.answer_invitation(p_invite uuid, p_accept boolean) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  i private.staff_invites;
begin
  delete from private.staff_invites
   where id = p_invite and auth.uid() is not null and email = lower(trim(auth.jwt() ->> 'email')) and expires_at > now()
  returning * into i;
  if i.id is null then
    raise exception 'That invitation is no longer available. Ask for a new one' using errcode = 'no_data_found';
  end if;
  if not coalesce(p_accept, false) then
    return null;
  end if;
  insert into public.members (workspace_id, user_id, role) values (i.workspace_id, auth.uid(), i.role)
  on conflict (workspace_id, user_id) do nothing;
  return i.workspace_id;
end $$;

-- Remove a colleague, or leave. Their enquiries stay with the business.
create function public.remove_staff(p_workspace uuid, p_member uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  m public.members;
begin
  select * into m from public.members where id = p_member and workspace_id = p_workspace and public.is_member(p_workspace) for update;
  if m.user_id is distinct from auth.uid() or auth.uid() is null then
    perform private.need_team_manager(p_workspace);
  end if;
  if m.id is null then
    raise exception 'That person is no longer on your team' using errcode = 'no_data_found';
  end if;
  if m.role = 'owner' then
    raise exception 'The owner can''t be removed. Contact us to pass the business to someone else' using errcode = 'check_violation';
  end if;
  delete from public.members where id = m.id;
end $$;

revoke all on function private.need_team_manager(uuid), public.set_member_email() from public, anon, authenticated;
revoke all on function public.team(uuid), public.invite_staff(uuid, text, text), public.cancel_invite(uuid, uuid), public.my_invitations(),
  public.answer_invitation(uuid, boolean), public.remove_staff(uuid, uuid) from public, anon;
grant execute on function public.team(uuid), public.invite_staff(uuid, text, text), public.cancel_invite(uuid, uuid), public.my_invitations(),
  public.answer_invitation(uuid, boolean), public.remove_staff(uuid, uuid) to authenticated;

commit;
