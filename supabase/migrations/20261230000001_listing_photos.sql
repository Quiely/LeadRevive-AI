-- Listing photos. Needs 20261229000003.
-- Files live in a private Storage bucket. Buyers only ever see a photo the owner has checked, on a listing that's for sale.
-- The database hands out each file name once. A file can't be replaced or removed while its row exists, so an approved photo can't be swapped.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', false, 1000000, array['image/jpeg']);

create table private.market_photos (
  id         uuid primary key default gen_random_uuid(),       -- files are <id>.jpg and <id>-s.jpg
  listing_id uuid not null references private.market_listings (id) on delete cascade,
  state      text not null default 'empty' check (state in ('empty', 'waiting', 'shown', 'refused')),
  position   integer not null default 0,
  created_at timestamptz not null default now()
);
create index market_photos_listing_idx on private.market_photos (listing_id, position, created_at);
create index market_photos_waiting_idx on private.market_photos (created_at) where state = 'waiting';
alter table private.market_photos enable row level security;
revoke all on private.market_photos from public, anon, authenticated, service_role;

create function private.market_photo_id(file text) returns uuid
language sql immutable set search_path = '' as $$
  select case when file ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-s)?\.jpg$' then left(file, 36)::uuid end;
$$;

-- The one rule for files, used by every Storage policy. It answers yes or no and nothing else.
create function public.market_photo_may(p_action text, p_file text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  me   uuid := auth.uid();
  boss boolean := public.is_platform_owner() and (auth.jwt() ->> 'aal') is not distinct from 'aal2';
  ph   private.market_photos;
  seller uuid;
begin
  select * into ph from private.market_photos where id = private.market_photo_id(p_file);
  if ph.id is not null then
    select l.seller into seller from private.market_listings l where l.id = ph.listing_id;
    return coalesce(case p_action
      when 'read' then seller = me or boss or (ph.state = 'shown' and exists (select 1 from private.market_public m where m.id = ph.listing_id))
      when 'write' then seller = me and ph.state = 'empty' and ph.created_at > now() - interval '1 hour'
      else false end, false);
  end if;
  -- No row: a leftover file. Only its uploader or the verified owner can see it, and all they can do is remove it.
  return coalesce(p_action in ('read', 'remove') and (boss or exists (
    select 1 from storage.objects o where o.bucket_id = 'listing-photos' and o.name = p_file and o.owner_id = me::text)), false);
end $$;

create policy "listing photos: read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'listing-photos' and public.market_photo_may('read', name));
create policy "listing photos: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos' and public.market_photo_may('write', name));
create policy "listing photos: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and public.market_photo_may('remove', name));
-- No update policy, on purpose.

create function private.market_photo_bytes() returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0)::bigint from storage.objects where bucket_id = 'listing-photos';
$$;

-- Reserves a file name. Nothing can be uploaded without one.
create function public.market_photo_add(p_listing uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := private.market_me(); allowed integer; made uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('market:' || me, 0));
  perform 1 from private.market_listings where id = p_listing and seller = me;
  if not found then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
  select listings into allowed from private.market_memberships where tier = private.market_tier(me);
  if allowed = 0 then raise exception 'Adding photos needs an Essential, Professional or Elite membership' using errcode = 'insufficient_privilege'; end if;
  delete from private.market_photos where listing_id = p_listing and state = 'empty' and created_at < now() - interval '1 hour';
  if (select count(*) from private.market_photos where listing_id = p_listing) >= 15 then
    raise exception 'A listing can have up to 15 photos' using errcode = 'program_limit_exceeded'; end if;
  -- Two files a photo, with room for tidying up. Stops one account filling the storage by adding and removing.
  if (select count(*) from storage.objects where bucket_id = 'listing-photos' and owner_id = me::text) >= allowed * 30 + 60 then
    raise exception 'You have too many photos stored. Delete old listings you no longer need' using errcode = 'program_limit_exceeded'; end if;
  if private.market_photo_bytes() > 900000000 then
    raise exception 'Photo space is full for now. Email hello@leadrevive.uk and we''ll sort it out' using errcode = 'program_limit_exceeded'; end if;
  insert into private.market_photos (listing_id, position)
    values (p_listing, (select coalesce(max(position), 0) + 1 from private.market_photos where listing_id = p_listing)) returning id into made;
  return made;
