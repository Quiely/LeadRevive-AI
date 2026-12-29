-- Marketplace intelligence (T56): detailed search, buying agents, buyer requests, private offers, seller checks and demand figures.
-- Needs 20261229000002_marketplace.sql.
--
--  * One matching rule serves search, buying agents and alerts, so they can't disagree.
--  * A buying agent stays inside one experience unless its owner chooses "all".
--  * A buyer request never shows who posted it. Contact details are only asked for, and stored, when the buyer picks a seller.
--  * An accepted offer is an agreement in principle. Nothing here takes, holds or confirms a payment.
--  * A seller's badge needs every check for that kind of seller. It lapses after a year, or as soon as the seller's name changes.
--  * The owner's demand figures leave out anything fewer than three people asked for.
begin;

-- ---------------------------------------------------------------------------
-- What can be said about each kind of listing
-- ---------------------------------------------------------------------------
create table private.market_fields (
  division public.division not null, key text not null, position integer not null, label text not null,
  kind text not null check (kind in ('text', 'number', 'choice', 'yesno')),
  options text[] not null default '{}', low bigint, high bigint, primary key (division, key)
);
insert into private.market_fields (division, position, key, label, kind, options, low, high) values
  ('drive', 1, 'make', 'Make', 'text', '{}', null, null), ('drive', 2, 'model', 'Model', 'text', '{}', null, null),
  ('drive', 3, 'year', 'Year', 'number', '{}', 1885, 2100), ('drive', 4, 'mileage', 'Mileage', 'number', '{}', 0, 2000000),
  ('drive', 5, 'transmission', 'Gearbox', 'choice', '{Manual,Automatic}', null, null), ('drive', 6, 'fuel', 'Fuel', 'choice', '{Petrol,Diesel,Hybrid,Electric}', null, null),
  ('drive', 7, 'body', 'Body', 'choice', '{Hatchback,Saloon,Estate,Coupé,Convertible,SUV,Other}', null, null), ('drive', 8, 'colour', 'Colour', 'text', '{}', null, null),
  ('estates', 1, 'bedrooms', 'Bedrooms', 'number', '{}', 0, 200), ('estates', 2, 'bathrooms', 'Bathrooms', 'number', '{}', 0, 200),
  ('estates', 3, 'floor', 'Floor level', 'number', '{}', -5, 200), ('estates', 4, 'size', 'Floor area (sq ft)', 'number', '{}', 50, 1000000),
  ('estates', 5, 'parking', 'Parking', 'yesno', '{}', null, null), ('estates', 6, 'garden', 'Garden', 'yesno', '{}', null, null), ('estates', 7, 'pool', 'Swimming pool', 'yesno', '{}', null, null),
  ('partners', 1, 'industry', 'Industry', 'text', '{}', null, null), ('partners', 2, 'team', 'Business size', 'choice', '{Just me,2 to 10 people,11 to 50 people,51 to 250 people,More than 250 people}', null, null),
  ('partners', 3, 'needs', 'Looking for', 'text', '{}', null, null), ('partners', 4, 'starts', 'Available', 'choice', '{Now,Within three months,Later}', null, null);

-- Tidies and checks facts. When searching, a number is a range: {"min": 1, "max": 5}.
create function private.market_facts(d public.division, p jsonb, searching boolean) returns jsonb
language plpgsql stable set search_path = '' as $$
declare k text; v jsonb; f private.market_fields; t text; result jsonb := '{}'; span jsonb; bound text;
begin
  if p is null or p = 'null' then return result; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'Those details can''t be read' using errcode = 'check_violation'; end if;
  for k, v in select * from jsonb_each(p) loop
    select * into f from private.market_fields where division = d and key = k;
    if f.key is null then raise exception 'Unknown detail' using errcode = 'check_violation'; end if;
    t := btrim(coalesce(p ->> k, ''));
    if t = '' or v = 'null' then continue; end if;
    if f.kind = 'number' and searching then
      if jsonb_typeof(v) <> 'object' then raise exception '% needs a lowest or highest number', f.label using errcode = 'check_violation'; end if;
      span := '{}';
      foreach bound in array array['min', 'max'] loop
        t := btrim(coalesce(v ->> bound, ''));
        if t = '' then continue; end if;
        if t !~ '^-?[0-9]{1,9}$' then raise exception '% should be a whole number', f.label using errcode = 'check_violation'; end if;
        span := span || jsonb_build_object(bound, t::bigint);
      end loop;
      if span <> '{}' then result := result || jsonb_build_object(k, span); end if;
    elsif f.kind = 'number' then
      if t !~ '^-?[0-9]{1,9}$' or t::bigint not between f.low and f.high then raise exception '% doesn''t look right', f.label using errcode = 'check_violation'; end if;
      result := result || jsonb_build_object(k, t::bigint);
    elsif f.kind = 'yesno' then
      if t not in ('true', 'false') then raise exception '% should be yes or no', f.label using errcode = 'check_violation'; end if;
      if not (searching and t = 'false') then result := result || jsonb_build_object(k, t::boolean); end if;
    else
      if jsonb_typeof(v) <> 'string' or char_length(t) > 60 or (f.kind = 'choice' and not t = any (f.options)) then
        raise exception '% doesn''t look right', f.label using errcode = 'check_violation'; end if;
      result := result || jsonb_build_object(k, t);
    end if;
  end loop;
  return result;
end $$;

