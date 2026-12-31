// Opt-out and approval at the same instant (migration 20261221000001). PGlite has one connection, so these
// tests prove both sides take the same lock and that nothing else changed; the real two-connection race
// is rerun on the live database (docs/supabase.md).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, rejects, ids, type Db } from "./db/harness.ts";

let db: Db;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> =>
  (await db.query<T>(sql, params)).rows[0]!;

async function lead(name: string, email: string): Promise<string> {
  return (await one<{ id: string }>("insert into leads (workspace_id, name, email) values ($1, $2, $3) returning id",
    [ids.wsA, name, email])).id;
}
async function draft(leadId: string): Promise<string> {
  return asUser(db, ids.agentA, async () => (await one<{ id: string }>(
    "insert into messages (workspace_id, lead_id, direction, channel, body, status) values ($1, $2, 'outbound', 'email', 'Hi', 'draft') returning id",
    [ids.wsA, leadId])).id);
}
/** The lock keys this transaction holds, as text, with "share" or "excl". */
const heldLocks = async () => (await db.query<{ k: string; mode: string }>(
  "select (classid::bigint << 32 | objid::bigint)::text as k, mode from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() order by 1")).rows
  .map((r) => r.k);
const lockModes = async () => (await db.query<{ mode: string }>(
  "select mode from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() order by 1")).rows.map((r) => r.mode);
const keyFor = async (email: string) => (await one<{ k: string }>(
  "select (hashtextextended('contact:' || $1 || ':' || contact_sha256($2), 0) & x'ffffffffffffffff'::bigint)::text as k", [ids.wsA, email])).k;

before(async () => {
  db = await freshDb();
  await seed(db);
});

test("approving a reply and recording an opt-out take the same lock, held until commit", async () => {
  const email = "same.person@example.invalid";
  const m = await draft(await lead("Same Person", email));
  const other = await draft(await lead("Someone Else", "someone.else@example.invalid"));

  await db.exec("begin");
  await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [m]));
  const approving = await heldLocks();
  const approvingModes = await lockModes();
  await db.exec("rollback");

  await db.exec("begin");
  await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [other]));
  const approvingOther = await heldLocks();
  await db.exec("rollback");

  await db.exec("begin");
  await db.query("insert into suppressions (workspace_id, contact_sha256) values ($1, contact_sha256($2))", [ids.wsA, email]);
  const optingOut = await heldLocks();
  const optingOutModes = await lockModes();
  await db.exec("rollback");

  assert.equal(approving.length, 1, "approval takes one lock");
  assert.deepEqual(approvingModes, ["ShareLock"], "approvals share it, so they don't block each other");
  assert.deepEqual(optingOutModes, ["ExclusiveLock"], "an opt-out waits for every approval in progress");
  assert.deepEqual(optingOut, approving, "the opt-out waits on the same lock as the approval");
  assert.notDeepEqual(approvingOther, approving, "a different person doesn't wait");
  assert.equal(BigInt.asIntN(64, BigInt(approving[0]!)), BigInt.asIntN(64, BigInt(await keyFor(email))), "the key is the workspace and the hashed address");
  assert.equal((await db.query("select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()")).rows.length, 0,
    "released at the end of the transaction");
});

test("opt_out_lead takes the lock for both email and phone, and still cancels approved replies", async () => {
  const l = (await one<{ id: string }>(
    "insert into leads (workspace_id, name, email, phone_e164) values ($1, 'Both Ways', 'both.ways@example.invalid', '+447700900123') returning id",
    [ids.wsA])).id;
  const m = await draft(l);
  await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [m]));
  await db.exec("begin");
  await asUser(db, ids.agentA, () => db.query("select opt_out_lead($1, $2)", [ids.wsA, l]));
  assert.equal((await heldLocks()).length, 2, "one lock per address");
  await db.exec("commit");
  assert.equal((await one<{ status: string }>("select status from messages where id = $1", [m])).status, "cancelled");
  const again = await draft(l);
  await rejects(asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [again])), /opted out/);
});

test("marking a lead opted out any other way also waits its turn and cancels open replies", async () => {
  const l = (await one<{ id: string }>(
    "insert into leads (workspace_id, name, email, phone_e164) values ($1, 'Direct Stop', 'direct.stop@example.invalid', '+447700900456') returning id",
    [ids.wsA])).id;
  const m = await draft(l);
  await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [m]));
  await db.exec("begin");
  await db.query("update leads set opted_out_at = now() where id = $1", [l]);
  assert.equal((await heldLocks()).length, 2, "both addresses locked, as opt_out_lead does");
  await db.exec("commit");
  assert.equal((await one<{ status: string }>("select status from messages where id = $1", [m])).status, "cancelled");
  const again = await draft(l);
  await rejects(asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [again])), /opted out/);
});

test("the lock functions can't be called by the app or the public", async () => {
  for (const role of ["anon", "authenticated"]) {
    for (const fn of ["public.lock_contact(uuid, text)", "public.try_share_contact(uuid, text)", "public.lock_new_suppression()", "public.lock_opted_out_lead()"]) {
      const r = await one<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [role, fn]);
      assert.equal(r.ok, false, `${role} must not run ${fn}`);
    }
  }
});

test("opt_out_lead takes the address locks before it touches the lead", async () => {
  const src = (await one<{ s: string }>("select prosrc as s from pg_proc where proname = 'opt_out_lead'")).s;
  assert.ok(src.indexOf("lock_lead_contacts") < src.indexOf("update public.leads"), "address locks come first");
  const del = (await one<{ s: string }>("select prosrc as s from pg_proc where proname = 'delete_customer'")).s;
  assert.ok(del.indexOf("lock_lead_contacts") < del.indexOf("for update"), "delete_customer too");
});

test("lock_lead_contacts also holds the leads, so an address can't change once its lock is taken", async () => {
  const l = await lead("Held Still", "held.still@example.invalid");
  const mark = async () => (await one<{ x: string }>("select xmax::text as x from leads where id = $1", [l])).x;
  const before = await mark();
  await db.exec("begin");
  await asUser(db, ids.agentA, () => db.query("select lock_lead_contacts($1, array[$2]::uuid[])", [ids.wsA, l]));
  const held = await mark();
  await db.exec("rollback");
  assert.notEqual(held, before, "the lead row is locked");
});

test("lock_lead_contacts only locks leads the caller can see, and isn't open to the public", async () => {
  const mine = await lead("Visible", "visible.person@example.invalid");
  const theirs = (await one<{ id: string }>("insert into leads (workspace_id, name, email) values ($1, 'Elsewhere', 'elsewhere@example.invalid') returning id", [ids.wsB])).id;
  await db.exec("begin");
  await asUser(db, ids.agentA, () => db.query("select lock_lead_contacts($1, array[$2]::uuid[])", [ids.wsA, mine]));
  assert.equal((await heldLocks()).length, 1);
  await db.exec("rollback");
  await db.exec("begin");
  await asUser(db, ids.agentA, () => db.query("select lock_lead_contacts($1, array[$2]::uuid[])", [ids.wsB, theirs]));
  assert.equal((await heldLocks()).length, 0, "another business's customer");
  await db.exec("rollback");
  const anon = await one<{ ok: boolean }>("select has_function_privilege('anon', 'public.lock_lead_contacts(uuid, uuid[])', 'execute') as ok");
  assert.equal(anon.ok, false);
});
