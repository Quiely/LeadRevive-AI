// The parts of Supabase our migrations rely on, for running the real schema locally (PGlite):
// roles anon / authenticated / service_role, auth.uid(), and Supabase's default grants.
/** The parts of Supabase Storage our rules use. "data" holds the picture itself, for the demo only. */
export const STORAGE_STUB_SQL = `
  create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text not null,
    owner_id text default auth.uid()::text, metadata jsonb, created_at timestamptz default now(), data text, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
`;

/** Who can sign in, with the address they last confirmed. */
export const AUTH_USERS_STUB_SQL = `
  create table if not exists auth.users (id uuid primary key, email text, email_confirmed_at timestamptz default now());
`;

export const SUPABASE_STUB_SQL = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  ${STORAGE_STUB_SQL}
  ${AUTH_USERS_STUB_SQL}
`;