-- A listing that doesn't mention something never counts as having it.
create function private.market_fits(facts jsonb, wants jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_each(wants) w where not coalesce(case jsonb_typeof(w.value)
    when 'object' then (facts ->> w.key)::numeric between coalesce((w.value ->> 'min')::numeric, '-infinity') and coalesce((w.value ->> 'max')::numeric, 'infinity')
    when 'boolean' then facts -> w.key = w.value
    else position(lower(w.value #>> '{}') in lower(facts ->> w.key)) > 0 end, false));
$$;

-- Public words: no contact details (they belong in a private conversation) and no regulated investments.
create function private.market_words(d public.division, words text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if words ~* '([^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,}|https?://|\mwww\.|(\+44|\m0)[[:space:]]?[1-9][0-9 ()-]{7,}[0-9])' then
    raise exception 'Leave out emails, phone numbers and links. People can contact each other privately here' using errcode = 'check_violation'; end if;
  if d = 'partners' and words ~* '(guaranteed (return|profit|income)|crowd ?fund|collective investment|loan notes?|mini[- ]?bonds?|crypto|digital token|shares? (offer|for sale|available)|investment scheme|passive income|return on your investment)' then
    raise exception 'This reads like a financial investment. LeadRevive can''t advertise those' using errcode = 'check_violation'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Listings: facts, when they went live, and honest price cuts
-- ---------------------------------------------------------------------------
alter table private.market_listings
  add column facts jsonb not null default '{}', add column live_since timestamptz, add column price_since timestamptz not null default now(),
  add column was_price bigint, add column dropped_at timestamptz;
update private.market_listings set live_since = created_at, price_since = created_at where status = 'live';
create index market_facts_make_idx on private.market_listings (division, lower(facts ->> 'make')) where status = 'live';

create or replace function private.market_guard_listing() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.level := private.market_level(new.division, new.price);   -- whatever was sent is ignored
  new.updated_at := now();
  perform private.market_words(new.division, new.title || ' ' || new.summary || ' ' || new.area);
  new.facts := private.market_facts(new.division, new.facts, false);
  if new.status = 'live' then new.live_since := coalesce(new.live_since, case when tg_op = 'INSERT' then new.created_at end, now());
  elsif new.status in ('sold', 'withdrawn') then new.live_since := null; new.was_price := null; new.dropped_at := null; end if;
  if tg_op = 'UPDATE' and new.price is distinct from old.price then
    new.price_since := now();
    -- "Reduced" is only claimed when the earlier price was on show for at least 14 days.
    if new.price < old.price then
      new.dropped_at := now();
      new.was_price := case when old.live_since is not null and greatest(old.price_since, old.live_since) <= now() - interval '14 days' then old.price
        when old.was_price > new.price then old.was_price end;
    else new.dropped_at := null; new.was_price := case when old.was_price > new.price then old.was_price end; end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Checked sellers
-- ---------------------------------------------------------------------------
create table private.market_checks (
  user_id uuid primary key references private.market_accounts (user_id) on delete cascade,
  kind text not null check (kind in ('private', 'dealer', 'agency', 'business', 'partner')),
  checks text[] not null, checked_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '1 year'
);
create function private.market_checks_needed(kind text) returns text[]
language sql immutable set search_path = '' as $$
  select case kind when 'private' then array['identity', 'phone'] when 'dealer' then array['company', 'premises', 'phone']
    when 'agency' then array['company', 'redress', 'phone'] when 'business' then array['company', 'phone'] when 'partner' then array['company', 'authority', 'phone'] end;
$$;
alter table private.market_accounts add column suggestions boolean not null default true, add column last_seen date not null default current_date;
create function private.market_guard_account() returns trigger
language plpgsql set search_path = '' as $$
begin
  if lower(regexp_replace(new.name, '[^[:alnum:]]+', '', 'g')) like '%leadrevive%' then raise exception 'That name is reserved' using errcode = 'check_violation'; end if;
  if new.name <> '' then perform private.market_words('drive', new.name); end if;
  -- The badge was earned under the old name.
  if tg_op = 'UPDATE' and new.name <> old.name then delete from private.market_checks where user_id = new.user_id; end if;
  return new;
end $$;
create trigger market_account_guard before insert or update of name on private.market_accounts for each row execute function private.market_guard_account();

create or replace function private.market_me() returns uuid
language plpgsql volatile set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first' using errcode = 'insufficient_privilege'; end if;
  insert into private.market_accounts (user_id) values (auth.uid()) on conflict do nothing;
  update private.market_accounts set last_seen = current_date where user_id = auth.uid() and last_seen <> current_date;
  return auth.uid();
end $$;

create or replace view private.market_public as
  select l.id, l.division, l.level, l.category, l.title, l.summary, l.area, l.price, l.featured, l.created_at, l.seller,
         a.name as seller_name, a.trade, l.facts, l.live_since, l.was_price, l.dropped_at,
         (select c.kind from private.market_checks c where c.user_id = l.seller and c.expires_at > now()) as checked
    from private.market_listings l
    join private.market_accounts a on a.user_id = l.seller
    left join private.market_experiences e on e.division = l.division and e.level = l.level
   where l.status = 'live' and coalesce(e.available, true)
     and a.tier <> 'free' and (a.paid_until is null or a.paid_until > now());

create or replace function private.market_card(l private.market_public) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'division', l.division, 'level', l.level, 'category', l.category, 'title', l.title, 'summary', l.summary,
    'area', l.area, 'price', l.price, 'featured', l.featured, 'listed_at', l.created_at, 'seller', l.seller_name, 'trade', l.trade, 'facts', l.facts,
    'was', case when l.was_price > l.price and l.dropped_at > now() - interval '30 days' then l.was_price end, 'checked', l.checked);
$$;

-- The one matching rule.
create function private.market_find(d public.division, lvl text, words text, cat text, lo bigint, hi bigint, wants jsonb) returns setof private.market_public
language sql stable set search_path = '' as $$
  select p.* from private.market_public p
   where p.division = d and (lvl = 'all' or (lvl = 'undisclosed' and p.level is null) or p.level = lvl)
     and (coalesce(cat, '') = '' or p.category = cat) and (lo is null or p.price >= lo) and (hi is null or p.price <= hi)
     and private.market_fits(p.facts, wants)
     and not exists (select 1 from regexp_split_to_table(lower(left(btrim(coalesce(words, '')), 80)), '\s+') w
       where position(w in lower(concat_ws(' ', p.title, p.summary, p.area, p.facts ->> 'make', p.facts ->> 'model', p.facts ->> 'colour', p.facts ->> 'industry'))) = 0);
$$;

drop function public.market_browse(public.division, text, text, text, bigint, bigint, text, integer);
create function public.market_browse(p_division public.division, p_level text, p_search text default '', p_category text default '',
  p_min bigint default null, p_max bigint default null, p_sort text default 'featured', p_page integer default 1, p_facts jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare page integer := least(greatest(coalesce(p_page, 1), 1), 500); wants jsonb;
begin
  if p_division is null or p_level is null or p_level not in ('select', 'prestige', 'signature', 'undisclosed', 'all') then
    raise exception 'Choose an experience to browse' using errcode = 'check_violation'; end if;
  wants := private.market_facts(p_division, p_facts, true);
  return (
    with found as materialized (select f as card, f.featured, f.price, f.live_since, f.id from private.market_find(p_division, p_level, p_search, p_category, p_min, p_max, wants) f),
    shown as (select card, row_number() over (order by
        case when p_sort = 'low' then price end asc nulls last, case when p_sort = 'high' then price end desc nulls last,
        case when coalesce(p_sort, 'featured') = 'featured' then featured end desc nulls last, live_since desc, id) n from found)
    select jsonb_build_object('total', (select count(*) from found), 'page', page, 'size', 24,
      'items', coalesce((select jsonb_agg(private.market_card(card) order by n) from shown where n > (page - 1) * 24 and n <= page * 24), '[]')));
end $$;

create or replace function public.market_home() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'experiences', (select jsonb_agg(jsonb_build_object('division', e.division, 'level', e.level, 'name', e.name, 'from', e.starts_at,
        'below', (select min(n.starts_at) from private.market_experiences n where n.division = e.division and n.starts_at > e.starts_at),
        'theme', e.theme, 'banner', e.banner, 'available', e.available,
        'listings', (select count(*) from private.market_public p where p.division = e.division and p.level = e.level)) order by e.division, e.starts_at)
      from private.market_experiences e),
    'undisclosed', (select coalesce(jsonb_object_agg(x.division, x.n), '{}') from (select p.division, count(*) n from private.market_public p where p.level is null group by 1) x),
    'memberships', (select jsonb_agg(jsonb_build_object('tier', m.tier, 'pence', m.price_pence, 'listings', m.listings) order by m.position) from private.market_memberships m),
    'fields', (select jsonb_agg(jsonb_build_object('division', f.division, 'key', f.key, 'label', f.label, 'kind', f.kind, 'options', f.options) order by f.division, f.position) from private.market_fields f));
$$;

create or replace function public.market_save_listing(p_id uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me  uuid := private.market_me();
  old private.market_listings;
  saved private.market_listings;
  new_facts jsonb;
begin
  if (select btrim(name) from private.market_accounts where user_id = me) = '' then
    raise exception 'Add the name buyers will see first' using errcode = 'check_violation'; end if;
  if p_id is null then
    perform private.market_room(me);
    insert into private.market_listings (seller, division, category, title, summary, area, price, reference, facts)
    values (me, (p ->> 'division')::public.division, p ->> 'category', btrim(p ->> 'title'), btrim(p ->> 'summary'), btrim(p ->> 'area'), (p ->> 'price')::bigint, nullif(btrim(p ->> 'reference'), ''), coalesce(p -> 'facts', '{}'))
    returning * into saved;
  else
    select * into old from private.market_listings where id = p_id and seller = me for update;
    if old.id is null then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
    if old.status not in ('pending', 'live') then perform private.market_room(me); end if;
    new_facts := case when p ? 'facts' then private.market_facts(old.division, p -> 'facts', false) else old.facts end;
    -- A new price moves a live listing straight away. New words or details need checking again.
    update private.market_listings set category = p ->> 'category', title = btrim(p ->> 'title'), summary = btrim(p ->> 'summary'),
      area = btrim(p ->> 'area'), price = (p ->> 'price')::bigint, reference = nullif(btrim(p ->> 'reference'), ''), facts = new_facts,
      status = case when old.status = 'live' and (old.category, old.title, old.summary, old.area, old.facts) = (p ->> 'category', btrim(p ->> 'title'), btrim(p ->> 'summary'), btrim(p ->> 'area'), new_facts)
        then 'live' else 'pending' end
     where id = p_id returning * into saved;
  end if;
  return jsonb_build_object('id', saved.id, 'level', saved.level, 'status', saved.status);
end $$;

-- ---------------------------------------------------------------------------
-- Buying agents: saved searches that watch for the buyer
-- ---------------------------------------------------------------------------
create table private.market_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references private.market_accounts (user_id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  division public.division not null,
  level text not null check (level in ('select', 'prestige', 'signature', 'undisclosed', 'all')),
  words text not null default '' check (char_length(words) <= 80), category text not null default '' check (char_length(category) <= 30),
  low bigint check (low >= 0), high bigint check (high > 0), wants jsonb not null default '{}',
  seen_at timestamptz not null default now(), created_at timestamptz not null default now(), check (low is null or high is null or low <= high)
);
create index market_searches_user_idx on private.market_searches (user_id);

create function private.market_hits(s private.market_searches) returns setof private.market_public
language sql stable set search_path = '' as $$
  select f.* from private.market_find(s.division, s.level, s.words, s.category, s.low, s.high, s.wants) f where f.seller <> s.user_id;
$$;

create function public.market_save_search(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); d public.division := (p ->> 'division')::public.division; made uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('agent:' || me, 0));
  if (select count(*) from private.market_searches where user_id = me) >= 10 then raise exception 'You can have 10 buying agents. Remove one first' using errcode = 'program_limit_exceeded'; end if;
  -- Everything already listed counts as new, so the first look shows it.
  insert into private.market_searches (user_id, name, division, level, words, category, low, high, wants, seen_at)
  values (me, btrim(p ->> 'name'), d, p ->> 'level', btrim(coalesce(p ->> 'words', '')), coalesce(p ->> 'category', ''), (p ->> 'low')::bigint, (p ->> 'high')::bigint, private.market_facts(d, p -> 'wants', true), '-infinity')
  returning id into made;
  return made;
end $$;

create function public.market_delete_search(p_id uuid) returns void
language sql volatile security definer set search_path = '' as $$ delete from private.market_searches where id = p_id and user_id = auth.uid(); $$;

create function public.market_agents() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'division', s.division, 'level', s.level, 'words', s.words, 'category', s.category, 'low', s.low, 'high', s.high, 'wants', s.wants,
      'total', (select count(*) from private.market_hits(s)),
      'items', coalesce((select jsonb_agg(private.market_card(h) || jsonb_build_object('news', case when h.live_since > s.seen_at then 'new' when h.dropped_at > s.seen_at then 'reduced' end)
          order by greatest(h.live_since, h.dropped_at) desc) from (select * from private.market_hits(s) x order by greatest(x.live_since, x.dropped_at) desc limit 6) h), '[]')) order by s.created_at desc), '[]') into result
    from private.market_searches s where s.user_id = me;
  update private.market_searches set seen_at = now() where user_id = me;
  return result;
end $$;

-- Suggestions come only from what this person saved or asked about, inside the same experience, and say why.
create function public.market_for_you() returns jsonb
language sql stable security definer set search_path = '' as $$
  with liked as (
    select l.* from private.market_listings l where l.id in (select listing_id from private.market_saved where user_id = auth.uid() union select listing_id from private.market_enquiries where buyer = auth.uid())
  ), scored as (
    select p.id, k.title, (case when lower(p.facts ->> 'make') = lower(k.facts ->> 'make') then 3 else 0 end) + (case when p.category = k.category then 2 else 0 end)
        + (case when lower(p.area) = lower(k.area) then 1 else 0 end) + (case when abs(p.price - k.price) <= k.price / 4 then 2 else 0 end) as points
      from private.market_public p join liked k on k.division = p.division and k.level is not distinct from p.level
     where p.seller <> auth.uid() and p.id not in (select id from liked)
  ), best as (select distinct on (id) id, title, points from scored where points >= 3 order by id, points desc, title)
  select case when (select suggestions from private.market_accounts where user_id = auth.uid()) then
    coalesce((select jsonb_agg(private.market_card(p) || jsonb_build_object('because', b.title) order by b.points desc, p.live_since desc)
      from (select * from best order by points desc, id limit 12) b join private.market_public p on p.id = b.id), '[]') else '[]' end;
$$;
create function public.market_suggestions(p_on boolean) returns void
language sql volatile security definer set search_path = '' as $$ update private.market_accounts set suggestions = coalesce(p_on, false) where user_id = auth.uid(); $$;

-- ---------------------------------------------------------------------------
-- Buyer requests: what people want, without who they are
-- ---------------------------------------------------------------------------
create table private.market_wanted (
  id uuid primary key default gen_random_uuid(),
  buyer uuid not null references private.market_accounts (user_id) on delete cascade,
  division public.division not null, level text,
  title text not null check (char_length(btrim(title)) between 5 and 90),
  detail text not null check (char_length(btrim(detail)) between 20 and 1000),
  area text not null check (char_length(btrim(area)) between 2 and 60),
  budget bigint not null check (budget between 1 and 1000000000),
  wants jsonb not null default '{}',
  timing text not null check (timing in ('soon', 'three_months', 'no_rush')),
  status text not null default 'pending' check (status in ('pending', 'live', 'refused', 'closed')),
  review_note text check (char_length(review_note) <= 300),
  expires_at timestamptz not null, seen_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create index market_wanted_browse_idx on private.market_wanted (division, level, created_at desc) where status = 'live';
create index market_wanted_buyer_idx on private.market_wanted (buyer);
create table private.market_answers (
  id uuid primary key default gen_random_uuid(),
  wanted_id uuid not null references private.market_wanted (id) on delete cascade,
  seller uuid not null references private.market_accounts (user_id) on delete cascade,
  listing_id uuid references private.market_listings (id) on delete set null,
  message text not null check (char_length(btrim(message)) between 10 and 1000),
  created_at timestamptz not null default now(),
  -- Empty until the buyer chooses this seller.
  name text check (char_length(btrim(name)) between 2 and 80), email text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 254),
  phone text check (char_length(phone) <= 30), shared_at timestamptz,
  unique (wanted_id, seller), check ((shared_at is null) = (email is null))
);
create index market_answers_seller_idx on private.market_answers (seller, created_at desc);
create index market_answers_listing_idx on private.market_answers (listing_id);

create function private.market_guard_wanted() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.level := private.market_level(new.division, new.budget);
  perform private.market_words(new.division, new.title || ' ' || new.detail || ' ' || new.area);
  new.wants := private.market_facts(new.division, new.wants, true);
  return new;
end $$;
create trigger market_wanted_guard before insert or update on private.market_wanted for each row execute function private.market_guard_wanted();

create function private.market_wanted_card(w private.market_wanted) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'division', w.division, 'level', w.level, 'title', w.title, 'detail', w.detail, 'area', w.area, 'budget', w.budget, 'wants', w.wants, 'timing', w.timing, 'expires_at', w.expires_at, 'posted_at', w.created_at);
$$;

