// Dealer performance report (migration 20261220000002): the numbers, the plan gate and who can see it.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, asService, rejects, ids, type Db } from "./db/harness.ts";
import { reportFrom } from "../app/src/data/shared.ts";
import type { PerformanceReport } from "../app/src/data/types.ts";

let db: Db;
const FROM = "2026-11-02"; // Monday
const TO = "2026-11-08";
const run = (user: string, ws: string, from = FROM, to = TO): Promise<PerformanceReport> => asUser(db, user, async () =>
  reportFrom((await db.query<{ r: Record<string, unknown> }>("select performance_report($1, $2, $3) as r", [ws, from, to])).rows[0]!.r));

async function lead(ws: string, name: string, received: string, opts: { source?: string; reply?: string } = {}): Promise<string> {
  const r = await db.query<{ id: string }>(
    "insert into leads (workspace_id, name, email, received_at, source) values ($1, $2, $3, $4::timestamptz, $5) returning id",
    [ws, name, `${name.toLowerCase()}@example.invalid`, received, opts.source ?? "website"]);
  const id = r.rows[0]!.id;
  if (opts.reply) {
    await db.query("insert into lead_events (workspace_id, lead_id, direction, channel, occurred_at) values ($1, $2, 'outbound', 'phone', $3::timestamptz)",
      [ws, id, opts.reply]);
  }
  return id;
}
/** Moves a lead to won/lost as if it happened at that moment. */
async function close(id: string, status: "won" | "lost", at: string, reason: string | null = null) {
  await db.query("update leads set status = $2, lost_reason = $3 where id = $1", [id, status, reason]);
  await db.query("update lead_status_history set changed_at = $3::timestamptz where lead_id = $1 and to_status = $2", [id, status, at]);
}

before(async () => {
  db = await freshDb();
  await seed(db); // its own leads arrive now, well after the test week
  for (const ws of [ids.wsA, ids.wsB]) {
    // In time: answered within two business hours, including overnight (Mon 17:30 -> Tue 10:30 is the limit).
    const quick = await lead(ws, "Quick", "2026-11-02 10:00 Europe/London", { reply: "2026-11-02 11:30 Europe/London" });
    await lead(ws, "Overnight", "2026-11-02 17:30 Europe/London", { reply: "2026-11-03 10:15 Europe/London", source: "Marketplace" });
    const late = await lead(ws, "Late", "2026-11-03 10:00 Europe/London", { reply: "2026-11-04 10:00 Europe/London", source: "marketplace " });
    await lead(ws, "Never", "2026-11-04 10:00 Europe/London");
    const gone = await lead(ws, "Optedout", "2026-11-04 11:00 Europe/London");
    await db.query("update leads set opted_out_at = '2026-11-04 11:30 Europe/London' where id = $1", [gone]); // before a reply was due
    const lost = await lead(ws, "Lost", "2026-11-05 10:00 Europe/London");
    await close(lost, "lost", "2026-11-20 10:00 Europe/London", "Bought elsewhere"); // lost after the week
    await close(quick, "won", "2026-11-06 12:00 Europe/London");
    // Appointments: one attended, one cancelled (doesn't count).
    const appt = (await db.query<{ id: string }>(
      "insert into appointments (workspace_id, lead_id, starts_at) values ($1, $2, '2026-11-05 14:00 Europe/London') returning id", [ws, quick])).rows[0]!.id;
    await db.query("update appointments set outcome = 'attended' where id = $1", [appt]);
    await db.query("insert into appointments (workspace_id, lead_id, starts_at, cancelled_at) values ($1, $2, '2026-11-06 14:00 Europe/London', now())", [ws, late]);
    // The week before: one enquiry, sold during the test week.
    const earlier = await lead(ws, "Earlier", "2026-10-28 10:00 Europe/London", { reply: "2026-10-28 10:30 Europe/London" });
    await close(earlier, "won", "2026-11-03 12:00 Europe/London");
  }
});

