// The platform owner's private dashboard (migration 20261220000006): locked to one person, and free of customer data.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, rejects, ids, type Db } from "./db/harness.ts";

let db: Db;
const BOSS = "10000000-0000-4000-8000-0000000000b0";
const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
type Dash = { totals: Record<string, number>; months: { month: string; joined: number }[]; by_plan: Record<string, unknown>[];
  businesses: Record<string, unknown>[]; database_bytes: number };
const dash = (user: string) => asUser(db, user, async () => (await db.query<{ r: Dash }>("select owner_dashboard() as r")).rows[0]!.r);

before(async () => { db = await freshDb(); await seed(db); });

test("the list starts empty: nobody gets in, not even a dealer's owner", async () => {
  for (const user of [BOSS, ids.ownerA, ids.stranger]) {
    await rejects(dash(user), /don't have access/);
    assert.equal((await asUser(db, user, () => db.query<{ r: boolean }>("select is_platform_owner() as r"))).rows[0]!.r, false);
  }
});

test("users can't see the list, add themselves, or mark businesses as tests", async () => {
  await q("insert into private.platform_owners (user_id) values ($1)", [BOSS]);
  await rejects(asUser(db, ids.ownerA, () => db.query("select * from private.platform_owners")), /permission denied/);
  await rejects(asUser(db, ids.ownerA, () => db.query("insert into private.platform_owners (user_id) values ($1)", [ids.ownerA])), /permission denied/);
  await rejects(asUser(db, BOSS, () => db.query("select * from private.platform_owners")), /permission denied/);
  await rejects(asUser(db, ids.ownerA, () => db.query("update workspaces set is_test = true where id = $1", [ids.wsA])), /permission denied/);
  await rejects(asUser(db, ids.ownerA, () => db.query("select set_test_business($1, true)", [ids.wsA])), /don't have access/);
  await rejects(dash(ids.ownerA), /don't have access/);
  for (const sql of ["select owner_dashboard()", "select is_platform_owner()", `select set_test_business('${ids.wsA}', true)`]) {
    await rejects(asAnon(db, () => db.query(sql)), /permission denied/);
  }
});

test("the list alone cannot unlock either operation, and private functions stay private", async () => {
  const claims = async (value: unknown) =>
    q("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(value)]);
  for (const invalid of [null, {}, { aal: "aal1" }, { user_metadata: { aal: "aal2" } }, { aal: "other" }]) {
    await claims(invalid);
    await rejects(dash(BOSS), /authenticator/);
    await rejects(asUser(db, BOSS, () => db.query("select set_test_business($1, true)", [ids.wsA])), /authenticator/);
  }
  assert.equal((await q("select is_test from workspaces where id = $1", [ids.wsA]))[0]!.is_test, false);
  await claims({ aal: "aal2" });
  await rejects(dash(ids.ownerA), /don't have access/);
  await rejects(asUser(db, ids.ownerA, () => db.query("select set_test_business($1, true)", [ids.wsA])), /don't have access/);
  for (const sql of ["select private.owner_dashboard()", "select private.require_verified_owner()",
    "select private.set_test_business($1, true)"]) {
    await rejects(asUser(db, BOSS, () => db.query(sql, sql.includes("$1") ? [ids.wsA] : [])), /permission denied/);
  }
  // The remaining tests exercise an allowlisted user with a verified second factor.
});

test("being on the list gives figures only, not access to any dealer's records", async () => {
  for (const t of ["leads", "messages", "lead_events", "workspaces", "audit_log"]) {
    assert.equal((await asUser(db, BOSS, () => db.query(`select * from ${t}`))).rows.length, 0, t);
  }
});

test("no customer detail can appear in it", async () => {
  await q(`insert into leads (workspace_id, name, email, phone_e164, source, stock_ref, next_action, details) values
    ($1, 'SECRETNAME', 'secret@example.invalid', '+447700900999', 'SECRETSOURCE', 'SECRETSTOCK', 'SECRETNOTE', '{"message":"SECRETMESSAGE"}')`, [ids.wsA]);
  const d = await dash(BOSS);
  assert.ok(!/secret|447700900999/i.test(JSON.stringify(d)));
  // Only these fields may ever appear for a business. Adding one means deciding it here.
  assert.deepEqual(Object.keys(d.businesses[0]!).sort(), ["created_at", "division", "drafted_this_month", "enquiries", "enquiries_30d",
    "enquiry_limit", "id", "is_test", "last_active", "list_pence", "name", "subscription", "team", "tier"]);
});

test("money: only active subscriptions count as paying, and tests are left out", async () => {
  let t = (await dash(BOSS)).totals;
  assert.deepEqual([t.dealers, t.paying, t.paying_pence, t.list_pence], [3, 0, 0, 29900 + 59900 + 29900]);
  await q("insert into subscriptions (workspace_id, status) values ($1, 'active'), ($2, 'trialing'), ($3, 'past_due')", [ids.wsB, ids.wsA, ids.wsP]);
  t = (await dash(BOSS)).totals;
  assert.deepEqual([t.paying, t.trialing, t.past_due, t.paying_pence], [1, 1, 1, 59900]);
  await asUser(db, BOSS, () => db.query("select set_test_business($1, true)", [ids.wsB]));
  const d = await dash(BOSS);
  assert.deepEqual([d.totals.dealers, d.totals.paying, d.totals.paying_pence], [2, 0, 0]);
  assert.equal(d.businesses.length, 3, "tests are still listed, at the end");
  assert.equal(d.businesses[2]!.is_test, true);
  assert.equal(d.by_plan.reduce((n, p) => n + Number(p.dealers), 0), 2);
  await rejects(asUser(db, BOSS, () => db.query("select set_test_business($1, true)", [BOSS])), /couldn't be found/);
});

test("six months of sign-ups, ending this month, and it works with no dealers at all", async () => {
  const d = await dash(BOSS);
  assert.equal(d.months.length, 6);
  assert.equal(d.months[5]!.joined, 2);
  assert.ok(d.database_bytes > 0);
  await q("update workspaces set is_test = true");
  const none = await dash(BOSS);
  assert.deepEqual([none.totals.dealers, none.totals.list_pence, none.totals.enquiries_30d, none.by_plan.length], [0, 0, 0, 0]);
});
