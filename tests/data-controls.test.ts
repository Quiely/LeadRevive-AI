// Export and deletion of personal data (migration 20261220000005). Deletion is permanent, so this checks
// both that everything goes and that nothing else does.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, rejects, ids, type Db } from "./db/harness.ts";

let db: Db;
const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await db.query<T>(sql, p)).rows;
const as = <T = unknown>(user: string, sql: string, p: unknown[] = []) => asUser(db, user, async () => (await db.query<{ r: T }>(sql, p)).rows[0]!.r);

/** A lead with something in every table that hangs off it. Secret text makes leftovers easy to find. */
async function fullLead(ws: string, name: string, email: string | null, phone: string | null = null): Promise<string> {
  const [l] = await q<{ id: string }>(
    `insert into leads (workspace_id, name, email, phone_e164, received_at, details, next_action) values ($1, $2, $3, $4, now() - interval '9 days', $5::jsonb, $6) returning id`,
    [ws, name, email, phone, JSON.stringify({ message: "SECRET-" + name }), "SECRET-" + name]);
  const id = l!.id;
  await q("insert into messages (workspace_id, lead_id, direction, channel, body) values ($1, $2, 'inbound', 'email', $3)", [ws, id, "SECRET-" + name]);
  await q("insert into lead_events (workspace_id, lead_id, direction, channel, note) values ($1, $2, 'outbound', 'phone', $3)", [ws, id, "SECRET-" + name]);
  await q("insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, current_date)", [ws, id]);
  await q("insert into appointments (workspace_id, lead_id, starts_at) values ($1, $2, now() + interval '1 day')", [ws, id]);
  return id;
}
/** Searches every column of every table in the schema for some text. */
async function found(text: string): Promise<string[]> {
  const tables = await q<{ t: string }>("select tablename as t from pg_tables where schemaname = 'public' order by 1");
  const hits: string[] = [];
  for (const { t } of tables) {
    const [r] = await q<{ n: number }>(`select count(*)::int as n from public.${t} x where to_jsonb(x)::text ilike '%' || $1 || '%'`, [text]);
    if (r!.n) hits.push(`${t}:${r!.n}`);
  }
  return hits;
}

before(async () => {
  db = await freshDb();
  await seed(db);
  await q("insert into members (workspace_id, user_id, role) values ($1, '10000000-0000-4000-8000-0000000000ad', 'admin')", [ids.wsB]);
});
const ADMIN_B = "10000000-0000-4000-8000-0000000000ad";

test("a customer export has everything about them, nothing about staff or others, and is logged", async () => {
  const one = await fullLead(ids.wsB, "Exporta", "same@example.invalid");
  const two = await fullLead(ids.wsB, "Exportb", "SAME@example.invalid");
  await fullLead(ids.wsB, "Bystander", "other@example.invalid");
  assert.equal(await as(ids.ownerB, "select (select string_agg(name, ',') from related_enquiries($1, $2)) as r", [ids.wsB, one]), "Exportb");
  const single = JSON.stringify(await as(ADMIN_B, "select customer_data($1, $2, array[$2::uuid]) as r", [ids.wsB, one]));
  const both = await as<{ enquiries: Record<string, unknown[]>[] }>(ids.ownerB, "select customer_data($1, $2, $3) as r", [ids.wsB, one, [one, two]]);
  assert.ok(single.includes("SECRET-Exporta") && !single.includes("Exportb"));
  assert.equal(both.enquiries.length, 2);
  const text = JSON.stringify(both);
  assert.ok(!text.includes("Bystander") && !text.includes(ids.ownerB) && !text.includes(ADMIN_B) && !text.includes(ids.wsB));
  for (const part of ["messages", "contact_log", "follow_ups", "appointments", "status_history"]) assert.ok(both.enquiries[0]![part]!.length > 0, part);
  const log = await q("select actor_id, details from audit_log where action = 'export' and target_id = $1 order by id", [one]);
  assert.deepEqual(log, [{ actor_id: ADMIN_B, details: { enquiries: 1 } }, { actor_id: ids.ownerB, details: { enquiries: 2 } }]);
});

test("the export covers every column that could hold personal data", async () => {
  // A new column on leads must be exported or consciously left out here.
  const cols = (await q<{ c: string }>("select column_name as c from information_schema.columns where table_schema='public' and table_name='leads'")).map((r) => r.c);
  const [l] = await q<{ id: string }>("select id from leads where name = 'Exporta'");
  const data = await as<{ enquiries: { enquiry: object }[] }>(ids.ownerB, "select customer_data($1, $2, array[$2::uuid]) as r", [ids.wsB, l!.id]);
  const left = cols.filter((c) => !(c in data.enquiries[0]!.enquiry)).sort();
  assert.deepEqual(left, ["assigned_member_id", "client_id", "enquiry_price_at", "price_set_at", "workspace_id"]);
});

