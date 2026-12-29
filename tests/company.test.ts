// The company view: its files stay readable, and it never shows a number nobody measured.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { goalProgress, monthsLeft, nextMoves, parseTasks, runningCosts, type Company, type Sales } from "../app/src/components/company.ts";

const file = (name: string) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const company = JSON.parse(file("docs/company.json")) as Company;
const totals = { dealers: 0, newThisMonth: 0, active7d: 0, paying: 0, trialing: 0, pastDue: 0, payingPence: 0, listPence: 0, enquiries30d: 0 };
const sales = { contacted: 3, demos: 1, won: 0, due: 0, stale: 0 } as Sales;

test("every row of the real task register is understood, with no repeated ids", () => {
  const text = file("TASKS.md"), tasks = parseTasks(text);
  assert.equal(tasks.length, text.match(/^\| T\d+/gm)!.length);
  assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
  assert.throws(() => parseTasks("| T1 | A task | Claude | finished-ish | |"), /T1 has an unknown status/);
});

test("the owner's decisions point at tasks that are still open", () => {
  const tasks = new Map(parseTasks(file("TASKS.md")).map((t) => [t.id, t]));
  for (const { task, title } of company.decisions) assert.notEqual(tasks.get(task)?.status ?? "done", "done", `${title} (${task})`);
});

test("waiting customers and serious app problems come before sales, and an unavailable inbox adds nothing", () => {
  const moves = nextMoves(company, totals, 13, { ...sales, due: 1 }, { waiting: 2, problems: 1 });
  assert.deepEqual(moves.slice(0, 3).map((m) => m.title), ["Reply to 2 customer requests", "Look at 1 serious app problem", "Do 1 sales action due today or earlier"]);
  assert.equal(nextMoves(company, totals, 13, null, null).length, company.decisions.length);
});

test("months left count whole months and stop at zero", () => {
  assert.equal(monthsLeft("2027-12-31", "2026-12-28T10:00:00Z"), 12);
  assert.equal(monthsLeft("2027-12-15", "2027-10-20T10:00:00Z"), 1);
  assert.equal(monthsLeft("2027-12-31", "2028-02-01T10:00:00Z"), 0);
});

test("running costs add up, and an unconfirmed credit is never counted", () => {
  const costs = company.costs;
  assert.equal(runningCosts(costs).creditMonths, null);
  assert.equal(runningCosts({ ...costs, credit: { ...costs.credit, leftDollars: 74 } }).creditMonths, 2);
  assert.equal(runningCosts({ ...costs, now: [{ title: "a", dollarsAMonth: 1.5 }, { title: "b", dollarsAMonth: 25 }] }).monthly, 26.5);
});

test("goals without a measurement say so instead of showing zero", () => {
  const without = goalProgress(company, null);
  assert.deepEqual(without.filter((g) => g.measure !== "ready").map((g) => g.value), [null, null, null]);
  assert.deepEqual(goalProgress(company, sales).slice(0, 3).map((g) => g.value), [3, 1, 0]);
  assert.equal(company.goals.find((g) => g.measure === "ready")!.target, company.ready.length);
  assert.throws(() => goalProgress({ ...company, goals: [{ title: "x", measure: "luck", target: 1 }] }, sales), /Unknown measure/);
});

test("customer problems come first, then service risk, sales and decisions", () => {
  const moves = nextMoves(company, { ...totals, pastDue: 1 }, 450, { ...sales, due: 2, stale: 1 });
  assert.deepEqual(moves.slice(0, 4).map((m) => m.title.split(" ")[0]), ["Contact", "Free", "Do", "Delete"]);
  assert.match(moves[0]!.title, /1 dealer with/);
  assert.equal(moves.length, 4 + company.decisions.length);
  assert.equal(nextMoves(company, totals, 13, null).length, company.decisions.length);
});
