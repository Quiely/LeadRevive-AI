// Vehicle details (migration 20261220000003): matching people to cars, tidying, and who can see it.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { freshDb, seed, asUser, asAnon, rejects, ids, type Db } from "./db/harness.ts";
import { tidyDetails, toVehicle } from "../app/src/data/shared.ts";
import { formatPounds, formatRegistration, normaliseRegistration, parsePounds, priceDrop } from "../src/shared/vehicle.ts";
import { parseEnquiryEmail } from "../src/shared/inbound.ts";
import type { VehicleInterest } from "../app/src/data/types.ts";

test("registrations and prices are tidied, and nonsense is refused", () => {
  assert.equal(normaliseRegistration(" ab12 cde "), "AB12CDE");
  assert.equal(normaliseRegistration("A1"), "A1");
  for (const bad of ["", "1234", "ABCDEFGHIJ", "AB12<b>", "UNKNOWN", "NONE", "TBC", null]) assert.equal(normaliseRegistration(bad), null, String(bad));
  assert.equal(formatRegistration("AB12CDE"), "AB12 CDE");
  assert.equal(formatRegistration("A1"), "A1");
  assert.equal(parsePounds("£14,995"), 14995);
  for (const bad of ["15k", "offers", "£14,995 ono", "1,49,95", "-5", "0"]) assert.equal(parsePounds(bad), null, bad);
  assert.equal(priceDrop("14995.10", "14995"), 0.1);
  assert.equal(formatPounds(String(priceDrop("14995.10", "14995"))), "£0.10");
  assert.equal(formatPounds("14995"), "£14,995");
  assert.equal(formatPounds("around 15k"), "around 15k");
  assert.deepEqual(tidyDetails({ registration: "ab12 cde", askingPrice: "£14,995", vehicle: " Demo GT ", budget: "  " }),
    { registration: "AB12CDE", askingPrice: "14995", vehicle: "Demo GT" });
  assert.throws(() => tidyDetails({ registration: "not a plate!" }), /registration/);
  assert.throws(() => tidyDetails({ askingPrice: "15k" }), /asking price/);
});

let db: Db;
const id: Record<string, string> = {};
async function lead(ws: string, name: string, stock: string | null, details: Record<string, string>, extra = "new") {
  const r = await db.query<{ id: string }>(
    `insert into leads (workspace_id, name, email, stock_ref, details, status, lost_reason, received_at)
     values ($1, $2, $3, $4, $5::jsonb, $6::text::lead_status, case when $6::text = 'lost' then 'x' end, now() - make_interval(mins => $7)) returning id`,
    [ws, name, `${name.toLowerCase()}@example.invalid`, stock, JSON.stringify(details), extra, 1000 - Object.keys(id).length]);
  id[name] = r.rows[0]!.id;
}
const cars = (user: string, ws: string): Promise<VehicleInterest[]> => asUser(db, user, async () =>
  (await db.query<Record<string, unknown>>("select * from vehicles_of_interest($1)", [ws])).rows.map(toVehicle));
const names = (c: VehicleInterest | undefined) => (c?.leadIds ?? []).map((x) => Object.keys(id).find((n) => id[n] === x));

before(async () => {
  db = await freshDb();
  await seed(db);
  await lead(ids.wsA, "Both", "DEMO-1", { vehicle: "Demo GT", registration: "AB12CDE", askingPrice: "14995" });
  await lead(ids.wsA, "Stockonly", "demo-1 ", { vehicle: "demo gt" });
  await lead(ids.wsA, "Regonly", null, { registration: "ab12 cde" });
  await lead(ids.wsA, "Nameonly", null, { vehicle: "Demo  GT" });
  await lead(ids.wsA, "Nametwo", null, { vehicle: "demo gt" });
  await lead(ids.wsA, "Wonbuyer", "DEMO-1", {}, "won");
  await lead(ids.wsA, "Lostbuyer", "DEMO-1", {}, "lost");
  await lead(ids.wsA, "Optedout", "DEMO-1", {});
  await db.query("update leads set opted_out_at = now() where id = $1", [id.Optedout]);
  await lead(ids.wsA, "Reused1", "POOL", { registration: "AA11AAA" });
  await lead(ids.wsA, "Reused2", "POOL", { registration: "BB22BBB" });
  await lead(ids.wsA, "Reused3", "POOL", {});
  await lead(ids.wsA, "Wonelsewhere", "GONE", { vehicle: "Sold Car" }, "won");
});

test("registration, stock reference and both together meet on one car; people who are closed or opted out don't show", async () => {
  const car = (await cars(ids.agentA, ids.wsA)).find((c) => c.key === "registration:AB12CDE");
  assert.deepEqual(names(car), ["Both", "Stockonly", "Regonly"]);
  assert.deepEqual([car!.matchedBy, car!.registration, car!.askingPrice, car!.sold], ["registration", "AB12CDE", "14995", true]);
});

test("name-only matches stay separate and are labelled, and never say sold", async () => {
  const all = await cars(ids.agentA, ids.wsA);
  const car = all.find((c) => c.key === "name:demo gt");
  assert.deepEqual(names(car), ["Nameonly", "Nametwo"]);
  assert.deepEqual([car!.matchedBy, car!.sold], ["name", false]);
  assert.ok(!all.some((c) => c.stockRef === "GONE"), "cars with nobody waiting aren't listed");
});

