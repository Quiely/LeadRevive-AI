-- LeadRevive marketplace: three divisions, nine experiences, four memberships, one account (T53).
-- Needs 20261222000001_owner_mfa.sql first: the owner's controls use private.require_verified_owner().
--
--  * Every table is private with no access for anyone. People reach them only through the functions below.
--  * The experience is worked out here from the price. Nothing a browser sends can choose it.
--  * Each experience stores only where it starts, so ranges can't overlap or leave gaps.
--  * Membership never affects browsing. It only decides what a seller can do.
--  * Buyers' details go to the listing's seller and nobody else, including the platform owner's figures.
--  * New and reworded listings wait for the owner's check before anyone sees them.
begin;

create table private.market_experiences (
  division  public.division not null,
  level     text not null check (level in ('select', 'prestige', 'signature')),
  name      text not null check (char_length(btrim(name)) between 3 and 40),
  starts_at bigint not null check (starts_at >= 0),
  theme     text not null check (theme in ('pearl', 'midnight', 'obsidian')),
  banner    text not null default '' check (char_length(banner) <= 160),
  available boolean not null default true,
  primary key (division, level),
  unique (division, starts_at),
  check ((level = 'select') = (starts_at = 0))
);
insert into private.market_experiences (division, level, name, starts_at, theme) values
  ('drive', 'select', 'Drive Select', 0, 'pearl'), ('drive', 'prestige', 'Drive Prestige', 25000, 'midnight'), ('drive', 'signature', 'Drive Signature', 100000, 'obsidian'),
  ('estates', 'select', 'Estates Select', 0, 'pearl'), ('estates', 'prestige', 'Estates Prestige', 500000, 'midnight'), ('estates', 'signature', 'Estates Signature', 2000000, 'obsidian'),
  ('partners', 'select', 'Partners Select', 0, 'pearl'), ('partners', 'prestige', 'Partners Prestige', 10000, 'midnight'), ('partners', 'signature', 'Partners Signature', 100000, 'obsidian');

create table private.market_memberships (
  tier        text primary key check (tier in ('free', 'essential', 'professional', 'elite')),
  position    integer not null unique,
  price_pence integer not null check (price_pence between 0 and 100000),
  listings    integer not null check (listings between 0 and 1000),
  check (tier <> 'free' or price_pence = 0)
);
insert into private.market_memberships values ('free', 0, 0, 0), ('essential', 1, 299, 3), ('professional', 2, 599, 15), ('elite', 3, 999, 50);

create table private.market_accounts (
  user_id     uuid primary key,
  name        text not null default '' check (char_length(name) <= 80),
  trade       boolean not null default false,
  tier        text not null default 'free' references private.market_memberships (tier),
  paid_until  timestamptz,
  -- What this person agreed to pay. Changing the advertised price never changes it. Null = nothing to pay.
  agreed_pence integer check (agreed_pence >= 0),
  preferred   jsonb not null default '{}',
  theme       text check (theme in ('pearl', 'midnight', 'obsidian')),
  created_at  timestamptz not null default now()
);

create table private.market_listings (
  id          uuid primary key default gen_random_uuid(),
  seller      uuid not null references private.market_accounts (user_id) on delete cascade,
  division    public.division not null,
  level       text check (level in ('select', 'prestige', 'signature')),  -- null = price not disclosed
  category    text not null,
  title       text not null check (char_length(btrim(title)) between 5 and 90),
  summary     text not null check (char_length(btrim(summary)) between 20 and 2000),
  area        text not null check (char_length(btrim(area)) between 2 and 60),
  price       bigint check (price between 1 and 1000000000),              -- whole pounds
  reference   text check (char_length(reference) <= 40),                  -- registration or address reference: never public
  status      text not null default 'pending' check (status in ('pending', 'live', 'sold', 'withdrawn', 'refused')),
  review_note text check (char_length(review_note) <= 300),
  featured    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint market_category check (category = any (case division
    when 'drive' then array['everyday', 'performance', 'premium', 'saloon', 'sports', 'supercar', 'hypercar', 'collectible']
    when 'estates' then array['apartment', 'house', 'investment', 'penthouse', 'mansion', 'estate', 'development']
    else array['small_business', 'freelance', 'startup', 'partnership', 'contract', 'acquisition', 'corporate'] end))
);
create index market_browse_idx on private.market_listings (division, level, created_at desc) where status = 'live';
create index market_seller_idx on private.market_listings (seller);
-- The same thing can't be advertised twice at once, by the same seller or (with a reference) by anyone.
create unique index market_no_repeat on private.market_listings
  (seller, division, lower(regexp_replace(title, '[^[:alnum:]]+', '', 'g')), lower(btrim(area))) where status in ('pending', 'live');
