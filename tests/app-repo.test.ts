import { describe, test, before } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { DEMO_USERS, LocalRepo, initLocalDatabase, normalisePhone } from "../app/src/data/localRepo.ts";
import { RepoError } from "../app/src/data/repo.ts";
import { OPT_OUT_LINE } from "../app/src/data/drafts.ts";

const dir = fileURLToPath(new URL("../supabase/migrations/", import.meta.url));
const migrations = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
  .map((name) => ({ name, sql: readFileSync(dir + name, "utf8") }));
const [OWNER, AGENT] = DEMO_USERS.map((u) => u.id);

async function setup() {
  const db = new PGlite();
  await initLocalDatabase(db, migrations);
  const owner = new LocalRepo(db, OWNER);
  const agent = new LocalRepo(db, AGENT);
  const workspaces = await owner.listWorkspaces();
  const drive = workspaces.find((w) => w.division === "drive")!;
  const estates = workspaces.find((w) => w.division === "estates")!;
  return { db, owner, agent, drive, estates };
}

async function rejectsWith(promise: Promise<unknown>, kind: RepoError["kind"], text?: RegExp) {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof RepoError, `expected a RepoError, got ${String(error)}`);
    assert.equal(error.kind, kind, error.message);
    if (text) assert.match(error.message, text);
    return;
  }
  assert.fail("expected the call to fail");
}

