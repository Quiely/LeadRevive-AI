import { test } from "node:test";
import assert from "node:assert/strict";
import { PLANS, TIERS, FEATURES, getPlan, hasFeature, checkEnquiryAllowance } from "../src/shared/plans.ts";

test("there are exactly 9 unique plans", () => {
  assert.equal(PLANS.length, 9);
  assert.equal(new Set(PLANS.map((p) => `${p.division}/${p.tier}`)).size, 9);
});

test("prices and allowances match the brief", () => {
  assert.equal(getPlan("drive", "essential").pricePencePerMonth, 29900);
  assert.equal(getPlan("estates", "growth").pricePencePerMonth, 59900);
  assert.equal(getPlan("partners", "pro").pricePencePerMonth, 99900);
  assert.deepEqual(
    TIERS.map((t) => getPlan("drive", t).enquiriesPerMonth),
    [100, 300, 750],
  );
});

test("each tier strictly adds features to the one below", () => {
  for (const division of ["drive", "estates", "partners"] as const) {
    const [e, g, p] = TIERS.map((t) => getPlan(division, t).features);
    for (const f of e) assert.ok(g.has(f), `${division} growth missing ${f}`);
    for (const f of g) assert.ok(p.has(f), `${division} pro missing ${f}`);
    assert.ok(g.size > e.size && p.size > g.size);
  }
});

test("gated features are off for lower tiers", () => {
  assert.equal(hasFeature(getPlan("drive", "essential"), "automated_followups"), false);
  assert.equal(hasFeature(getPlan("drive", "growth"), "automated_followups"), true);
  assert.equal(hasFeature(getPlan("estates", "growth"), "report_branding"), false);
  assert.equal(hasFeature(getPlan("estates", "pro"), "report_branding"), true);
});

test("multi-client and client limits are Partners only", () => {
  assert.equal(hasFeature(getPlan("partners", "essential"), "multi_client"), true);
  assert.equal(hasFeature(getPlan("drive", "pro"), "multi_client"), false);
  assert.equal(hasFeature(getPlan("estates", "pro"), "multi_client"), false);
  assert.equal(getPlan("drive", "pro").clientLimit, null);
  assert.deepEqual(TIERS.map((t) => getPlan("partners", t).clientLimit), [5, 15, 40]);
});

test("full white-label is Partners Pro only; Partners Growth gets branding", () => {
  for (const p of PLANS) {
    const expected = p.division === "partners" && p.tier === "pro";
    assert.equal(hasFeature(p, "white_label"), expected, `${p.division}/${p.tier}`);
  }
  assert.equal(hasFeature(getPlan("partners", "growth"), "report_branding"), true);
  assert.equal(hasFeature(getPlan("partners", "essential"), "report_branding"), false);
});

test("every feature is reachable by some plan", () => {
  for (const f of FEATURES) assert.ok(PLANS.some((p) => p.features.has(f)), `${f} unreachable`);
});

test("unknown divisions and tiers throw instead of defaulting", () => {
  assert.throws(() => getPlan("boats", "pro"));
  assert.throws(() => getPlan("drive", "platinum"));
  assert.throws(() => getPlan(undefined, undefined));
  assert.throws(() => getPlan("__proto__", "pro"));
});

test("enquiry allowance blocks at the limit", () => {
  const plan = getPlan("drive", "essential");
  assert.deepEqual(checkEnquiryAllowance(plan, 0), { allowed: true, remaining: 100, limit: 100, warn: false });
  assert.deepEqual(checkEnquiryAllowance(plan, 99), { allowed: true, remaining: 1, limit: 100, warn: true });
  assert.deepEqual(checkEnquiryAllowance(plan, 100), { allowed: false, remaining: 0, limit: 100, warn: true });
  assert.deepEqual(checkEnquiryAllowance(plan, 250), { allowed: false, remaining: 0, limit: 100, warn: true });
  assert.equal(checkEnquiryAllowance(plan, 98, 3).allowed, false);
});

test("customer is warned from 80% of the allowance", () => {
  const plan = getPlan("drive", "essential");
  assert.equal(checkEnquiryAllowance(plan, 78).warn, false); // 79 after this one
  assert.equal(checkEnquiryAllowance(plan, 79).warn, true); // 80 after this one
});

test("enquiry allowance fails closed on bad numbers", () => {
  const plan = getPlan("estates", "pro");
  for (const used of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(checkEnquiryAllowance(plan, used).allowed, false, `used=${used}`);
  }
  for (const req of [0, -2, 0.5]) {
    assert.equal(checkEnquiryAllowance(plan, 0, req).allowed, false, `requested=${req}`);
  }
});
