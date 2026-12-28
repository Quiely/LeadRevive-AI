// The owner's private sales pipeline (migration 20261228000002): locked to the owner, and the outreach rules hold.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, rejects, ids, type Db } from "./db/harness.ts";
import { friendly } from "../app/src/data/shared.ts";
import { parseProspects, summary } from "../app/src/components/sales.ts";
import { prospectsFrom } from "../app/src/data/shared.ts";

let db: Db;
const BOSS = "10000000-0000-4000-8000-0000000000b0";
const claims = (value: unknown) => db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(value)]);
const call = <T>(sql: string, p: unknown[] = [], user = BOSS) =>
  asUser(db, user, async () => (await db.query<{ r: T }>(`select ${sql} as r`, p)).rows[0]!.r);
const save = (p: object, id: string | null = null) => call<string>("save_prospect($1, $2)", [id, JSON.stringify(p)]);
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const log = (id: string, direction: string, channel: string, on = day(0), note: string | null = null) =>
  call("log_prospect_contact($1, $2, $3, $4::date, $5)", [id, direction, channel, on, note]);
const list = async () => prospectsFrom(await call<Record<string, unknown>>("sales_pipeline()"));
const get = async (id: string) => (await list()).prospects.find((p) => p.id === id)!;

before(async () => {
  db = await freshDb();
  await seed(db);
  await db.query("insert into private.platform_owners (user_id) values ($1)", [BOSS]);
  await claims({ aal: "aal2" });
});

