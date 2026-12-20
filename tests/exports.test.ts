import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, customerText, enquiriesCsv, fileName, toCsv } from "../src/shared/exports.ts";

test("spreadsheet cells can't run as formulas or break the layout", () => {
  for (const bad of ["=HYPERLINK(\"http://x\")", "+447700900123", "-2+3", "@SUM(A1)", "\t=1"]) assert.ok(/^"?'/.test(csvCell(bad)), bad);
  assert.equal(csvCell("a \"quote\", and\nline"), "\"a \"\"quote\"\", and\nline\"");
  assert.equal(csvCell(null), "");
  assert.equal(toCsv(["a", "b"], [{ a: 1, b: "é£" }]), "\uFEFFa,b\r\n1,é£\r\n");
});

test("the enquiries spreadsheet keeps unknown details rather than dropping them", () => {
  const csv = enquiriesCsv({ enquiries: [{ id: "1", name: "Jo", phone_e164: "+447700900123", received_at: "2026-12-20T10:00:00Z", opted_out_at: null,
    details: { vehicle: "Demo GT", message: "=1+1", colour: "Blue" } }] });
  assert.ok(csv.includes("Demo GT") && csv.includes("'=1+1") && csv.includes("colour") && csv.includes("Blue") && csv.includes(",No,"));
  assert.ok(enquiriesCsv({ enquiries: [{ id: "1", opted_out_at: null, on_opt_out_list: true }] }).includes(",Yes,"), "an opt-out held only on the list still shows");
});

test("the readable copy shows every non-empty value, in UK time", () => {
  const data = { business: "Dealer A", exported_at: "2026-07-01T10:00:00Z", enquiries: [{ on_opt_out_list: true,
    enquiry: { name: "Jo Bloggs", email: null, received_at: "2026-07-01T09:00:00Z", details: { extras: [{ kind: "Roof box" }, "Mats"], partExchange: "Yes", message: "Line one\nLine two" } },
    messages: [{ body: "Hello Jo", status: "draft" }], follow_ups: [] }] };
  const text = customerText(data);
  for (const part of ["Dealer A", "Jo Bloggs", "Part exchange: Yes", "Kind: Roof box", "Mats", "Line one\n    Line two", "Hello Jo", "10:00 (UK time)", "list: Yes"]) assert.ok(text.includes(part), part);
  assert.ok(!text.includes("null") && !text.includes("[object") && !text.includes("Follow ups"));
});

test("file names are safe", () => {
  assert.equal(fileName("Jo O'Neil / ../test", "csv"), "jo-o-neil-test.csv");
  assert.equal(fileName("Zoë Müller", "txt"), "zoe-muller.txt");
  assert.equal(fileName("///", "json"), "export.json");
});