describe("local data layer (real schema + RLS in PGlite)", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  before(async () => { ctx = await setup(); });

  test("init is idempotent and seeds the demo", async () => {
    await initLocalDatabase(ctx.db, migrations);
    assert.deepEqual((await ctx.owner.listWorkspaces()).map((w) => `${w.name}:${w.tier}:${w.role}`),
      ["Demo Prestige Cars:growth:owner", "Example Estates:essential:owner"]);
    assert.deepEqual((await ctx.agent.listWorkspaces()).map((w) => `${w.name}:${w.role}`), ["Demo Prestige Cars:agent"]);
  });

  test("lists, searches and filters leads; agents can't see other workspaces", async () => {
    assert.equal((await ctx.owner.listLeads(ctx.drive.id)).length, 6);
    assert.deepEqual((await ctx.owner.listLeads(ctx.drive.id, { search: "casey" })).map((l) => l.name), ["Casey Sample"]);
    assert.deepEqual((await ctx.owner.listLeads(ctx.drive.id, { search: "DEMO-087" })).map((l) => l.name), ["Morgan Fiction"]);
    assert.equal((await ctx.owner.listLeads(ctx.drive.id, { status: "new" })).length, 2);
    assert.equal((await ctx.owner.listLeads(ctx.drive.id, { search: "%" })).length, 0, "wildcards are escaped");
    assert.equal((await ctx.agent.listLeads(ctx.estates.id)).length, 0);
  });

  test("creates leads with friendly validation errors", async () => {
    const lead = await ctx.agent.createLead(ctx.drive.id, {
      name: "  New Buyer ", email: "buyer@example.invalid", details: { vehicle: "Demo Saloon" },
    });
    assert.equal(lead.name, "New Buyer");
    assert.equal(lead.status, "new");
    await rejectsWith(ctx.agent.createLead(ctx.drive.id, { name: "x", email: "not-an-email" }), "invalid", /email/);
    await rejectsWith(ctx.agent.createLead(ctx.drive.id, { name: "x", phone: "12345" }), "invalid", /phone number/);
    const uk = await ctx.agent.createLead(ctx.drive.id, { name: "UK Number", phone: "07700 900123" });
    assert.equal(uk.phone, "+447700900123", "UK-style numbers are converted");
    await rejectsWith(ctx.agent.createLead(ctx.drive.id, { name: "  " }), "invalid", /name/);
    await rejectsWith(ctx.agent.createLead(ctx.estates.id, { name: "sneaky" }), "plan");
  });

  test("status changes need a reason when lost, and are recorded", async () => {
    const [lead] = await ctx.owner.listLeads(ctx.drive.id, { search: "Quinn" });
    await rejectsWith(ctx.agent.updateLead(ctx.drive.id, lead.id, { status: "lost" }), "invalid", /reason/);
    await ctx.agent.updateLead(ctx.drive.id, lead.id, { status: "contacted" });
    const updated = await ctx.agent.updateLead(ctx.drive.id, lead.id, { status: "lost", lostReason: "Changed their mind" });
    assert.equal(updated.status, "lost");
    assert.deepEqual((await ctx.agent.history(ctx.drive.id, lead.id)).map((h) => h.toStatus), ["new", "contacted", "lost"]);
  });

  test("draft → approve flow: template draft, counted once, approval bound to the address", async () => {
    const [lead] = await ctx.owner.listLeads(ctx.drive.id, { search: "Jordan" });
    const before = await ctx.owner.usage(ctx.drive.id);
    const first = await ctx.agent.draftReply(ctx.drive.id, lead.id);
    assert.ok(first.ok);
    assert.match(first.message.body, /^Hi Jordan,/);
    assert.match(first.message.body, /Demo GT Coupé/);
    assert.ok(first.message.body.endsWith(OPT_OUT_LINE));
    assert.equal(first.reused, false);
    const again = await ctx.agent.draftReply(ctx.drive.id, lead.id);
    assert.ok(again.ok);
    assert.equal(again.reused, true, "an open draft is reopened, not duplicated");
    assert.equal(again.message.id, first.message.id);
    assert.equal((await ctx.owner.usage(ctx.drive.id)).used, before.used + 1, "redrafting the same enquiry isn't counted twice");

    const edited = await ctx.agent.updateDraft(ctx.drive.id, first.message.id, "Hi Jordan, the car is available. " + OPT_OUT_LINE);
    assert.equal(edited.contentVersion, 2);
    const approved = await ctx.agent.approveMessage(ctx.drive.id, first.message.id);
    assert.equal(approved.status, "approved");
    assert.equal(approved.approvedBy, AGENT);
    assert.equal(approved.recipient, lead.email);
    const back = await ctx.agent.updateDraft(ctx.drive.id, first.message.id, "Changed after approval");
    assert.equal(back.status, "draft", "editing voids the approval");
    const cancelled = await ctx.agent.cancelMessage(ctx.drive.id, again.message.id);
    assert.equal(cancelled.status, "cancelled");
    await rejectsWith(ctx.agent.approveMessage(ctx.drive.id, again.message.id), "not_found");
  });

  test("opting out cancels pending messages and blocks new drafts and approvals", async () => {
    const [lead] = await ctx.owner.listLeads(ctx.drive.id, { search: "Riley" });
    const draft = await ctx.agent.draftReply(ctx.drive.id, lead.id);
    assert.ok(draft.ok);
    await ctx.agent.optOut(ctx.drive.id, lead.id);
    assert.equal((await ctx.agent.getLead(ctx.drive.id, lead.id))!.optedOut, true);
    assert.deepEqual((await ctx.agent.listMessages(ctx.drive.id, lead.id)).map((m) => m.status), ["cancelled"]);
    assert.deepEqual(await ctx.agent.draftReply(ctx.drive.id, lead.id), { ok: false, reason: "opted_out" });
    await rejectsWith(ctx.agent.updateLead(ctx.drive.id, lead.id, { status: "new" }).then(() =>
      ctx.db.query("update leads set opted_out_at = null where id = $1", [lead.id])).then(() =>
      ctx.agent.draftReply(ctx.drive.id, lead.id)).then((r) => {
      if (!r.ok) throw new Error("draft refused");
      return ctx.agent.approveMessage(ctx.drive.id, r.message.id);
    }), "opted_out");
  });

  test("Growth can schedule follow-ups and appointments; Essential can't", async () => {
    const [lead] = await ctx.owner.listLeads(ctx.drive.id, { search: "Casey" });
    const task = await ctx.agent.addFollowUp(ctx.drive.id, lead.id, "2027-01-05");
    assert.equal(task.dueOn, "2027-01-05");
    assert.equal((await ctx.agent.completeTask(ctx.drive.id, task.id)).state, "done");
    const appt = await ctx.agent.addAppointment(ctx.drive.id, lead.id, "2027-01-06T11:00", "test_drive");
    assert.equal(appt.kind, "test_drive");
    assert.ok((await ctx.agent.listAppointments(ctx.drive.id)).length >= 2);

    const [estatesLead] = await ctx.owner.listLeads(ctx.estates.id);
    await rejectsWith(ctx.owner.addFollowUp(ctx.estates.id, estatesLead.id, "2027-01-05"), "plan");
    await rejectsWith(ctx.owner.addAppointment(ctx.estates.id, estatesLead.id, "2027-01-06T11:00", "viewing"), "plan");
  });

  test("at the allowance, new enquiries can't be drafted but existing ones can", async () => {
    const [estatesLead] = await ctx.owner.listLeads(ctx.estates.id);
    assert.ok((await ctx.owner.draftReply(ctx.estates.id, estatesLead.id)).ok);
    const usage = await ctx.owner.usage(ctx.estates.id);
    await ctx.db.query("update usage_periods set enquiries_used = 100 where workspace_id = $1", [ctx.estates.id]);
    const fresh = await ctx.owner.createLead(ctx.estates.id, { name: "Late Lead", email: "late@example.invalid" });
    assert.deepEqual(await ctx.owner.draftReply(ctx.estates.id, fresh.id), { ok: false, reason: "limit_reached" });
    assert.ok((await ctx.owner.draftReply(ctx.estates.id, estatesLead.id)).ok, "already-counted enquiry still works");
    const full = await ctx.owner.usage(ctx.estates.id);
    assert.deepEqual([full.used, full.limit, full.remaining, full.warn], [100, 100, 0, true]);
    assert.match(usage.periodStart, /^\d{4}-\d{2}-01$/);
  });

  test("every lead comes back fully populated", async () => {
    for (const lead of await ctx.owner.listLeads(ctx.drive.id)) {
      for (const key of ["id", "workspaceId", "name", "source", "status", "receivedAt", "createdAt", "updatedAt"] as const) {
        assert.ok(lead[key], `${lead.name}: ${key} is empty`);
      }
      for (const key of ["receivedAt", "createdAt", "updatedAt"] as const) {
        assert.ok(!Number.isNaN(Date.parse(lead[key])), `${lead.name}: ${key} isn't a date`);
      }
      assert.equal(typeof lead.optedOut, "boolean");
      assert.ok(lead.nextFollowUpOn === null || /^\d{4}-\d{2}-\d{2}$/.test(lead.nextFollowUpOn));
    }
  });

  test("demo story is consistent: Jordan came in yesterday 21:47 UK time via a marketplace", async () => {
    const [jordan] = await ctx.owner.listLeads(ctx.drive.id, { search: "Jordan" });
    assert.equal(jordan.source, "marketplace");
    const uk = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
    assert.equal(uk.format(new Date(jordan.receivedAt)), "21:47");
  });

  test("search finds phone numbers however they're typed", async () => {
    await ctx.agent.createLead(ctx.drive.id, { name: "Phone Caller", phone: "+447700900555" });
    for (const q of ["07700 900555", "+44 7700 900555", "900555"]) {
      assert.deepEqual((await ctx.agent.listLeads(ctx.drive.id, { search: q })).map((l) => l.name), ["Phone Caller"], q);
    }
  });

  test("if creating the draft fails, the allowance isn't used up", async () => {
    const lead = await ctx.agent.createLead(ctx.drive.id, { name: "Atomic Test", email: "atomic@example.invalid" });
    await ctx.db.exec(`create function public.fail_insert() returns trigger language plpgsql as $$
      begin raise exception 'simulated failure'; end $$;
      create trigger fail_insert before insert on public.messages for each row execute function public.fail_insert();`);
    const before = (await ctx.owner.usage(ctx.drive.id)).used;
    await rejectsWith(ctx.agent.draftReply(ctx.drive.id, lead.id), "unknown");
    await ctx.db.exec("drop trigger fail_insert on public.messages; drop function public.fail_insert();");
    assert.equal((await ctx.owner.usage(ctx.drive.id)).used, before);
  });

  test("appointments must be in the future", async () => {
    const [lead] = await ctx.owner.listLeads(ctx.drive.id, { search: "Casey" });
    await rejectsWith(ctx.agent.addAppointment(ctx.drive.id, lead.id, "2020-01-01T10:00", "test_drive"), "invalid", /future/);
  });

  test("the Today summary counts what needs attention, ignoring opted-out and closed leads", async () => {
    const t = await ctx.agent.today(ctx.drive.id);
    const leads = await ctx.agent.listLeads(ctx.drive.id);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
    assert.equal(t.newEnquiries, leads.filter((l) => l.status === "new" && !l.optedOut).length);
    const active = leads.filter((l) => !l.optedOut && l.status !== "won" && l.status !== "lost");
    const tasks = (await ctx.agent.listTasks(ctx.drive.id)).filter((x) => x.state === "pending" && active.some((l) => l.id === x.leadId));
    assert.equal(t.followUpsDueToday, tasks.filter((x) => x.dueOn === today).length);
    assert.equal(t.overdueFollowUps, tasks.filter((x) => x.dueOn < today).length);
    assert.ok(t.followUpsDueToday + t.overdueFollowUps >= 1, "Casey's follow-up shows up");
  });

  test("opting out cancels pending follow-ups too", async () => {
    const lead = await ctx.agent.createLead(ctx.drive.id, { name: "Unsubscriber", email: "unsub@example.invalid" });
    await ctx.agent.addFollowUp(ctx.drive.id, lead.id, "2030-01-01");
    assert.equal((await ctx.agent.getLead(ctx.drive.id, lead.id))!.nextFollowUpOn, "2030-01-01");
    await ctx.agent.optOut(ctx.drive.id, lead.id);
    assert.equal((await ctx.agent.getLead(ctx.drive.id, lead.id))!.nextFollowUpOn, null);
  });

  test("imports keep the original time and can't be duplicated", async () => {
    const lead = await ctx.agent.createLead(ctx.drive.id, {
      name: "Imported Buyer", email: "imported@example.invalid", source: "marketplace", externalRef: "REF-9001",
      receivedAt: "2026-12-01T20:15:00Z",
    });
    assert.equal(new Date(lead.receivedAt).toISOString(), "2026-12-01T20:15:00.000Z");
    await rejectsWith(ctx.agent.createLead(ctx.drive.id, {
      name: "Imported Again", email: "imported@example.invalid", source: "marketplace", externalRef: "REF-9001",
    }), "duplicate", /already been imported/);
    // Same reference from a different source is a different enquiry.
    await ctx.agent.createLead(ctx.drive.id, { name: "Other Source", source: "website", externalRef: "REF-9001" });
    const future = await ctx.agent.createLead(ctx.drive.id, { name: "Clock Skew", receivedAt: "2999-01-01T00:00:00Z" });
    assert.ok(Date.parse(future.receivedAt) <= Date.now() + 1000, "future dates are capped at now");
    await rejectsWith(ctx.agent.createLead(ctx.drive.id, { name: "Bad Date", receivedAt: "not a date" }), "invalid", /date/);
  });

  test("two buyers can enquire about the same listing; the same person importing twice is refused", async () => {
    const enquiry = (email: string) => ctx.agent.createLead(ctx.drive.id,
      { name: "Listing Buyer", email, source: "marketplace", externalRef: "LISTING-77", stockRef: "LISTING-77" });
    await enquiry("first@example.invalid");
    const second = await enquiry("second@example.invalid");
    assert.equal(second.stockRef, "LISTING-77");
    await rejectsWith(enquiry("First@example.invalid"), "duplicate");
    const byPhone = (email?: string) => ctx.agent.createLead(ctx.drive.id,
      { name: "Phone Buyer", phone: "07700 900555", email, source: "marketplace", externalRef: "LISTING-77" });
    await byPhone();
    await rejectsWith(byPhone("phone@example.invalid"), "duplicate");
    const car = (await ctx.agent.vehicles(ctx.drive.id)).find((c) => c.stockRef === "LISTING-77");
    assert.equal(car!.leadIds.length, 2); // the phone buyer gave no stock ref
  });

  test("first-time setup: a new user creates their business and becomes its owner (max 3)", async () => {
    const newcomer = new LocalRepo(ctx.db, "e0000000-0000-4000-8000-000000000001");
    assert.deepEqual(await newcomer.listWorkspaces(), []);
    const ws = await newcomer.createWorkspace("  New Motors  ", "drive");
    assert.deepEqual([ws.name, ws.division, ws.tier, ws.role], ["New Motors", "drive", "essential", "owner"]);
    const lead = await newcomer.createLead(ws.id, { name: "First Customer", email: "first@example.invalid" });
    assert.equal((await newcomer.listLeads(ws.id)).length, 1);
    assert.equal((await ctx.agent.listLeads(ws.id)).length, 0, "other users can't see it");
    assert.ok((await newcomer.draftReply(ws.id, lead.id)).ok);
    await rejectsWith(newcomer.createWorkspace("   ", "drive"), "invalid", /business name/);
    await newcomer.createWorkspace("Second", "estates");
    await newcomer.createWorkspace("Third", "partners");
    await rejectsWith(newcomer.createWorkspace("Fourth", "drive"), "invalid", /up to 3/);
  });

  test("the app functions refuse callers who aren't members", async () => {
    const stranger = new LocalRepo(ctx.db, "e0000000-0000-4000-8000-0000000000ff");
    const [lead] = await ctx.owner.listLeads(ctx.drive.id, { search: "Quinn" });
    await rejectsWith(stranger.draftReply(ctx.drive.id, lead.id), "not_found");
    await rejectsWith(stranger.optOut(ctx.drive.id, lead.id), "not_found");
    await rejectsWith(stranger.usage(ctx.drive.id), "forbidden");
    assert.deepEqual(await stranger.today(ctx.drive.id),
      { newEnquiries: 0, overdueFollowUps: 0, followUpsDueToday: 0, appointmentsToday: 0, needsAttention: 0 });
    assert.deepEqual(await stranger.attentionQueue(ctx.drive.id), []);
    await rejectsWith(stranger.logContact(ctx.drive.id, lead.id, { direction: "outbound", channel: "phone" }), "plan");
    // Calling draft_reply directly with someone else's lead is refused too.
    await assert.rejects(ctx.db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", ["e0000000-0000-4000-8000-0000000000ff"]);
      await tx.exec("set local role authenticated");
      await tx.query("select draft_reply($1, $2, 'hi')", [ctx.drive.id, lead.id]);
    }), /couldn't be found/);
    assert.equal((await ctx.owner.getLead(ctx.drive.id, lead.id))!.optedOut, false);
  });

  test("an old demo database is upgraded with new migrations, keeping its data", async () => {
    // Simulate a browser that opened the demo before migration 3 existed (no tracking table).
    const legacy = new PGlite();
    const { SUPABASE_STUB_SQL } = await import("../app/src/data/supabaseStub.ts");
    await legacy.exec(SUPABASE_STUB_SQL);
    for (const m of migrations.filter((x) => x.name < "20261219000003")) await legacy.exec(m.sql);
    await legacy.query("insert into workspaces (id, name, division, tier) values ($1, 'Old Demo', 'drive', 'growth')",
      ["f0000000-0000-4000-8000-000000000001"]);
    await legacy.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'owner')",
      ["f0000000-0000-4000-8000-000000000001", OWNER]);
    assert.equal((await legacy.query("select to_regclass('public.lead_overview') as v")).rows[0].v as unknown, null);

    await initLocalDatabase(legacy, migrations);
    const repo = new LocalRepo(legacy, OWNER);
    assert.deepEqual((await repo.listWorkspaces()).map((w) => w.name), ["Old Demo"], "data kept, no demo re-seed");
    const lead = await repo.createLead("f0000000-0000-4000-8000-000000000001", { name: "After Upgrade", email: "up@example.invalid" });
    assert.ok((await repo.draftReply(lead.workspaceId, lead.id)).ok, "migration-3 functions now exist");
    await initLocalDatabase(legacy, migrations); // running again changes nothing
    const applied = (await legacy.query<{ name: string }>("select name from local_meta.applied order by name")).rows.map((r) => r.name);
    assert.deepEqual(applied, migrations.map((m) => m.name));
  });

  test("needs attention: approve isn't contact, \"I've sent it\" and logged calls are, outcomes recorded once", async () => {
    // Open around the clock so the two-business-hour rule is simple to reason about here.
    await ctx.db.query("update workspaces set opening_hours = $1::jsonb where id = $2",
      [JSON.stringify(Array(7).fill(["00:00", "23:59"])), ctx.drive.id]);
    const lead = await ctx.agent.createLead(ctx.drive.id, {
      name: "Attention Test", email: "attention@example.invalid", receivedAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
    });
    const reasons = async () => (await ctx.agent.attentionQueue(ctx.drive.id)).find((i) => i.leadId === lead.id)?.reasons ?? [];
    assert.deepEqual(await reasons(), ["unanswered"]);
    assert.ok((await ctx.agent.today(ctx.drive.id)).needsAttention >= 1);

    const draft = await ctx.agent.draftReply(ctx.drive.id, lead.id);
    assert.ok(draft.ok);
    const approved = await ctx.agent.approveMessage(ctx.drive.id, draft.message.id);
    assert.deepEqual(await reasons(), ["unanswered"], "approving isn't contact");
    const sent = await ctx.agent.markSent(ctx.drive.id, approved.id);
    assert.equal(sent.status, "sent");
    assert.equal(sent.sentBy, AGENT);
    assert.deepEqual(await reasons(), []);
    assert.equal((await ctx.agent.getLead(ctx.drive.id, lead.id))!.status, "contacted");
    const log = await ctx.agent.listContacts(ctx.drive.id, lead.id);
    assert.equal(log.length, 1);
    assert.equal(log[0]!.messageId, sent.id);

    const call = await ctx.owner.logContact(ctx.drive.id, lead.id, { direction: "inbound", channel: "phone", note: "  Asked about finance " });
    assert.equal(call.note, "Asked about finance");
    assert.equal(call.createdBy, OWNER);
    assert.equal((await ctx.agent.listContacts(ctx.drive.id, lead.id))[0]!.id, call.id, "newest first");
    await rejectsWith(ctx.agent.logContact(ctx.drive.id, lead.id, { direction: "outbound", channel: "phone",
      occurredAt: new Date(Date.now() + 3600_000).toISOString() }), "invalid", /future/);
    await rejectsWith(ctx.agent.logContact(ctx.drive.id, lead.id, { direction: "outbound", channel: "carrier pigeon" as "phone" }),
      "invalid");

    const appt = await ctx.agent.addAppointment(ctx.drive.id, lead.id, new Date(Date.now() + 3600_000).toISOString(), "test_drive");
    await rejectsWith(ctx.agent.recordOutcome(ctx.drive.id, appt.id, "attended"), "invalid", /after the appointment/);
    await ctx.db.query("update appointments set starts_at = now() - interval '2 hours' where id = $1", [appt.id]);
    assert.ok((await reasons()).includes("appointment_outcome"));
    assert.equal((await ctx.agent.recordOutcome(ctx.drive.id, appt.id, "no_show")).outcome, "no_show");
    assert.ok(!(await reasons()).includes("appointment_outcome"));
    await rejectsWith(ctx.agent.recordOutcome(ctx.drive.id, appt.id, "attended"), "invalid", /already been recorded/);
  });

  test("templates: customise a starter, use it, go back to the original; agents and Essential can't edit", async () => {
    const general = async (repo: LocalRepo, ws: string) => (await repo.listTemplates(ws)).find((x) => x.key === "general")!;
    const before = await general(ctx.owner, ctx.drive.id);
    await ctx.owner.saveTemplate(ctx.drive.id, { id: before.id, version: null, starterKey: "general", name: "House style", body: "Good day {first_name}, re {interest}. {business}" });
    const mine = await general(ctx.agent, ctx.drive.id);
    assert.deepEqual([mine.name, mine.original], ["House style", before.original], "the whole team gets it");
    const lead = await ctx.agent.createLead(ctx.drive.id, { name: "Terry Template", email: "terry@example.invalid", details: { vehicle: "Demo GT" } });
    const draft = await ctx.agent.draftReply(ctx.drive.id, lead.id);
    assert.ok(draft.ok);
    assert.equal(draft.message.body, "Good day Terry, re the Demo GT. Demo Prestige Cars\n\n" + OPT_OUT_LINE);
    assert.match(await ctx.agent.templateText(ctx.drive.id, lead.id, "sold"), /has now been sold/);
    await rejectsWith(ctx.agent.templateText(ctx.drive.id, lead.id, "nonsense"), "not_found");

    await rejectsWith(ctx.agent.saveTemplate(ctx.drive.id, { id: null, version: null, starterKey: null, name: "Mine", body: "Hi" }), "plan");
    await rejectsWith(ctx.agent.saveTemplate(ctx.drive.id, { id: mine.id, version: mine.version, starterKey: "general", name: "Mine", body: "Hi" }), "forbidden");
    await rejectsWith(ctx.agent.deleteTemplate(ctx.drive.id, mine.id!), "forbidden");
    await rejectsWith(ctx.owner.saveTemplate(ctx.estates.id, { id: null, version: null, starterKey: null, name: "Mine", body: "Hi" }), "plan");
    await rejectsWith(ctx.owner.saveTemplate(ctx.drive.id, { id: null, version: null, starterKey: "general", name: "Twice", body: "Hi" }), "duplicate", /Reload/);
    await rejectsWith(ctx.owner.saveTemplate(ctx.drive.id, { id: null, version: null, starterKey: null, name: "Bad", body: "Hi {email}" }), "invalid", /placeholders/);

    // Two admins with it open: the second save is refused instead of overwriting the first.
    const edit = { id: mine.id, version: mine.version, starterKey: "general", name: "First save", body: "First" };
    await ctx.owner.saveTemplate(ctx.drive.id, edit);
    await rejectsWith(ctx.owner.saveTemplate(ctx.drive.id, { ...edit, name: "Second", body: "Second" }), "duplicate", /since you opened it/);
    assert.equal((await general(ctx.owner, ctx.drive.id)).body, "First");

    const other = await ctx.agent.createLead(ctx.drive.id, { name: "Nora Notes", email: "nora@example.invalid", details: { vehicle: "Demo GT" } });
    const open = await ctx.agent.draftReply(ctx.drive.id, other.id, "available");
    assert.ok(open.ok);
    await rejectsWith(ctx.agent.approveMessage(ctx.drive.id, open.message.id), "invalid", /square brackets/);
    await ctx.agent.updateDraft(ctx.drive.id, open.message.id, "Yes, it's available.");
    assert.equal((await ctx.agent.approveMessage(ctx.drive.id, open.message.id)).status, "approved");

    await ctx.owner.deleteTemplate(ctx.drive.id, mine.id!);
    assert.equal((await general(ctx.agent, ctx.drive.id)).body, before.original);
    assert.ok((await ctx.owner.listTemplates(ctx.estates.id)).length >= 2, "Essential still gets the starters");
  });

  test("export and delete a customer, then the whole business", async () => {
    const lead = await ctx.owner.createLead(ctx.drive.id, { name: "Dana Delete", email: "dana@example.invalid" });
    const again = await ctx.owner.createLead(ctx.drive.id, { name: "Dana Again", email: "Dana@example.invalid" });
    assert.deepEqual((await ctx.owner.relatedEnquiries(ctx.drive.id, lead.id)).map((x) => x.id), [again.id]);
    assert.ok(JSON.stringify(await ctx.owner.customerData(ctx.drive.id, lead.id, [again.id])).includes("Dana Again"));
    await rejectsWith(ctx.agent.customerData(ctx.drive.id, lead.id, []), "forbidden", /Only an owner or admin/);
    await rejectsWith(ctx.agent.deleteCustomer(ctx.drive.id, lead.id, { alsoIds: [], stopContact: false }), "forbidden");
    assert.equal(await ctx.owner.deleteCustomer(ctx.drive.id, lead.id, { alsoIds: [again.id], stopContact: true }), 2);
    assert.equal(await ctx.owner.getLead(ctx.drive.id, lead.id), null);
    assert.ok(Array.isArray((await ctx.owner.businessData(ctx.estates.id)).enquiries));

    const mine = new LocalRepo(ctx.db, "e0000000-0000-4000-8000-0000000000cc");
    const ws = await mine.createWorkspace("Short Lived Motors", "drive");
    await mine.createLead(ws.id, { name: "Someone", email: "someone@example.invalid" });
    await rejectsWith(mine.deleteBusiness(ws.id, "short lived"), "invalid", /exactly/);
    await mine.deleteBusiness(ws.id, "Short Lived Motors");
    assert.deepEqual(await mine.listWorkspaces(), []);
    assert.equal((await ctx.owner.listWorkspaces()).length, 2);
  });

  test("leads without a contact can't be drafted", async () => {
    const lead = await ctx.agent.createLead(ctx.drive.id, { name: "Walk In" });
    assert.deepEqual(await ctx.agent.draftReply(ctx.drive.id, lead.id), { ok: false, reason: "no_address" });
  });
});

