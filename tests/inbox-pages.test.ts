import { waited } from "../app/src/components/attention.ts";
import { workOn, attentionRows } from "../app/src/components/inboxWork.ts";
import type { Appointment, AttentionItem, Lead, Task } from "../app/src/data/types.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { SupabaseRepo } from "../app/src/data/supabaseRepo.ts";
import { ukDate } from "../app/src/data/ukDate.ts";

// Exercise the installed client's actual URL, order and range encoding in memory.
// No requests leave this test. Rows only contain synthetic identifiers.
function fixture(total: number, limit = 1000, problem = "") {
  const calls: URL[] = [];
  const sb = createClient("https://example.invalid", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      calls.push(url);
      assert.equal(url.hostname, "example.invalid");
      assert.equal(new Headers(init?.headers).get("Prefer"), "count=exact");
      if (url.pathname.includes("/rpc/")) {
        assert.deepEqual(JSON.parse(String(init?.body)), { p_workspace: "fictional" });
      }
      const from = Number(url.searchParams.get("offset"));
      const size = Math.min(limit, Number(url.searchParams.get("limit")), total - from);
      if (from && problem === "denied") {
        return Response.json({ code: "42501", message: "permission denied" }, { status: 403 });
      }
      const rows = Array.from({ length: size }, (_, i) => ({
        id: String(from && problem === "repeat" ? i : from + i),
        workspace_id: "fictional", status: "new",
        lead_id: url.pathname.includes("/rpc/") ? "lead-" + (from + i) : "sample",
        key: "car-" + (from + i), lead_ids: ["sample"],
      }));
      const count = from && problem === "changed" ? total + 1 : total;
      const range = size ? [from, from + size - 1].join("-") : "*";
      return Response.json(rows, { headers: problem === "missing" ? {} : { "Content-Range": range + "/" + count } });
    } },
  });
  return { repo: new SupabaseRepo(sb, "fixture"), calls };
}

test("over 1,000 enquiries, including older matches, retain workspace, search, status and stable ordering", async () => {
  const { repo, calls } = fixture(2017);
  const leads = await repo.listLeads("fictional", { search: "Coupé", status: "new" });
  assert.equal(leads.length, 2017);
  assert.equal(leads.at(-1)?.id, "2016");
  assert.deepEqual(calls.map(url => url.searchParams.get("offset")), ["0", "1000", "2000"]);
  for (const url of calls) {
    assert.equal(url.pathname, "/rest/v1/lead_overview");
    assert.equal(url.searchParams.get("workspace_id"), "eq.fictional");
    assert.equal(url.searchParams.get("status"), "eq.new");
    assert.match(url.searchParams.get("or")!, /Coupé/i);
    assert.equal(url.searchParams.get("order"), "received_at.desc,id.asc");
  }
});

test("short pages, empty results and exact multiples all finish without an extra request", async () => {
  for (const [total, limit, expected] of [[0, 500, 1], [1000, 1000, 1], [1004, 250, 5]]) {
    const { repo, calls } = fixture(total, limit);
    assert.equal((await repo.listLeads("fictional")).length, total);
    assert.equal(calls.length, expected);
  }
});

test("all pages of appointments and tasks stay scoped to the selected lead", async () => {
  const { repo, calls } = fixture(1001);
  assert.equal((await repo.listAppointments("fictional", "sample")).length, 1001);
  assert.equal((await repo.listTasks("fictional", "sample")).length, 1001);
  assert.equal(calls.length, 4);
  for (const url of calls) {
    const appointments = url.pathname.endsWith("/appointments");
    assert.equal(url.searchParams.get("workspace_id"), "eq.fictional");
    assert.equal(url.searchParams.get("lead_id"), "eq.sample");
    assert.equal(url.searchParams.get("order"), (appointments ? "starts_at" : "due_on") + ".asc,id.asc");
    if (appointments) assert.equal(url.searchParams.get("cancelled_at"), "is.null");
    else assert.equal(url.searchParams.get("state"), "neq.cancelled");
  }
});

test("never return partial results on a failed, inconsistent or repeated page", async () => {
  for (const problem of ["denied", "changed", "repeat", "missing"]) {
    const { repo } = fixture(4, 3, problem);
    await assert.rejects(repo.listLeads("fictional"), /permission|list/);
  }
});

test("inbox day matches the UK database day across summer time, midnight and winter", () => {
  assert.equal(ukDate(new Date("2026-06-13T23:15:00Z")), "2026-06-14");
  assert.equal(ukDate(new Date("2026-03-29T00:55:00Z")), "2026-03-29");
  assert.equal(ukDate(new Date("2026-03-29T23:00:00Z")), "2026-03-30");
  assert.equal(ukDate(new Date("2026-10-25T23:05:00Z")), "2026-10-25");
  assert.equal(ukDate(new Date("2026-12-31T23:55:00Z")), "2026-12-31");
});

test("the UK duty list catches today's second task and late evening bookings exactly once", () => {
  const tasks = [
    { leadId: "one", state: "pending", dueOn: "2026-06-10" },
    { leadId: "one", state: "pending", dueOn: "2026-06-12" },
    { leadId: "two", state: "done", dueOn: "2026-06-12" },
    { leadId: "one", state: "pending", dueOn: "2026-06-12" },
  ] as Task[];
  const appointments = [
    { leadId: "three", startsAt: "2026-06-11T23:45:00Z" },
    { leadId: "four", startsAt: "2026-06-12T23:00:00Z" },
    { leadId: "five", startsAt: "2026-06-12T12:00:00Z", cancelledAt: "2026-06-09T11:00:00Z" },
  ] as Appointment[];
  assert.deepEqual([...workOn("2026-06-12", appointments, tasks)], ["three", "one"]);
});

test("reason filters prioritise the oldest applicable wait and exclude closed and opted-out leads", () => {
  const leads = ["A", "B", "C", "D", "E", "F"].map((id, i) => ({
    id, status: i === 4 ? "lost" : i === 5 ? "won" : "new", optedOut: i === 3,
  })) as Lead[];
  const queue = new Map<string, AttentionItem>(leads.map(({ id }) => [id, {
    leadId: id, reasons: id === "C" ? ["overdue_follow_up"] : ["overdue_follow_up", "unanswered"],
    waitingSince: id === "A" ? "2026-01-01" : "2026-01-02",
    since: { unanswered: id === "A" ? "2026-01-08" : "2026-01-05" },
  }]));
  assert.deepEqual(attentionRows(leads, queue, "").map(l => l.id), ["A", "B", "C"]);
  assert.deepEqual(attentionRows(leads, queue, "unanswered").map(l => l.id), ["B", "A"]);
  assert.deepEqual(attentionRows(leads, queue, "customer_replied"), []);
});

test("a lower row cap cannot silently truncate the ordered attention queue or vehicle groups", async () => {
  const { repo, calls } = fixture(1003, 400);
  const queue = await repo.attentionQueue("fictional");
  const cars = await repo.vehicles("fictional");
  assert.equal(queue.at(-1)?.leadId, "lead-1002");
  assert.equal(cars.at(-1)?.key, "car-1002");
  assert.equal(calls.length, 6);
});

test("long waits use UK calendar days while short waits measure elapsed time", () => {
  const now = Date.parse("2026-07-04T23:20:00Z");
  assert.equal(waited("2026-07-02T22:45:00Z", now), "3 days");
  assert.equal(waited("2026-07-04T22:45:00Z", now), "35 min");
  assert.equal(waited("2026-07-04T20:20:00Z", now), "3 hrs");
});