test("deleting a customer leaves no trace of their details, and nobody else is touched", async () => {
  const [l] = await q<{ id: string }>("select id from leads where name = 'Exporta'");
  const before = await found("SECRET-Bystander");
  assert.equal(await as<number>(ADMIN_B, "select delete_customer($1, $2, (select array_agg(id) from leads where name in ('Exporta', 'Exportb')), false) as r", [ids.wsB, l!.id]), 2);
  for (const t of ["SECRET-Exporta", "SECRET-Exportb", "same@example.invalid", "Exporta"]) assert.deepEqual(await found(t), [], t);
  assert.deepEqual(await found("SECRET-Bystander"), before);
  const [log] = await q("select actor_id, action, details from audit_log where target_table = 'leads' and target_id = $1 and action = 'delete'", [l!.id]);
  assert.equal(log!.actor_id, ADMIN_B);
  assert.equal((await q("select 1 from suppressions where workspace_id = $1", [ids.wsB])).length, 0, "not opted out, so not listed");
});

test("without the related option only that enquiry goes", async () => {
  const keep = await fullLead(ids.wsB, "Keepme", null, "+447700900111");
  const gone = await fullLead(ids.wsB, "Goneone", null, "+447700900111");
  assert.equal(await as<number>(ids.ownerB, "select delete_customer($1, $2, array[$2::uuid], false) as r", [ids.wsB, gone]), 1);
  assert.equal((await q("select 1 from leads where id = $1", [keep])).length, 1);
});

test("nothing extra is ever included: wrong, unrelated, changed or other-client choices are refused", async () => {
  const me = await fullLead(ids.wsB, "Parent", "family@example.invalid");
  const child = await fullLead(ids.wsB, "Child", "family@example.invalid");
  const stranger = await fullLead(ids.wsB, "Unrelated", "unrelated@example.invalid");
  const del = (choice: (string | null)[] | null) => as(ids.ownerB, "select delete_customer($1, $2, $3, false) as r", [ids.wsB, me, choice]);
  for (const bad of [[me, stranger], [child], [], null, [me, ids.wsA], [me, null]]) await rejects(del(bad), /changed since you looked/);
  await q("update leads set email = 'moved@example.invalid' where id = $1", [child]); // changed after the list was shown
  await rejects(del([me, child]), /changed since you looked/);
  assert.equal((await q("select 1 from leads where id = any($1)", [[me, child, stranger]])).length, 3);

  const clients = await q<{ id: string }>("insert into clients (workspace_id, name) values ($1, 'One'), ($1, 'Two') returning id", [ids.wsP]);
  const [a, b] = [await fullLead(ids.wsP, "Agencya", null, "+447700900333"), await fullLead(ids.wsP, "Agencyb", null, "+447700900333")];
  await q("update leads set client_id = $2 where id = $1", [a, clients[0]!.id]);
  await q("update leads set client_id = $2 where id = $1", [b, clients[1]!.id]);
  assert.equal(await as(ids.ownerP, "select (select count(*)::int from related_enquiries($1, $2)) as r", [ids.wsP, a]), 0);
  await rejects(as(ids.ownerP, "select customer_data($1, $2, $3) as r", [ids.wsP, a, [a, b]]), /changed since/);
});

test("an existing opt-out doesn't spread to other details, and exports show opt-outs held only on the list", async () => {
  const out = await fullLead(ids.wsB, "Outperson", null, "+447700900444");
  const other = await fullLead(ids.wsB, "Otherperson", "otherperson@example.invalid", "+447700900444");
  await q("update leads set opted_out_at = now() where id = $1", [out]);
  await as(ids.ownerB, "select delete_customer($1, $2, $3, false) as r", [ids.wsB, out, [out, other]]);
  const listed = async (address: string) => (await q("select 1 from suppressions where workspace_id = $1 and contact_sha256 = contact_sha256($2)", [ids.wsB, address])).length;
  assert.deepEqual([await listed("+447700900444"), await listed("otherperson@example.invalid")], [1, 0]);
  const again = (await q<{ id: string }>("insert into leads (workspace_id, name, phone_e164) values ($1, 'Returns', '+447700900444') returning id", [ids.wsB]))[0]!.id;
  const data = await as<{ enquiries: { id: string; opted_out_at: unknown; on_opt_out_list: boolean }[] }>(ids.ownerB, "select business_data($1) as r", [ids.wsB]);
  const row = data.enquiries.find((e) => e.id === again)!;
  assert.deepEqual([row.opted_out_at, row.on_opt_out_list], [null, true]);
});

