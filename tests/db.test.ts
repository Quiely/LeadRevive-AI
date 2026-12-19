import { describe, test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { freshDb, seed, asUser, asAnon, asService, rejects, ids, type Db } from "./db/harness.ts";
import { plansSql, PLANS_SQL_PATH } from "../scripts/gen-plans-sql.ts";
import { PLANS } from "../src/shared/plans.ts";

const rows = async <T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;

describe("plan rules in SQL", () => {
  test("generated SQL file is up to date with plans.ts (run: node scripts/gen-plans-sql.ts)", () => {
    assert.equal(readFileSync(PLANS_SQL_PATH, "utf8").replace(/\r\n/g, "\n"), plansSql());
  });

  test("database holds exactly the 9 plans and the same features as plans.ts", async () => {
    const db = await freshDb();
    assert.equal((await rows(db, "select * from plans")).length, 9);
    for (const p of PLANS) {
      const feats = await rows<{ feature: string }>(
        db, "select feature from plan_features where division = $1 and tier = $2 order by feature", [p.division, p.tier]);
      assert.deepEqual(feats.map((f) => f.feature), [...p.features].sort(), `${p.division}/${p.tier}`);
    }
  });
});

describe("tenant isolation", () => {
  let db: Db;
  before(async () => { db = await freshDb(); await seed(db); });

  test("a member sees only their own workspace and leads", async () => {
    const ws = await asUser(db, ids.ownerA, () => rows<{ id: string }>(db, "select id from workspaces"));
    assert.deepEqual(ws.map((w) => w.id), [ids.wsA]);
    const leads = await asUser(db, ids.agentA, () => rows<{ name: string }>(db, "select name from leads"));
    assert.deepEqual(leads.map((l) => l.name), ["Lead in A"]);
  });

  test("a stranger sees nothing", async () => {
    assert.equal((await asUser(db, ids.stranger, () => rows(db, "select * from leads"))).length, 0);
    assert.equal((await asUser(db, ids.stranger, () => rows(db, "select * from workspaces"))).length, 0);
  });

  test("signed-out visitors can't read anything", async () => {
    await rejects(asAnon(db, () => rows(db, "select * from leads")), /permission denied/);
    await rejects(asAnon(db, () => rows(db, "select * from plans")), /permission denied/);
  });

  test("can't insert into, update or delete another workspace's leads", async () => {
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("insert into leads (workspace_id, name) values ($1, 'sneaky')", [ids.wsB])), /row-level security/);
    const updated = await asUser(db, ids.ownerA, () =>
      db.query("update leads set name = 'hijacked' where workspace_id = $1", [ids.wsB]));
    assert.equal(updated.affectedRows, 0);
    const deleted = await asUser(db, ids.ownerA, () => db.query("delete from leads where workspace_id = $1", [ids.wsB]));
    assert.equal(deleted.affectedRows, 0);
    assert.equal((await rows(db, "select * from leads where name = 'Lead in B'")).length, 1);
  });

  test("can't move a lead into another workspace", async () => {
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("update leads set workspace_id = $1 where workspace_id = $2", [ids.wsB, ids.wsA])), /row-level security/);
  });

  test("users can't change their plan tier or division; owners can rename", async () => {
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("update workspaces set tier = 'pro' where id = $1", [ids.wsA])), /permission denied/);
    await asUser(db, ids.ownerA, () => db.query("update workspaces set name = 'Dealer A Ltd' where id = $1", [ids.wsA]));
    const renamedByAgent = await asUser(db, ids.agentA, () =>
      db.query("update workspaces set name = 'agent was here' where id = $1", [ids.wsA]));
    assert.equal(renamedByAgent.affectedRows, 0);
    const [w] = await rows<{ name: string; tier: string }>(db, "select name, tier from workspaces where id = $1", [ids.wsA]);
    assert.deepEqual(w, { name: "Dealer A Ltd", tier: "essential" });
  });

  test("agents can't add members or make themselves owner", async () => {
    await rejects(asUser(db, ids.agentA, () =>
      db.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'admin')", [ids.wsA, ids.stranger])),
      /row-level security/);
    const promoted = await asUser(db, ids.agentA, () =>
      db.query("update members set role = 'owner' where user_id = $1", [ids.agentA]));
    assert.equal(promoted.affectedRows, 0);
  });

  test("agents can't delete leads; billing and usage tables are read-only to users", async () => {
    const deleted = await asUser(db, ids.agentA, () => db.query("delete from leads"));
    assert.equal(deleted.affectedRows, 0);
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("insert into usage_periods (workspace_id, period_start) values ($1, '2027-01-01')", [ids.wsA])),
      /permission denied/);
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("insert into subscriptions (workspace_id, status) values ($1, 'active')", [ids.wsA])), /permission denied/);
  });

  test("a lead can't point at another workspace's client", async () => {
    const [client] = await rows<{ id: string }>(db,
      "insert into clients (workspace_id, name) values ($1, 'Client P1') returning id", [ids.wsP]);
    await rejects(db.query("insert into leads (workspace_id, client_id, name) values ($1, $2, 'cross')", [ids.wsA, client.id]),
      /foreign key/);
  });
});

