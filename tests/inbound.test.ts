import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnquiryEmail } from "../src/shared/inbound.ts";

type Fixture = { id: string; division: string; raw: string; expected: Record<string, string | null> };
// Fictional sample emails written by ChatGPT (2026-12-19); the expected values are its own, not tuned by Claude.
const fixtures = JSON.parse(
  readFileSync(new URL("./fixtures/inbound-emails.json", import.meta.url), "utf8"),
) as Fixture[];

const norm = (key: string, v: string | null | undefined) => {
  if (v === null || v === undefined) return null;
  if (key === "phone") return v.replace(/\D/g, "");
  if (key === "email") return v.toLowerCase();
  return v.replace(/\s+/g, " ").trim();
};

describe("parseEnquiryEmail on ChatGPT's 10 fictional samples", () => {
  for (const f of fixtures) {
    test(f.id, () => {
      const got = parseEnquiryEmail(f.raw) as unknown as Record<string, string | null>;
      for (const key of Object.keys(f.expected)) {
        assert.equal(norm(key, got[key]), norm(key, f.expected[key]), `${f.id}: ${key}`);
      }
    });
  }
});

describe("parseEnquiryEmail edge cases", () => {
  test("the business's own address is never taken as the customer's", () => {
    const r = parseEnquiryEmail("From: Pat Dealer <pat@dealer.example>\nSubject: Demo Saloon\n\nIs it available?\n",
      { ownAddresses: ["PAT@dealer.example"] });
    assert.equal(r.email, null);
    assert.ok(r.warnings.some((w) => /email address or phone/.test(w)));
  });

  test("system senders aren't customers", () => {
    const r = parseEnquiryEmail("From: Alerts <no-reply@portal.example>\nSubject: New enquiry\n\nName: Sam Person\nMessage: Hello\n");
    assert.equal(r.email, null);
    assert.equal(r.name, "Sam Person");
    assert.equal(r.message, "Hello");
  });

  test("empty, whitespace and junk input never throw, and report what's missing", () => {
    for (const raw of ["", "   \n\n ", "::::", "From:\nSubject:\n\n", "x".repeat(5000), "Name:\nEmail:\nMessage:\n"]) {
      const r = parseEnquiryEmail(raw);
      assert.equal(typeof r.source, "string");
      assert.ok(r.warnings.length >= 1, JSON.stringify(raw.slice(0, 20)));
      assert.ok((r.message ?? "").length <= 2000);
    }
  });

  test("handles a very large paste quickly", () => {
    const big = ("Hello, is the Demo GT Coupé still available? " + "a ".repeat(50) + "\n").repeat(2000);
    const started = performance.now();
    parseEnquiryEmail(`Subject: Demo GT Coupé\n\n${big}\nThanks,\nAlex Person\n07700 900999`);
    assert.ok(performance.now() - started < 1000, "parses a ~200 KB paste in under a second");
  });

  test("Windows line endings and quoted forwards work", () => {
    const raw = "> From: Robin Example <robin@example.com>\r\n> Subject: Enquiry about the Demo Estate\r\n>\r\n> Is it still for sale?\r\n";
    const r = parseEnquiryEmail(raw);
    assert.equal(r.email, "robin@example.com");
    assert.equal(r.name, "Robin Example");
    assert.equal(r.interest, "Demo Estate");
    assert.equal(r.message, "Is it still for sale?");
  });

  test("received time comes from the original email's Date/Sent header", () => {
    const r = parseEnquiryEmail("From: A Person <a@example.com>\nDate: Tue, 15 Dec 2026 at 14:17\nSubject: Demo\n\nHi\n");
    assert.ok(r.receivedAt && r.receivedAt.startsWith("2026-12-15"));
  });
});
