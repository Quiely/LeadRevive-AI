// Test harness: real Postgres (PGlite, in-process) with the Supabase pieces our migrations rely on:
// roles anon / authenticated / service_role, auth.uid(), and Supabase's default grants.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export type Db = PGlite;

export async function freshDb(): Promise<Db> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(MIGRATIONS + file, "utf8"));
  }
  return db;
}

async function as<T>(db: Db, role: string, sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [sub ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

/** Run queries as a signed-in user (role authenticated, auth.uid() = userId). */
export const asUser = <T>(db: Db, userId: string, fn: () => Promise<T>) => as(db, "authenticated", userId, fn);
/** Run queries as a signed-out visitor. */
export const asAnon = <T>(db: Db, fn: () => Promise<T>) => as(db, "anon", null, fn);
/** Run queries as the backend (bypasses RLS, like Supabase's service role). */
export const asService = <T>(db: Db, fn: () => Promise<T>) => as(db, "service_role", null, fn);

export const ids = {
  wsA: "00000000-0000-4000-8000-00000000000a",
  wsB: "00000000-0000-4000-8000-00000000000b",
  wsP: "00000000-0000-4000-8000-0000000000aa",
  ownerA: "10000000-0000-4000-8000-000000000001",
  agentA: "10000000-0000-4000-8000-000000000002",
  ownerB: "10000000-0000-4000-8000-000000000003",
  ownerP: "10000000-0000-4000-8000-000000000004",
  agentP: "10000000-0000-4000-8000-000000000005",
  stranger: "10000000-0000-4000-8000-000000000009",
};

/** Two Drive workspaces (A essential, B growth) and one Partners Essential agency, created by the backend. */
export async function seed(db: Db): Promise<void> {
  await db.query(
    `insert into workspaces (id, name, division, tier) values
       ($1, 'Dealer A', 'drive', 'essential'), ($2, 'Dealer B', 'drive', 'growth'), ($3, 'Agency P', 'partners', 'essential')`,
    [ids.wsA, ids.wsB, ids.wsP],
  );
  await db.query(
    `insert into members (workspace_id, user_id, role) values
       ($1, $3, 'owner'), ($1, $4, 'agent'), ($2, $5, 'owner'), ($6, $7, 'owner'), ($6, $8, 'agent')`,
    [ids.wsA, ids.wsB, ids.ownerA, ids.agentA, ids.ownerB, ids.wsP, ids.ownerP, ids.agentP],
  );
  await db.query(
    `insert into leads (workspace_id, name, email) values
       ($1, 'Lead in A', 'a@example.invalid'), ($2, 'Lead in B', 'b@example.invalid')`,
    [ids.wsA, ids.wsB],
  );
}

/** Expect a query to be rejected by Postgres (RLS violation, permission denied, constraint...). */
export async function rejects(promise: Promise<unknown>, pattern?: RegExp): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const message = (error as Error).message;
    if (pattern && !pattern.test(message)) throw new Error(`Rejected with unexpected error: ${message}`);
    return message;
  }
  throw new Error("Expected the query to be rejected, but it succeeded");
}