describe("plan features are enforced in the database", () => {
  let db: Db;
  let leadA: string;
  let leadB: string;
  before(async () => {
    db = await freshDb();
    await seed(db);
    leadA = (await rows<{ id: string }>(db, "select id from leads where workspace_id = $1", [ids.wsA]))[0].id;
    leadB = (await rows<{ id: string }>(db, "select id from leads where workspace_id = $1", [ids.wsB]))[0].id;
  });

  test("Essential can't create follow-up tasks, appointments or custom templates", async () => {
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, '2027-01-05')", [ids.wsA, leadA])),
      /row-level security/);
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("insert into appointments (workspace_id, lead_id, starts_at) values ($1, $2, '2027-01-05 11:00+00')", [ids.wsA, leadA])),
      /row-level security/);
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("insert into templates (workspace_id, name, body) values ($1, 't', 'b')", [ids.wsA])), /row-level security/);
  });

  test("Growth can", async () => {
    await asUser(db, ids.ownerB, async () => {
      await db.query("insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, '2027-01-05')", [ids.wsB, leadB]);
      await db.query("insert into appointments (workspace_id, lead_id, starts_at) values ($1, $2, '2027-01-05 11:00+00')", [ids.wsB, leadB]);
      await db.query("insert into templates (workspace_id, name, body) values ($1, 't', 'b')", [ids.wsB]);
    });
  });

  test("non-agency workspaces can't add clients", async () => {
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("insert into clients (workspace_id, name) values ($1, 'nope')", [ids.wsA])), /row-level security|client accounts/);
  });

  test("Partners Essential stops at 5 clients", async () => {
    await asUser(db, ids.ownerP, async () => {
      for (let i = 1; i <= 5; i++) await db.query("insert into clients (workspace_id, name) values ($1, $2)", [ids.wsP, `Client ${i}`]);
    });
    await rejects(asUser(db, ids.ownerP, () =>
      db.query("insert into clients (workspace_id, name) values ($1, 'Client 6')", [ids.wsP])), /Client limit of 5/);
  });

  test("agency staff only see leads for clients they're assigned", async () => {
    const clients = await rows<{ id: string; name: string }>(db,
      "select id, name from clients where workspace_id = $1 order by name limit 2", [ids.wsP]);
    const [agent] = await rows<{ id: string }>(db, "select id from members where user_id = $1", [ids.agentP]);
    await db.query("insert into member_clients (workspace_id, member_id, client_id) values ($1, $2, $3)",
      [ids.wsP, agent.id, clients[0].id]);
    await db.query(
      "insert into leads (workspace_id, client_id, name) values ($1, $2, 'For assigned client'), ($1, $3, 'For other client')",
      [ids.wsP, clients[0].id, clients[1].id]);
    const agentSees = await asUser(db, ids.agentP, () => rows<{ name: string }>(db, "select name from leads order by name"));
    assert.deepEqual(agentSees.map((l) => l.name), ["For assigned client"]);
    const ownerSees = await asUser(db, ids.ownerP, () => rows(db, "select name from leads"));
    assert.equal(ownerSees.length, 2);
  });
});

