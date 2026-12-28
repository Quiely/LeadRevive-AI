-- LeadRevive AI: customer support requests and app problem reports (T49).
-- The owner's side needs 20261222000001_owner_mfa.sql: apply that first, or requests can't be read.
--
--  * Both tables are private: no table access for anyone. Customers reach only their own requests.
--  * A problem report holds no message text a customer typed, no email, no phone and no token. The app sends a short
--    technical description; it is cleaned again here because a browser can send anything.
--  * Requests are deleted after two years, as the privacy notice says, or sooner by the owner.
--  * Nothing is emailed. Replies appear in the customer's Help page.
create table private.support_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null,
  email        text check (char_length(email) <= 254),
  -- Kept if the business is deleted, so a "please delete everything" request can still be answered.
  workspace_id uuid references public.workspaces (id) on delete set null,
  topic        text not null check (topic in ('sign_in', 'using', 'membership', 'privacy', 'problem', 'idea', 'complaint')),
  message      text not null check (char_length(btrim(message)) between 10 and 2000),
  status       text not null default 'open' check (status in ('open', 'answered', 'closed')),
  reply        text check (char_length(reply) <= 2000),
  created_at   timestamptz not null default now(),
  replied_at   timestamptz,
  check (status <> 'answered' or (reply is not null and replied_at is not null))
);
create index support_requests_user_idx on private.support_requests (user_id, created_at desc);
create index support_requests_open_idx on private.support_requests (created_at) where status = 'open';

create table private.app_problems (
  fingerprint text primary key,
  kind        text not null check (kind in ('crash', 'update', 'background')),
  screen      text not null,
  detail      text not null,
  version     text not null,
  times       integer not null default 1,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  fixed_at    timestamptz,
  fix_note    text check (char_length(fix_note) <= 300),
  came_back   integer not null default 0
);
create table private.app_problem_senders (
  user_id uuid not null,
  day     date not null,
  sent    integer not null default 1,
  primary key (user_id, day)
);
alter table private.support_requests enable row level security;      -- no policies: only the functions below
alter table private.app_problems enable row level security;
alter table private.app_problem_senders enable row level security;
revoke all on private.support_requests, private.app_problems, private.app_problem_senders
  from public, anon, authenticated, service_role;

create function public.ask_support(p_workspace uuid, p_topic text, p_message text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Please sign in first' using errcode = 'insufficient_privilege';
  elsif p_workspace is not null and not public.is_member(p_workspace) then
    raise exception 'You don''t have access to this business' using errcode = 'insufficient_privilege';
  elsif char_length(btrim(coalesce(p_message, ''))) not between 10 and 2000 then
    raise exception 'Please use between 10 and 2,000 characters' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('support:' || me, 0));
  if (select count(*) from private.support_requests r where r.user_id = me and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'You can send 10 requests a day. Email hello@leadrevive.uk if it''s urgent' using errcode = 'program_limit_exceeded';
  end if;
  delete from private.support_requests where created_at < now() - interval '2 years';
  insert into private.support_requests (user_id, email, workspace_id, topic, message)
  values (me, left(auth.jwt() ->> 'email', 254), p_workspace, p_topic, btrim(p_message));
end $$;

create function public.my_support_requests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'topic', r.topic, 'message', r.message, 'status', r.status,
           'reply', r.reply, 'created_at', r.created_at, 'replied_at', r.replied_at) order by r.created_at desc), '[]'::jsonb)
    from (select * from private.support_requests where user_id = auth.uid() order by created_at desc limit 50) r;
$$;

-- Removes anything that could identify a person or open an account. Deliberately blunt.
create function private.clean_problem(p text, p_max integer) returns text
language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(p, ''),
    '[[:cntrl:]]+', ' ', 'g'),
    '"[^"]*"?', '[text]', 'g'),                 -- some browser errors quote the text they failed on
    '[^[:space:]]+@[^[:space:]]+', '[email]', 'g'),
    '(https?|blob|data):[^[:space:])]+', '[link]', 'gi'),
    '[A-Za-z0-9_.-]{25,}', '[code]', 'g'),
    '\+?[0-9][0-9 ()-]{4,}[0-9]', '[number]', 'g')), p_max);
$$;