test("enquiries that arrived in the period: replies, in-time replies, appointments and outcomes", async () => {
  const r = await run(ids.ownerA, ids.wsA);
  assert.deepEqual(r.received, {
    enquiries: 6, replied: 3,
    replyDue: 5, // everyone except the person who opted out before a reply
    repliedInTime: 2, awaitingReply: 1, appointments: 1, won: 1, lost: 1,
  });
});

test("activity counts what was recorded in the period, whenever the enquiry arrived", async () => {
  const r = await run(ids.ownerA, ids.wsA);
  assert.deepEqual(r.activity, {
    contactsMade: 4, // three replies plus the attended visit
    attended: 1, noShow: 0,
    won: 2, // one from this week's enquiries, one from the week before
    lost: 0, // recorded later
  });
  const later = await run(ids.ownerA, ids.wsA, "2026-11-16", "2026-11-22");
  assert.equal(later.received.enquiries, 0);
  assert.equal(later.activity.lost, 1);
});

test("the previous period is the same length, immediately before", async () => {
  const r = await run(ids.ownerA, ids.wsA);
  assert.deepEqual([r.from, r.to, r.previous.from, r.previous.to], [FROM, TO, "2026-10-26", "2026-11-01"]);
  assert.equal(r.previous.received.enquiries, 1);
  assert.equal(r.previous.received.won, 1);
  assert.equal(r.previous.activity.won, 0);
});

test("past results don't change: late opt-outs stay missed, reopened sales stay counted, new opening hours don't apply", async () => {
  const from = "2026-09-07", to = "2026-09-13"; // a quiet week of its own
  const missed = await lead(ids.wsB, "Queueagrees", "2026-08-19 10:00 Europe/London");
  const ignored = await lead(ids.wsB, "Ignored", "2026-09-07 10:00 Europe/London");
  await db.query("update leads set opted_out_at = '2026-09-10 10:00 Europe/London' where id = $1", [ignored]);
  const sold = await lead(ids.wsB, "Sold", "2026-09-08 10:00 Europe/London", { reply: "2026-09-08 11:00 Europe/London" });
  await close(sold, "won", "2026-09-09 10:00 Europe/London");
  const misclick = await lead(ids.wsB, "Misclick", "2026-09-08 10:00 Europe/London", { reply: "2026-09-08 11:00 Europe/London" });
  await close(misclick, "won", "2026-09-09 10:00 Europe/London");
  await db.query("update leads set status = 'qualified' where id = $1", [misclick]);
  await db.query("update lead_status_history set changed_at = '2026-09-09 10:05 Europe/London' where lead_id = $1 and to_status = 'qualified'", [misclick]);
  await db.query("update leads set status = 'qualified' where id = $1", [sold]); // reopened now, months later

  const check = async () => {
    const r = await run(ids.ownerB, ids.wsB, from, to);
    assert.deepEqual([r.received.replyDue, r.received.repliedInTime, r.activity.won], [3, 2, 1]);
  };
  await check();
  const original = (await db.query<{ h: unknown }>("select opening_hours as h from workspaces where id = $1", [ids.wsB])).rows[0]!.h;
  await db.query("update workspaces set opening_hours = $1::jsonb where id = $2", [JSON.stringify([["09:00", "09:01"], null, null, null, null, null, null]), ids.wsB]);
  await check();
  await asUser(db, ids.ownerB, () => db.query("update leads set reply_due_at = now() where id = $1", [ignored]));
  await check(); // the deadline can't be written directly
  await db.query("update workspaces set opening_hours = $1::jsonb where id = $2", [JSON.stringify(Array(7).fill(null)), ids.wsB]);
  const queue = await asUser(db, ids.ownerB, () => db.query<{ lead_id: string }>("select lead_id from attention_queue($1)", [ids.wsB]));
  assert.ok(queue.rows.some((q) => q.lead_id === missed), "the queue uses the same stored deadline");
  await db.query("delete from leads where id = $1", [missed]);
  await db.query("update workspaces set opening_hours = $1::jsonb where id = $2", [JSON.stringify(original), ids.wsB]);
});

