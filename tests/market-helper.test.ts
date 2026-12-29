import { test } from "node:test";
import assert from "node:assert/strict";
import { draft, readWish, review, toWants } from "../app/src/market/helper.ts";
import type { Experience, FactField } from "../app/src/market/api.ts";

const starts = { drive: [0, 25_000, 100_000], estates: [0, 500_000, 2_000_000], partners: [0, 10_000, 100_000] };
const experiences = Object.entries(starts).flatMap(([division, all]) => all.map((from, i) => ({ division, from, level: ["select", "prestige", "signature"][i] }))) as Experience[];
const wish = (text: string, division: "drive" | "estates" | "partners") => readWish(text, division, experiences);

test("a buying agent understands the owner's own examples", () => {
  assert.deepEqual(wish("Lamborghini Aventador under £300,000", "drive"), { words: "lamborghini aventador", high: 300_000, wants: {}, level: "signature" });
  assert.deepEqual(wish("London penthouse above the 30th floor", "estates"), { words: "london penthouse", high: null, wants: { floor: { min: 31 } }, level: "all" });
  assert.deepEqual(wish("Commercial partnership worth £50,000", "partners"), { words: "commercial partnership", high: 50_000, wants: {}, level: "prestige" });
  assert.deepEqual(wish("BMW M3 under £40,000.", "drive"), { words: "bmw m3", high: 40_000, wants: {}, level: "prestige" });
  assert.equal(wish("house under £1.5m", "estates").high, 1_500_000);
  assert.deepEqual(wish("3 bedroom house in Leeds up to £300k", "estates"), { words: "house leeds", high: 300_000, wants: { bedrooms: { min: 3 } }, level: "select" });
  assert.deepEqual(wish("Peugeot 208", "drive"), { words: "peugeot 208", high: null, wants: {}, level: "all" }, "a model number isn't a price");
});

test("the listing helper only repeats what was typed", () => {
  assert.deepEqual(draft("drive", { make: "Example", model: "GT", year: 2020, mileage: 12000, colour: "Blue" }, "Sports car", "Leeds"),
    { title: "2020 Example GT", summary: "2020 Example GT in blue. 12,000 miles. The car is in Leeds." });
  assert.equal(draft("estates", { bedrooms: 2, pool: false }, "Apartment", "").summary, "2-bedroom apartment.");
  assert.doesNotMatch(JSON.stringify(draft("drive", { make: "Example" }, "Everyday", "")), /history|condition|owner|excellent|immaculate|undefined/i);
});

test("listing advice and search boxes", () => {
  const fields = [{ key: "mileage", kind: "number" }, { key: "year", kind: "number" }, { key: "make", kind: "text" }] as FactField[];
  assert.deepEqual(toWants(fields, { mileage: "30000", year: "2019", make: "" }), { mileage: { max: 30000 }, year: { min: 2019 } });
  const poor = review("drive", fields, { title: "Car", summary: "Nice car.", price: null, facts: {}, photos: 0 });
  assert.equal(poor.good, 0); assert.equal(poor.tips.length, poor.total);
});