create unique index market_no_reference_repeat on private.market_listings
  (division, upper(regexp_replace(reference, '[^[:alnum:]]+', '', 'g')))
  where status in ('pending', 'live') and regexp_replace(reference, '[^[:alnum:]]+', '', 'g') <> '';

create table private.market_opens (
  listing_id uuid not null references private.market_listings (id) on delete cascade,
  day date not null, opens integer not null default 1, primary key (listing_id, day)
);
create table private.market_saved (
  user_id uuid not null references private.market_accounts (user_id) on delete cascade,
  listing_id uuid not null references private.market_listings (id) on delete cascade,
  saved_at timestamptz not null default now(), primary key (user_id, listing_id)
);
create index market_saved_listing_idx on private.market_saved (listing_id);
create table private.market_enquiries (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references private.market_listings (id) on delete cascade,
  buyer      uuid not null references private.market_accounts (user_id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 2 and 80),
  email      text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  phone      text check (char_length(phone) <= 30),
  message    text not null check (char_length(btrim(message)) between 10 and 2000),
  stage      text not null default 'new' check (stage in ('new', 'replied', 'visit', 'won', 'lost')),
  follow_up  date,
  seen_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (listing_id, buyer)
);
create index market_enquiries_buyer_idx on private.market_enquiries (buyer, created_at desc);
create table private.market_reports (
  listing_id uuid not null references private.market_listings (id) on delete cascade,
  reporter uuid not null references private.market_accounts (user_id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  created_at timestamptz not null default now(), primary key (listing_id, reporter)
);
create table private.market_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), actor uuid, action text not null, detail jsonb not null
);

do $$ declare t text; begin
  foreach t in array array['experiences', 'memberships', 'accounts', 'listings', 'opens', 'saved', 'enquiries', 'reports', 'audit'] loop
    execute format('alter table private.market_%s enable row level security', t);
    execute format('revoke all on private.market_%s from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------
create function private.market_level(d public.division, p bigint) returns text
language sql stable set search_path = '' as $$
  select e.level from private.market_experiences e where e.division = d and e.starts_at <= p order by e.starts_at desc limit 1;
$$;

create function private.market_guard_listing() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.level := private.market_level(new.division, new.price);   -- whatever was sent is ignored
  new.updated_at := now();
  -- Regulated investments need authorisation LeadRevive doesn't have.
  if new.division = 'partners' and (new.title || ' ' || new.summary) ~*
    '(guaranteed (return|profit|income)|crowd ?fund|collective investment|loan notes?|mini[- ]?bonds?|crypto|digital token|shares? (offer|for sale|available)|investment scheme|passive income|return on your investment)' then
    raise exception 'This reads like a financial investment. LeadRevive can''t advertise those' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger market_listing_guard before insert or update on private.market_listings
  for each row execute function private.market_guard_listing();

-- A membership that has run out counts as Free.
create function private.market_tier(u uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce((select a.tier from private.market_accounts a where a.user_id = u and (a.paid_until is null or a.paid_until > now())), 'free');
$$;

create function private.market_can(u uuid, needed text) returns boolean
language sql stable set search_path = '' as $$
  select (select position from private.market_memberships where tier = private.market_tier(u))
      >= (select position from private.market_memberships where tier = needed);
$$;

create function private.market_me() returns uuid
language plpgsql volatile set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first' using errcode = 'insufficient_privilege'; end if;
  insert into private.market_accounts (user_id) values (auth.uid()) on conflict do nothing;
  return auth.uid();
end $$;

-- What anyone may see. The seller's id, the reference and the review note are left out on purpose.
create view private.market_public as
  select l.id, l.division, l.level, l.category, l.title, l.summary, l.area, l.price, l.featured, l.created_at, l.seller,
         a.name as seller_name, a.trade
    from private.market_listings l
    join private.market_accounts a on a.user_id = l.seller
    left join private.market_experiences e on e.division = l.division and e.level = l.level
   where l.status = 'live' and coalesce(e.available, true)
     and a.tier <> 'free' and (a.paid_until is null or a.paid_until > now());
revoke all on private.market_public from public, anon, authenticated, service_role;

create function private.market_card(l private.market_public) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'division', l.division, 'level', l.level, 'category', l.category, 'title', l.title, 'summary', l.summary,
    'area', l.area, 'price', l.price, 'featured', l.featured, 'listed_at', l.created_at, 'seller', l.seller_name, 'trade', l.trade);
$$;

-- ---------------------------------------------------------------------------
-- Browsing: open to everyone
-- ---------------------------------------------------------------------------
create function public.market_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'experiences', (select jsonb_agg(jsonb_build_object('division', e.division, 'level', e.level, 'name', e.name, 'from', e.starts_at,
        'below', (select min(n.starts_at) from private.market_experiences n where n.division = e.division and n.starts_at > e.starts_at),
        'theme', e.theme, 'banner', e.banner, 'available', e.available,
        'listings', (select count(*) from private.market_public p where p.division = e.division and p.level = e.level)) order by e.division, e.starts_at)
      from private.market_experiences e),
    'undisclosed', (select coalesce(jsonb_object_agg(x.division, x.n), '{}') from (select p.division, count(*) n from private.market_public p where p.level is null group by 1) x),
    'memberships', (select jsonb_agg(jsonb_build_object('tier', m.tier, 'pence', m.price_pence, 'listings', m.listings) order by m.position) from private.market_memberships m));
