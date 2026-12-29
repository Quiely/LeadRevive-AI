// Problem reports from the app: useful to the owner, silent about customers, and never a second problem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, isOldVersion, onScreen, reportFrom, reportProblem } from "../app/src/data/problems.ts";
import { RepoError, type Repo } from "../app/src/data/repo.ts";
import { FEATURE_STATUS } from "../src/shared/features.ts";
import { FEATURES } from "../src/shared/plans.ts";

const sent: string[][] = [];
const live = { mode: "supabase", reportProblem: async (...args: string[]) => { sent.push(args); } } as unknown as Repo;

test("descriptions leave out quoted text, emails, links and phone numbers", () => {
  assert.equal(describe(new TypeError("Bad \"Jo wants a car\" from jo@dealer.co.uk, 07700 900123, https://x.test/#token=1")),
    "TypeError: Bad [text] from [email] [number], [link]");
  assert.equal(describe({ customer: "Jo" }), "Unknown error");
  assert.ok(describe(new Error("x ".repeat(500))).length <= 200);
});

test("the demo sends nothing, and a live account sends each problem once", () => {
  reportFrom({ ...live, mode: "local" } as Repo);
  reportProblem("crash", new Error("demo"));
  assert.equal(sent.length, 0);
  reportFrom(live);
  onScreen("lead");
  for (let i = 0; i < 5; i++) reportProblem("crash", new Error("same"));
  reportProblem("crash", new RepoError("invalid", "Please add a name"));
  assert.deepEqual(sent.map(s => s.slice(0, 3)), [["crash", "lead", "Error: same"]]);
  for (let i = 0; i < 30; i++) reportProblem("background", new Error("kind " + String.fromCharCode(65 + i)));
  assert.equal(sent.length, 10, "limited per visit");
  reportFrom(null);
  reportProblem("crash", new Error("signed out"));
  assert.equal(sent.length, 10);
});

test("a failed report stays quiet", async () => {
  reportFrom({ ...live, reportProblem: async () => { throw new Error("offline"); } } as unknown as Repo);
  assert.doesNotThrow(() => reportProblem("crash", new Error("one")));
  reportFrom({ ...live, reportProblem: () => { throw new Error("broken"); } } as unknown as Repo);
  assert.doesNotThrow(() => reportProblem("crash", new Error("two")));
  await new Promise(done => setTimeout(done, 5)); // an unhandled rejection would fail this test
  reportFrom(null);
});

test("a file missing after an update is recognised in Chrome, Firefox and Safari", () => {
  for (const text of ["Failed to fetch dynamically imported module: https://x/a.js", "error loading dynamically imported module: x",
    "Importing a module script failed."]) assert.ok(isOldVersion(new TypeError(text)), text);
  assert.ok(!isOldVersion(new TypeError("Failed to fetch")));
});

test("the feature register lists every feature with the same status as the app", () => {
  const register = readFileSync(new URL("../docs/features.md", import.meta.url), "utf8");
  const wording = { working: "Working", limited: "Working, with a limit", planned: "Not built" };
  for (const f of Object.values(FEATURE_STATUS)) assert.ok(register.includes(`| ${f.label} | ${wording[f.status]} |`), f.label);
  for (const [, file] of register.matchAll(/`(tests\/[\w.-]+)`/g)) assert.ok(existsSync(new URL("../" + file, import.meta.url)), file);
});

test("every plan feature has an honest status, and anything unfinished explains itself where something works instead", () => {
  assert.deepEqual(Object.keys(FEATURE_STATUS).sort(), [...FEATURES].sort());
  for (const [key, f] of Object.entries(FEATURE_STATUS)) if (f.status === "limited") assert.ok(f.note, key + " needs its limit explained");
});
