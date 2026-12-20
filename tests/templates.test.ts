// Reply templates (migration 20261220000004): filling in, who can edit, plan gate, and nothing unsafe gets through.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, rejects, ids, type Db } from "./db/harness.ts";
import { STARTERS } from "../src/shared/starters.ts";
import { DIVISIONS } from "../src/shared/plans.ts";
import { OPT_OUT_LINE, fillTemplate, mergeTemplates, templateProblem, unfinishedNotes } from "../src/shared/templates.ts";

test("placeholders are filled once, with sensible fallbacks, and the opt-out line is always there", () => {
  const out = fillTemplate("Hi {first_name}, about {interest}. {business}", { name: "Jo Bloggs", interest: "Demo GT", business: "Dealer A" });
  assert.equal(out, "Hi Jo, about Demo GT. Dealer A\n\n" + OPT_OUT_LINE);
  assert.match(fillTemplate("Hi {first_name}, {interest}", { name: " ", interest: "", business: "B" }), /^Hi there, your enquiry/);
  assert.match(fillTemplate("{first_name}", { name: "{business}", interest: "x", business: "Secret" }), /^\{business\}/, "customer text is never expanded");
  assert.match(fillTemplate("{interest}", { name: "A", interest: "$& $1", business: "B" }), /^\$& \$1/, "nor treated as a pattern");
});

test("problems are explained, and every starter is valid, distinct and ends politely", () => {
  assert.equal(templateProblem("Name", "Hi {first_name}"), null);
  for (const bad of ["Hi {name}", "Hi {first_name", "Hi {{first_name}}", "{ first_name }", "", " "]) assert.ok(templateProblem("N", bad), bad);
  assert.ok(templateProblem(" ", "Hi"));
  assert.ok(templateProblem("N", "x".repeat(4001)));
  for (const d of DIVISIONS) {
    assert.equal(STARTERS[d][0]!.key, "general", "the first starter is the default");
    assert.equal(new Set(STARTERS[d].map((s) => s.key)).size, STARTERS[d].length);
    for (const s of STARTERS[d]) {
      assert.equal(templateProblem(s.name, s.body), null, `${d} ${s.key}`);
      assert.match(s.key, /^[a-z_]{1,40}$/);
      assert.ok(s.body.includes("{first_name}") && s.body.includes("{business}"), `${d} ${s.key}`);
      assert.ok(!/hear about|keep you (?:posted|updated)|offers?\b|newsletter/i.test(s.body), `${d} ${s.key} doesn't ask to send marketing`);
      assert.ok(!/STOP\b/.test(s.body), "the app adds the opt-out line");
      assert.ok(!/£\d|\d+%|APR|guarantee/i.test(s.body), `${d} ${s.key} makes no price or finance claims`);
    }
  }
  assert.deepEqual(unfinishedNotes("See you at [add a time] on [day]."), ["[add a time]", "[day]"]);
  assert.equal(unfinishedNotes("[" + "a long note\n".repeat(20) + "]").length, 1, "long and multi-line notes count too");
});

test("a business's own version replaces the starter, keeps the original, and extras follow A to Z", () => {
  const list = mergeTemplates("drive", [
    { id: "1", version: "v1", starterKey: "general", name: "Our hello", body: "Ours" },
    { id: "2", version: "v", starterKey: null, name: "Zed", body: "Z" }, { id: "3", version: "v", starterKey: null, name: "Alpha", body: "A" },
    { id: "4", version: "v", starterKey: "retired_starter", name: "Old", body: "O" },
  ]);
  assert.deepEqual([list[0]!.key, list[0]!.id, list[0]!.name, list[0]!.body], ["general", "1", "Our hello", "Ours"]);
  assert.equal(list[0]!.original, STARTERS.drive[0]!.body);
  assert.deepEqual(list.slice(STARTERS.drive.length).map((t) => t.name), ["Alpha", "Old", "Zed"], "a retired starter's version isn't lost");
});

test("the starter wording reads properly with a car and without one", async () => {
  const { interestPhrase } = await import("../app/src/data/drafts.ts");
  assert.equal(interestPhrase({ vehicle: "Demo GT" }), "the Demo GT");
  assert.equal(interestPhrase({ vehicle: "The blue one" }), "The blue one");
  assert.equal(interestPhrase({ property: "12 Example Lane" }), "12 Example Lane");
  assert.equal(interestPhrase({}), "your enquiry");
  assert.deepEqual(unfinishedNotes(STARTERS.drive[0]!.body), [], "the default reply needs nothing filling in");
});

let db: Db;
before(async () => {
  db = await freshDb();
  await seed(db);
  await db.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'agent')", [ids.wsB, ids.agentA]);
});
const add = (user: string, ws: string, body: string, key: string | null = null) => asUser(db, user, () =>
  db.query<{ id: string }>("insert into templates (workspace_id, name, body, starter_key) values ($1, ' Mine ', $2, $3) returning id, name, created_by", [ws, body, key]));

test("only Growth+ owners and admins can write; the whole team can read; nobody else sees them", async () => {
  await rejects(add(ids.ownerA, ids.wsA, "Hi"), /row-level security/); // Essential
  await rejects(add(ids.agentA, ids.wsB, "Hi"), /row-level security/); // agent on Growth
  const made = (await add(ids.ownerB, ids.wsB, "Hi {first_name}", "general")).rows[0] as Record<string, unknown>;
  assert.deepEqual([made.name, made.created_by], ["Mine", ids.ownerB]);
  assert.equal((await asUser(db, ids.agentA, () => db.query("select * from templates where workspace_id = $1", [ids.wsB]))).rows.length, 1);
  assert.equal((await asUser(db, ids.ownerA, () => db.query("select * from templates"))).rows.length, 0);
  assert.equal((await asUser(db, ids.agentA, () => db.query("update templates set body = 'x' where workspace_id = $1", [ids.wsB]))).affectedRows, 0);
  assert.equal((await asUser(db, ids.agentA, () => db.query("delete from templates where workspace_id = $1", [ids.wsB]))).affectedRows, 0);
  await rejects(asAnon(db, () => db.query("select * from templates")), /permission denied/);
  await rejects(add(ids.ownerB, ids.wsB, "Again", "general"), /templates_starter_uidx/);
});

test("the database refuses unknown placeholders, empty and oversized text, even if the app is bypassed", async () => {
  for (const bad of ["Hi {email}", "Hi {first_name", "{{first_name}}", "   "]) {
    await rejects(add(ids.ownerB, ids.wsB, bad), /placeholders|write the reply/);
  }
  await rejects(add(ids.ownerB, ids.wsB, "x".repeat(4001)), /4,000/);
});

test("a downgraded business keeps its templates and can delete, but not edit, them", async () => {
  await db.query("update workspaces set tier = 'essential' where id = $1", [ids.wsB]);
  await rejects(asUser(db, ids.ownerB, () => db.query("update templates set body = 'New' where workspace_id = $1", [ids.wsB])), /row-level security/);
  assert.equal((await asUser(db, ids.ownerB, () => db.query("delete from templates where workspace_id = $1", [ids.wsB]))).affectedRows, 1);
  await db.query("update workspaces set tier = 'growth' where id = $1", [ids.wsB]);
});

test("fifty templates is the limit", async () => {
  for (let i = 0; i < 50; i++) await add(ids.ownerB, ids.wsB, "Hi " + i);
  await rejects(add(ids.ownerB, ids.wsB, "One more"), /up to 50/);
  await rejects(add(ids.stranger, ids.wsB, "Probe"), /row-level security/); // says nothing about the limit
});