end $$;

-- Both files must really be there before the photo joins the queue.
create function public.market_photo_done(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select count(*) from storage.objects where bucket_id = 'listing-photos' and name in (p_id || '.jpg', p_id || '-s.jpg') and metadata ->> 'mimetype' = 'image/jpeg') <> 2 then
    raise exception 'The photo didn''t finish uploading. Try it again' using errcode = 'check_violation'; end if;
  update private.market_photos p set state = 'waiting' from private.market_listings l
   where p.id = p_id and l.id = p.listing_id and l.seller = private.market_me() and p.state = 'empty';
  if not found then raise exception 'That photo isn''t available' using errcode = 'no_data_found'; end if;
end $$;

create function public.market_photo_remove(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.market_photos p using private.market_listings l where p.id = p_id and l.id = p.listing_id and l.seller = private.market_me();
  if not found then raise exception 'That photo isn''t available' using errcode = 'no_data_found'; end if;
end $$;

create function public.market_photo_order(p_listing uuid, p_ids uuid[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform 1 from private.market_listings where id = p_listing and seller = private.market_me();
  if not found then raise exception 'That listing isn''t available' using errcode = 'no_data_found'; end if;
  update private.market_photos set position = array_position(p_ids, id) where listing_id = p_listing and id = any (p_ids);
end $$;

create function public.market_my_photos() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'listing', p.listing_id, 'state', p.state) order by p.listing_id, p.position, p.created_at), '[]')
    from private.market_photos p join private.market_listings l on l.id = p.listing_id where l.seller = auth.uid() and p.state <> 'empty';
$$;

create or replace function private.market_card(l private.market_public) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'division', l.division, 'level', l.level, 'category', l.category, 'title', l.title, 'summary', l.summary,
    'area', l.area, 'price', l.price, 'featured', l.featured, 'listed_at', l.created_at, 'seller', l.seller_name, 'trade', l.trade, 'facts', l.facts,
    'was', case when l.was_price > l.price and l.dropped_at > now() - interval '30 days' then l.was_price end, 'checked', l.checked,
    'photos', (select coalesce(jsonb_agg(p.id order by p.position, p.created_at), '[]') from private.market_photos p where p.listing_id = l.id and p.state = 'shown'));
$$;

-- The owner
create function public.market_owner_photos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  return jsonb_build_object(
    'waiting', (select coalesce(jsonb_agg(w order by w.created_at, w.position), '[]') from (select p.id, p.listing_id as listing, l.title, a.name as seller, p.position, p.created_at from private.market_photos p
        join private.market_listings l on l.id = p.listing_id join private.market_accounts a on a.user_id = l.seller where p.state = 'waiting' order by p.created_at limit 120) w),
    'leftover', (select coalesce(jsonb_agg(o.name), '[]') from (select name from storage.objects where bucket_id = 'listing-photos' and created_at < now() - interval '1 hour'
        and not exists (select 1 from private.market_photos p where p.id = private.market_photo_id(name)) limit 500) o),
    'bytes', private.market_photo_bytes(), 'full', 900000000);
end $$;

-- Takes the exact photos the owner looked at, so one added a moment later isn't approved unseen.
create function public.market_owner_photo_check(p_ids uuid[], p_approve boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  update private.market_photos set state = case when p_approve then 'shown' else 'refused' end where id = any (p_ids) and state in ('waiting', 'shown');
  if not found then raise exception 'Those photos aren''t waiting any more' using errcode = 'no_data_found'; end if;
  perform private.market_log(case when p_approve then 'approved photos' else 'refused photos' end, jsonb_build_object('photos', to_jsonb(p_ids)));
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('public', 'private') and (p.proname like 'market\_photo%' or p.proname in ('market_my_photos', 'market_owner_photos', 'market_owner_photo_check')) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.nspname = 'public' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
  grant execute on function public.market_photo_may(text, text) to anon;
end $$;

commit;
