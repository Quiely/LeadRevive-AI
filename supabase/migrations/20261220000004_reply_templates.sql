-- LeadRevive AI: dealer-editable reply templates (ChatGPT's #5 pick, 20 Dec 2026).
--
-- Starter replies live in the app (src/shared/starters.ts) and every plan can use them. Growth and Pro can
-- save their own version of a starter (starter_key set) or a brand-new template (starter_key null);
-- deleting the row goes back to the original. Templates only ever make DRAFTS: a person still approves,
-- and the app always adds the opt-out line itself.
alter table public.templates
  add column starter_key text check (starter_key is null or starter_key ~ '^[a-z_]{1,40}$');
create unique index templates_starter_uidx on public.templates (workspace_id, starter_key) where starter_key is not null;

-- Server-side rules: only known placeholders, sensible sizes, honest authorship.
create function public.guard_template() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.name := trim(new.name);
  if auth.uid() is not null then
    new.created_by := case when tg_op = 'INSERT' then auth.uid() else old.created_by end;
  end if;
  if tg_op = 'UPDATE' then
    new.starter_key := old.starter_key;
  end if;
  if char_length(trim(new.body)) = 0 then
    raise exception 'Please write the reply first' using errcode = 'check_violation';
  end if;
  if char_length(new.body) > 4000 then
    raise exception 'Please keep the reply under 4,000 characters' using errcode = 'check_violation';
  end if;
  if regexp_replace(new.body, '\{(first_name|interest|business)\}', '', 'g') ~ '[{}]' then
    raise exception 'Please use only the placeholders {first_name}, {interest} and {business}' using errcode = 'check_violation';
  end if;
  -- Only count for people allowed to write here: anyone else gets the plain RLS refusal, which says
  -- nothing about the other business (ChatGPT review).
  if tg_op = 'INSERT' and (auth.uid() is null
     or public.has_role(new.workspace_id, array['owner', 'admin']::public.member_role[])) then
    perform 1 from public.workspaces where id = new.workspace_id for update; -- one at a time per workspace
    if (select count(*) from public.templates where workspace_id = new.workspace_id) >= 50 then
      raise exception 'You can save up to 50 templates' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger templates_guard before insert or update on public.templates
  for each row execute function public.guard_template();

-- Templates speak for the whole business, so owners and admins write them; everyone in the team can use them.
-- Deleting is never blocked by plan, so a downgraded business can still tidy up.
drop policy templates_write on public.templates;
create policy templates_add on public.templates for insert to authenticated
  with check (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[])
              and public.can_use_feature(workspace_id, 'custom_templates'));
create policy templates_change on public.templates for update to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]))
  with check (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[])
              and public.can_use_feature(workspace_id, 'custom_templates'));
create policy templates_remove on public.templates for delete to authenticated
  using (public.has_role(workspace_id, array['owner', 'admin']::public.member_role[]));

-- A reply with an unfinished [note] can't be approved, whatever the screen does.
create function public.guard_unfinished_notes() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.direction = 'outbound' and new.status = 'approved'
     and (tg_op = 'INSERT' or old.status is distinct from 'approved') and new.body ~ '\[[^\[\]]+\]' then
    raise exception 'Please finish the [notes] in square brackets before approving' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger messages_notes_guard before insert or update on public.messages
  for each row execute function public.guard_unfinished_notes();

revoke all on function public.guard_template(), public.guard_unfinished_notes() from public, anon, authenticated;