$$;

-- p_level: an experience, 'undisclosed', or 'all' when someone explicitly asks to see everything.
create function public.market_browse(p_division public.division, p_level text, p_search text default '', p_category text default '',
  p_min bigint default null, p_max bigint default null, p_sort text default 'featured', p_page integer default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  words text := lower(left(btrim(coalesce(p_search, '')), 80));
  page  integer := least(greatest(coalesce(p_page, 1), 1), 500);
begin
  if p_division is null or p_level is null or p_level not in ('select', 'prestige', 'signature', 'undisclosed', 'all') then
    raise exception 'Choose an experience to browse' using errcode = 'check_violation';
  end if;
  return (
    with found as materialized (
      select p as card, p.featured, p.price, p.created_at, p.id from private.market_public p
       where p.division = p_division
         and (p_level = 'all' or (p_level = 'undisclosed' and p.level is null) or p.level = p_level)
         and (coalesce(p_category, '') = '' or p.category = p_category)
         and (p_min is null or p.price >= p_min) and (p_max is null or p.price <= p_max)
         and not exists (select 1 from regexp_split_to_table(words, '\s+') w
                          where position(w in lower(p.title || ' ' || p.summary || ' ' || p.area)) = 0)
    ), shown as (
      select card, row_number() over (order by
        case when p_sort = 'low' then price end asc nulls last, case when p_sort = 'high' then price end desc nulls last,
        case when coalesce(p_sort, 'featured') = 'featured' then featured end desc nulls last, created_at desc, id) n from found)
    select jsonb_build_object('total', (select count(*) from found), 'page', page, 'size', 24,
      'items', coalesce((select jsonb_agg(private.market_card(card) order by n) from shown where n > (page - 1) * 24 and n <= page * 24), '[]')));
end $$;

create function public.market_listing(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare l private.market_public;
begin
  select * into l from private.market_public where id = p_id;
  if l.id is null then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
  if l.seller is distinct from auth.uid() then
    insert into private.market_opens (listing_id, day) values (p_id, (now() at time zone 'Europe/London')::date)
      on conflict (listing_id, day) do update set opens = private.market_opens.opens + 1;
  end if;
  return jsonb_build_object('listing', private.market_card(l), 'mine', l.seller is not distinct from auth.uid(),
    'similar', coalesce((select jsonb_agg(private.market_card(s)) from (
      select * from private.market_public p where p.division = l.division and p.level is not distinct from l.level and p.id <> l.id
       order by p.category = l.category desc, abs(coalesce(p.price, 0) - coalesce(l.price, 0)), p.id limit 3) s), '[]'));
end $$;

-- ---------------------------------------------------------------------------
-- The customer's account
-- ---------------------------------------------------------------------------
create function public.market_account() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); t text := private.market_tier(me);
begin
  return (select jsonb_build_object('name', a.name, 'trade', a.trade, 'tier', t, 'paid_until', a.paid_until, 'agreed_pence', a.agreed_pence,
      'preferred', a.preferred, 'theme', a.theme,
      'allowance', (select listings from private.market_memberships where tier = t),
      'used', (select count(*) from private.market_listings l where l.seller = me and l.status in ('pending', 'live')),
      'unread', (select count(*) from private.market_enquiries e join private.market_listings l on l.id = e.listing_id where l.seller = me and e.seen_at is null),
      'saved', coalesce((select jsonb_agg(s.listing_id) from private.market_saved s where s.user_id = me), '[]'))
    from private.market_accounts a where a.user_id = me);
end $$;

create function public.market_save_account(p_name text, p_trade boolean, p_theme text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me();
begin
  if p_theme is not null and not private.market_can(me, 'elite') then
    raise exception 'Office themes come with Elite' using errcode = 'insufficient_privilege';
  end if;
  update private.market_accounts set name = btrim(coalesce(p_name, '')), trade = coalesce(p_trade, false), theme = p_theme where user_id = me;
end $$;

create function public.market_prefer(p_division public.division, p_level text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me();
begin
  if p_level not in ('select', 'prestige', 'signature') then raise exception 'Unknown experience' using errcode = 'check_violation'; end if;
  update private.market_accounts set preferred = preferred || jsonb_build_object(p_division::text, p_level) where user_id = me;
end $$;

create function public.market_save(p_id uuid, p_saved boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me();
begin
  if not p_saved then delete from private.market_saved where user_id = me and listing_id = p_id; return; end if;
  if not exists (select 1 from private.market_public where id = p_id) then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
  if (select count(*) from private.market_saved where user_id = me) >= 200 then
    raise exception 'You can save up to 200 listings' using errcode = 'program_limit_exceeded'; end if;
  insert into private.market_saved (user_id, listing_id) values (me, p_id) on conflict do nothing;
end $$;

create function public.market_saved_listings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.market_card(p) order by s.saved_at desc), '[]')
    from private.market_saved s join private.market_public p on p.id = s.listing_id where s.user_id = auth.uid();
$$;

-- Everything goes: listings, saved items, and enquiries both sent and received.
create function public.market_delete_account() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.market_accounts where user_id = private.market_me();
end $$;

-- ---------------------------------------------------------------------------
-- Selling
-- ---------------------------------------------------------------------------
create function private.market_room(me uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare allowed integer := (select listings from private.market_memberships where tier = private.market_tier(me));
begin
  perform pg_advisory_xact_lock(hashtextextended('market:' || me, 0));
  if allowed = 0 then raise exception 'Listing something needs an Essential, Professional or Elite membership' using errcode = 'insufficient_privilege'; end if;
  if (select count(*) from private.market_listings where seller = me and status in ('pending', 'live')) >= allowed then
    raise exception 'Your membership allows % listings at a time', allowed using errcode = 'program_limit_exceeded';
  end if;
end $$;

create function public.market_save_listing(p_id uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me  uuid := private.market_me();
  old private.market_listings;
  new_price bigint := (p ->> 'price')::bigint;
  saved private.market_listings;
begin
  if (select btrim(name) from private.market_accounts where user_id = me) = '' then
    raise exception 'Add the name buyers will see first' using errcode = 'check_violation'; end if;
  if p_id is null then
    perform private.market_room(me);
    insert into private.market_listings (seller, division, category, title, summary, area, price, reference)
    values (me, (p ->> 'division')::public.division, p ->> 'category', btrim(p ->> 'title'), btrim(p ->> 'summary'), btrim(p ->> 'area'), new_price, nullif(btrim(p ->> 'reference'), ''))
    returning * into saved;
  else
    select * into old from private.market_listings where id = p_id and seller = me for update;
    if old.id is null then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
    if old.status not in ('pending', 'live') then perform private.market_room(me); end if;
    -- A new price moves a live listing straight away. New words need checking again.
    update private.market_listings set category = p ->> 'category', title = btrim(p ->> 'title'), summary = btrim(p ->> 'summary'),
      area = btrim(p ->> 'area'), price = new_price, reference = nullif(btrim(p ->> 'reference'), ''),
      status = case when old.status = 'live' and (old.category, old.title, old.summary, old.area) = (p ->> 'category', btrim(p ->> 'title'), btrim(p ->> 'summary'), btrim(p ->> 'area'))
        then 'live' else 'pending' end
     where id = p_id returning * into saved;
  end if;
  return jsonb_build_object('id', saved.id, 'level', saved.level, 'status', saved.status);
end $$;

create function public.market_close_listing(p_id uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_status not in ('sold', 'withdrawn', 'deleted') then raise exception 'Unknown choice' using errcode = 'check_violation'; end if;
  if p_status = 'deleted' then delete from private.market_listings where id = p_id and seller = private.market_me();
  else update private.market_listings set status = p_status, featured = false where id = p_id and seller = private.market_me(); end if;
  if not found then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
end $$;

-- Figures need Professional; the price comparison needs Elite and at least five other sellers' listings to compare with.
create function public.market_my_listings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'division', l.division, 'level', l.level, 'category', l.category, 'title', l.title, 'summary', l.summary,
      'area', l.area, 'price', l.price, 'reference', l.reference, 'status', l.status, 'review_note', l.review_note, 'featured', l.featured, 'listed_at', l.created_at,
      'enquiries', (select count(*) from private.market_enquiries e where e.listing_id = l.id),
      'figures', case when private.market_can(auth.uid(), 'professional') then jsonb_build_object(
        'opens', (select coalesce(sum(o.opens), 0) from private.market_opens o where o.listing_id = l.id),
        'saves', (select count(*) from private.market_saved s where s.listing_id = l.id)) end,
      'market', case when private.market_can(auth.uid(), 'elite') then (
        select case when count(*) >= 5 then jsonb_build_object('compared', count(*), 'middle', round(percentile_cont(0.5) within group (order by p.price))) end
          from private.market_public p where p.division = l.division and p.level = l.level and p.seller <> l.seller) end)
      order by l.status in ('pending', 'live') desc, l.created_at desc), '[]')
    from private.market_listings l where l.seller = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Enquiries: private between one buyer and one seller
-- ---------------------------------------------------------------------------
create function public.market_enquire(p_id uuid, p_name text, p_email text, p_phone text, p_message text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); owner uuid;
begin
  select seller into owner from private.market_public where id = p_id;
  if owner is null then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
  if owner = me then raise exception 'This is your own listing' using errcode = 'check_violation'; end if;
  perform pg_advisory_xact_lock(hashtextextended('enquire:' || me, 0));
  if (select count(*) from private.market_enquiries where buyer = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You can send 10 enquiries a day' using errcode = 'program_limit_exceeded'; end if;
  delete from private.market_enquiries where created_at < now() - interval '1 year';
  insert into private.market_enquiries (listing_id, buyer, name, email, phone, message)
  values (p_id, me, btrim(p_name), btrim(p_email), nullif(btrim(p_phone), ''), btrim(p_message));
end $$;

create function public.market_sent() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', l.title, 'message', e.message, 'sent_at', e.created_at, 'read', e.seen_at is not null) order by e.created_at desc), '[]')
    from private.market_enquiries e join private.market_listings l on l.id = e.listing_id where e.buyer = auth.uid();
$$;

create function public.market_inbox() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'listing_id', l.id, 'title', l.title, 'name', e.name, 'email', e.email, 'phone', e.phone, 'message', e.message,
      'stage', e.stage, 'follow_up', e.follow_up, 'new', e.seen_at is null, 'sent_at', e.created_at) order by e.created_at desc), '[]') into result
    from private.market_enquiries e join private.market_listings l on l.id = e.listing_id where l.seller = me;
  update private.market_enquiries e set seen_at = now() from private.market_listings l where l.id = e.listing_id and l.seller = me and e.seen_at is null;
  return result;
