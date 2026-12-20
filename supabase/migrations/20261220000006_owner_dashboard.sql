-- LeadRevive AI: the platform owner's private dashboard (T30, approved by the owner on 20 Dec 2026).
--
--  * Who: only user ids in private.platform_owners. The table starts EMPTY, so nobody gets in until the
--    owner is added by hand in the SQL editor. The `private` schema isn't served by the API at all.
--  * What: the dealers' business names, plans and COUNTS, for running and billing the service. Never a
--    customer's name, contact details, message or notes, and nothing about how well a dealer performs.
--  * Money: active subscriptions are valued at list price until billing is connected; never called income.
--  * last_active is any change in the business's account, including a new enquiry, not proof someone logged in.
--  * Read-only apart from marking a business as a test. Before this page ever shows customer data, moves money
--    or changes a dealer's account, it must also require multi-factor sign-in (agreed with ChatGPT).
create schema private;
revoke all on schema private from public, anon, authenticated;
create table private.platform_owners (
  user_id  uuid primary key,
  added_at timestamptz not null default now()
);
alter table private.platform_owners enable row level security; -- no policies: nobody reads it through the API
revoke all on private.platform_owners from public, anon, authenticated;

-- Our own test businesses, left out of every total. Users can't set it (they may only update name and hours).
alter table public.workspaces add column is_test boolean not null default false;

create function public.is_platform_owner() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null and exists (select 1 from private.platform_owners o where o.user_id = auth.uid());
$$;

create function public.owner_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  month_start date := date_trunc('month', now() at time zone 'Europe/London')::date;
  result jsonb;
begin
  if not public.is_platform_owner() then
    raise exception 'You don''t have access to this page' using errcode = 'insufficient_privilege';
  end if;
  with b as (
    select w.id, w.name, w.division, w.tier, w.is_test, w.created_at,
           p.price_pence as list_pence, p.enquiries_per_month as enquiry_limit,
           s.status as subscription,
           (select count(*) from public.members m where m.workspace_id = w.id) as team,
           (select count(*) from public.leads l where l.workspace_id = w.id) as enquiries,
           (select count(*) from public.leads l where l.workspace_id = w.id and l.created_at >= now() - interval '30 days') as enquiries_30d,
           coalesce((select u.enquiries_used from public.usage_periods u where u.workspace_id = w.id and u.period_start = month_start), 0) as drafted_this_month,
           greatest(w.created_at,
             (select max(l.updated_at) from public.leads l where l.workspace_id = w.id),
             (select max(e.created_at) from public.lead_events e where e.workspace_id = w.id),
             (select max(m.created_at) from public.messages m where m.workspace_id = w.id)) as last_active
      from public.workspaces w
      join public.plans p on p.division = w.division and p.tier = w.tier
      left join public.subscriptions s on s.workspace_id = w.id),
  real as (select * from b where not is_test)
  select jsonb_build_object(
    'produced_at', now(),
    'totals', (select jsonb_build_object(
        'dealers', count(*),
        'new_this_month', count(*) filter (where (created_at at time zone 'Europe/London')::date >= month_start),
        'active_7d', count(*) filter (where last_active >= now() - interval '7 days' and enquiries > 0),
        'paying', count(*) filter (where subscription = 'active'),
        'trialing', count(*) filter (where subscription = 'trialing'),
        'past_due', count(*) filter (where subscription = 'past_due'),
        'paying_pence', coalesce(sum(list_pence) filter (where subscription = 'active'), 0),
        'list_pence', coalesce(sum(list_pence), 0),
        'enquiries_30d', coalesce(sum(enquiries_30d), 0)) from real),
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
        'joined', (select count(*) from real r where date_trunc('month', r.created_at at time zone 'Europe/London') = m)) order by m)
        from generate_series(month_start::timestamp - interval '5 months', month_start::timestamp, interval '1 month') m),
    'by_plan', (select coalesce(jsonb_agg(to_jsonb(x) order by x.division, x.list_pence), '[]'::jsonb) from (
        select division, tier, list_pence, count(*) as dealers from real group by division, tier, list_pence) x),
    'businesses', (select coalesce(jsonb_agg(to_jsonb(b) order by b.is_test, b.created_at desc, b.id), '[]'::jsonb) from b),
    'database_bytes', pg_database_size(current_database())
  ) into result;
  return result;
end $$;

create function public.set_test_business(p_workspace uuid, p_is_test boolean) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if not public.is_platform_owner() then
    raise exception 'You don''t have access to this page' using errcode = 'insufficient_privilege';
  end if;
  update public.workspaces set is_test = coalesce(p_is_test, false) where id = p_workspace;
  if not found then
    raise exception 'That business couldn''t be found' using errcode = 'no_data_found';
  end if;
end $$;

revoke all on function public.is_platform_owner(), public.owner_dashboard(), public.set_test_business(uuid, boolean) from public, anon;
grant execute on function public.is_platform_owner(), public.owner_dashboard(), public.set_test_business(uuid, boolean) to authenticated;
