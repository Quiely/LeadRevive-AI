// One signed-up account must not be able to fill the shared database (migration 20261228000001).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asService, rejects, ids, type Db } from "./db/harness.ts";
import { friendly } from "../app/src/data/shared.ts";

let db: Db;
before(async () => { db = await freshDb(); await seed(db); });

const count = async (table: string, ws: string) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from ${table} where workspace_id = $1`, [ws])).rows[0]!.n);
const leadA = async () => (await db.query<{ id: string }>("select id from leads where workspace_id = $1 limit 1", [ids.wsA])).rows[0]!.id;

test("oversized enquiry fields are refused on insert and update", async () => {
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into leads (workspace_id, name, details) values ($1, 'Big', jsonb_build_object('message', repeat('x', 3000000)))", [ids.wsA])),
    /leads_size_check/);
  for (const column of ["next_action", "campaign", "stock_ref", "lost_reason", "outcome", "source", "external_ref", "consent_evidence"]) {
    await rejects(asUser(db, ids.agentA, () => db.query(
      `update leads set ${column} = repeat('x', 100000) where workspace_id = $1`, [ids.wsA])), /leads_size_check/);
  }
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into suppressions (workspace_id, contact_sha256, reason) values ($1, repeat('a', 64), repeat('x', 100000))", [ids.wsA])),
    /suppressions_size_check/);
});

test("a long but genuine enquiry still fits, including non-English text", async () => {
  await asUser(db, ids.agentA, () => db.query(
    "insert into leads (workspace_id, name, details, next_action) values ($1, 'Long', jsonb_build_object('message', repeat('é', 10000)), repeat('y', 2000))", [ids.wsA]));
});

test("a workspace has a daily limit that bulk inserts and backdating can't dodge", async () => {
  const before = await count("leads", ids.wsB);
  const add = (n: number, extra = "now()") => asUser(db, ids.ownerB, () => db.query(
    `insert into leads (workspace_id, name, created_at) select $1, 'Bulk', ${extra} from generate_series(1, ${n})`, [ids.wsB]));
  await rejects(add(501), /daily limit/);
  assert.equal(await count("leads", ids.wsB), before, "a refused batch leaves nothing behind");
  await add(500 - before, "now() - interval '9 days'");
  const error = await rejects(add(1, "now() - interval '9 days'"), /daily limit/);
  assert.match(friendly({ code: "54000", message: error }).message, /daily limit/, "dealers see why");

  await asService(db, () => db.query("insert into leads (workspace_id, name) values ($1, 'From the backend')", [ids.wsB]));
  await asUser(db, ids.agentA, () => db.query("insert into leads (workspace_id, name) values ($1, 'Other dealer')", [ids.wsA]));
  await db.query("update leads set created_at = now() - interval '25 hours' where workspace_id = $1", [ids.wsB]);
  await add(1);
});

test("records under an enquiry are limited too, but an opt-out never is", async () => {
  const lead = await leadA();
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel) select $1, $2, 'inbound', 'phone' from generate_series(1, 2001)", [ids.wsA, lead])), /daily limit/);
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into messages (workspace_id, lead_id, direction, channel, body) select $1, $2, 'outbound', 'email', 'Hi' from generate_series(1, 1001)", [ids.wsA, lead])), /daily limit/);
  await asUser(db, ids.agentA, () => db.query(
    "insert into suppressions (workspace_id, contact_sha256) select $1, encode(sha256(n::text::bytea), 'hex') from generate_series(1, 2500) n", [ids.wsA]));
  await asUser(db, ids.agentA, () => db.query("select opt_out_lead($1, $2)", [ids.wsA, lead]));
});

test("internal trigger functions can't be called by users", async () => {
  const { rows } = await db.query<{ f: string }>(
    `select p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prorettype = 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute')`);
  assert.deepEqual(rows, []);
});
