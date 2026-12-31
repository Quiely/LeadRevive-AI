// Staff invitations (migration 20261231000002): tied to a verified email, accepted by the person, removable at once.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { freshDb, seed, asUser, asAnon, rejects, ids, type Db } from "./db/harness.ts";
import { friendly } from "../app/src/data/shared.ts";

let db: Db;
const NEW = "10000000-0000-4000-8000-000000000021", THIEF = "10000000-0000-4000-8000-000000000022";
const emails: Record<string, string> = { [NEW]: "New.Person@example.invalid", [THIEF]: "thief@example.invalid",
  [ids.ownerA]: "owner.a@example.invalid", [ids.agentA]: "agent.a@example.invalid", [ids.ownerB]: "owner.b@example.invalid" };
type Team = { you: string; manage: boolean; people: { id: string; email: string | null; role: string; you: boolean }[]; invites: { id: string; email: string; role: string }[] };
type Mine = { id: string; business: string; role: string }[];

const call = async <T>(user: string, sql: string, p: unknown[] = []): Promise<T> => {
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: user, email: emails[user] ?? "" })]);
  return asUser(db, user, async () => (await db.query<{ r: T }>(`select ${sql} as r`, p)).rows[0]!.r);
};
const invite = (by: string, email: string, role = "agent", ws: string = ids.wsA) => call<void>(by, "invite_staff($1, $2, $3)", [ws, email, role]);
const mine = (user: string) => call<Mine>(user, "my_invitations()");
const team = (user: string, ws: string = ids.wsA) => call<Team>(user, "team($1)", [ws]);
const answer = (user: string, id: string, yes: boolean) => call<string | null>(user, "answer_invitation($1, $2)", [id, yes]);
const leadsSeen = async (user: string) => (await asUser(db, user, () => db.query<{ name: string }>("select name from leads order by name"))).rows.map((r) => r.name);

beforeEach(async () => {
  db = await freshDb();
  await seed(db);
  for (const [id, email] of Object.entries(emails)) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email.toLowerCase()]);
});

test("the invited person accepts and sees that business's customers, and no one else's", async () => {
  await invite(ids.ownerA, "  new.person@EXAMPLE.invalid ");
  assert.deepEqual((await mine(NEW)).map((i) => [i.business, i.role]), [["Dealer A", "agent"]]);
  assert.deepEqual(await leadsSeen(NEW), [], "an invitation alone opens nothing");
  assert.equal(await answer(NEW, (await mine(NEW))[0]!.id, true), ids.wsA);
  assert.deepEqual(await leadsSeen(NEW), ["Lead in A"]);
  assert.deepEqual(await mine(NEW), []);
  const people = (await team(ids.ownerA)).people;
  assert.equal(people.find((p) => p.email === "new.person@example.invalid")?.role, "agent");
  assert.deepEqual((await team(ids.ownerA)).invites, []);
});

test("nobody else can see or use the invitation, even knowing its id", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  const id = (await mine(NEW))[0]!.id;
  assert.deepEqual(await mine(THIEF), []);
  const message = await rejects(answer(THIEF, id, true), /no longer/);
  assert.match(friendly({ code: "P0002", message }).message, /no longer/);
  await rejects(answer(THIEF, id, false), /no longer/);
  assert.deepEqual(await leadsSeen(THIEF), []);
  assert.equal((await mine(NEW)).length, 1, "still there for the right person");
});

test("after changing email, the old address's invitation can't be used, whatever the sign-in token still says", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  const id = (await mine(NEW))[0]!.id;
  await db.query("update auth.users set email = 'moved.on@example.invalid' where id = $1", [NEW]);
  assert.deepEqual(await mine(NEW), []);
  await rejects(answer(NEW, id, true), /no longer/);
  await db.query("update auth.users set email = $2, email_confirmed_at = null where id = $1", [NEW, emails[NEW]!.toLowerCase()]);
  assert.deepEqual(await mine(NEW), [], "an unconfirmed address doesn't count");
});

test("inviting again replaces the invitation, so nobody accepts a role they weren't shown", async () => {
  await invite(ids.ownerA, emails[NEW]!, "agent");
  const shown = (await mine(NEW))[0]!.id;
  await invite(ids.ownerA, emails[NEW]!, "admin");
  await rejects(answer(NEW, shown, true), /no longer/);
});

test("someone who is removed can't come back on an invitation left open", async () => {
  await db.query("insert into private.staff_invites (workspace_id, email, role, invited_by) values ($1, $2, 'agent', $3)", [ids.wsA, emails[ids.agentA], ids.ownerA]);
  const agent = (await team(ids.ownerA)).people.find((p) => p.email === emails[ids.agentA])!.id;
  await call(ids.ownerA, "remove_staff($1, $2)", [ids.wsA, agent]);
  assert.deepEqual(await mine(ids.agentA), []);
});

test("nobody can be removed by calling the database directly, which would skip closing their invitations", async () => {
  await asUser(db, ids.ownerA, () => db.query("delete from members where user_id = $1", [ids.agentA]));
  assert.deepEqual(await leadsSeen(ids.agentA), ["Lead in A"]);
});

test("a sign-in without an email can't match an invitation", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  assert.deepEqual(await call<Mine>(ids.stranger, "my_invitations()"), []);
});

