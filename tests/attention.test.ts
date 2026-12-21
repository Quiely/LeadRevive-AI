// "Needs attention" queue and confirmed-contact logging (migration 20261220000001), on real Postgres.
// Covers ChatGPT's acceptance tests (docs/attention-queue.md) plus the security edges.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, asService, rejects, ids, type Db } from "./db/harness.ts";

let db: Db;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> =>
  (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> => (await rows<T>(sql, params))[0]!;

// Open 00:00-23:59 every day, so business time is (almost exactly) clock time in most tests.
const ALWAYS_OPEN = JSON.stringify(Array(7).fill(["00:00", "23:59"]));

/** A lead created by the backend, received `minutesAgo` minutes ago. */
async function lead(ws: string, name: string, minutesAgo: number, extra: Record<string, unknown> = {}): Promise<string> {
  const r = await one<{ id: string }>(
    `insert into leads (workspace_id, name, email, received_at, status, lost_reason)
     values ($1, $2, $3, now() - make_interval(mins => $4), $5, $6) returning id`,
    [ws, name, `${name.replace(/\W/g, "").toLowerCase()}@example.invalid`, minutesAgo, extra.status ?? "new", extra.lostReason ?? null]);
  return r.id;
}

const queue = (user: string, ws: string) => asUser(db, user, () =>
  rows<{ lead_id: string; reasons: string[] }>("select lead_id, reasons from attention_queue($1)", [ws]));
const reasonsFor = async (user: string, ws: string, leadId: string) =>
  (await queue(user, ws)).find((r) => r.lead_id === leadId)?.reasons ?? [];

before(async () => {
  db = await freshDb();
  await seed(db);
  await db.query("update workspaces set opening_hours = $1::jsonb where id in ($2, $3)", [ALWAYS_OPEN, ids.wsA, ids.wsB]);
});

test("business hours: evenings, Sundays, early mornings and UK summer time", async () => {
  const std = await one<{ h: unknown }>("select opening_hours as h from workspaces where id = $1", [ids.wsP]);
  const hours = JSON.stringify(std.h); // the default: Mon-Fri 09-18, Sat 09-17, Sunday closed
  const at = async (start: string, mins: number) =>
    (await one<{ t: string }>("select to_char(add_business_minutes($1::jsonb, $2::timestamptz, $3) at time zone 'Europe/London', 'Dy YYYY-MM-DD HH24:MI') as t",
      [hours, start, mins])).t;
  // 2027-01-08 is a Friday (GMT).
  assert.equal(await at("2027-01-08 17:00 Europe/London", 120), "Sat 2027-01-09 10:00", "Friday evening rolls to Saturday");
  assert.equal(await at("2027-01-09 16:30 Europe/London", 120), "Mon 2027-01-11 10:30", "Sunday closure is skipped");
  assert.equal(await at("2027-01-10 11:00 Europe/London", 120), "Mon 2027-01-11 11:00", "an enquiry on Sunday waits for Monday");
  assert.equal(await at("2027-01-11 07:00 Europe/London", 120), "Mon 2027-01-11 11:00", "the clock starts at opening time");
  assert.equal(await at("2027-06-14 09:30 Europe/London", 90), "Mon 2027-06-14 11:00", "British Summer Time");
  const closed = await one<{ t: string }>("select add_business_minutes($1::jsonb, now(), 10)::text as t", [JSON.stringify(Array(7).fill(null))]);
  assert.equal(closed.t, "infinity", "never open = never overdue");
  const sparse = JSON.stringify([null, null, null, null, null, ["10:00", "11:00"], null]); // one hour a week
  const s = await one<{ t: string }>(
    "select to_char(add_business_minutes($1::jsonb, '2027-01-09 10:00 Europe/London', 540) at time zone 'Europe/London', 'YYYY-MM-DD HH24:MI') as t", [sparse]);
  assert.equal(s.t, "2027-03-06 11:00", "nine one-hour Saturdays");
});

test("opening hours are validated, and only owners/admins can change them", async () => {
  for (const bad of ['[]', '[["09:00","18:00"]]', JSON.stringify(Array(7).fill(["18:00", "09:00"])),
                     JSON.stringify(Array(7).fill(["9am", "5pm"])), JSON.stringify(Array(7).fill("09:00"))]) {
    await rejects(db.query("update workspaces set opening_hours = $1::jsonb where id = $2", [bad, ids.wsP]), /check constraint|violates/);
  }
  const byAgent = await asUser(db, ids.agentA, () =>
    db.query("update workspaces set opening_hours = $1::jsonb where id = $2", [JSON.stringify(Array(7).fill(null)), ids.wsA]));
  assert.equal(byAgent.affectedRows, 0, "agents can't change opening hours");
});

test("an unanswered enquiry appears after two business hours, not before", async () => {
  const fresh = await lead(ids.wsA, "Fresh Enquiry", 60);
  const waiting = await lead(ids.wsA, "Waiting Enquiry", 150);
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, fresh), []);
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, waiting), ["unanswered"]);
});