describe("human approval and opt-outs", () => {
  let db: Db;
  let leadA: string;
  before(async () => {
    db = await freshDb();
    await seed(db);
    leadA = (await rows<{ id: string }>(db, "select id from leads where workspace_id = $1", [ids.wsA]))[0].id;
  });

  test("an approved message must name an approver", async () => {
    await rejects(db.query(
      "insert into messages (workspace_id, lead_id, direction, channel, body, status) values ($1, $2, 'outbound', 'email', 'hi', 'approved')",
      [ids.wsA, leadA]), /check constraint/);
  });

  test("you can't approve in someone else's name", async () => {
    await rejects(asUser(db, ids.agentA, () => db.query(
      `insert into messages (workspace_id, lead_id, direction, channel, body, status, approved_by, approved_at)
       values ($1, $2, 'outbound', 'email', 'hi', 'approved', $3, now())`, [ids.wsA, leadA, ids.ownerA])), /row-level security/);
    await asUser(db, ids.agentA, () => db.query(
      `insert into messages (workspace_id, lead_id, direction, channel, body, status, approved_by, approved_at)
       values ($1, $2, 'outbound', 'email', 'hi', 'approved', $3, now())`, [ids.wsA, leadA, ids.agentA]));
  });

  test("users can't mark messages as sent; only the backend sends", async () => {
    await rejects(asUser(db, ids.ownerA, () => db.query(
      `insert into messages (workspace_id, lead_id, direction, channel, body, status, approved_by, approved_at, sent_at)
       values ($1, $2, 'outbound', 'email', 'hi', 'sent', $3, now(), now())`, [ids.wsA, leadA, ids.ownerA])), /row-level security/);
    await rejects(asUser(db, ids.ownerA, () => db.query("update messages set status = 'sent', sent_at = now()")),
      /row-level security/);
    assert.equal((await rows(db, "select * from messages where status = 'sent'")).length, 0);
  });

  test("any member can record an opt-out, it can't be duplicated, and only owners/admins can remove it", async () => {
    const hash = "a".repeat(64);
    await asUser(db, ids.agentA, () =>
      db.query("insert into suppressions (workspace_id, email_sha256) values ($1, $2)", [ids.wsA, hash]));
    await rejects(asUser(db, ids.agentA, () =>
      db.query("insert into suppressions (workspace_id, email_sha256) values ($1, $2)", [ids.wsA, hash])), /duplicate key/);
    const agentDelete = await asUser(db, ids.agentA, () => db.query("delete from suppressions"));
    assert.equal(agentDelete.affectedRows, 0);
    const ownerDelete = await asUser(db, ids.ownerA, () => db.query("delete from suppressions"));
    assert.equal(ownerDelete.affectedRows, 1);
  });

  test("status changes are recorded in history with who made them", async () => {
    await asUser(db, ids.agentA, () => db.query("update leads set status = 'contacted' where id = $1", [leadA]));
    const history = await asUser(db, ids.ownerA, () => rows<{ from_status: string | null; to_status: string; changed_by: string | null }>(
      db, "select from_status, to_status, changed_by from lead_status_history where lead_id = $1 order by id", [leadA]));
    assert.deepEqual(history.map((h) => [h.from_status, h.to_status]), [[null, "new"], ["new", "contacted"]]);
    assert.equal(history[1].changed_by, ids.agentA);
  });

  test("a lost lead needs a reason", async () => {
    await rejects(db.query("update leads set status = 'lost' where id = $1", [leadA]), /check constraint/);
  });
});

describe("usage metering: consume_enquiry_allowance", () => {
  let db: Db;
  before(async () => { db = await freshDb(); await seed(db); });
  const consume = (key: string, n = 1, at = "2027-01-15T12:00:00Z") =>
    asService(db, async () => (await db.query<{ r: Record<string, unknown> }>(
      "select consume_enquiry_allowance($1, $2, $3, $4) as r", [ids.wsA, key, n, at])).rows[0].r);

  test("users can't call it directly", async () => {
    await rejects(asUser(db, ids.ownerA, () =>
      db.query("select consume_enquiry_allowance($1, 'x')", [ids.wsA])), /permission denied/);
  });

  test("Essential allows exactly 100 new enquiries a month, warning from 80", async () => {
    for (let i = 1; i <= 79; i++) assert.equal((await consume(`lead-${i}`)).allowed, true);
    const eightieth = await consume("lead-80");
    assert.equal(eightieth.allowed, true);
    assert.equal(eightieth.warn, true);
    for (let i = 81; i <= 100; i++) assert.equal((await consume(`lead-${i}`)).allowed, true);
    const over = await consume("lead-101");
    assert.equal(over.allowed, false);
    assert.equal(over.reason, "limit_reached");
    const [p] = await rows<{ enquiries_used: number }>(db, "select enquiries_used from usage_periods where workspace_id = $1", [ids.wsA]);
    assert.equal(p.enquiries_used, 100);
  });

  test("an enquiry already counted stays allowed at the limit, and isn't counted twice", async () => {
    const again = await consume("lead-42");
    assert.equal(again.allowed, true);
    assert.equal(again.duplicate, true);
    assert.equal((await rows(db, "select * from usage_events where workspace_id = $1", [ids.wsA])).length, 100);
  });

  test("a new month starts a fresh allowance (UK time)", async () => {
    const feb = await consume("lead-feb-1", 1, "2027-02-01T00:30:00Z");
    assert.equal(feb.allowed, true);
    assert.equal(feb.used, 1);
  });

  test("fails closed on bad input", async () => {
    for (const [key, n] of [["", 1], ["k", 0], ["k", -3]] as const) {
      const r = await consume(key, n);
      assert.equal(r.allowed, false, `key=${key} n=${n}`);
    }
  });
});
