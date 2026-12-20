-- LeadRevive AI: who is interested in which car (ChatGPT's #3 pick, 20 Dec 2026). Read-only.
--
-- Vehicle facts live on the lead: stock_ref, and details.vehicle / registration / askingPrice. This groups
-- open enquiries that are about the same car:
--   registration (surest) > stock reference > the vehicle's name.
-- A stock reference seen with exactly one registration counts as that car, so "DEMO-101" and "AB12 CDE"
-- meet. Name matches may be two similar cars, so matched_by tells the screen to say so.
-- Placeholders ("UNKNOWN", "N/A") never match, and name-only groups show no shared price: they may be
-- different cars at different prices (ChatGPT review).
-- Won, lost and opted-out people are never listed. "sold" = an enquiry for this exact car was won.
-- Security invoker: the caller's RLS decides which leads they can see.
-- Asking prices: the car's current price is the one entered most recently on any of its enquiries, and each
-- enquiry remembers the price when it came in, so the screen can say "down £3,000 since they enquired".
-- Both columns are server-set. A change within ten minutes of the first price is treated as a typo correction.
-- A new lead's price counts from when the enquiry arrived, so pasting in an old email can't undo a newer price.
alter table public.leads
  add column price_set_at     timestamptz,
  add column enquiry_price    text,
  add column enquiry_price_at timestamptz;

create function public.track_asking_price() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  price text := nullif(trim(new.details ->> 'askingPrice'), '');
begin
  if tg_op = 'INSERT' then
    new.price_set_at := case when price is not null then new.received_at end;
    new.enquiry_price := price;
    new.enquiry_price_at := case when price is not null then now() end;
    return new;
  end if;
  new.price_set_at := old.price_set_at;
  new.enquiry_price := old.enquiry_price;
  new.enquiry_price_at := old.enquiry_price_at;
  if price is distinct from nullif(trim(old.details ->> 'askingPrice'), '') then
    new.price_set_at := case when price is not null then now() end;
    if price is not null and (old.enquiry_price is null or now() - old.enquiry_price_at < interval '10 minutes') then
      new.enquiry_price := price;
      new.enquiry_price_at := coalesce(old.enquiry_price_at, now());
    end if;
  end if;
  return new;
end $$;

update public.leads set price_set_at = received_at, enquiry_price = nullif(trim(details ->> 'askingPrice'), ''), enquiry_price_at = now()
 where nullif(trim(details ->> 'askingPrice'), '') is not null;

create trigger leads_track_price before insert or update on public.leads
  for each row execute function public.track_asking_price();

create function public.vehicles_of_interest(p_workspace uuid)
returns table (key text, matched_by text, vehicle text, stock_ref text, registration text,
               asking_price text, sold boolean, lead_ids uuid[], enquiry_prices jsonb)
language sql stable security invoker set search_path = public, pg_temp as $$
  with l as (
         select le.id, le.status, le.opted_out_at, le.received_at,
                substring(upper(regexp_replace(coalesce(le.details ->> 'registration', ''), '[^A-Za-z0-9]', '', 'g'))
                          from '^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{2,8}$') as reg,
                substring(upper(regexp_replace(coalesce(le.stock_ref, ''), '\s', '', 'g'))
                          from '^(?!(?:N/?A|NONE|NIL|UNKNOWN|TB[ACD]|-+|NOTKNOWN|NOTSUPPLIED)$).+$') as stock,
                nullif(trim(le.stock_ref), '') as stock_shown,
                nullif(trim(regexp_replace(coalesce(le.details ->> 'vehicle', ''), '\s+', ' ', 'g')), '') as name,
                nullif(trim(le.details ->> 'askingPrice'), '') as price, le.price_set_at, le.enquiry_price
           from public.leads le where le.workspace_id = p_workspace),
       links as (
         select stock, min(reg) as reg from l where stock is not null and reg is not null
          group by stock having count(distinct reg) = 1),
       keyed as (
         select l.*, coalesce('registration:' || coalesce(l.reg, links.reg), 'stock:' || l.stock, 'name:' || lower(l.name)) as key
           from l left join links on links.stock = l.stock)
  select k.key, split_part(k.key, ':', 1),
         (array_agg(k.name order by k.received_at desc, k.id) filter (where k.name is not null))[1],
         (array_agg(k.stock_shown order by k.received_at desc, k.id) filter (where k.stock_shown is not null))[1],
         max(k.reg),
         case when k.key not like 'name:%' then
           (array_agg(k.price order by k.price_set_at desc, k.received_at desc, k.id) filter (where k.price is not null))[1] end,
         bool_or(k.status = 'won') and k.key not like 'name:%',
         array_agg(k.id order by k.received_at, k.id) filter (where k.opted_out_at is null and k.status not in ('won', 'lost')),
         coalesce(jsonb_object_agg(k.id, k.enquiry_price) filter (where k.enquiry_price is not null and k.key not like 'name:%'
             and k.opted_out_at is null and k.status not in ('won', 'lost')), '{}'::jsonb)
    from keyed k
   where k.key is not null
   group by k.key
  having count(*) filter (where k.opted_out_at is null and k.status not in ('won', 'lost')) > 0
   order by count(*) filter (where k.opted_out_at is null and k.status not in ('won', 'lost')) desc, k.key;
$$;
revoke all on function public.track_asking_price() from public, anon, authenticated;
revoke all on function public.vehicles_of_interest(uuid) from public, anon;
grant execute on function public.vehicles_of_interest(uuid) to authenticated;

-- Duplicate imports: a stock or listing reference belongs to the car, so several buyers share it. Only the
-- same person with the same reference is a duplicate (before this, the second buyer was refused).
drop index public.leads_external_ref_uidx;
-- Email and phone are checked separately, so adding an email the second time doesn't slip past.
create unique index leads_external_ref_email_uidx on public.leads (workspace_id, client_id, source, external_ref, lower(email))
  nulls not distinct where external_ref is not null and email is not null;
create unique index leads_external_ref_phone_uidx on public.leads (workspace_id, client_id, source, external_ref, phone_e164)
  nulls not distinct where external_ref is not null and phone_e164 is not null;
create unique index leads_external_ref_uidx on public.leads (workspace_id, client_id, source, external_ref)
  nulls not distinct where external_ref is not null and email is null and phone_e164 is null;