create function public.market_requests(p_division public.division, p_level text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.market_wanted_card(w) || jsonb_build_object('mine', w.buyer is not distinct from auth.uid(),
      'answered', exists (select 1 from private.market_answers a where a.wanted_id = w.id and a.seller = auth.uid())) order by w.created_at desc), '[]')
    from (select * from private.market_wanted where division = p_division and (level = p_level or p_level = 'all') and status = 'live' and expires_at > now() order by created_at desc limit 100) w;
$$;

create function public.market_post_request(p jsonb) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); made uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('wanted:' || me, 0));
  delete from private.market_wanted where expires_at < now() - interval '1 year';
  if (select count(*) from private.market_wanted where buyer = me and status in ('pending', 'live') and expires_at > now()) >= 5
    or (select count(*) from private.market_wanted where buyer = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You can have 5 requests open at a time' using errcode = 'program_limit_exceeded'; end if;
  if (p ->> 'days')::integer not in (14, 30, 90) then raise exception 'Choose 14, 30 or 90 days' using errcode = 'check_violation'; end if;
  insert into private.market_wanted (buyer, division, title, detail, area, budget, wants, timing, expires_at)
  values (me, (p ->> 'division')::public.division, btrim(p ->> 'title'), btrim(p ->> 'detail'), btrim(p ->> 'area'), (p ->> 'budget')::bigint, coalesce(p -> 'wants', '{}'), p ->> 'timing', now() + make_interval(days => (p ->> 'days')::integer))
  returning id into made;
  return made;
end $$;

create function public.market_close_request(p_id uuid) returns void
language sql volatile security definer set search_path = '' as $$ update private.market_wanted set status = 'closed' where id = p_id and buyer = auth.uid(); $$;

create function public.market_my_requests() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); result jsonb;
begin
  select coalesce(jsonb_agg(private.market_wanted_card(w) || jsonb_build_object('status', case when w.status in ('pending', 'live') and w.expires_at <= now() then 'expired' else w.status end, 'review_note', w.review_note,
      'answers', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'seller', s.name, 'trade', s.trade, 'checked', (select c.kind from private.market_checks c where c.user_id = a.seller and c.expires_at > now()),
          'message', a.message, 'at', a.created_at, 'new', a.created_at > w.seen_at, 'shared', a.shared_at is not null,
          'listing', (select private.market_card(p) from private.market_public p where p.id = a.listing_id)) order by a.created_at desc)
        from private.market_answers a join private.market_accounts s on s.user_id = a.seller where a.wanted_id = w.id), '[]')) order by w.created_at desc), '[]') into result
    from private.market_wanted w where w.buyer = me;
  update private.market_wanted set seen_at = now() where buyer = me;
  return result;