test("a stock reference reused across two registrations never merges the cars", async () => {
  const all = await cars(ids.agentA, ids.wsA);
  assert.deepEqual(names(all.find((c) => c.key === "registration:AA11AAA")), ["Reused1"]);
  assert.deepEqual(names(all.find((c) => c.key === "registration:BB22BBB")), ["Reused2"]);
  assert.deepEqual(names(all.find((c) => c.key === "stock:POOL")), ["Reused3"]);
});

test("a price change shows on the car at once, and each person keeps the price they enquired at", async () => {
  const priced = (price: string) => JSON.stringify({ vehicle: "Price Car", registration: "PR1CE", askingPrice: price });
  await lead(ids.wsB, "Pricea", null, JSON.parse(priced("20000")));
  await lead(ids.wsB, "Priceb", null, JSON.parse(priced("20000")));
  const car = async () => (await cars(ids.ownerB, ids.wsB)).find((c) => c.registration === "PR1CE")!;
  const set = (who: string, price: string) => asUser(db, ids.ownerB, () =>
    db.query("update leads set details = $2::jsonb where id = $1", [id[who], priced(price)]));

  await set("Pricea", "19500"); // within ten minutes: a typo correction, so it's also their enquiry price
  assert.deepEqual([(await car()).askingPrice, (await car()).enquiryPrices[id.Pricea!]], ["19500", "19500"]);
  await db.exec("alter table leads disable trigger leads_track_price");
  await db.query("update leads set enquiry_price_at = now() - interval '3 days', price_set_at = now() - interval '3 days' where workspace_id = $1", [ids.wsB]);
  await db.exec("alter table leads enable trigger leads_track_price");
  await set("Pricea", "18000"); // a real price drop, entered on the OLDER enquiry
  await asUser(db, ids.ownerB, () => db.query("update leads set status = 'contacted', price_set_at = now() + interval '1 day', enquiry_price = '1' where id = $1", [id.Priceb]));
  const after = await car();
  assert.equal(after.askingPrice, "18000", "newest price wins; other edits and direct writes don't change it");
  assert.deepEqual([after.enquiryPrices[id.Pricea!], after.enquiryPrices[id.Priceb!]], ["19500", "20000"]);
  assert.equal(priceDrop(after.enquiryPrices[id.Priceb!], after.askingPrice), 2000);
  assert.equal(priceDrop("18000", "20000"), null, "a rise isn't a drop");
  assert.equal(priceDrop("offers", "20000"), null);
});

test("placeholders never join unrelated cars, and same-named cars share no price", async () => {
  await lead(ids.wsB, "Unk1", "N/A", { registration: "UNKNOWN", vehicle: "Ford One", askingPrice: "15000" });
  await lead(ids.wsB, "Unk2", "n/a", { registration: "unknown", vehicle: "Ford Two", askingPrice: "12000" });
  await lead(ids.wsB, "Same1", null, { vehicle: "Ford Fiesta", askingPrice: "15000" });
  await lead(ids.wsB, "Same2", null, { vehicle: "Ford Fiesta", askingPrice: "12000" });
  const all = await cars(ids.ownerB, ids.wsB);
  assert.deepEqual(names(all.find((c) => c.key === "name:ford one")), ["Unk1"]);
  assert.deepEqual(names(all.find((c) => c.key === "name:ford two")), ["Unk2"]);
  const fiesta = all.find((c) => c.key === "name:ford fiesta")!;
  assert.deepEqual([fiesta.leadIds.length, fiesta.askingPrice, fiesta.enquiryPrices], [2, null, {}]);
});

test("\"don't need finance\" is No, and unclear wording stays blank", () => {
  const read = (message: string) => { const r = parseEnquiryEmail("Name: Sam Person\nMessage: " + message); return [r.partExchange, r.finance]; };
  assert.deepEqual(read("I don't need finance."), [null, "No"]);
  assert.deepEqual(read("I’m not looking to part exchange."), ["No", null]);
  assert.deepEqual(read("I haven't got a part exchange and won't want any finance"), ["No", "No"]);
  assert.deepEqual(read("I'm not sure if you take part exchange?"), [null, null]);
  assert.deepEqual(read("It's not the red one. I have a part exchange and want finance options."), ["Yes", "Yes"]);
});

test("the most-wanted car comes first; other businesses and visitors see nothing", async () => {
  const all = await cars(ids.agentA, ids.wsA);
  assert.equal(all[0]!.key, "registration:AB12CDE");
  assert.equal((await cars(ids.ownerB, ids.wsA)).length, 0);
  assert.equal((await cars(ids.stranger, ids.wsA)).length, 0);
  await rejects(asAnon(db, () => db.query("select * from vehicles_of_interest($1)", [ids.wsA])), /permission denied/);
});

type Sample = { id: string; raw: string; expected: Record<string, string | null> };
const samples = new URL("./fixtures/vehicle-emails.json", import.meta.url);
// Written by ChatGPT without seeing the reader's code.
for (const s of existsSync(samples) ? JSON.parse(readFileSync(samples, "utf8")) as Sample[] : []) {
  test(`reads vehicle facts from ChatGPT's sample: ${s.id}`, () => {
    const got = parseEnquiryEmail(s.raw) as unknown as Record<string, unknown>;
    assert.deepEqual(Object.fromEntries(Object.keys(s.expected).map((k) => [k, got[k] ?? null])), s.expected);
  });
}