end $$;

create function public.market_track(p_id uuid, p_stage text, p_follow_up date) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me();
begin
  if not private.market_can(me, 'professional') then
    raise exception 'Tracking enquiries comes with Professional' using errcode = 'insufficient_privilege'; end if;
  update private.market_enquiries e set stage = p_stage, follow_up = p_follow_up
    from private.market_listings l where l.id = e.listing_id and l.seller = me and e.id = p_id;
  if not found then raise exception 'That enquiry isn''t available' using errcode = 'no_data_found'; end if;
end $$;

create function public.market_report(p_id uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me();
begin
  if not exists (select 1 from private.market_public where id = p_id) then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
  insert into private.market_reports values (p_id, me, btrim(p_reason)) on conflict (listing_id, reporter) do update set reason = excluded.reason;
end $$;

-- ---------------------------------------------------------------------------
-- The owner: a second factor every time, and every change is recorded
-- ---------------------------------------------------------------------------
create function private.market_log(action text, detail jsonb) returns void
language sql volatile set search_path = '' as $$ insert into private.market_audit (actor, action, detail) values (auth.uid(), action, detail); $$;

create function public.market_owner() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  return jsonb_build_object(
    'experiences', (select jsonb_agg(jsonb_build_object('division', e.division, 'level', e.level, 'name', e.name, 'from', e.starts_at, 'theme', e.theme, 'banner', e.banner, 'available', e.available,
        'total', x.total, 'live', x.live, 'average', x.average, 'new30', x.new30, 'opens30', o.n, 'enquiries30', q.n) order by e.division, e.starts_at)
      from private.market_experiences e
      cross join lateral (select count(*) total, count(*) filter (where status = 'live') live, round(avg(price) filter (where status = 'live')) average,
          count(*) filter (where created_at > now() - interval '30 days') new30 from private.market_listings l where l.division = e.division and l.level = e.level) x
      cross join lateral (select coalesce(sum(o.opens), 0) n from private.market_opens o join private.market_listings l on l.id = o.listing_id
          where l.division = e.division and l.level = e.level and o.day > (now() at time zone 'Europe/London')::date - 30) o
      cross join lateral (select count(*) n from private.market_enquiries q join private.market_listings l on l.id = q.listing_id
          where l.division = e.division and l.level = e.level and q.created_at > now() - interval '30 days') q),
    'memberships', (select jsonb_agg(jsonb_build_object('tier', m.tier, 'pence', m.price_pence, 'listings', m.listings,
        'members', (select count(*) from private.market_accounts a where private.market_tier(a.user_id) = m.tier),
        'paying', (select count(*) from private.market_accounts a where private.market_tier(a.user_id) = m.tier and a.agreed_pence > 0)) order by m.position) from private.market_memberships m),
    'accounts', (select coalesce(jsonb_agg(a order by a.created_at desc), '[]') from (select user_id as id, name, private.market_tier(user_id) as tier, paid_until, created_at from private.market_accounts order by created_at desc limit 100) a),
    'account_total', (select count(*) from private.market_accounts),
    'accounts30', (select count(*) from private.market_accounts where created_at > now() - interval '30 days'),
    'undisclosed', (select count(*) from private.market_listings where level is null and status = 'live'),
    'waiting', (select coalesce(jsonb_agg(w order by w.updated_at), '[]') from (select l.id, l.division, l.level, l.category, l.title, l.summary, l.area, l.price, l.reference, l.updated_at, a.name as seller, a.trade
        from private.market_listings l join private.market_accounts a on a.user_id = l.seller where l.status = 'pending' order by l.updated_at limit 100) w),
    'live', (select coalesce(jsonb_agg(w), '[]') from (select l.id, l.division, l.level, l.title, l.price, l.featured from private.market_listings l where l.status = 'live' order by l.created_at desc limit 200) w),
    'reports', (select coalesce(jsonb_agg(r order by r.created_at desc), '[]') from (select r.listing_id, l.title, r.reason, r.created_at from private.market_reports r join private.market_listings l on l.id = r.listing_id where l.status = 'live' limit 100) r),
    'changes', (select coalesce(jsonb_agg(c), '[]') from (select at, action, detail from private.market_audit order by id desc limit 50) c));
end $$;

create function public.market_owner_review(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Say why, so the seller can fix it' using errcode = 'check_violation'; end if;
  -- "live" is included so a reported listing can be taken down.
  update private.market_listings set status = case when p_approve then 'live' else 'refused' end, review_note = nullif(btrim(p_note), ''),
    featured = featured and p_approve where id = p_id and status in ('pending', 'live');
  if not found then raise exception 'That listing isn''t waiting any more' using errcode = 'no_data_found'; end if;
  perform private.market_log(case when p_approve then 'approved listing' else 'refused listing' end, jsonb_build_object('listing', p_id, 'note', p_note));
end $$;

create function public.market_owner_feature(p_id uuid, p_featured boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  update private.market_listings set featured = p_featured where id = p_id and status = 'live';
  if not found then raise exception 'Only live listings can be featured' using errcode = 'no_data_found'; end if;
  perform private.market_log(case when p_featured then 'featured listing' else 'stopped featuring listing' end, jsonb_build_object('listing', p_id));
end $$;

create function public.market_owner_experience(p_division public.division, p_level text, p_name text, p_from bigint, p_theme text, p_banner text, p_available boolean) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare before private.market_experiences; moved integer;
begin
  perform private.require_verified_owner();
  -- One change at a time, and no listing can be saved against the old thresholds meanwhile.
  lock table private.market_experiences, private.market_listings in share row exclusive mode;
  select * into before from private.market_experiences where division = p_division and level = p_level;
  if before.level is null then raise exception 'Unknown experience' using errcode = 'check_violation'; end if;
  update private.market_experiences set name = btrim(p_name), starts_at = p_from, theme = p_theme, banner = btrim(coalesce(p_banner, '')), available = p_available
   where division = p_division and level = p_level;
  if (select array_agg(level order by starts_at) from private.market_experiences where division = p_division) <> array['select', 'prestige', 'signature'] then
    raise exception 'Prestige must start above Select, and Signature above Prestige' using errcode = 'check_violation'; end if;
  update private.market_listings l set price = l.price where l.division = p_division and l.level is distinct from private.market_level(l.division, l.price);
  get diagnostics moved = row_count;
  perform private.market_log('changed experience', jsonb_build_object('experience', p_division || ' ' || p_level, 'before', to_jsonb(before) - 'division' - 'level',
    'after', jsonb_build_object('name', btrim(p_name), 'starts_at', p_from, 'theme', p_theme, 'banner', p_banner, 'available', p_available), 'listings_moved', moved));
  return moved;
end $$;

-- New joiners only. What existing members agreed to pay is stored on their account and isn't touched.
create function public.market_owner_membership(p_tier text, p_pence integer, p_listings integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare before private.market_memberships;
begin
  perform private.require_verified_owner();
  select * into before from private.market_memberships where tier = p_tier for update;
  if before.tier is null then raise exception 'Unknown membership' using errcode = 'check_violation'; end if;
  update private.market_memberships set price_pence = p_pence, listings = p_listings where tier = p_tier;
  perform private.market_log('changed membership', jsonb_build_object('membership', p_tier, 'before', jsonb_build_object('pence', before.price_pence, 'listings', before.listings),
    'after', jsonb_build_object('pence', p_pence, 'listings', p_listings)));
end $$;

-- A free membership with an end date, for early sellers. Never counted as income, and can't overwrite someone who pays.
create function public.market_owner_grant(p_user uuid, p_tier text, p_days integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  if p_days not between 1 and 365 then raise exception 'Choose between 1 and 365 days' using errcode = 'check_violation'; end if;
  update private.market_accounts set tier = p_tier, paid_until = now() + make_interval(days => p_days), agreed_pence = null
   where user_id = p_user and coalesce(agreed_pence, 0) = 0;
  if not found then raise exception 'That account pays already, or no longer exists' using errcode = 'no_data_found'; end if;
  perform private.market_log('gave free membership', jsonb_build_object('account', p_user, 'membership', p_tier, 'days', p_days));
end $$;

-- ---------------------------------------------------------------------------
-- Who may call what. Visitors get the three browsing functions and nothing else.
-- ---------------------------------------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where p.proname like 'market\_%' and n.nspname in ('public', 'private') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
      if f.proname in ('market_home', 'market_browse', 'market_listing') then execute format('grant execute on function %s to anon', f.sig); end if;
    end if;
  end loop;
end $$;

commit;
