// Migration 20261228000003 made the access rules faster. It must not change who can see or edit what.
// The original per-row checks still exist, so they are the reference here.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, ids, type Db } from "./db/harness.ts";

let db: Db;
const TABLES = ["leads", "lead_status_history", "messages", "lead_events", "tasks", "appointments"] as const;
const original = (table: string) => table === "leads" ? "can_see_client(workspace_id, client_id)" : "can_see_lead(workspace_id, lead_id)";
const users = Object.entries(ids).filter(([key]) => !key.startsWith("ws"));

before(async () => {
  db = await freshDb();
  await seed(db);
  // Backend-style set-up: awkward cases the app itself wouldn't normally create.
  await db.exec("set session_replication_role = replica");
  await db.exec(`
    insert into clients (id, workspace_id, name) values
      ('c0000000-0000-4000-8000-000000000001', '${ids.wsP}', 'Assigned client'),
      ('c0000000-0000-4000-8000-000000000002', '${ids.wsP}', 'Other client'),
      ('c0000000-0000-4000-8000-000000000003', '${ids.wsB}', 'Client in a dealership');
    insert into member_clients (workspace_id, member_id, client_id)
      select workspace_id, id, 'c0000000-0000-4000-8000-000000000001' from members where user_id = '${ids.agentP}';
    -- An agent in the dealership that has a client, who also owns nothing else.
    insert into members (workspace_id, user_id, role) values ('${ids.wsB}', '${ids.agentA}', 'agent');
    insert into leads (workspace_id, client_id, name) values
      ('${ids.wsP}', 'c0000000-0000-4000-8000-000000000001', 'Agency, assigned'),
      ('${ids.wsP}', 'c0000000-0000-4000-8000-000000000002', 'Agency, not assigned'),
      ('${ids.wsP}', null, 'Agency, no client'),
      ('${ids.wsB}', 'c0000000-0000-4000-8000-000000000003', 'Dealership, with a client');
    insert into lead_status_history (workspace_id, lead_id, to_status) select workspace_id, id, 'new' from leads;
    insert into messages (workspace_id, lead_id, direction, channel, body) select workspace_id, id, 'outbound', 'email', 'Hello' from leads;
    insert into lead_events (workspace_id, lead_id, direction, channel, occurred_at) select workspace_id, id, 'outbound', 'phone', now() from leads;
    insert into tasks (workspace_id, lead_id, due_on) select workspace_id, id, current_date from leads;
    insert into appointments (workspace_id, lead_id, starts_at) select workspace_id, id, now() + interval '1 day' from leads;`);
  await db.exec("set session_replication_role = origin");
});

/** What the original rule allows: evaluated for this user, with row security out of the way. */
async function allowed(user: string, table: string): Promise<string[]> {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  const { rows } = await db.query<{ id: string }>(`select id::text from ${table} where ${original(table)} order by 1`);
  await db.query("select set_config('request.jwt.claim.sub', '', false)");
  return rows.map(row => row.id);
}

for (const table of TABLES) {
  test(`${table}: every kind of user sees exactly what the original rule allows`, async () => {
    const seen = new Map<string, number>();
    for (const [name, user] of users) {
      const { rows } = await asUser(db, user, () => db.query<{ id: string }>(`select id::text from ${table} order by 1`));
      assert.deepEqual(rows.map(row => row.id), await allowed(user, table), `${name} on ${table}`);
      seen.set(name, rows.length);
    }
    assert.equal(seen.get("stranger"), 0, "someone in no business sees nothing");
    assert.ok(seen.get("agentP")! > 0 && seen.get("agentP")! < seen.get("ownerP")!, "agency staff see only their clients");
  });
}

test("editing enquiries follows the original rule too", async () => {
  for (const [name, user] of users) {
    const { rows } = await asUser(db, user, () => db.query<{ id: string }>("update leads set next_action = 'Call' returning id::text"));
    assert.deepEqual(rows.map(row => row.id).sort(), await allowed(user, "leads"), name);
  }
});

test("adding a client to a dealership immediately narrows what its agents see", async () => {
  const see = async () => (await asUser(db, ids.agentA, () => db.query("select 1 from leads where workspace_id = $1", [ids.wsA]))).rows.length;
  assert.equal(await see(), 1);
  await db.exec("set session_replication_role = replica");
  await db.query("insert into clients (id, workspace_id, name) values ('c0000000-0000-4000-8000-000000000004', $1, 'New')", [ids.wsA]);
  await db.query("update leads set client_id = 'c0000000-0000-4000-8000-000000000004' where workspace_id = $1", [ids.wsA]);
  await db.exec("set session_replication_role = origin");
  assert.equal(await see(), 0);
});

test("reading a business's enquiries works out access once, not once per row", async () => {
  await asUser(db, ids.ownerA, async () => {
    const { rows } = await db.query<{ "QUERY PLAN": string }>("explain select * from leads where workspace_id = $1", [ids.wsA]);
    const plan = rows.map(row => row["QUERY PLAN"]).join("\n");
    assert.match(plan, /InitPlan/, plan);
  });
});

test("signed-out visitors can't call the new function", async () => {
  const { rows } = await db.query<{ ok: boolean }>("select has_function_privilege('anon', 'public.my_open_workspaces()', 'execute') as ok");
  assert.equal(rows[0]!.ok, false);
});
