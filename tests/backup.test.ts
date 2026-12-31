// The backup: complete, encrypted, and restorable into a database built from this repository.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, rejects, ids, type Db } from "./db/harness.ts";
import { takeBackup, seal, open, restoreInto, rehearse, type Backup } from "../scripts/backup-lib.ts";

const PASS = "a long practice passphrase";
let db: Db;
let backup: Backup;

before(async () => {
  db = await freshDb();
  await seed(db);
  await db.query(`insert into templates (workspace_id, name, body) values ($1, 'Quotes " and \\ and £', E'Line one\nLine two 🚗')`, [ids.wsA]);
  await db.query("update workspaces set opening_hours = opening_hours where id = $1", [ids.wsA]);
  await db.query("insert into leads (workspace_id, name, email, details) values ($1, 'Zoë', 'zoe@example.invalid', $2)", [ids.wsB, JSON.stringify({ a: [1, 2.5, null], b: { c: "£" } })]);
  await db.query("insert into private.platform_owners (user_id) values ($1)", [ids.stranger]);
  backup = await takeBackup(db);
});

test("a backup covers every table in the app's schemas", async () => {
  const all = (await db.query<{ t: string }>("select schemaname || '.' || tablename t from pg_tables where schemaname in ('public', 'private', 'auth') order by 1")).rows.map((r) => r.t);
  assert.deepEqual(backup.tables.map((t) => t.name).sort(), all);
  assert.ok(all.includes("private.platform_owners"));
});

test("restoring gives back exactly the same rows, and the access rules still work", async () => {
  const target = await freshDb();
  const report = await restoreInto(target, backup);
  assert.deepEqual(report.skipped, []);
  const again = await takeBackup(target);
  assert.deepEqual(again.tables.map((t) => [t.name, t.rows.length, t.digest]), backup.tables.map((t) => [t.name, t.rows.length, t.digest]));
  const seen = await asUser(target, ids.ownerB, () => target.query<{ name: string }>("select name from leads order by name"));
  assert.deepEqual(seen.rows.map((r) => r.name), ["Lead in B", "Zoë"], "only their own customers");
  // Numbered tables carry on from where they were, rather than reusing a number.
  await target.query("update leads set name = 'Changed' where email = 'zoe@example.invalid'");
  await target.query("insert into leads (workspace_id, name, email) values ($1, 'After', 'after@example.invalid')", [ids.wsA]);
});

test("restoring into a database that already has customers is refused", async () => {
  await rejects(restoreInto(db, backup), /already has/);
  const almost = await freshDb();
  await almost.query("insert into private.prospects (company, website) values ('Someone Ltd', 'https://example.invalid')").catch(() =>
    almost.query("insert into private.platform_owners (user_id) values ($1)", [ids.ownerB]));
  await rejects(restoreInto(almost, backup), /already has/);
});

test("a backup whose rows point at something missing is refused, and nothing is left behind", async () => {
  const broken = await freshDb();
  await seed(broken);
  await broken.exec("set session_replication_role = replica; delete from workspaces where id = '" + ids.wsB + "'; set session_replication_role = origin");
  const target = await freshDb();
  await rejects(restoreInto(target, await takeBackup(broken)), /points at/);
  assert.equal((await target.query("select 1 from workspaces")).rows.length, 0);
});

test("a backup taken before a new column or table existed still restores", async () => {
  const old = await freshDb();
  await seed(old);
  await old.exec("alter table leads drop column enquiry_price cascade; drop table private.market_listings cascade");
  const older = await takeBackup(old);
  const target = await freshDb();
  await restoreInto(target, older);
  assert.equal((await target.query("select 1 from leads")).rows.length, 2);
});

test("the file is unreadable without the passphrase and refuses any change", async () => {
  const file = await seal(backup, PASS);
  for (const secret of ["zoe@example.invalid", "workspaces", "Dealer A"]) assert.equal(file.includes(Buffer.from(secret)), false);
  assert.deepEqual((await open(file, PASS)).tables, backup.tables);
  await rejects(open(file, "the wrong passphrase"), /passphrase is wrong, or the file is damaged/);
  const bent = Buffer.from(file);
  bent[bent.length - 1]! ^= 1;
  await rejects(open(bent, PASS), /passphrase is wrong, or the file is damaged/);
  await rejects(open(Buffer.from("hello"), PASS), /isn't a LeadRevive backup/);
  await rejects(seal(backup, "short"), /at least 12/);
});

test("the rehearsal notices a backup with a missing or altered row", async () => {
  const good = await rehearse(backup, freshDb);
  assert.equal(good.rows, backup.tables.reduce((n, t) => n + t.rows.length, 0));
  const short: Backup = structuredClone(backup);
  short.tables.find((t) => t.name === "public.leads")!.rows.pop();
  await rejects(rehearse(short, freshDb), /public\.leads/);
});

test("the sign-in accounts are kept, and the rehearsal says it couldn't restore them locally", async () => {
  const source = await freshDb();
  await source.exec("alter table auth.users drop column email_confirmed_at, add column confirmed_at timestamptz generated always as (null::timestamptz) stored");
  await source.query("insert into auth.users (id, email) values ($1, 'someone@example.invalid')", [ids.stranger]);
  const b = await takeBackup(source);
  const users = b.tables.find((t) => t.name === "auth.users")!;
  assert.equal(users.rows.length, 1);
  assert.deepEqual(users.columns, ["id", "email"], "calculated columns are left for the database to work out");
  assert.deepEqual((await rehearse(b, freshDb)).skipped, ["auth.users"]);
});