test("normalisePhone accepts the ways UK users type numbers", () => {
  const cases: Array<[string | null, string | null]> = [
    ["07700 900123", "+447700900123"], ["+44 (0)7700-900123", "+447700900123"], ["0044 7700 900123", "+447700900123"],
    ["447700900123", "+447700900123"], ["+33 1 23 45 67 89", "+33123456789"], ["  ", null], [null, null], ["12345", "12345"],
  ];
  for (const [input, expected] of cases) assert.equal(normalisePhone(input), expected, String(input));
});
test("an approval that meets an opt-out in progress tells the dealer to try again", async () => {
  const { friendly } = await import("../app/src/data/shared.ts");
  const busy = friendly({ code: "55P03", message: "An opt-out for this person is being recorded; try again in a moment" });
  assert.equal(busy.message, "An opt-out for this person is being recorded; try again in a moment");
  const moved = friendly({ code: "55P03", message: "The lead's email address changed while this was being approved; try again" });
  assert.match(moved.message, /changed while this was being approved/);
});

test("the team screen's calls: see, invite, change role, remove, and invite the same person back", async () => {
  const { owner, agent, drive } = await setup();
  const people = async () => (await owner.team(drive.id)).people.map((p) => `${p.email}:${p.role}`);
  assert.deepEqual(await people(), ["sam.owner@example.invalid:owner", "alex.agent@example.invalid:agent"]);
  const alex = (await owner.team(drive.id)).people[1]!.id;
  await owner.setStaffRole(drive.id, alex, "admin");
  assert.equal((await agent.team(drive.id)).manage, true);
  await owner.removeStaff(drive.id, alex);
  assert.deepEqual(await agent.listWorkspaces(), []);
  await rejectsWith(owner.setStaffRole(drive.id, alex, "agent"), "not_found", /no longer on your team/);
  await owner.inviteStaff(drive.id, "alex.agent@example.invalid", "agent");
  const [invitation] = await agent.myInvitations();
  assert.equal(invitation!.business, "Demo Prestige Cars");
  assert.equal(await agent.answerInvitation(invitation!.id, true), drive.id);
  assert.deepEqual((await agent.listWorkspaces()).map((w) => w.role), ["agent"]);
});