end $$;

create function public.market_answer(p_id uuid, p_listing uuid, p_message text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); w private.market_wanted;
begin
  if not private.market_can(me, 'essential') then raise exception 'Answering requests needs an Essential, Professional or Elite membership' using errcode = 'insufficient_privilege'; end if;
  if (select btrim(name) from private.market_accounts where user_id = me) = '' then raise exception 'Add the name buyers will see first' using errcode = 'check_violation'; end if;
  select * into w from private.market_wanted where id = p_id and status = 'live' and expires_at > now();
  if w.id is null then raise exception 'That request has closed' using errcode = 'no_data_found'; end if;
  if w.buyer = me then raise exception 'This is your own request' using errcode = 'check_violation'; end if;
  if p_listing is not null and not exists (select 1 from private.market_public where id = p_listing and seller = me and division = w.division) then
    raise exception 'Choose one of your own live listings' using errcode = 'check_violation'; end if;
  perform pg_advisory_xact_lock(hashtextextended('answer:' || me, 0));
  if (select count(*) from private.market_answers where seller = me and created_at > now() - interval '1 day') >= 20 then raise exception 'You can answer 20 requests a day' using errcode = 'program_limit_exceeded'; end if;
  insert into private.market_answers (wanted_id, seller, listing_id, message) values (p_id, me, p_listing, btrim(p_message));
