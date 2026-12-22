import { test } from "node:test";
import assert from "node:assert/strict";
import { dealerDemo, scenario } from "../site/drive.js";

test("monthly scenario uses pence, rounds only the final gross and includes negative outcomes", () => {
  assert.deepEqual(scenario(20, 50, 10, 150000, 299),
    { buyers: 10, deals: 1, gross: 150000, net: 120100, breakEven: 1 });
  assert.equal(scenario(3, 50, 50, 2, 299).gross, 2);
  assert.equal(scenario(0, 80, 75, 10000, 599).net, -59900);
  assert.equal(scenario(10, 80, 5, 10000, 599).breakEven, 6);
  assert.equal(scenario(10000, 100, 100, 100000000, 999).gross, 1000000000000);
});
test("zero margin, free pilot, invalid assumptions and unknown prices", () => {
  assert.equal(scenario(10, 50, 10, 0, 999).breakEven, null);
  assert.equal(scenario(10, 50, 10, 0, 0).breakEven, 0);
  for (const bad of [-1, NaN, Infinity, 1.5, 10001]) assert.equal(scenario(bad, 50, 10, 0, 0), null);
  for (const args of [[10,101,10,10,0], [10,20,-1,10,0], [10,50,10,10,10], [10,10,10,-1,0]]) {
    assert.equal(scenario(...args), null);
  }
});

test("only a named Pages branch links to its matching hosted fictional demo", () => {
  assert.equal(dealerDemo("review-1.leadrevive-site.pages.dev"),
    "https://review-1.leadrevive-app.pages.dev/?demo");
  for (const host of ["leadrevive.uk", "www.leadrevive.uk", "127.0.0.1",
        "e54a4fa7.leadrevive-site.pages.dev", "leadrevive-site.pages.dev",
        "a.b.leadrevive-site.pages.dev", "test.leadrevive-site.pages.dev.example.org"]) {
    assert.equal(dealerDemo(host), "https://app.leadrevive.uk/?demo");
  }
});