test("drafting, approving or copying a reply doesn't clear the warning; \"I've sent it\" does", async () => {
  const l = await lead(ids.wsA, "Draft Only", 200);
  const [m] = await asUser(db, ids.agentA, () => rows<{ id: string }>(
    "insert into messages (workspace_id, lead_id, direction, channel, body, status) values ($1, $2, 'outbound', 'email', 'Hello', 'draft') returning id",
    [ids.wsA, l]));
  await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [m!.id]));
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, l), ["unanswered"], "approval is not contact");

  await rejects(asUser(db, ids.agentA, () => db.query("update messages set status = 'sent', body = 'Changed' where id = $1", [m!.id])),
    /Only the approved text/);
  await asUser(db, ids.agentA, () => db.query("update messages set status = 'sent' where id = $1", [m!.id]));
  const sent = await one<{ status: string; sent_by: string; has_sent_at: boolean }>(
    "select status, sent_by, sent_at is not null as has_sent_at from messages where id = $1", [m!.id]);
  assert.deepEqual(sent, { status: "sent", sent_by: ids.agentA, has_sent_at: true });
  const lr = await one<{ status: string; responded: boolean }>(
    "select status, first_response_at is not null as responded from leads where id = $1", [l]);
  assert.deepEqual(lr, { status: "contacted", responded: true });
  const events = await rows("select * from lead_events where message_id = $1", [m!.id]);
  assert.equal(events.length, 1, "the send is logged exactly once");
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, l), []);

  // A sent message is final for the app: the update matches nothing and it stays sent.
  const reopen = await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [m!.id]));
  assert.equal(reopen.affectedRows, 0);
  assert.equal((await one<{ status: string }>("select status from messages where id = $1", [m!.id])).status, "sent");
});

test("a draft can't be marked sent, and nothing can be marked sent to someone who opted out", async () => {
  const l = await lead(ids.wsA, "Not Approved", 10);
  const [d] = await asUser(db, ids.agentA, () => rows<{ id: string }>(
    "insert into messages (workspace_id, lead_id, direction, channel, body, status) values ($1, $2, 'outbound', 'email', 'Hi', 'draft') returning id",
    [ids.wsA, l]));
  await rejects(asUser(db, ids.agentA, () => db.query("update messages set status = 'sent' where id = $1", [d!.id])), /cannot change from draft to sent/);

  await asUser(db, ids.agentA, () => db.query("update messages set status = 'approved' where id = $1", [d!.id]));
  await asService(db, () => db.query("update leads set opted_out_at = now() where id = $1", [l]));
  // Since migration 20261221000001 the opt-out cancels the approved reply at once, so there's nothing left to send.
  const sent = await asUser(db, ids.agentA, () => db.query("update messages set status = 'sent' where id = $1", [d!.id]));
  assert.equal(sent.affectedRows, 0);
  assert.equal((await one<{ status: string }>("select status from messages where id = $1", [d!.id])).status, "cancelled");
});

