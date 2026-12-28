// Lead insight: the wording rules, what they refuse to claim, and the maths behind the accuracy check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accuracy, nextStep, possibleDuplicates, scoreLead, scoreMessage, winRate, type InsightLead } from "../src/shared/insight.ts";

const keys = (m: string) => scoreMessage(m).signals.map((s) => s.key).sort();
let n = 0;
const lead = (over: Partial<InsightLead> & { message?: string } = {}): InsightLead => {
  const { message, ...rest } = over;
  return { id: "l" + String(++n).padStart(5, "0"), email: null, phone: null, status: "new", optedOut: false,
    receivedAt: "2026-12-01T10:00:00Z", details: message === undefined ? {} : { message }, ...rest };
};
const STRONG = "Can I test drive it on Saturday?", FEW = "What colour is it?";
const many = (count: number, over: Parameters<typeof lead>[0]) => Array.from({ length: count }, () => lead(over));

test("the sample marketplace emails score as a person would expect", () => {
  const samples = JSON.parse(readFileSync(new URL("fixtures/inbound-emails.json", import.meta.url), "utf8")) as { id: string; expected: { message: string } }[];
  const band = (id: string) => scoreMessage(samples.find((s) => s.id === id)!.expected.message).band;
  assert.deepEqual(["car-marketplace", "car-part-exchange-finance", "car-plain-terse", "car-website"].map(band), ["strong", "strong", "strong", "few"]);
});

test("wording the first version got wrong", () => {
  assert.deepEqual(keys("Would you take £16,250 if I came down tomorrow?"), ["offer", "timing", "visit"]);
  assert.deepEqual(keys("Another dealer valued it at £4,200. Would you match that?"), ["part_exchange"]);
  assert.deepEqual(keys("Is there outstanding finance on it?"), []);
  assert.deepEqual(keys("Is there any finance on it?"), []);
  assert.deepEqual(keys("Can I get finance?"), ["finance"]);
});

test("saying no to something isn't a buying signal", () => {
  assert.deepEqual(keys("I don't need finance and I have no part exchange."), []);
  assert.deepEqual(keys("I’m not interested in a test drive"), []);
  assert.deepEqual(keys("No finance needed, but can I come and see it?"), ["visit"]);
  assert.deepEqual(keys("No part ex. Can you call me tomorrow?"), ["call", "timing"]);
});

test("ordinary words that only look like signals don't count", () => {
  for (const text of ["I saw it yesterday", "What's the reserve price policy?", "Is the driver seat electric?", "I remember seeing the motor online", "Do you see a problem with the paint?"]) {
    assert.deepEqual(keys(text), [], text);
  }
  assert.deepEqual(keys("Just looking for now, maybe next year"), ["early"]);
  assert.equal(scoreMessage("Just browsing").points, 0);
});

test("the points shown always add up, and no message means unknown rather than low", () => {
  const s = scoreMessage("Hi, is it still available? I'd like a test drive tomorrow, and have a part exchange. Call me.");
  assert.equal(s.points, s.signals.reduce((t, x) => t + x.points, 0));
  for (const empty of [undefined, null, "", "  \n"]) assert.equal(scoreMessage(empty).band, "unknown");
});

test("only the message counts: names, status and staff notes can't move the score", () => {
  const plain = scoreLead(lead({ message: FEW }));
  assert.deepEqual(scoreLead({ details: { message: FEW, finance: "Yes", partExchange: "Yes", budget: "90000" } }), plain);
});

test("a very long or hostile message is handled quickly", () => {
  const start = performance.now();
  scoreMessage("is the " + "a ".repeat(12000) + "not ".repeat(3000) + "come ".repeat(3000));
  assert.ok(performance.now() - start < 500);
});

test("duplicates: same email or phone, linked through each other, within 30 days, open only", () => {
  const a = lead({ email: "A@x.test" }), b = lead({ email: "a@x.test ", phone: "+447700900001" }), c = lead({ phone: "+447700900001" });
  assert.deepEqual(possibleDuplicates([c, a, b]).map((g) => g.map((l) => l.id).sort()), [[a.id, b.id, c.id].sort()]);
  assert.deepEqual(possibleDuplicates([a, lead({ email: "a@x.test", receivedAt: "2027-02-01T10:00:00Z" })]), []);
  assert.deepEqual(possibleDuplicates([a, lead({ email: "a@x.test", status: "lost" }), lead({ email: "a@x.test", optedOut: true }), lead(), lead()]), []);
});

test("no verdict, win rate or forecast from too few results", () => {
  const r = accuracy([...many(9, { status: "won", message: STRONG }), ...many(30, { status: "lost", message: FEW }), lead({ message: STRONG })]);
  assert.deepEqual([r.verdict, r.separation, r.forecast], ["too_few", null, null]);
  assert.equal(r.bands[0]!.rate, null);
  // Enquiries without a message can't be scored, so they can't count as evidence.
  assert.equal(accuracy([...many(50, { status: "won" }), ...many(50, { status: "lost" })]).verdict, "too_few");
});

test("it can say the score works, doesn't, or is backwards", () => {
  const mix = (strongWon: number, strongLost: number, fewWon: number, fewLost: number) => accuracy([
    ...many(strongWon, { status: "won", message: STRONG }), ...many(strongLost, { status: "lost", message: STRONG }),
    ...many(fewWon, { status: "won", message: FEW }), ...many(fewLost, { status: "lost", message: FEW }), ...many(10, { message: STRONG })]);
  assert.equal(mix(20, 10, 5, 40).verdict, "works");
  assert.equal(mix(5, 40, 20, 10).verdict, "backwards");
  const none = mix(15, 30, 15, 30);
  assert.deepEqual([none.verdict, none.separation], ["unproven", 0.5]);
  const f = mix(20, 20, 5, 40).forecast!;
  assert.equal(f.expected, 5);
  assert.ok(f.low < 5 && f.high > 5 && f.open === 10);
});

test("the range matches published Wilson values", () => {
  const r = winRate(10, 20); // 95% Wilson: 0.299 to 0.701
  assert.ok(Math.abs(r.low - 0.299) < 0.001 && Math.abs(r.high - 0.701) < 0.001);
});

test("next step: a waiting customer comes first, and closed or opted-out enquiries get nothing", () => {
  const base = { open: true, score: scoreMessage(STRONG), reasons: [] as string[], hasPhone: true, attempts: 0, untried: null, followUpOn: null };
  assert.equal(nextStep({ ...base, open: false, reasons: ["unanswered"] }), null);
  assert.match(nextStep({ ...base, reasons: ["overdue_follow_up", "customer_replied"] })!.action, /back now/);
  assert.match(nextStep({ ...base, reasons: ["unanswered"] })!.action, /Call them and offer a time/);
  assert.match(nextStep({ ...base, hasPhone: false, reasons: ["unanswered"], score: scoreMessage(FEW) })!.action, /^Reply and answer/);
  assert.match(nextStep({ ...base, reasons: ["gone_quiet"], attempts: 3, untried: "phone" })!.action, /close/);
  assert.match(nextStep({ ...base, reasons: ["gone_quiet"], attempts: 1, untried: "phone" })!.action, /phone call/);
  assert.match(nextStep({ ...base, followUpOn: "2027-01-05" })!.why, /05\/01\/2027/);
});