end $$;

create function public.market_share(p_answer uuid, p_name text, p_email text, p_phone text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update private.market_answers a set name = btrim(p_name), email = btrim(p_email), phone = nullif(btrim(p_phone), ''), shared_at = now()
    from private.market_wanted w where w.id = a.wanted_id and w.buyer = auth.uid() and a.id = p_answer;
  if not found then raise exception 'That reply isn''t available' using errcode = 'no_data_found'; end if;
end $$;

create function public.market_my_answers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', w.title, 'budget', w.budget, 'message', a.message, 'at', a.created_at, 'name', a.name, 'email', a.email, 'phone', a.phone) order by a.shared_at desc nulls last, a.created_at desc), '[]')
    from private.market_answers a join private.market_wanted w on w.id = a.wanted_id where a.seller = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Private conversations and offers, between the two people in one enquiry
-- ---------------------------------------------------------------------------
alter table private.market_enquiries add column spoke_at timestamptz, add column seller_spoke boolean, add column first_reply_at timestamptz,
  add column buyer_read_at timestamptz not null default now(), add column seller_read_at timestamptz not null default now(),
  add column visit_at timestamptz, add column visit_by_seller boolean, add column visit_agreed boolean not null default false,
  add column buyer_done boolean not null default false, add column seller_done boolean not null default false;
create table private.market_messages (
  id bigint generated always as identity primary key,
  enquiry_id uuid not null references private.market_enquiries (id) on delete cascade,
  from_seller boolean not null, body text not null check (char_length(btrim(body)) between 1 and 2000), created_at timestamptz not null default now()
);
create index market_messages_idx on private.market_messages (enquiry_id, id);
create table private.market_offers (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references private.market_enquiries (id) on delete cascade,
  from_seller boolean not null, amount bigint not null check (amount between 1 and 1000000000),
  payment text not null check (payment in ('bank_transfer', 'finance', 'cheque', 'cash', 'to_discuss')),
  note text not null default '' check (char_length(note) <= 300),
  state text not null default 'open' check (state in ('open', 'replaced', 'declined', 'withdrawn', 'accepted', 'cancelled')),
  created_at timestamptz not null default now(), settled_at timestamptz
);
create index market_offers_idx on private.market_offers (enquiry_id, created_at);
create unique index market_one_offer on private.market_offers (enquiry_id) where state in ('open', 'accepted');

create function public.market_talk(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); e private.market_enquiries; l private.market_listings; selling boolean;
begin
  select * into e from private.market_enquiries where id = p_id;
  select * into l from private.market_listings where id = e.listing_id;
  selling := l.seller = me;
  if e.id is null or not (selling or e.buyer = me) then raise exception 'That conversation isn''t available' using errcode = 'no_data_found'; end if;
  if selling then update private.market_enquiries set seller_read_at = now(), seen_at = coalesce(seen_at, now()) where id = p_id; else update private.market_enquiries set buyer_read_at = now() where id = p_id; end if;
  return jsonb_build_object('id', e.id, 'listing_id', l.id, 'title', l.title, 'price', l.price, 'open', l.status = 'live', 'selling', selling,
    'with', case when selling then e.name else (select a.name from private.market_accounts a where a.user_id = l.seller) end, 'opening', e.message, 'started_at', e.created_at,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.from_seller = selling, 'body', m.body, 'at', m.created_at) order by m.id) from (select * from private.market_messages where enquiry_id = p_id order by id desc limit 200) m), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'mine', o.from_seller = selling, 'amount', o.amount, 'payment', o.payment, 'note', o.note, 'at', o.created_at, 'settled_at', o.settled_at,
        'state', case when o.state = 'open' and o.created_at < now() - interval '7 days' then 'expired' else o.state end) order by o.created_at, o.id) from private.market_offers o where o.enquiry_id = p_id), '[]'),
    'visit', case when e.visit_at is not null then jsonb_build_object('at', e.visit_at, 'mine', e.visit_by_seller = selling, 'agreed', e.visit_agreed) end,
    'done_mine', case when selling then e.seller_done else e.buyer_done end, 'done_theirs', case when selling then e.buyer_done else e.seller_done end);