test("logging a phone call clears the warning; logged contact is append-only and can't be faked", async () => {
  const l = await lead(ids.wsA, "Phoned", 300);
  await asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, note) values ($1, $2, 'outbound', 'phone', 'Left voicemail')", [ids.wsA, l]));
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, l), []);
  const ev = await one<{ created_by: string }>("select created_by from lead_events where lead_id = $1", [l]);
  assert.equal(ev.created_by, ids.agentA, "the server records who logged it");

  // Claiming to be someone else is overwritten with the real signed-in user.
  await asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, created_by) values ($1, $2, 'outbound', 'phone', $3)",
    [ids.wsA, l, ids.ownerA]));
  const spoofed = await rows("select created_by from lead_events where lead_id = $1 and created_by <> $2", [l, ids.agentA]);
  assert.equal(spoofed.length, 0, "nobody can log contact in someone else's name");

  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, occurred_at) values ($1, $2, 'outbound', 'phone', now() + interval '1 day')",
    [ids.wsA, l])), /future/);
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, occurred_at) values ($1, $2, 'outbound', 'phone', now() - interval '6 hours')",
    [ids.wsA, l])), /before the enquiry arrived/);
  const someMessage = await one<{ id: string }>("select id from messages where status = 'sent' limit 1");
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, message_id) values ($1, $2, 'outbound', 'email', $3)",
    [ids.wsA, l, someMessage.id])), /I've sent it|foreign key/);
  await rejects(asUser(db, ids.agentA, () => db.query("update lead_events set note = 'rewritten'")), /permission denied/);
  await rejects(asUser(db, ids.ownerA, () => db.query("delete from lead_events")), /permission denied/);
  await rejects(asUser(db, ids.ownerA, () => db.query("truncate lead_events")), /permission denied/);
});

test("a customer reply nobody has answered appears, and clears when we respond", async () => {
  const l = await lead(ids.wsA, "Replied", 600);
  await asService(db, () => db.query(
    `insert into lead_events (workspace_id, lead_id, direction, channel, occurred_at) values
       ($1, $2, 'outbound', 'email', now() - interval '500 minutes'), ($1, $2, 'inbound', 'email', now() - interval '200 minutes')`,
    [ids.wsA, l]));
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, l), ["customer_replied"]);
  await asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel) values ($1, $2, 'outbound', 'phone')", [ids.wsA, l]));
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, l), []);
});

test("gone quiet after a working day, unless a follow-up or appointment is booked", async () => {
  const quiet = await lead(ids.wsB, "Quiet", 3000);
  await asService(db, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, occurred_at) values ($1, $2, 'outbound', 'phone', now() - interval '2000 minutes')",
    [ids.wsB, quiet]));
  assert.deepEqual(await reasonsFor(ids.ownerB, ids.wsB, quiet), ["gone_quiet"]);
  await asUser(db, ids.ownerB, () => db.query(
    "insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, (now() at time zone 'Europe/London')::date + 2)", [ids.wsB, quiet]));
  assert.deepEqual(await reasonsFor(ids.ownerB, ids.wsB, quiet), [], "an agreed future follow-up suppresses it");
});

test("a lead appears once, with every reason; overdue follow-ups count once", async () => {
  const l = await lead(ids.wsB, "Several Reasons", 400);
  await asUser(db, ids.ownerB, () => db.query(
    `insert into tasks (workspace_id, lead_id, due_on) values
       ($1, $2, (now() at time zone 'Europe/London')::date - 2), ($1, $2, (now() at time zone 'Europe/London')::date - 1)`,
    [ids.wsB, l]));
  const q = (await queue(ids.ownerB, ids.wsB)).filter((r) => r.lead_id === l);
  assert.equal(q.length, 1);
  assert.deepEqual(q[0]!.reasons, ["overdue_follow_up", "unanswered"]);
});

test("a past appointment needs an outcome; attended counts as contact; outcomes can't be faked", async () => {
  const l = await lead(ids.wsB, "Test Drive", 6000, { status: "appointment" });
  const [ap] = await asService(db, () => rows<{ id: string }>(
    "insert into appointments (workspace_id, lead_id, starts_at) values ($1, $2, now() - interval '3 hours') returning id", [ids.wsB, l]));
  assert.ok((await reasonsFor(ids.ownerB, ids.wsB, l)).includes("appointment_outcome"));

  const [future] = await asUser(db, ids.ownerB, () => rows<{ id: string }>(
    "insert into appointments (workspace_id, lead_id, starts_at) values ($1, $2, now() + interval '2 days') returning id", [ids.wsB, l]));
  await rejects(asUser(db, ids.ownerB, () => db.query("update appointments set outcome = 'attended' where id = $1", [future!.id])),
    /after the appointment/);

  await asUser(db, ids.ownerB, () => db.query("update appointments set outcome = 'attended' where id = $1", [ap!.id]));
  const rec = await one<{ outcome_by: string; has_at: boolean }>(
    "select outcome_by, outcome_at is not null as has_at from appointments where id = $1", [ap!.id]);
  assert.deepEqual(rec, { outcome_by: ids.ownerB, has_at: true });
  await rejects(asUser(db, ids.ownerB, () => db.query("update appointments set outcome = 'no_show' where id = $1", [ap!.id])),
    /already been recorded/);
  assert.deepEqual(await reasonsFor(ids.ownerB, ids.wsB, l), [], "attended clears it (and the future appointment keeps it from going quiet)");
  const ev = await rows("select * from lead_events where lead_id = $1 and channel = 'in_person'", [l]);
  assert.equal(ev.length, 1);
});