create function public.report_problem(p_kind text, p_screen text, p_detail text, p_version text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_detail text := coalesce(nullif(private.clean_problem(p_detail, 200), ''), 'No detail');
  v_screen text := case when p_screen ~ '^[a-z]{1,20}$' then p_screen else 'other' end;
  v_version text := case when p_version ~ '^[A-Za-z0-9_-]{1,20}$' then p_version else 'unknown' end;
  v_print text;
begin
  if me is null then return; end if;
  if p_kind is null or p_kind not in ('crash', 'update', 'background') then return; end if;
  insert into private.app_problem_senders as s (user_id, day) values (me, current_date)
    on conflict (user_id, day) do update set sent = s.sent + 1 where s.sent < 30;
  if not found then return; end if;                                   -- quiet limit: a report must never cause another error
  delete from private.app_problem_senders where day < current_date - 7;
  v_print := md5(p_kind || '|' || v_screen || '|' || v_detail);
  if not exists (select 1 from private.app_problems where fingerprint = v_print)
     and (select count(*) from private.app_problems) >= 500 then return; end if;
  insert into private.app_problems as a (fingerprint, kind, screen, detail, version)
  values (v_print, p_kind, v_screen, v_detail, v_version)
  on conflict (fingerprint) do update set times = a.times + 1, last_seen = now(), version = excluded.version,
    -- Only a newer version counts as coming back: open tabs keep running the old one after a fix.
    came_back = a.came_back + (a.fixed_at is not null and a.version <> excluded.version)::integer,
    fixed_at = case when a.version <> excluded.version then null else a.fixed_at end;
end $$;

create function public.support_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  return jsonb_build_object(
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'email', r.email, 'business', w.name, 'topic', r.topic,
        'message', r.message, 'status', r.status, 'reply', r.reply, 'created_at', r.created_at, 'replied_at', r.replied_at)
        order by (r.status = 'open') desc, case when r.status = 'open' then r.created_at end, r.created_at desc)
      from (select * from private.support_requests order by (status = 'open') desc, created_at desc limit 200) r
      left join public.workspaces w on w.id = r.workspace_id), '[]'::jsonb),
    'problems', coalesce((select jsonb_agg(jsonb_build_object('id', p.fingerprint, 'kind', p.kind, 'screen', p.screen,
        'detail', p.detail, 'version', p.version, 'times', p.times, 'first_seen', p.first_seen, 'last_seen', p.last_seen,
        'fixed_at', p.fixed_at, 'fix_note', p.fix_note, 'came_back', p.came_back)
        order by (p.fixed_at is null) desc, p.last_seen desc)
      from private.app_problems p), '[]'::jsonb));
end $$;

create function public.answer_support(p_id uuid, p_reply text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  -- An empty reply closes the request (spam, or already sorted by phone or email).
  update private.support_requests set
    reply = coalesce(nullif(btrim(p_reply), ''), reply),
    replied_at = case when nullif(btrim(p_reply), '') is null then replied_at else now() end,
    status = case when nullif(btrim(p_reply), '') is null then 'closed' else 'answered' end
  where id = p_id;
  if not found then raise exception 'That request couldn''t be found' using errcode = 'no_data_found'; end if;
end $$;

create function public.delete_support(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  delete from private.support_requests where id = p_id;
  if not found then raise exception 'That request couldn''t be found' using errcode = 'no_data_found'; end if;
end $$;

create function public.mark_problem_fixed(p_id text, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_verified_owner();
  if nullif(btrim(p_note), '') is null then
    raise exception 'Please say what fixed it' using errcode = 'check_violation';
  end if;
  update private.app_problems set fixed_at = now(), fix_note = left(btrim(p_note), 300) where fingerprint = p_id;
  if not found then raise exception 'That problem couldn''t be found' using errcode = 'no_data_found'; end if;
end $$;

revoke all on function public.ask_support(uuid, text, text), public.my_support_requests(), public.report_problem(text, text, text, text),
  public.support_inbox(), public.answer_support(uuid, text), public.delete_support(uuid), public.mark_problem_fixed(text, text), private.clean_problem(text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.ask_support(uuid, text, text), public.my_support_requests(), public.report_problem(text, text, text, text),
  public.support_inbox(), public.answer_support(uuid, text), public.delete_support(uuid), public.mark_problem_fixed(text, text) to authenticated;
