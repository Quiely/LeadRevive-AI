// The customer journey in the database: two dealers who sign up themselves, from first enquiry to leaving.
// Steps that don't exist yet (choosing a plan, checkout, billing history) are listed in docs/master-audit.md, not faked here.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, asUser, asAnon, asService, rejects, type Db } from "./db/harness.ts";

const ANN = "20000000-0000-4000-8000-000000000001", BOB = "20000000-0000-4000-8000-000000000002", BOSS = "20000000-0000-4000-8000-0000000000b0";
let db: Db, annWs: string, bobWs: string, lead: string;
const call = <T>(user: string, sql: string, p: unknown[] = []) =>
  asUser(db, user, async () => (await db.query<{ r: T }>(`select ${sql} as r`, p)).rows[0]!.r);
const addLead = (user: string, ws: string, name: string) => asUser(db, user, async () => (await db.query<{ id: string }>(
  "insert into leads (workspace_id, name, email) values ($1, $2, 'buyer@example.invalid') returning id", [ws, name])).rows[0]!.id);
const uses = (ws: string, user: string) => call<boolean>(user, "can_use_feature($1, 'lead_capture')", [ws]);
const subscribe = (status: string, end: string | null, updated = "now()") => asService(db, () => db.query(
  `insert into subscriptions (workspace_id, status, current_period_end, updated_at) values ($1, $2, now() + $3::interval, ${updated})
   on conflict (workspace_id) do update set status = excluded.status, current_period_end = excluded.current_period_end, updated_at = excluded.updated_at`,
  [annWs, status, end]));

before(async () => {
  db = await freshDb();
  await db.query("insert into private.platform_owners (user_id) values ($1)", [BOSS]);
});

test("two dealers sign up, each gets their own office, and a visitor can't", async () => {
  annWs = await call(ANN, "create_my_workspace('Ann Cars', 'drive')");
  bobWs = await call(BOB, "create_my_workspace('Bob Cars', 'drive')");
  await rejects(asAnon(db, () => db.query("select create_my_workspace('Nobody', 'drive')")), /permission denied/);
  for (const [user, name] of [[ANN, "Ann Cars"], [BOB, "Bob Cars"]] as const) {
    const seen = await asUser(db, user, async () => (await db.query<{ name: string }>("select name from workspaces")).rows);
    assert.deepEqual(seen, [{ name }]);
  }
});

test("a buyer's details reach the right dealer and nobody else, even with the exact address", async () => {
  lead = await addLead(ANN, annWs, "Private Buyer");
  await addLead(BOB, bobWs, "Bob's Buyer");
  for (const table of ["leads", "lead_overview"]) {
    const seen = await asUser(db, BOB, async () => (await db.query(`select * from ${table} where id = $1`, [lead])).rows);
    assert.deepEqual(seen, [], table);
    await rejects(asAnon(db, () => db.query(`select * from ${table}`)), /permission denied/);
  }
  await rejects(call(BOB, "business_data($1)", [annWs]));
  await rejects(call(BOB, "performance_report($1, current_date, current_date)", [annWs]));
  await rejects(addLead(BOB, annWs, "Planted"));
});

test("the dealer replies, and the queue and report follow", async () => {
  await asUser(db, ANN, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, note) values ($1, $2, 'outbound', 'phone', 'Booked a visit')", [annWs, lead]));
  const events = await asUser(db, ANN, async () => (await db.query("select 1 from lead_events where lead_id = $1", [lead])).rows.length);
  assert.equal(events, 1);
  const report = await call<object>(ANN, "performance_report($1, current_date - 1, current_date + 1)", [annWs]);
  assert.ok(Object.keys(report).length > 0);
  assert.doesNotMatch(JSON.stringify(report), /Bob/);
});

test("paid features follow the subscription, with time to fix a failed payment", async () => {
  assert.equal(await uses(annWs, ANN), true, "free pilot");
  const cases: [string, string | null, boolean, string?][] = [
    ["active", "-3 days", true], ["trialing", "1 day", true], ["trialing", "-1 day", false],
    ["past_due", "-13 days", true], ["past_due", "-15 days", false], ["past_due", null, false, "now() - interval '15 days'"],
    ["cancelled", "2 days", true], ["cancelled", "-1 minute", false], ["cancelled", null, false], ["incomplete", "5 days", false],
  ];
  for (const [status, end, allowed, updated] of cases) {
    await subscribe(status, end, updated);
    assert.equal(await uses(annWs, ANN), allowed, `${status}, ends ${end}`);
  }
  assert.equal(await uses(bobWs, BOB), true, "another dealer isn't affected");
  assert.equal(await uses(bobWs, ANN), false, "and you still can't ask about them");
});

test("customers can't mark themselves as paid, or call the check directly", async () => {
  await rejects(asUser(db, ANN, () => db.query("update subscriptions set status = 'active'")), /permission denied/);
  await rejects(call(ANN, "private.plan_is_live($1)", [annWs]), /permission denied/);
});

test("after cancelling, a dealer can't add enquiries but can read, opt out, export and delete", async () => {
  await subscribe("cancelled", "-1 day");
  await rejects(addLead(ANN, annWs, "Too late"), /row-level security/);
  const seen = await asUser(db, ANN, async () => (await db.query("select id from leads")).rows.length);
  assert.equal(seen, 1);
  assert.match(JSON.stringify(await call(ANN, "business_data($1)", [annWs])), /Private Buyer/);
  await asUser(db, ANN, () => db.query("select opt_out_lead($1, $2)", [annWs, lead]));
  await asUser(db, ANN, () => db.query("select delete_business($1, 'Ann Cars')", [annWs]));
  const left = await db.query<{ name: string }>("select name from workspaces");
  assert.deepEqual(left.rows, [{ name: "Bob Cars" }]);
});

test("a dealer can't open the private studio, and the owner sees no buyer", async () => {
  await rejects(call(BOB, "owner_dashboard()"), /access|permission/);
  await db.query("select set_config('request.jwt.claims', '{\"aal\":\"aal2\"}', false)");
  const view = JSON.stringify(await call(BOSS, "owner_dashboard()"));
  assert.match(view, /Bob Cars/);
  assert.doesNotMatch(view, /Buyer|buyer@/);
});