test("an opt-out survives deletion, as a hash only", async () => {
  const had = await fullLead(ids.wsB, "Optedalready", "already@example.invalid");
  await asUser(db, ids.ownerB, () => db.query("select opt_out_lead($1, $2)", [ids.wsB, had]));
  await asUser(db, ids.ownerB, () => db.query("update leads set email = 'changed@example.invalid' where id = $1", [had]));
  const asks = await fullLead(ids.wsB, "Asksnow", "asks@example.invalid", "+447700900222");
  await as(ids.ownerB, "select delete_customer($1, $2, array[$2::uuid], false) as r", [ids.wsB, had]);
  await as(ids.ownerB, "select delete_customer($1, $2, array[$2::uuid], true) as r", [ids.wsB, asks]);
  for (const t of ["already@", "changed@", "asks@example", "447700900222"]) assert.deepEqual(await found(t), [], t);
  for (const address of ["already@example.invalid", "changed@example.invalid", "asks@example.invalid"]) {
    await q("insert into leads (workspace_id, name, email) values ($1, 'Back again', $2)", [ids.wsB, address]);
    await rejects(asUser(db, ids.ownerB, () => db.query(
      "insert into messages (workspace_id, lead_id, direction, channel, body, status) select workspace_id, id, 'outbound', 'email', 'Hi', 'approved' from leads where email = $1", [address])), /opted out/);
  }
});

test("agents, other businesses and visitors can't export or delete", async () => {
  const [l] = await q<{ id: string }>("select id from leads where workspace_id = $1 limit 1", [ids.wsA]);
  const calls: [string, unknown[]][] = [
    ["select customer_data($1, $2, array[$2::uuid]) as r", [ids.wsA, l!.id]], ["select (select count(*) from related_enquiries($1, $2)) as r", [ids.wsA, l!.id]],
    ["select delete_customer($1, $2, array[$2::uuid], true) as r", [ids.wsA, l!.id]], ["select business_data($1) as r", [ids.wsA]],
    ["select delete_business($1, 'Dealer A') as r", [ids.wsA]],
  ];
  for (const user of [ids.agentA, ids.ownerB, ids.stranger]) for (const [sql, p] of calls) await rejects(as(user, sql, p), /Only (?:an|the) owner/);
  for (const [sql, p] of calls) await rejects(asAnon(db, () => db.query(sql, p)), /permission denied/);
  await rejects(as(ADMIN_B, "select business_data($1) as r", [ids.wsB]), /Only the owner/);
  await rejects(as(ADMIN_B, "select delete_business($1, 'Dealer B') as r", [ids.wsB]), /Only the owner/);
  await rejects(as(ids.ownerB, "select delete_customer($1, $2, array[$2::uuid], false) as r", [ids.wsB, l!.id]), /couldn't be found/);
  await rejects(as(ids.ownerB, "select check_customer_choice($1, $2, array[$2::uuid]) as r", [ids.wsB, l!.id]), /permission denied/);
  assert.equal((await q("select 1 from leads where id = $1", [l!.id])).length, 1);
});

test("a whole-business export covers every table with that business's data", async () => {
  const data = await as<Record<string, unknown>>(ids.ownerB, "select business_data($1) as r", [ids.wsB]);
  assert.ok(JSON.stringify(data).includes("SECRET-Bystander") && !JSON.stringify(data).includes("Lead in A"));
  // Every table with a workspace_id is exported, or listed here with a reason.
  const tables = (await q<{ t: string }>("select table_name as t from information_schema.columns where table_schema='public' and column_name='workspace_id' and table_name in (select tablename from pg_tables where schemaname='public') order by 1")).map((r) => r.t);
  assert.deepEqual(tables, ["appointments", "audit_log", "clients", "lead_events", "lead_status_history", "leads",
    "member_clients" /* who sees which client: internal */, "members", "messages", "subscriptions" /* billing, none yet */,
    "suppressions", "tasks", "templates", "usage_events" /* anonymous counts */, "usage_periods" /* anonymous counts */]);
});

test("deleting a business needs its exact name, removes everything, and leaves other businesses alone", async () => {
  await rejects(as(ids.ownerB, "select delete_business($1, 'dealer b') as r", [ids.wsB]), /exactly/);
  await rejects(as(ids.ownerB, "select delete_business($1, null) as r", [ids.wsB]), /exactly/);
  const others = (await q("select 1 from leads where workspace_id <> $1", [ids.wsB])).length;
  await as(ids.ownerB, "select delete_business($1, ' Dealer B ') as r", [ids.wsB]);
  assert.deepEqual(await found(ids.wsB), []);
  assert.deepEqual(await found("SECRET-Bystander"), []);
  assert.equal((await q("select 1 from leads")).length, others);
  // An agency too: clients can't normally be deleted while they have leads.
  const [c] = await q<{ id: string }>("insert into clients (workspace_id, name) values ($1, 'Client X') returning id", [ids.wsP]);
  await q("insert into leads (workspace_id, client_id, name) values ($1, $2, 'Agency lead')", [ids.wsP, c!.id]);
  await as(ids.ownerP, "select delete_business($1, 'Agency P') as r", [ids.wsP]);
  assert.deepEqual(await found(ids.wsP), []);
});
