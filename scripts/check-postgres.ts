// Optional release gate. Loopback with ephemeral SCRAM credentials only. Never uses a supplied database or production dump.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, writeFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { randomBytes, randomInt } from "node:crypto";
import { Client } from "pg";
import { open, rehearse, seal, takeBackup } from "./backup-lib.ts";
import { SUPABASE_STUB_SQL } from "../app/src/data/supabaseStub.ts";
import { freshDb, ids, seed, type Db } from "../tests/db/harness.ts";

if (process.platform === "win32" || !process.getuid?.()) throw new Error("Run as an ordinary Linux or macOS user. Windows users can use WSL.");
for (const k of Object.keys(process.env)) if (k.startsWith("PG")) delete process.env[k];
const tmp = mkdtempSync("/tmp/lr-check-");
chmodSync(tmp, 0o700);
const source = join(tmp, "fresh"), backup = join(tmp, "snapshot"), restore = join(tmp, "restored");
const password = randomBytes(32).toString("base64url");
const port = randomInt(20000, 60000);
const bins = process.env.LR_POSTGRES_BIN;
const pg = (program: string, args: string[]) => execFileSync(bins ? join(bins, program) : program, args,
  { stdio: ["ignore", "pipe", "inherit"], timeout: 45000 });
let running = "";
const clients: Client[] = [];
async function connect() {
  const client = new Client({ host: "127.0.0.1", port, password, user: "lr_test", database: "postgres",
    connectionTimeoutMillis: 5000, statement_timeout: 15000, ssl: false });
  await client.connect();
  clients.push(client);
  return client;
}
function start(dir: string) {
  // The enclosing directory has mode 0700. Loopback only. No caller-supplied connection or persistent credentials.
  pg("pg_ctl", ["-D", dir, "-l", join(tmp, "log"), "-w", "-t", "30", "-o",
    "-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p " + port, "start"]);
  running = dir;
}
async function stop() {
  await Promise.allSettled(clients.splice(0).map(client => client.end()));
  if (running) {
    pg("pg_ctl", ["-D", running, "-m", "fast", "-w", "stop"]);
    running = "";
  }
}
async function run() {
  const pwfile = join(tmp, "init");
  writeFileSync(pwfile, password + "\n", { mode: 0o600 });
  pg("initdb", ["-D", source, "-U", "lr_test", "-A", "scram-sha-256", "--pwfile=" + pwfile, "-E", "UTF8", "--no-locale"]);
  rmSync(pwfile);
  start(source);
  const db = await connect();
  console.log("Local PostgreSQL", (await db.query("show server_version")).rows[0].server_version);
  await db.query(SUPABASE_STUB_SQL);
  const path = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(path).filter(f => f.endsWith(".sql")).sort()) {
    await db.query("begin");
    await db.query(readFileSync(new URL(file, path), "utf8"));
    await db.query("commit");
  }
  // seed only uses query(), shared with the PGlite suite.
  await seed(db as unknown as Db);
  const a = await connect(), b = await connect();
  const pid = async (c: Client) => (await c.query("select pg_backend_pid() pid")).rows[0].pid;
  const pids = [await pid(a), await pid(b)];
  assert.notEqual(...pids as [number, number]);

  // Prove the second transaction actually waited for the first. No timing-based success.
  async function race(first: () => Promise<unknown>, second: () => Promise<unknown>) {
    await a.query("begin");
    await first();
    const result = second().then(value => ({ value, error: null }), error => ({ value: null, error }));
    let blocked = false;
    try {
      for (let i = 0; i < 200; i++) {
        blocked = (await db.query("select $1::int = any(pg_blocking_pids($2::int)) waiting", pids)).rows[0].waiting;
        if (blocked) break;
        await delay(15);
      }
      assert.ok(blocked, "the competing write did not wait for the first transaction");
      await a.query("commit");
    } catch (e) {
      await a.query("rollback");
      throw e;
    }
    return result;
  }

  const consume = async (c: Client, key: string, units = 1) => (await c.query(
    "select consume_enquiry_allowance($1,$2,$3,'2026-12-12T10:00Z'::timestamptz) r",
    [ids.wsA, key, units])).rows[0].r;
  for (const c of [a, b]) await c.query("set role service_role");
  assert.equal((await consume(a, "first", 98)).remaining, 2);
  const repeat = await race(() => consume(a, "same"), () => consume(b, "same"));
  assert.deepEqual([repeat.value?.duplicate, repeat.value?.used], [true, 99]);
  const last = await race(() => consume(a, "last"), () => consume(b, "too-many"));
  assert.deepEqual([last.value?.allowed, last.value?.reason, last.value?.used], [false, "limit_reached", 100]);
  console.log("PASS competing drafts count once and cannot overspend the last unit");

  async function user(c: Client, sub: string) {
    await c.query("reset role");
    await c.query("select set_config('request.jwt.claim.sub',$1,false)", [sub]);
    await c.query("set role authenticated");
  }
  const client = (c: Client, name: string) => c.query("insert into clients(workspace_id,name) values ($1,$2)", [ids.wsP, name]);
  for (const c of [a, b]) await user(c, ids.ownerP);
  for (let i = 1; i <= 4; i++) await client(a, "Example " + i);
  const extra = await race(() => client(a, "Fifth"), () => client(b, "Sixth"));
  assert.equal(extra.error?.code, "23514");
  assert.match(extra.error.message, /Client limit of 5/);
  console.log("PASS two agency workers cannot create a sixth client");

  for (const c of [a, b]) await user(c, ids.agentA);
  const lead = (await db.query("select id from leads where workspace_id=$1", [ids.wsA])).rows[0].id;
  const msg = (await a.query("insert into messages(workspace_id,lead_id,direction,channel,body,status) values ($1,$2,'outbound','email','Example','draft') returning id", [ids.wsA, lead])).rows[0].id;
  const optout = await race(
    () => a.query("update messages set status='approved' where id=$1", [msg]),
    () => b.query("select opt_out_lead($1,$2)", [ids.wsA, lead]));
  assert.equal(optout.error, null);
  assert.equal((await db.query("select status from messages where id=$1", [msg])).rows[0].status, "cancelled");
  console.log("PASS a concurrent opt-out cancels the newly approved reply");

  // An address edit, an opt-out (or deletion) and a send for the new address, all open at once. The send holds
  // the new address's lock and then writes to the lead, exactly as guard_message and contact logging do.
  const s = await connect();
  const agencyClients = (await db.query("select id from clients where workspace_id=$1 order by name limit 2", [ids.wsP])).rows.map(r => r.id);
  const blockedBy = async (waiter: number, holder: number, what: string) => {
    for (let i = 0; i < 200; i++) {
      if ((await db.query("select $1::int = any(pg_blocking_pids($2::int)) w", [holder, waiter])).rows[0].w) return;
      await delay(15);
    }
    assert.fail(what);
  };
  await a.query("reset role");
  await a.query("select set_config('request.jwt.claim.sub','',false)");
  await user(b, ids.ownerP);
  const people: Record<string, string> = {};
  for (const [name, stop] of [["optout", "select opt_out_lead($1,$2)"], ["delete", "select delete_customer($1,$2,array[$2]::uuid[],true)"]] as const) {
    const before = name + ".before@example.invalid", after = name + ".after@example.invalid";
    people[name] = after;
    const id = (await db.query("insert into leads(workspace_id,client_id,name,email) values ($1,$2,'Example',$3) returning id", [ids.wsP, agencyClients[0], before])).rows[0].id;
    await a.query("begin");
    await a.query("update leads set email=$1 where id=$2", [after, id]);
    const stopping = b.query(stop, [ids.wsP, id]).then(() => null, e => e);
    await blockedBy(pids[1], pids[0], name + " did not wait for the address edit");
    await s.query("begin");
    assert.ok((await s.query("select try_share_contact($1,contact_sha256($2)) ok", [ids.wsP, after])).rows[0].ok);
    await a.query("commit");
    await blockedBy(pids[1], await pid(s), name + " did not wait for the send to the new address");
    const sending = await s.query("update leads set updated_at=now() where id=$1", [id]).then(() => null, e => e);
    await s.query(sending ? "rollback" : "commit");
    assert.deepEqual([sending?.message, (await stopping)?.message], [undefined, undefined], name + ": neither side may fail");
    const listed = (await db.query("select client_id from suppressions where workspace_id=$1 and contact_sha256=contact_sha256($2)", [ids.wsP, after])).rows;
    assert.deepEqual(listed.map(r => r.client_id), [agencyClients[0]], name + ": the new address is on that client's opt-out list");
  }
  console.log("PASS an address edited during an opt-out or deletion cannot deadlock or slip through");

  // The opt-out above belongs to one agency client. It must stop that client's replies and no one else's.
  for (const [i, allowed] of [[0, false], [1, true]] as const) {
    const id = (await db.query("insert into leads(workspace_id,client_id,name,email) values ($1,$2,'Example',$3) returning id", [ids.wsP, agencyClients[i], people.optout])).rows[0].id;
    const saved = await b.query("insert into messages(workspace_id,lead_id,direction,channel,body,status) values ($1,$2,'outbound','email','Example','approved')", [ids.wsP, id]).then(() => null, e => e);
    if (allowed) assert.equal(saved, null, saved?.message);
    else assert.match(String(saved?.message), /opted out/);
  }
  console.log("PASS an opt-out from one agency client stops only that client");

  await db.query("insert into private.platform_owners(user_id) values ($1)", [ids.stranger]);
  // The same backup used for the hosted database: read from real PostgreSQL, encrypted, opened and restored.
  const saved = await open(await seal(await takeBackup(db), password), password);
  const practice = await rehearse(saved, freshDb);
  assert.deepEqual(practice.skipped, ["auth.users"]);
  console.log("PASS an encrypted backup of", saved.tables.length, "tables and", practice.rows, "rows restores exactly");

  await stop();
  // Physical copy of this stopped synthetic cluster only, on this PostgreSQL version.
  cpSync(source, backup, { recursive: true });
  cpSync(backup, restore, { recursive: true });
  chmodSync(restore, 0o700);
  start(restore);
  const restored = await connect();
  assert.equal((await restored.query("select enquiries_used from usage_periods")).rows[0].enquiries_used, 100);
  assert.equal((await restored.query("select count(*)::int n from clients")).rows[0].n, 5);
  assert.equal((await restored.query("select status from messages where id=$1", [msg])).rows[0].status, "cancelled");
  await user(restored, ids.ownerB);
  assert.equal((await restored.query("select id from leads where workspace_id=$1", [ids.wsA])).rowCount, 0);
  await user(restored, ids.stranger);
  await assert.rejects(restored.query("select owner_dashboard()"), /authenticator/);
  await restored.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ aal: "aal2" })]);
  const dash = (await restored.query("select owner_dashboard() d")).rows[0].d;
  assert.equal(dash.totals.dealers, 3);
  assert.ok(!JSON.stringify(dash).includes("@example.invalid"));
  console.log("PASS cold restore preserves usage, cancellation, tenant isolation and owner MFA");
}
try { await run(); } catch (err) {
  try { console.error(readFileSync(join(tmp, "log"), "utf8").slice(-1600)); } catch {}
  throw err;
}
finally {
  await stop();
  if (!running) rmSync(tmp, { recursive: true, force: true });
}

