-- A plan's features stop when its subscription does (T21).
-- Before this, access depended only on the tier, so a cancelled customer kept every paid feature.
-- Reading, exporting, deleting and opting people out never depend on payment, so customers keep control of their data.
begin;

-- No subscription row = the free pilot. Remove that line once billing is live.
create function private.plan_is_live(ws uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select case s.status
      when 'active'    then true  -- a late payment message must never lock out someone who has paid
      when 'trialing'  then s.current_period_end is null or now() < s.current_period_end
      when 'past_due'  then now() < coalesce(s.current_period_end, s.updated_at) + interval '14 days'
      when 'cancelled' then s.current_period_end is not null and now() < s.current_period_end
      else false
    end
    from public.subscriptions s where s.workspace_id = ws), true);
$$;
revoke all on function private.plan_is_live(uuid) from public, anon, authenticated;

create or replace function public.can_use_feature(ws uuid, feat text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_member(ws) and private.plan_is_live(ws) and exists (
    select 1 from public.workspaces w
    join public.plan_features f on f.division = w.division and f.tier = w.tier
    where w.id = ws and f.feature = feat);
$$;

commit;