test("opted-out, won and lost leads never appear; outbound contact can't be logged to an opt-out", async () => {
  const opted = await lead(ids.wsA, "Opted Out", 500);
  const won = await lead(ids.wsA, "Won Deal", 500, { status: "won" });
  const lost = await lead(ids.wsA, "Lost Deal", 500, { status: "lost", lostReason: "Bought elsewhere" });
  await asUser(db, ids.agentA, () => db.query("select opt_out_lead($1, $2)", [ids.wsA, opted]));
  const q = (await queue(ids.agentA, ids.wsA)).map((r) => r.lead_id);
  for (const id of [opted, won, lost]) assert.ok(!q.includes(id));
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel) values ($1, $2, 'outbound', 'phone')", [ids.wsA, opted])), /opted out/);
  await asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel, note) values ($1, $2, 'inbound', 'phone', 'They called us')", [ids.wsA, opted]));
});

test("only the person who approved a message can confirm they sent it", async () => {
  const l = await lead(ids.wsA, "Two Users", 10);
  const [m] = await asUser(db, ids.agentA, () => rows<{ id: string }>(
    "insert into messages (workspace_id, lead_id, direction, channel, body, status) values ($1, $2, 'outbound', 'email', 'Hi', 'approved') returning id",
    [ids.wsA, l]));
  await rejects(asUser(db, ids.ownerA, () => db.query("update messages set status = 'sent' where id = $1", [m!.id])), /Only the person who approved/);
  await rejects(asUser(db, ids.ownerA, () => db.query("update messages set status = 'sent', approved_by = $2 where id = $1", [m!.id, ids.ownerA])),
    /Only the person who approved/);
  await asUser(db, ids.agentA, () => db.query("update messages set status = 'sent' where id = $1", [m!.id]));
});

test("contact times can't be written directly, and changing the status by hand doesn't hide an enquiry", async () => {
  const l = await lead(ids.wsA, "Status Only", 300);
  await asUser(db, ids.agentA, () => db.query(
    "update leads set status = 'contacted', first_response_at = now(), last_contact_at = now(), last_inbound_at = now() where id = $1", [l]));
  const after = await one("select status, first_response_at, last_contact_at, last_inbound_at from leads where id = $1", [l]);
  assert.deepEqual(after, { status: "contacted", first_response_at: null, last_contact_at: null, last_inbound_at: null });
  assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, l), ["unanswered"]);
  for (const status of ["qualified", "appointment"]) {
    await asUser(db, ids.agentA, () => db.query("update leads set status = $2 where id = $1", [l, status]));
    assert.deepEqual(await reasonsFor(ids.agentA, ids.wsA, l), ["unanswered"], status);
  }
  const [made] = await asUser(db, ids.agentA, () => rows<{ first_response_at: unknown }>(
    "insert into leads (workspace_id, name, email, first_response_at) values ($1, 'Forged', 'forged@example.invalid', now()) returning first_response_at", [ids.wsA]));
  assert.equal(made!.first_response_at, null);
});

