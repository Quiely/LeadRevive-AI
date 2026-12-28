import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MIN_DEALERS, benchmark, duration, openMinutes, reportHtml, runCheck, ukInstant, type ReplyCheck } from "../src/shared/replyCheck.ts";

const example = JSON.parse(readFileSync(new URL("./fixtures/reply-check.json", import.meta.url), "utf8")) as ReplyCheck;
const now = new Date("2026-12-28T12:00:00Z");
const edit = (index: number, change: object, rest: object = {}): ReplyCheck =>
  ({ ...example, ...rest, enquiries: example.enquiries.map((e, i) => i === index ? { ...e, ...change } : e) });

test("the example matches the figures shown on the website", () => {
  const r = runCheck(example, now);
  assert.deepEqual(r.enquiries.map(e => e.minutes), [13 * 60, 25, null, 120, 19 * 60]);
  assert.deepEqual(r.enquiries.map(e => e.open), [65, 25, null, 70, 15]);
  assert.deepEqual(r.enquiries.map(e => e.outOfHours), [true, false, true, true, true]);
  assert.deepEqual([r.replied, r.answered, r.nextStep, r.followedUp], [4, 4, 2, 1]);
  assert.equal(r.typical, 13 * 60);
  assert.equal(r.typicalOpen, 65);
  assert.match(r.changes[0]!, /while you were closed/);
});

test("clock changes don't add or lose an hour", () => {
  assert.equal(ukInstant("2026-10-25 09:00") - ukInstant("2026-10-24 21:00"), 13 * 3_600_000);
  assert.equal(ukInstant("2027-03-28 09:00") - ukInstant("2027-03-27 21:00"), 11 * 3_600_000);
  assert.throws(() => ukInstant("2027-03-28 01:30"), /clocks went forward/);
  assert.throws(() => ukInstant("2027-02-30 10:00"), /isn't a real date/);
});

test("opening hours skip closed days and nights", () => {
  assert.equal(openMinutes(example.hours, "2026-11-07 17:40", "2026-11-09 09:00"), 0);
  assert.equal(openMinutes(example.hours, "2026-11-06 17:30", "2026-11-09 09:30"), 30 + 480 + 30);
});

test("ignoring buyers never improves the result, and an automatic message isn't a reply", () => {
  const none = { replied: null, answered: false, nextStep: false };
  const worse = runCheck({ ...example, enquiries: example.enquiries.map((e, i) => i < 3 ? { ...e, ...none } : e) }, now);
  assert.equal(worse.typical, null);
  assert.equal(duration(worse.typical), "No reply");
  assert.equal(runCheck(edit(0, { ...none, automatic: "2026-11-03 21:05" }), now).replied, 3);
});

test("unfinished or impossible records are refused", () => {
  const bad: [ReplyCheck, RegExp][] = [
    [{ ...example, enquiries: example.enquiries.slice(1) }, /This has 4/],
    [edit(1, { replied: "2026-11-05 11:00" }), /before it was sent/],
    [edit(1, { replied: "2026-11-11 11:20" }), /after 5 days/],
    [edit(2, { sent: "2026-12-26 10:00" }), /still inside its 5 days/],
    [edit(2, { answered: true }), /can't have answered/],
    [edit(0, { sent: "2027-01-01 10:00", replied: null }), /hasn't been sent/],
    [{ ...example, hours: example.hours.slice(1) }, /all seven days/],
    [{ ...example, companyNumber: "123" }, /company number/],
  ];
  for (const [check, message] of bad) assert.throws(() => runCheck(check, now), message);
});

test("a dealer with no problems is told so", () => {
  const good = { ...example, enquiries: example.enquiries.map(e => ({ ...e, sent: "2026-11-05 11:20", replied: "2026-11-05 11:30", automatic: null, answered: true, nextStep: true, followedUp: true })) };
  const r = runCheck(good, now);
  assert.deepEqual(r.changes, []);
  assert.match(reportHtml(good, r, null), /Nothing\. Every enquiry was answered quickly/);
});

const dealers = (count: number, rest: object = {}) => Array.from({ length: count }, (_, i): ReplyCheck =>
  ({ ...example, benchmarkAllowed: true, companyNumber: String(10000000 + i), ...rest }));

test("no comparison until ten other dealers have agreed", () => {
  assert.equal(benchmark(example, dealers(MIN_DEALERS - 1), now), null);
  assert.equal(benchmark(example, [...dealers(MIN_DEALERS - 1), ...dealers(5, { companyNumber: "20000000", benchmarkAllowed: false })], now), null, "no permission");
  assert.equal(benchmark(example, [...dealers(MIN_DEALERS - 1), ...dealers(5, { companyNumber: "10000001" })], now), null, "repeat checks are one dealer");
  assert.equal(benchmark(example, [...dealers(MIN_DEALERS - 1), { ...example, benchmarkAllowed: true }], now), null, "you aren't compared with yourself");
  assert.equal(benchmark(example, dealers(MIN_DEALERS, { benchmarkAllowed: "yes" }), now), null, "permission must be exactly true");
  assert.equal(benchmark({ ...example, fictional: false }, dealers(MIN_DEALERS), now), null, "made-up dealers never mix with real ones");
  assert.deepEqual(benchmark(example, dealers(MIN_DEALERS), now), { dealers: 10, typical: 65, slowerThanYou: 0 });
});

test("the report names no other dealer, escapes text and says what it can't show", () => {
  const check = { ...example, dealer: "A <script>alert(1)</script> & Sons" };
  const html = reportHtml(check, runCheck(check, now), benchmark(check, dealers(10, { dealer: "Rival Motors" }), now));
  assert.doesNotMatch(html, /<script|Rival Motors|10000001/);
  assert.match(html, /faster than 0 of 10 other dealers/);
  assert.match(html, /may not represent every UK dealer/);
  assert.match(html, /They don't measure lost sales/);
  assert.match(html, /made-up figures/);
});