test("only an owner or admin of that business can invite, and never as owner", async () => {
  await rejects(invite(ids.agentA, "x@example.invalid"), /Only an owner or admin/);
  await rejects(invite(ids.ownerB, "x@example.invalid"), /Only an owner or admin/);
  await rejects(invite(ids.ownerA, "x@example.invalid", "owner"), /sales staff or an admin/);
  for (const bad of ["", "nobody", "a@b", "two words@example.invalid"]) await rejects(invite(ids.ownerA, bad), /email address/);
  for (const sql of ["team($1)", "invite_staff($1, 'a@example.invalid', 'agent')"]) await rejects(asAnon(db, () => db.query("select " + sql, [ids.wsA])), /permission denied/);
  await rejects(asAnon(db, () => db.query("select my_invitations()")), /permission denied/);
  await rejects(asUser(db, ids.ownerA, () => db.query("select * from private.staff_invites")), /permission denied/);
});

test("nobody can be added without agreeing, by calling the database directly", async () => {
  await rejects(asUser(db, ids.ownerA, () => db.query("insert into members (workspace_id, user_id, role) values ($1, $2, 'agent')", [ids.wsA, THIEF])));
});

test("a cancelled, declined or out of date invitation stops working", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  let id = (await mine(NEW))[0]!.id;
  await rejects(call(ids.agentA, "cancel_invite($1, $2)", [ids.wsA, id]), /Only an owner or admin/);
  await rejects(call(ids.ownerB, "cancel_invite($1, $2)", [ids.wsB, id]), /no longer/);
  await call(ids.ownerA, "cancel_invite($1, $2)", [ids.wsA, id]);
  await rejects(answer(NEW, id, true), /no longer/);

  await invite(ids.ownerA, emails[NEW]!);
  id = (await mine(NEW))[0]!.id;
  assert.equal(await answer(NEW, id, false), null);
  await rejects(answer(NEW, id, true), /no longer/);

  await invite(ids.ownerA, emails[NEW]!);
  id = (await mine(NEW))[0]!.id;
  await db.query("update private.staff_invites set expires_at = now() - interval '1 second'");
  assert.deepEqual(await mine(NEW), []);
  await rejects(answer(NEW, id, true), /no longer/);
  await invite(ids.ownerA, emails[NEW]!, "admin");
  assert.deepEqual((await mine(NEW)).map((i) => i.role), ["admin"], "inviting again renews it with the new role");
});

test("removing someone, or leaving, closes their access at once", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  await answer(NEW, (await mine(NEW))[0]!.id, true);
  const id = (await team(ids.ownerA)).people.find((p) => p.email === "new.person@example.invalid")!.id;
  await db.query("update leads set assigned_member_id = $1 where workspace_id = $2", [id, ids.wsA]);
  await rejects(call(ids.agentA, "remove_staff($1, $2)", [ids.wsA, id]), /Only an owner or admin/);
  await rejects(call(ids.ownerB, "remove_staff($1, $2)", [ids.wsB, id]), /no longer/);
  await call(ids.ownerA, "remove_staff($1, $2)", [ids.wsA, id]);
  assert.deepEqual(await leadsSeen(NEW), []);
  assert.deepEqual(await leadsSeen(ids.ownerA), ["Lead in A"], "their enquiries stay with the business");

  const agent = (await team(ids.agentA)).people.find((p) => p.you)!.id;
  await call(ids.agentA, "remove_staff($1, $2)", [ids.wsA, agent]);
  assert.deepEqual(await leadsSeen(ids.agentA), []);
  const owner = (await team(ids.ownerA)).people.find((p) => p.you)!.id;
  await rejects(call(ids.ownerA, "remove_staff($1, $2)", [ids.wsA, owner]), /owner can't be removed/);
});

test("sales staff see who is on the team but not the open invitations", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  const seen = await team(ids.agentA);
  assert.deepEqual([seen.manage, seen.people.length, seen.invites.length], [false, 2, 0]);
  assert.equal((await team(ids.ownerA)).invites.length, 1);
  await rejects(team(ids.ownerB, ids.wsA), /don't have access/);
});

test("inviting someone already on the team is refused, and a team has a size limit", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  await answer(NEW, (await mine(NEW))[0]!.id, true);
  await rejects(invite(ids.ownerA, "NEW.person@example.invalid"), /already on your team/);
  await rejects(invite(ids.ownerA, emails[ids.ownerA]!), /already on your team/);
  for (let i = 0; i < 22; i++) await invite(ids.ownerA, `p${i}@example.invalid`);
  await rejects(invite(ids.ownerA, "one.too.many@example.invalid"), /limited to 25/);
  await db.query("update private.staff_invites set expires_at = now() where email = 'p0@example.invalid'");
  await invite(ids.ownerA, "one.too.many@example.invalid"); // an expired invitation frees its place
});

test("joining is in the activity log", async () => {
  await invite(ids.ownerA, emails[NEW]!);
  await answer(NEW, (await mine(NEW))[0]!.id, true);
  const log = (await db.query<{ action: string; actor_id: string }>("select action, actor_id from audit_log where target_table = 'members' and action = 'insert' order by id desc limit 1")).rows[0]!;
  assert.deepEqual([log.action, log.actor_id], ["insert", NEW]);
});