test("an opt-out cancels approved messages to that address on every lead, and blocks logging contact with it", async () => {
  const first = await lead(ids.wsA, "Same Person", 20);
  const second = await lead(ids.wsA, "Same Person", 10); // same email, separate enquiry
  const [m] = await asUser(db, ids.agentA, () => rows<{ id: string }>(
    "insert into messages (workspace_id, lead_id, direction, channel, body, status) values ($1, $2, 'outbound', 'email', 'Hi', 'approved') returning id",
    [ids.wsA, second]));
  await asUser(db, ids.agentA, () => db.query("select opt_out_lead($1, $2)", [ids.wsA, first]));
  assert.equal((await one<{ status: string }>("select status from messages where id = $1", [m!.id])).status, "cancelled");
  await rejects(asUser(db, ids.agentA, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel) values ($1, $2, 'outbound', 'email')", [ids.wsA, second])), /opted out/);
});

test("appointments: no backdating to record an outcome, frozen afterwards, calls logged as calls", async () => {
  const l = await lead(ids.wsB, "Appointment Rules", 90 * 1440, { status: "appointment" });
  const add = async (kind: string, when: string) => (await asService(db, () => one<{ id: string }>(
    `insert into appointments (workspace_id, lead_id, kind, starts_at) values ($1, $2, $3, now() + $4::interval) returning id`,
    [ids.wsB, l, kind, when]))).id;
  const set = (id: string, sql: string) => asUser(db, ids.ownerB, () => db.query(`update appointments set ${sql} where id = $1`, [id]));

  const future = await add("test_drive", "2 days");
  await rejects(set(future, "starts_at = now() - interval '1 day', outcome = 'attended'"), /after the appointment/);
  await rejects(set(future, "starts_at = now() - interval '2 hours'"), /in the future/); // then "attended" in a second update
  await rejects(asUser(db, ids.ownerB, () => db.query(
    "insert into appointments (workspace_id, lead_id, starts_at) values ($1, $2, now() - interval '2 hours')", [ids.wsB, l])), /in the future/);
  const past = await add("call", "-40 days"); // older than the 30-day manual limit: still a fact
  await rejects(set(past, "kind = 'meeting', outcome = 'attended'"), /on its own/);
  await set(past, "outcome = 'attended'");
  assert.equal((await one<{ channel: string }>("select channel from lead_events where lead_id = $1", [l])).channel, "phone");
  for (const change of ["starts_at = now()", "cancelled_at = now()", "outcome = null", "kind = 'meeting'"]) {
    await rejects(set(past, change), /already been recorded/);
  }
});

test("each reason keeps its own start time", async () => {
  const l = await lead(ids.wsB, "Two Clocks", 240);
  await asUser(db, ids.ownerB, () => db.query(
    "insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, (now() at time zone 'Europe/London')::date - 7)", [ids.wsB, l]));
  const row = (await asUser(db, ids.ownerB, () => rows<{ lead_id: string; reason_since: Record<string, string> }>(
    "select * from attention_queue($1)", [ids.wsB]))).find((r) => r.lead_id === l)!;
  const hours = (iso: string) => (Date.now() - Date.parse(iso)) / 3600_000;
  assert.ok(Math.abs(hours(row.reason_since.unanswered!) - 4) < 0.1);
  assert.ok(hours(row.reason_since.overdue_follow_up!) > 24 * 6);
});

test("other businesses see nothing; signed-out visitors can't call it", async () => {
  const privateLead = await lead(ids.wsA, "Private To A", 500);
  assert.ok((await queue(ids.agentA, ids.wsA)).some((r) => r.lead_id === privateLead), "its own team sees it");
  assert.equal((await queue(ids.ownerB, ids.wsA)).length, 0);
  assert.equal((await queue(ids.stranger, ids.wsA)).length, 0);
  assert.equal((await asUser(db, ids.ownerB, () => rows("select * from lead_events where workspace_id = $1", [ids.wsA]))).length, 0);
  await rejects(asUser(db, ids.ownerB, () => db.query(
    "insert into lead_events (workspace_id, lead_id, direction, channel) values ($1, $2, 'outbound', 'phone')", [ids.wsA, privateLead])),
    /row-level security/);
  await rejects(asAnon(db, () => db.query("select * from attention_queue($1)", [ids.wsA])), /permission denied/);
});

test("today's summary counts exactly the leads in the queue", async () => {
  for (const [user, ws] of [[ids.agentA, ids.wsA], [ids.ownerB, ids.wsB]] as const) {
    const summary = await asUser(db, user, () => one<{ s: { needs_attention: number } }>("select today_summary($1) as s", [ws]));
    assert.equal(summary.s.needs_attention, (await queue(user, ws)).length);
  }
});