end $$;

create function public.market_talk_do(p_id uuid, p_action text, p jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); e private.market_enquiries; l private.market_listings; selling boolean; o private.market_offers;
begin
  -- One change at a time per conversation, so two people can't accept and replace the same offer together.
  select * into e from private.market_enquiries where id = p_id for update;
  select * into l from private.market_listings where id = e.listing_id;
  selling := l.seller = me;
  if e.id is null or not (selling or e.buyer = me) then raise exception 'That conversation isn''t available' using errcode = 'no_data_found'; end if;
  if l.status <> 'live' and p_action in ('offer', 'accept', 'visit') then raise exception 'This listing isn''t for sale at the moment' using errcode = 'check_violation'; end if;
  select * into o from private.market_offers where enquiry_id = p_id and state in ('open', 'accepted');

  if p_action = 'say' then
    if (select count(*) from private.market_messages m where m.enquiry_id = p_id and m.from_seller = selling and m.created_at > now() - interval '1 day') >= 50 then
      raise exception 'You can send 50 messages a day in one conversation' using errcode = 'program_limit_exceeded'; end if;
    insert into private.market_messages (enquiry_id, from_seller, body) values (p_id, selling, btrim(p ->> 'body'));
  elsif p_action = 'offer' then
    if o.state = 'accepted' then raise exception 'You''ve already agreed a price. Cancel that first' using errcode = 'check_violation'; end if;
    if (select count(*) from private.market_offers x where x.enquiry_id = p_id and x.created_at > now() - interval '1 day') >= 20 then
      raise exception 'That''s enough offers for one day' using errcode = 'program_limit_exceeded'; end if;
    update private.market_offers set state = 'replaced', settled_at = now() where id = o.id;
    insert into private.market_offers (enquiry_id, from_seller, amount, payment, note, created_at) values (p_id, selling, (p ->> 'amount')::bigint, coalesce(p ->> 'payment', 'to_discuss'), btrim(coalesce(p ->> 'note', '')), clock_timestamp());
  elsif p_action in ('accept', 'decline', 'withdraw') then
    -- The offer's own number is needed, so nobody accepts an amount they haven't seen.
    if o.id is null or o.id is distinct from (p ->> 'offer')::uuid or o.state <> 'open' then raise exception 'That offer has changed. Look at the latest one' using errcode = 'check_violation'; end if;
    if (o.from_seller = selling) <> (p_action = 'withdraw') then raise exception 'Only the other side can answer that offer' using errcode = 'check_violation'; end if;
    if p_action = 'accept' and o.created_at < now() - interval '7 days' then raise exception 'That offer has expired' using errcode = 'check_violation'; end if;
    update private.market_offers set state = case p_action when 'accept' then 'accepted' when 'decline' then 'declined' else 'withdrawn' end, settled_at = now() where id = o.id;
  elsif p_action = 'cancel' then
    if o.state is distinct from 'accepted' then raise exception 'Nothing has been agreed yet' using errcode = 'check_violation'; end if;
    update private.market_offers set state = 'cancelled', settled_at = now() where id = o.id;
    update private.market_enquiries set buyer_done = false, seller_done = false where id = p_id;
  elsif p_action = 'visit' then
    if (p ->> 'at')::timestamptz is null or (p ->> 'at')::timestamptz not between now() and now() + interval '1 year' then raise exception 'Choose a time in the next year' using errcode = 'check_violation'; end if;
    update private.market_enquiries set visit_at = (p ->> 'at')::timestamptz, visit_by_seller = selling, visit_agreed = false where id = p_id;
  elsif p_action = 'visit_agree' then
    if e.visit_at is null or e.visit_by_seller = selling or e.visit_at is distinct from (p ->> 'at')::timestamptz then raise exception 'That time has changed. Look again' using errcode = 'check_violation'; end if;
    update private.market_enquiries set visit_agreed = true where id = p_id;
  elsif p_action = 'visit_cancel' then
    update private.market_enquiries set visit_at = null, visit_by_seller = null, visit_agreed = false where id = p_id;
  elsif p_action = 'done' then
    if o.state is distinct from 'accepted' then raise exception 'Nothing has been agreed yet' using errcode = 'check_violation'; end if;
    update private.market_enquiries set seller_done = seller_done or selling, buyer_done = buyer_done or not selling where id = p_id;
  else raise exception 'Unknown choice' using errcode = 'check_violation'; end if;

  update private.market_enquiries set spoke_at = now(), seller_spoke = selling, first_reply_at = coalesce(first_reply_at, case when selling then now() end),
    stage = case when selling and stage = 'new' then 'replied' else stage end where id = p_id;
