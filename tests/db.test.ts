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
      db.query("update leads set workspace_id = $1 where workspace_id = $2", [ids.wsB, ids.wsA])),
      /row-level security|cannot be moved/);
    // Not even the backend can move records between workspaces.
    await rejects(db.query("update leads set workspace_id = $1 where workspace_id = $2", [ids.wsB, ids.wsA]), /cannot be moved/);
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

  test("an admin can't remove or demote the owner", async () => {
    const admin = "10000000-0000-4000-8000-0000000000ad";
    await db.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'admin')", [ids.wsA, admin]);
    const removed = await asUser(db, admin, () => db.query("delete from members where user_id = $1", [ids.ownerA]));
    assert.equal(removed.affectedRows, 0);
    const demoted = await asUser(db, admin, () => db.query("update members set role = 'agent' where user_id = $1", [ids.ownerA]));
    assert.equal(demoted.affectedRows, 0);
    const [owner] = await rows<{ role: string }>(db, "select role from members where user_id = $1", [ids.ownerA]);
    assert.equal(owner.role, "owner");
  });

  test("you can't probe another workspace's plan features", async () => {
    const [r] = await asUser(db, ids.ownerA, () => rows<{ own: boolean; other: boolean }>(db,
      "select can_use_feature($1, 'lead_capture') as own, can_use_feature($2, 'lead_capture') as other", [ids.wsA, ids.wsB]));
    assert.deepEqual(r, { own: true, other: false });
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

  test("you can't approve in someone else's name or backdate an approval", async () => {
    const [m] = await asUser(db, ids.agentA, () => rows<{ id: string }>(db,
      `insert into messages (workspace_id, lead_id, direction, channel, body, status, approved_by, approved_at)
       values ($1, $2, 'outbound', 'email', 'hi', 'approved', $3, '2020-01-01') returning id`, [ids.wsA, leadA, ids.ownerA]));
    const [saved] = await rows<{ approved_by: string; old: boolean }>(db,
      "select approved_by, approved_at < now() - interval '1 minute' as old from messages where id = $1", [m.id]);
    assert.deepEqual(saved, { approved_by: ids.agentA, old: false });
  });

  test("changing an approved message's recipient voids the approval", async () => {
    const [other] = await rows<{ id: string }>(db,
      "insert into leads (workspace_id, name, email) values ($1, 'Other lead', 'other@example.invalid') returning id", [ids.wsA]);
    const [m] = await asUser(db, ids.agentA, () => rows<{ id: string }>(db,
      `insert into messages (workspace_id, lead_id, direction, channel, body, status)
       values ($1, $2, 'outbound', 'email', 'hello', 'approved') returning id`, [ids.wsA, leadA]));
    await asUser(db, ids.agentA, () => db.query("update messages set lead_id = $1 where id = $2", [other.id, m.id]));
    const [after] = await rows<{ status: string }>(db, "select status from messages where id = $1", [m.id]);
    assert.equal(after.status, "draft");
  });

  test("nothing can be approved or sent to someone who opted out", async () => {
    const [lead] = await rows<{ id: string }>(db,
      "insert into leads (workspace_id, name, email) values ($1, 'Opted out', 'Stop@Example.INVALID') returning id", [ids.wsA]);
    await asUser(db, ids.agentA, () => db.query(
      "insert into suppressions (workspace_id, contact_sha256) values ($1, contact_sha256('stop@example.invalid'))", [ids.wsA]));
    await rejects(asUser(db, ids.agentA, () => db.query(
      `insert into messages (workspace_id, lead_id, direction, channel, body, status)
       values ($1, $2, 'outbound', 'email', 'hello', 'approved')`, [ids.wsA, lead.id])), /opted out/);
    await rejects(db.query(
      `insert into messages (workspace_id, lead_id, direction, channel, recipient, body, status, approved_by, approved_at, sent_at)
       values ($1, $2, 'outbound', 'email', 'Stop@Example.INVALID', 'hello', 'sent', $3, now(), now())`, [ids.wsA, lead.id, ids.agentA]), /opted out/);
    await asService(db, () => db.query("delete from suppressions where workspace_id = $1", [ids.wsA]));
  });

  test("only owners/admins can reverse an opt-out", async () => {
    await db.query("update leads set opted_out_at = now() where id = $1", [leadA]);
    await rejects(asUser(db, ids.agentA, () =>
      db.query("update leads set opted_out_at = null where id = $1", [leadA])), /owner or admin/);
    await asUser(db, ids.ownerA, () => db.query("update leads set opted_out_at = null where id = $1", [leadA]));
    const audit = await rows<{ action: string }>(db,
      "select action from audit_log where target_table = 'leads' and target_id = $1", [leadA]);
    assert.equal(audit.length, 2, "both opt-out changes are audited");
  });

  test("editing an approved message voids the approval", async () => {
    const [m] = await asUser(db, ids.agentA, () => rows<{ id: string }>(db,
      `insert into messages (workspace_id, lead_id, direction, channel, body, status, approved_by, approved_at)
       values ($1, $2, 'outbound', 'email', 'approved text', 'approved', $3, now()) returning id`, [ids.wsA, leadA, ids.agentA]));
    await asUser(db, ids.agentA, () => db.query("update messages set body = 'sneaky new text' where id = $1", [m.id]));
    const [after] = await rows<{ status: string; approved_by: string | null; content_version: number }>(db,
      "select status, approved_by, content_version from messages where id = $1", [m.id]);
    assert.deepEqual(after, { status: "draft", approved_by: null, content_version: 2 });
  });

  test("a sent message can't be edited, even by the backend", async () => {
    const [m] = await rows<{ id: string }>(db,
      `insert into messages (workspace_id, lead_id, direction, channel, recipient, body, status, approved_by, approved_at, sent_at)
       values ($1, $2, 'outbound', 'email', 'a@example.invalid', 'sent text', 'sent', $3, now(), now()) returning id`, [ids.wsA, leadA, ids.agentA]);
    await rejects(db.query("update messages set body = 'rewrite history' where id = $1", [m.id]), /cannot be edited/);
  });

  // Since migration 20261220000001 a user may record "I've sent it" on an APPROVED message
  // (tests/attention.test.ts); creating sent messages or sending drafts is still refused.
  test("users can't create sent messages or mark drafts as sent", async () => {
    await rejects(asUser(db, ids.ownerA, () => db.query(
      `insert into messages (workspace_id, lead_id, direction, channel, body, status, approved_by, approved_at, sent_at)
       values ($1, $2, 'outbound', 'email', 'hi', 'sent', $3, now(), now())`, [ids.wsA, leadA, ids.ownerA])), /Only drafts and approvals/);
    await rejects(asUser(db, ids.ownerA, () => db.query("update messages set status = 'sent', sent_at = now()")),
      /cannot change from|row-level security|Only the person who approved/);
    // Only the message the backend sent in the previous test may be 'sent'.
    assert.equal((await rows(db, "select * from messages where status = 'sent' and body <> 'sent text'")).length, 0);
  });

  test("any member can record an opt-out, it can't be duplicated, and only owners/admins can remove it", async () => {
    const hash = "a".repeat(64);
    await asUser(db, ids.agentA, () =>
      db.query("insert into suppressions (workspace_id, contact_sha256) values ($1, $2)", [ids.wsA, hash]));
    await rejects(asUser(db, ids.agentA, () =>
      db.query("insert into suppressions (workspace_id, contact_sha256) values ($1, $2)", [ids.wsA, hash])), /duplicate key/);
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

describe("hardening from ChatGPT's review", () => {
  let db: Db;
  let clientX: string;
  let clientY: string;
  before(async () => {
    db = await freshDb();
    await seed(db);
    [clientX, clientY] = (await rows<{ id: string }>(db,
      "insert into clients (workspace_id, name) values ($1, 'X'), ($1, 'Y') returning id", [ids.wsP])).map((c) => c.id);
    const [agent] = await rows<{ id: string }>(db, "select id from members where user_id = $1", [ids.agentP]);
    await db.query("insert into member_clients (workspace_id, member_id, client_id) values ($1, $2, $3)", [ids.wsP, agent.id, clientX]);
  });

  test("no signed-in user or visitor can TRUNCATE, or hold TRIGGER/REFERENCES, on any table", async () => {
    const bad = await rows<{ grantee: string; table_name: string; privilege_type: string }>(db,
      `select grantee, table_name, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'authenticated')
         and (grantee = 'anon' or privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES'))`);
    assert.deepEqual(bad, []);
    await rejects(asUser(db, ids.ownerA, () => db.query("truncate leads cascade")), /permission denied/);
    assert.ok((await rows(db, "select * from leads")).length > 0);
  });

  test("an agency agent can't unassign a lead to expose it to colleagues", async () => {
    const [lead] = await rows<{ id: string }>(db,
      "insert into leads (workspace_id, client_id, name) values ($1, $2, 'Client X lead') returning id", [ids.wsP, clientX]);
    await rejects(asUser(db, ids.agentP, () =>
      db.query("update leads set client_id = null where id = $1", [lead.id])), /row-level security|owner or admin can move/);
    await rejects(asUser(db, ids.agentP, () =>
      db.query("insert into leads (workspace_id, name) values ($1, 'no client')", [ids.wsP])), /row-level security/);
  });

  test("agency opt-outs and assignments are scoped to the agent's clients", async () => {
    await db.query("insert into suppressions (workspace_id, client_id, contact_sha256) values ($1, $2, $3)",
      [ids.wsP, clientY, "b".repeat(64)]);
    assert.equal((await asUser(db, ids.agentP, () => rows(db, "select * from suppressions"))).length, 0);
    await rejects(asUser(db, ids.agentP, () => db.query(
      "insert into suppressions (workspace_id, client_id, contact_sha256) values ($1, $2, $3)", [ids.wsP, clientY, "c".repeat(64)])),
      /row-level security/);
    await asUser(db, ids.agentP, () => db.query(
      "insert into suppressions (workspace_id, client_id, contact_sha256) values ($1, $2, $3)", [ids.wsP, clientX, "c".repeat(64)]));
    const ownerP2 = "10000000-0000-4000-8000-0000000000a2";
    await db.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'agent')", [ids.wsP, ownerP2]);
    const [m2] = await rows<{ id: string }>(db, "select id from members where user_id = $1", [ownerP2]);
    await db.query("insert into member_clients (workspace_id, member_id, client_id) values ($1, $2, $3)", [ids.wsP, m2.id, clientY]);
    const visible = await asUser(db, ids.agentP, () => rows(db, "select * from member_clients"));
    assert.equal(visible.length, 1, "an agent only sees their own assignment");
  });

  test("clients can't be moved between agencies (would dodge the client limit)", async () => {
    await rejects(db.query("update clients set workspace_id = $1 where id = $2", [ids.wsA, clientY]), /cannot be moved/);
  });

  test("a task can't link to another lead's message", async () => {
    const [l1, l2] = (await rows<{ id: string }>(db,
      "insert into leads (workspace_id, name) values ($1, 'L1'), ($1, 'L2') returning id", [ids.wsB])).map((r) => r.id);
    const [msg] = await rows<{ id: string }>(db,
      "insert into messages (workspace_id, lead_id, direction, channel, body) values ($1, $2, 'outbound', 'email', 'x') returning id",
      [ids.wsB, l1]);
    await rejects(db.query("insert into tasks (workspace_id, lead_id, due_on, message_id) values ($1, $2, '2027-01-05', $3)",
      [ids.wsB, l2, msg.id]), /foreign key/);
  });

  test("a workspace must be on a real plan, and can be deleted cleanly (audit included)", async () => {
    await rejects(db.query("insert into workspaces (name, division, tier) values ('x', 'drive', 'gold')"), /invalid input value/);
    await asService(db, () => db.query("delete from workspaces where id = $1", [ids.wsP]));
    assert.equal((await rows(db, "select * from clients where workspace_id = $1", [ids.wsP])).length, 0);
    assert.equal((await rows(db, "select * from audit_log where workspace_id = $1", [ids.wsP])).length, 0);
  });

  test("membership changes are audited with who did them", async () => {
    const newbie = "10000000-0000-4000-8000-0000000000bb";
    await asUser(db, ids.ownerA, () =>
      db.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'agent')", [ids.wsA, newbie]));
    const [entry] = await rows<{ actor_id: string; action: string; details: { user_id: string } }>(db,
      "select actor_id, action, details from audit_log where target_table = 'members' and details->>'user_id' = $1", [newbie]);
    assert.equal(entry.actor_id, ids.ownerA);
    assert.equal(entry.action, "insert");
  });
});

describe("round 2: approvals, delivery and ownership", () => {
  let db: Db;
  let leadA: string;
  const approve = (body = "hello", channel = "email", lead?: string) => asUser(db, ids.agentA, () => rows<{ id: string }>(db,
    `insert into messages (workspace_id, lead_id, direction, channel, body, status)
     values ($1, $2, 'outbound', $3, $4, 'approved') returning id`, [ids.wsA, lead ?? leadA, channel, body]));
  before(async () => {
    db = await freshDb();
    await seed(db);
    leadA = (await rows<{ id: string }>(db, "select id from leads where workspace_id = $1", [ids.wsA]))[0].id;
  });

  test("approval is bound to the lead's address at that moment", async () => {
    const [m] = await approve();
    const [saved] = await rows<{ recipient: string }>(db, "select recipient from messages where id = $1", [m.id]);
    assert.equal(saved.recipient, "a@example.invalid");
  });

  test("if the lead's address changes after approval, the backend can't send until it's re-approved", async () => {
    const [m] = await approve("bound");
    await db.query("update leads set email = 'new@example.invalid' where id = $1", [leadA]);
    await rejects(db.query("update messages set status = 'sent', sent_at = now() where id = $1", [m.id]), /changed after approval/);
    await asUser(db, ids.agentA, () => db.query("update messages set status = 'draft' where id = $1", [m.id]));
    await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [m.id]));
    await db.query("update messages set status = 'sent', sent_at = now() where id = $1", [m.id]);
    await db.query("update leads set email = 'a@example.invalid' where id = $1", [leadA]);
  });

  test("approval details can't be edited while a message stays approved", async () => {
    const [m] = await approve("keep");
    await asUser(db, ids.agentA, () =>
      db.query("update messages set approved_by = $1, approved_at = '2020-01-01' where id = $2", [ids.ownerA, m.id]));
    const [saved] = await rows<{ approved_by: string; old: boolean }>(db,
      "select approved_by, approved_at < now() - interval '1 minute' as old from messages where id = $1", [m.id]);
    assert.deepEqual(saved, { approved_by: ids.agentA, old: false });
  });

  test("users can't fake delivery details or make invalid status jumps", async () => {
    const [m] = await approve("delivery");
    await asUser(db, ids.agentA, () =>
      db.query("update messages set provider_message_id = 'fake', failure_reason = 'x' where id = $1", [m.id]));
    const [saved] = await rows<{ provider_message_id: string | null }>(db,
      "select provider_message_id from messages where id = $1", [m.id]);
    assert.equal(saved.provider_message_id, null);
    await asUser(db, ids.agentA, () => db.query("update messages set status = 'cancelled' where id = $1", [m.id]));
    const reopened = await asUser(db, ids.agentA, () =>
      db.query("update messages set status = 'approved' where id = $1", [m.id]));
    assert.equal(reopened.affectedRows, 0, "a cancelled message stays cancelled");
    await rejects(db.query("update messages set status = 'approved' where id = $1", [m.id]), /cannot change from cancelled/);
  });

  test("SMS opt-outs block approval too", async () => {
    const [lead] = await rows<{ id: string }>(db,
      "insert into leads (workspace_id, name, phone_e164) values ($1, 'Texter', '+447700900123') returning id", [ids.wsA]);
    await db.query("insert into suppressions (workspace_id, contact_sha256) values ($1, contact_sha256('+447700900123'))", [ids.wsA]);
    await rejects(approve("text", "sms", lead.id), /opted out/);
  });

  test("an agent can't move a lead between their own agency clients", async () => {
    const [x, y] = (await rows<{ id: string }>(db,
      "insert into clients (workspace_id, name) values ($1, 'X'), ($1, 'Y') returning id", [ids.wsP])).map((r) => r.id);
    const [agent] = await rows<{ id: string }>(db, "select id from members where user_id = $1", [ids.agentP]);
    await db.query("insert into member_clients (workspace_id, member_id, client_id) values ($1, $2, $3), ($1, $2, $4)",
      [ids.wsP, agent.id, x, y]);
    const [lead] = await rows<{ id: string }>(db,
      "insert into leads (workspace_id, client_id, name) values ($1, $2, 'X lead') returning id", [ids.wsP, x]);
    await rejects(asUser(db, ids.agentP, () =>
      db.query("update leads set client_id = $1 where id = $2", [y, lead.id])), /owner or admin can move/);
    await asUser(db, ids.ownerP, () => db.query("update leads set client_id = $1 where id = $2", [y, lead.id]));
  });

  test("the last owner can't be removed or demoted, even by the backend", async () => {
    await rejects(db.query("delete from members where user_id = $1", [ids.ownerA]), /at least one owner/);
    await rejects(db.query("update members set role = 'admin' where user_id = $1", [ids.ownerA]), /at least one owner/);
    const second = "10000000-0000-4000-8000-0000000000c2";
    await db.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'owner')", [ids.wsA, second]);
    await db.query("delete from members where user_id = $1", [second]);
  });

  test("voided approvals are audited", async () => {
    const [m] = await approve("audit me");
    await asUser(db, ids.agentA, () => db.query("update messages set body = 'changed' where id = $1", [m.id]));
    const trail = await rows<{ details: { from: string; to: string } }>(db,
      "select details from audit_log where target_table = 'messages' and target_id = $1 order by id", [m.id]);
    assert.deepEqual(trail.map((t) => [t.details.from, t.details.to]), [[null, "approved"], ["approved", "draft"]]);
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
