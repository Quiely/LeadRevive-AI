// Customer support and problem reports (migration 20261228000004): private, limited, and free of personal data.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, rejects, ids, type Db } from "./db/harness.ts";
import { friendly } from "../app/src/data/shared.ts";

let db: Db;
const BOSS = "10000000-0000-4000-8000-0000000000b0";
type Request = { id: string; email: string; business: string; message: string; status: string; reply: string | null };
type Problem = { id: string; detail: string; screen: string; times: number; fixed_at: string | null; came_back: number };
const claims = (value: unknown) => db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(value)]);
const call = <T>(sql: string, p: unknown[] = [], user: string = BOSS) =>
  asUser(db, user, async () => (await db.query<{ r: T }>(`select ${sql} as r`, p)).rows[0]!.r);
const ask = (user: string, message: string, ws: string | null = ids.wsA, topic = "using") => call("ask_support($1, $2, $3)", [ws, topic, message], user);
const report = (detail: string, version = "v1", user: string = ids.agentA, kind = "crash", screen = "inbox") =>
  call("report_problem($1, $2, $3, $4)", [kind, screen, detail, version], user);
const inbox = () => call<{ requests: Request[]; problems: Problem[] }>("support_inbox()");
const mine = (user: string) => call<Request[]>("my_support_requests()", [], user);

before(async () => {
  db = await freshDb();
  await seed(db);
  await db.query("insert into private.platform_owners (user_id) values ($1)", [BOSS]);
  await claims({ aal: "aal2", email: "agent@example.invalid" });
});

test("a customer asks, only they and the owner can read it, and the reply reaches them", async () => {
  await ask(ids.agentA, "  How do I add a colleague?  ");
  assert.deepEqual((await mine(ids.agentA)).map(r => [r.message, r.status]), [["How do I add a colleague?", "open"]]);
  for (const other of [ids.ownerA, ids.ownerB, ids.stranger]) assert.deepEqual(await mine(other), [], "not even a colleague");
  const [request] = (await inbox()).requests;
  assert.equal(request!.business, "Dealer A");
  assert.equal(request!.email, "agent@example.invalid");
  await call("answer_support($1, $2)", [request!.id, "Reply to this and we'll add them."]);
  assert.deepEqual((await mine(ids.agentA)).map(r => [r.status, r.reply]), [["answered", "Reply to this and we'll add them."]]);
  await call("answer_support($1, '')", [request!.id]);
  assert.deepEqual((await mine(ids.agentA)).map(r => [r.status, r.reply]), [["closed", "Reply to this and we'll add them."]], "closing keeps the answer");
});

test("customers can't reach the owner's side, other businesses or the tables", async () => {
  const calls: [string, unknown[]][] = [["support_inbox()", []], ["answer_support($1, 'x')", [ids.wsA]], ["delete_support($1)", [ids.wsA]], ["mark_problem_fixed('x', 'y')", []]];
  for (const [sql, p] of calls) {
    await rejects(call(sql, p, ids.ownerA), /don't have access/);
    await rejects(asAnon(db, () => db.query("select " + sql, p)), /permission denied/);
    await claims({ aal: "aal1" });
    await rejects(call(sql, p), /authenticator/);
    await claims({ aal: "aal2" });
  }
  await rejects(ask(ids.agentA, "Let me into dealer B please", ids.wsB), /don't have access/);
  for (const sql of ["ask_support(null, 'using', 'Hello there, help')", "my_support_requests()", "report_problem('crash','inbox','x','v')"]) {
    await rejects(asAnon(db, () => db.query("select " + sql)), /permission denied/);
  }
  for (const t of ["support_requests", "app_problems", "app_problem_senders"]) {
    await rejects(asUser(db, BOSS, () => db.query("select * from private." + t)), /permission denied/);
  }
});

test("requests are checked and limited, with messages a customer understands", async () => {
  assert.match(friendly({ code: "23514", message: await rejects(ask(ids.ownerB, "Help", ids.wsB)) }).message, /between 10 and 2,000/);
  await rejects(ask(ids.ownerB, "x".repeat(2001), ids.wsB));
  await rejects(ask(ids.ownerB, "A long enough message", ids.wsB, "nonsense"), /topic_check/);
  for (let i = 0; i < 10; i++) await ask(ids.ownerB, "Request number " + i, ids.wsB);
  const error = await rejects(ask(ids.ownerB, "One too many today", ids.wsB));
  assert.match(friendly({ code: "54000", message: error }).message, /10 requests a day/);
  await ask(ids.stranger, "I have no business yet", null);
});

test("problem reports lose personal details, links, tokens and numbers", async () => {
  await report("Failed for jo.bloggs@dealer.co.uk on 07700 900123 at https://app.leadrevive.uk/#access_token=abc with eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload\nline two");
  const { problems } = await inbox();
  assert.equal(problems[0]!.detail, "Failed for [email] on [number] at [link] with [code] line two");
  await report('Unexpected token J, "Jo Bloggs wants a test drive" is not valid JSON', "v1", ids.agentA, "crash", "lead");
  assert.ok((await inbox()).problems.some(p => p.detail === "Unexpected token J, [text] is not valid JSON"));
  await report("x".repeat(20) + " y".repeat(400), "v1", ids.agentA, "crash", "<script>");
  const odd = (await inbox()).problems.find(p => p.detail.startsWith("xxx"))!;
  assert.equal(odd.screen, "other");
  assert.ok(odd.detail.length <= 200);
});

test("the same problem is grouped, and comes back only if a newer version has it", async () => {
  for (let i = 0; i < 3; i++) await report("Cannot read properties of undefined");
  const find = async () => (await inbox()).problems.find(p => p.detail.startsWith("Cannot read"))!;
  assert.equal((await find()).times, 3);
  await rejects(call("mark_problem_fixed($1, ' ')", [(await find()).id]), /what fixed it/);
  await call("mark_problem_fixed($1, 'PR 12')", [(await find()).id]);
  await report("Cannot read properties of undefined", "v1");
  assert.ok((await find()).fixed_at, "an old tab doesn't reopen it");
  await report("Cannot read properties of undefined", "v2");
  assert.deepEqual([(await find()).fixed_at, (await find()).came_back], [null, 1]);
});

test("reports are quietly limited and never raise an error of their own", async () => {
  for (let i = 0; i < 35; i++) await report("Loop", "v1", ids.ownerB);
  assert.equal((await inbox()).problems.find(p => p.detail === "Loop")!.times, 30);
  await report("Odd kind", "v1", ids.ownerA, "nonsense");
  assert.ok(!(await inbox()).problems.some(p => p.detail === "Odd kind"));
});

test("deleting a business keeps the request but not the link", async () => {
  await ask(ids.ownerA, "Please delete everything", ids.wsA, "privacy");
  await db.query("delete from workspaces where id = $1", [ids.wsA]);
  const kept = (await inbox()).requests.find(r => r.message === "Please delete everything")!;
  assert.equal(kept.business, null);
  await call("delete_support($1)", [kept.id]);
  assert.ok(!(await inbox()).requests.some(r => r.id === kept.id));
});

test("requests older than two years go, as the privacy notice promises", async () => {
  await db.query("insert into private.support_requests (user_id, topic, message, created_at) values ($1, 'using', 'An old question', now() - interval '25 months')", [ids.stranger]);
  await ask(ids.stranger, "A new question", null);
  assert.ok(!(await mine(ids.stranger)).some(r => r.message === "An old question"));
});