end $$;

create or replace function public.market_sent() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', l.title, 'message', e.message, 'sent_at', e.created_at, 'read', e.seen_at is not null,
      'news', coalesce(e.seller_spoke and e.spoke_at > e.buyer_read_at, false)) order by coalesce(e.spoke_at, e.created_at) desc), '[]')
    from private.market_enquiries e join private.market_listings l on l.id = e.listing_id where e.buyer = auth.uid();
$$;

create or replace function public.market_inbox() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'listing_id', l.id, 'title', l.title, 'name', e.name, 'email', e.email, 'phone', e.phone, 'message', e.message,
      'stage', e.stage, 'follow_up', e.follow_up, 'new', e.seen_at is null, 'sent_at', e.created_at, 'news', coalesce(not e.seller_spoke and e.spoke_at > e.seller_read_at, false),
      'offer', (select o.amount from private.market_offers o where o.enquiry_id = e.id and o.state in ('open', 'accepted'))) order by coalesce(e.spoke_at, e.created_at) desc), '[]') into result
    from private.market_enquiries e join private.market_listings l on l.id = e.listing_id where l.seller = me;
  update private.market_enquiries e set seen_at = now() from private.market_listings l where l.id = e.listing_id and l.seller = me and e.seen_at is null;
  return result;
end $$;

create or replace function public.market_account() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); t text := private.market_tier(me);
begin
  return (select jsonb_build_object('name', a.name, 'trade', a.trade, 'tier', t, 'paid_until', a.paid_until, 'agreed_pence', a.agreed_pence,
      'preferred', a.preferred, 'theme', a.theme, 'suggestions', a.suggestions,
      'checked', (select c.kind from private.market_checks c where c.user_id = me and c.expires_at > now()),
      'allowance', (select listings from private.market_memberships where tier = t),
      'used', (select count(*) from private.market_listings l where l.seller = me and l.status in ('pending', 'live')),
      'unread', (select count(*) from private.market_enquiries e join private.market_listings l on l.id = e.listing_id where l.seller = me and (e.seen_at is null or (not e.seller_spoke and e.spoke_at > e.seller_read_at))),
      'replies', (select count(*) from private.market_enquiries e where e.buyer = me and e.seller_spoke and e.spoke_at > e.buyer_read_at),
      'answers', (select count(*) from private.market_answers r join private.market_wanted w on w.id = r.wanted_id where w.buyer = me and r.created_at > w.seen_at),
      'finds', (select count(distinct h.id) from private.market_searches s cross join lateral private.market_hits(s) h where s.user_id = me and (h.live_since > s.seen_at or h.dropped_at > s.seen_at)),
      'saved', coalesce((select jsonb_agg(s.listing_id) from private.market_saved s where s.user_id = me), '[]'))
    from private.market_accounts a where a.user_id = me);
end $$;

-- Comparisons use asking prices, never sale prices: the same make and model when there are five, otherwise the same experience.
create or replace function public.market_my_listings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'division', l.division, 'level', l.level, 'category', l.category, 'title', l.title, 'summary', l.summary, 'facts', l.facts,
      'area', l.area, 'price', l.price, 'reference', l.reference, 'status', l.status, 'review_note', l.review_note, 'featured', l.featured, 'listed_at', l.created_at,
      'enquiries', (select count(*) from private.market_enquiries e where e.listing_id = l.id),
      'figures', case when private.market_can(auth.uid(), 'professional') then jsonb_build_object(
        'opens', (select coalesce(sum(o.opens), 0) from private.market_opens o where o.listing_id = l.id),
        'saves', (select count(*) from private.market_saved s where s.listing_id = l.id),
        'wanted', (select count(*) from private.market_wanted w where w.status = 'live' and w.expires_at > now() and w.buyer <> l.seller and w.division = l.division and w.level = l.level and w.budget >= l.price and private.market_fits(l.facts, w.wants)),
        'reply_hours', (select case when count(*) >= 3 then round(avg(extract(epoch from e.first_reply_at - e.created_at)) / 3600, 1) end from private.market_enquiries e where e.listing_id = l.id and e.first_reply_at is not null)) end,
      'market', case when private.market_can(auth.uid(), 'elite') then coalesce(
        (select jsonb_build_object('compared', count(*), 'middle', round(percentile_cont(0.5) within group (order by p.price)), 'same', true) from private.market_public p
          where p.division = l.division and p.seller <> l.seller and p.price is not null and lower(p.facts ->> 'make') = lower(l.facts ->> 'make') and lower(p.facts ->> 'model') = lower(l.facts ->> 'model') having count(*) >= 5),
        (select jsonb_build_object('compared', count(*), 'middle', round(percentile_cont(0.5) within group (order by p.price)), 'same', false) from private.market_public p
          where p.division = l.division and p.level = l.level and p.seller <> l.seller having count(*) >= 5)) end)
      order by l.status in ('pending', 'live') desc, l.created_at desc), '[]')
    from private.market_listings l where l.seller = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- The owner