test("days are UK days, including when the clocks change", async () => {
  await lead(ids.wsB, "Summerlate", "2026-07-31 23:30 Europe/London"); // 22:30 UTC
  await lead(ids.wsB, "Summerearly", "2026-08-01 00:30 Europe/London"); // still 31 July in UTC
  assert.equal((await run(ids.ownerB, ids.wsB, "2026-07-31", "2026-07-31")).received.enquiries, 1);
  assert.equal((await run(ids.ownerB, ids.wsB, "2026-08-01", "2026-08-01")).received.enquiries, 1);
});

test("an enquiry still within its two hours isn't counted as due or late", async () => {
  await asService(db, () => db.query(
    "update workspaces set opening_hours = $1::jsonb where id = $2", [JSON.stringify(Array(7).fill(["00:00", "23:59"])), ids.wsP]));
  await lead(ids.wsP, "Justnow", new Date().toISOString());
  const day = (await db.query<{ d: string }>("select (now() at time zone 'Europe/London')::date::text as d")).rows[0]!.d;
  const r = await run(ids.ownerP, ids.wsP, day, day);
  assert.equal(r.received.enquiries, 1);
  assert.equal(r.received.replyDue, 0);
  assert.equal(r.received.awaitingReply, 1);
});

test("drafts and approvals never count as replies", async () => {
  const id = (await db.query<{ id: string }>("select id from leads where workspace_id = $1 and name = 'Never'", [ids.wsA])).rows[0]!.id;
  await asUser(db, ids.ownerA, () => db.query(
    "insert into messages (workspace_id, lead_id, direction, channel, body, status) values ($1, $2, 'outbound', 'email', 'Hi', 'approved')", [ids.wsA, id]));
  assert.equal((await run(ids.ownerA, ids.wsA)).received.replied, 3);
});

test("breakdowns are Growth and Pro only, and tidy up source names", async () => {
  const essential = await run(ids.ownerA, ids.wsA);
  assert.equal(essential.bySource, null);
  assert.equal(essential.lostReasons, null);
  const growth = await run(ids.ownerB, ids.wsB);
  assert.deepEqual(growth.bySource, [
    { source: "website", enquiries: 4, replied: 1, won: 1 },
    { source: "marketplace", enquiries: 2, replied: 2, won: 0 },
  ]);
  assert.deepEqual(growth.lostReasons, [{ reason: "Bought elsewhere", count: 1 }]);
});

test("only members can run it, and bad periods are refused", async () => {
  await rejects(run(ids.ownerB, ids.wsA), /don't have access/);
  await rejects(run(ids.stranger, ids.wsA), /don't have access/);
  await rejects(asAnon(db, () => db.query("select performance_report($1, $2, $3)", [ids.wsA, FROM, TO])), /permission denied/);
  const direct = await asUser(db, ids.ownerB, async () =>
    (await db.query<{ n: number }>("select (performance_figures($1, $2, $3) -> 'received' ->> 'enquiries')::int as n", [ids.wsA, FROM, TO])).rows[0]!.n);
  assert.equal(direct, 0, "the helper can't be used to read another business");
  const tooLong = await asUser(db, ids.ownerA, async () =>
    (await db.query<{ n: number }>("select (performance_figures($1, '2020-01-01', $2) -> 'received' ->> 'enquiries')::int as n", [ids.wsA, TO])).rows[0]!.n);
  assert.equal(tooLong, 0, "nor to get round the one-year limit");
  await rejects(run(ids.ownerA, ids.wsA, TO, FROM), /on or before/);
  await rejects(run(ids.ownerA, ids.wsA, "2025-01-01", "2026-11-08"), /up to a year/);
});

test("agency staff only see figures for their own clients", async () => {
  const client = (await db.query<{ id: string }>("insert into clients (workspace_id, name) values ($1, 'Client X') returning id", [ids.wsP])).rows[0]!.id;
  const id = await lead(ids.wsP, "Clientlead", "2026-11-03 10:00 Europe/London");
  await db.query("update leads set client_id = $2 where id = $1", [id, client]);
  assert.equal((await run(ids.ownerP, ids.wsP)).received.enquiries, 1);
  assert.equal((await run(ids.agentP, ids.wsP)).received.enquiries, 0);
});