test("only the owner with a verified code can use it, and the tables can't be reached directly", async () => {
  const id = await save({ business: "Fiction Cars" });
  const calls: [string, unknown[]][] = [["sales_pipeline()", []], ["save_prospect(null, $1)", ['{"business":"X"}']],
    ["log_prospect_contact($1, 'inbound', 'email', current_date, null)", [id]], ["opt_out_prospect($1)", [id]], ["delete_prospect($1)", [id]]];
  for (const [sql, p] of calls) {
    await rejects(call(sql, p, ids.ownerA), /don't have access/);
    await rejects(asAnon(db, () => db.query("select " + sql, p)), /permission denied/);
    await claims({ aal: "aal1" });
    await rejects(call(sql, p), /authenticator/);
    await claims({ aal: "aal2" });
  }
  for (const t of ["prospects", "prospect_contacts"]) {
    await rejects(asUser(db, BOSS, () => db.query("select * from private." + t)), /permission denied/);
  }
  assert.equal((await list()).prospects.length, 1);
});

test("cold messages need a checked company, wait a week, and stop after one follow-up", async () => {
  const base = { business: "Cold Motors", contact: "sales@example.invalid" };
  const id = await save(base);
  await rejects(log(id, "outbound", "email"), /active company/);
  await save({ ...base, company_number: "01234567", checked_on: day(-120) }, id);
  await rejects(log(id, "outbound", "email"), /active company/);
  await save({ ...base, company_number: "01234567", checked_on: day(-20) }, id);
  await rejects(log(id, "outbound", "phone"), /cold call/);
  await rejects(log(id, "outbound", "email", day(2)), /already happened/);
  await log(id, "outbound", "email", day(-10));
  let p = await get(id);
  assert.deepEqual([p.stage, p.nextAction, p.nextOn], ["contacted", "Send the one follow-up", day(-3)]);
  await rejects(log(id, "outbound", "linkedin", day(-6)), /7 days/);
  await log(id, "outbound", "email", day(-2));
  p = await get(id);
  assert.deepEqual([p.nextAction, p.nextOn], [null, null]);
  await rejects(log(id, "outbound", "email"), /one follow-up/);
  // Once they reply, it's a conversation.
  await log(id, "inbound", "email", day(-1), "Happy to talk");
  assert.equal((await get(id)).stage, "replied");
  await log(id, "outbound", "phone");
});

test("after 'no thanks' nothing more can be logged, edited or deleted, and notes are gone", async () => {
  const id = await save({ business: "No Thanks Ltd", company_number: "07654321", checked_on: day(0) });
  await log(id, "outbound", "email", day(-8), "private note");
  await call("opt_out_prospect($1)", [id]);
  await rejects(log(id, "outbound", "email"), /said no/);
  await rejects(save({ business: "No Thanks Ltd", stage: "ready" }, id), /do-not-contact/);
  await rejects(call("delete_prospect($1)", [id]), /do-not-contact/);
  await rejects(save({ business: "Renamed", company_number: "07654321" }), /already have/);
  const p = await get(id);
  assert.ok(p.optedOutOn);
  assert.equal(p.contacts[0]!.note, null);
});

test("saving keeps the dates each stage was first reached, and a lost deal needs a reason", async () => {
  const base = { business: "Stage Cars", value_pence: 14900 };
  const id = await save({ ...base, stage: "demo", next_action: "Call", next_on: day(3) });
  await save({ ...base, stage: "offer" }, id);
  await rejects(save({ ...base, stage: "lost" }, id), /why this one was lost/);
  await save({ ...base, stage: "won", next_action: "ignored" }, id);
  const p = await get(id);
  assert.deepEqual([p.demoOn, p.offerOn, p.closedOn, p.nextAction], [day(0), day(0), day(0), null]);
  await rejects(save({ business: "stage cars " }), /already have/);
  await call("delete_prospect($1)", [id]);
  assert.equal(await get(id), undefined);
});

test("the owner sees these messages in plain words", () => {
  for (const [code, message] of [["23514", "Please don't cold call: wait for a reply first"], ["23514", "Only one follow-up is allowed without a reply"],
    ["23505", "You already have this business on the list"], ["54000", "Only 2,000 businesses can be kept here"]]) {
    assert.equal(friendly({ code, message }).message, message);
  }
  assert.match(friendly({ code: "PGRST202", message: "Could not find the function public.sales_pipeline" }).message, /isn't switched on yet/);
});

test("figures: nothing is forecast until enough deals have closed", async () => {
  const deal = (stage: string, over: object = {}) => ({ id: Math.random() + "", business: "x", stage, offer: "enquiry_check", valuePence: 10000,
    contacts: [], nextOn: null, demoOn: null, offerOn: null, closedOn: null, optedOutOn: null, ...over }) as never;
  const offered = { offerOn: "2027-01-01", closedOn: "2027-01-02" };
  const few = summary([deal("offer"), deal("won", offered), deal("lost", offered)], "2027-01-10");
  assert.deepEqual([few.openPence, few.offersPence, few.wonPence, few.forecastPence], [10000, 10000, 10000, null]);
  const enough = summary([deal("offer"), deal("won", offered), ...[1, 2, 3, 4].map(() => deal("lost", offered))], "2027-01-10");
  assert.equal(enough.forecastPence, 2000);
  const sent = { contacts: [{ direction: "outbound", channel: "email", happenedOn: "2027-01-01", note: null }] };
  const stats = summary([deal("contacted", { ...sent, nextOn: "2027-01-08" }), deal("contacted", { contacts: [{ ...sent.contacts[0], happenedOn: "2026-09-01" }] })], "2027-01-10");
  assert.deepEqual([stats.contacted, stats.replied, stats.due, stats.stale], [2, 0, 1, 1]);
});

test("importing a list: quoted commas work, a missing business column and unnamed rows are reported", () => {
  const { rows, problems } = parseProspects('\uFEFFbusiness,company_number,town,checked_on\r\n"Smith, Son & Co",01234567,Leeds,2026-12-28\r\n,1,York,\r\n');
  assert.deepEqual(rows, [{ business: "Smith, Son & Co", companyNumber: "01234567", town: "Leeds", checkedOn: "2026-12-28" }]);
  assert.equal(problems.length, 1);
  assert.match(parseProspects("name,colour\nA,red").problems[0]!, /business/);
});