-- ---------------------------------------------------------------------------
create function public.market_owner_request(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Say why, so the buyer can fix it' using errcode = 'check_violation'; end if;
  update private.market_wanted set status = case when p_approve then 'live' else 'refused' end, review_note = nullif(btrim(p_note), '') where id = p_id and status in ('pending', 'live');
  if not found then raise exception 'That request isn''t waiting any more' using errcode = 'no_data_found'; end if;
  perform private.market_log(case when p_approve then 'approved request' else 'refused request' end, jsonb_build_object('request', p_id, 'note', p_note));
end $$;

-- Null kind removes the badge. The record says which checks were done, never the documents themselves.
create function public.market_owner_check(p_user uuid, p_kind text, p_checks text[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  if p_kind is null then delete from private.market_checks where user_id = p_user;
  else
    if private.market_checks_needed(p_kind) is null or not coalesce(p_checks, '{}') @> private.market_checks_needed(p_kind) then raise exception 'Finish every check for this kind of seller first' using errcode = 'check_violation'; end if;
    if not exists (select 1 from private.market_accounts where user_id = p_user and btrim(name) <> '') then raise exception 'That account has no name to check' using errcode = 'no_data_found'; end if;
    insert into private.market_checks (user_id, kind, checks) values (p_user, p_kind, private.market_checks_needed(p_kind))
      on conflict (user_id) do update set kind = excluded.kind, checks = excluded.checks, checked_at = now(), expires_at = now() + interval '1 year';
  end if;
  perform private.market_log(case when p_kind is null then 'removed seller badge' else 'gave seller badge' end, jsonb_build_object('account', p_user, 'kind', p_kind, 'checks', p_checks));
end $$;

create function public.market_owner_insight() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  return jsonb_build_object(
    'demand', (select jsonb_agg(jsonb_build_object('name', e.name, 'live', (select count(*) from private.market_listings l where l.division = e.division and l.level = e.level and l.status = 'live'),
        'agents', (select count(distinct s.user_id) from private.market_searches s where s.division = e.division and s.level = e.level),
        'requests', (select count(*) from private.market_wanted w where w.division = e.division and w.level = e.level and w.status = 'live' and w.expires_at > now()),
        'quiet', (select count(*) from private.market_listings l where l.division = e.division and l.level = e.level and l.status = 'live' and l.live_since < now() - interval '30 days'
          and not exists (select 1 from private.market_enquiries q where q.listing_id = l.id))) order by e.division, e.starts_at) from private.market_experiences e),
    'wanted_most', (select coalesce(jsonb_agg(x), '[]') from (select division, term, count(distinct who) as people from (
        select s.division, coalesce(nullif(btrim(concat_ws(' ', s.wants ->> 'make', s.wants ->> 'model')), ''), s.wants ->> 'industry', nullif(s.category, '')) as term, s.user_id as who from private.market_searches s
        union all select w.division, coalesce(nullif(btrim(concat_ws(' ', w.wants ->> 'make', w.wants ->> 'model')), ''), w.wants ->> 'industry'), w.buyer from private.market_wanted w where w.status in ('live', 'closed')) t
        where term is not null group by division, lower(term), term having count(distinct who) >= 3 order by 3 desc, 2 limit 15) x),
    'returning', (select jsonb_build_object('old', count(*), 'back', count(*) filter (where last_seen > current_date - 30)) from private.market_accounts where created_at < now() - interval '30 days'),
    'offers', (select jsonb_build_object('made', count(*), 'agreed', count(*) filter (where state = 'accepted')) from private.market_offers where created_at > now() - interval '30 days'),
    'requests', (select coalesce(jsonb_agg(private.market_wanted_card(w) || jsonb_build_object('status', w.status) order by w.status = 'pending' desc, w.created_at), '[]') from (select * from private.market_wanted where status in ('pending', 'live') and expires_at > now() order by status = 'pending' desc, created_at limit 100) w),
    'checked', (select coalesce(jsonb_object_agg(user_id, jsonb_build_object('kind', kind, 'expires_at', expires_at)), '{}') from private.market_checks where expires_at > now()),
    'watch', (select coalesce(jsonb_agg(x), '[]') from (select a.name, count(distinct r.reporter) as reporters from private.market_reports r join private.market_listings l on l.id = r.listing_id join private.market_accounts a on a.user_id = l.seller
        group by a.user_id, a.name having count(distinct r.reporter) >= 2 order by 2 desc limit 20) x));
end $$;

do $$ declare t text; f record; begin
  foreach t in array array['fields', 'checks', 'searches', 'wanted', 'answers', 'messages', 'offers'] loop
    execute format('alter table private.market_%s enable row level security', t);
    execute format('revoke all on private.market_%s from public, anon, authenticated, service_role', t);
  end loop;
  -- Visitors get browsing and buyer requests. Everything else needs an account.
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where p.proname like 'market\_%' and n.nspname in ('public', 'private') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to authenticated', f.sig);
      if f.proname in ('market_home', 'market_browse', 'market_listing', 'market_requests') then execute format('grant execute on function %s to anon', f.sig); end if;
    end if;
  end loop;
end $$;

commit;
