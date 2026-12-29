// Buying agents, buyer requests, private offers and seller checks: do they find the right things, and do they keep secrets?
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, asUser, asAnon, rejects, type Db } from "./db/harness.ts";

const id = (n: number) => `30000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [SELLER, RIVAL, BUYER, BOSS, OTHER, THIRD] = [1, 2, 3, 4, 5, 6].map(id) as [string, string, string, string, string, string];
let db: Db, n = 0;
const call = <T = any>(user: string | null, fn: string, ...args: unknown[]): Promise<T> => {
  const run = async () => (await db.query<{ r: T }>(`select ${fn}(${args.map((_, i) => "$" + (i + 1)).join(", ")}) as r`, args)).rows[0]!.r;
  return user ? asUser(db, user, run) : asAnon(db, run);
};
const j = JSON.stringify;
const aal = (level: string) => db.query("select set_config('request.jwt.claims', $1, false)", [j({ aal: level })]);
const car = (price: number | null, facts: object = {}, extra: object = {}) => ({ division: "drive", category: "sports", price, facts, title: `Example car ${++n}`, summary: "A fictional car used only for testing.", area: "Exampletown", ...extra });
const live = async (user: string, p: object) => { const { id: made } = await call(user, "market_save_listing", null, j(p)); await call(BOSS, "market_owner_review", made, true, null); return made as string; };
const agent = (user: string, p: object) => call<string>(user, "market_save_search", j({ name: "My search", division: "drive", level: "prestige", ...p }));
const request = (p: object = {}) => ({ division: "drive", title: "Looking for a fast estate", detail: "Any colour, with a full service history please.", area: "Leeds", budget: 60_000, timing: "soon", days: 30, ...p });
const post = async (user: string, p: object = {}) => { const made = await call<string>(user, "market_post_request", j(request(p))); await call(BOSS, "market_owner_request", made, true, null); return made; };
const enquire = async (user: string, listing: string) => { await call(user, "market_enquire", listing, "Pat Private", "pat@example.invalid", "07700 900123", "Is this one still available?");
  return (await call<{ id: string }[]>(user, "market_sent"))[0]!.id; };
const talk = (user: string, e: string) => call(user, "market_talk", e);
const act = (user: string, e: string, action: string, p: object = {}) => call(user, "market_talk_do", e, action, j(p));

before(async () => {
  db = await freshDb();
  await db.query("insert into private.platform_owners (user_id) values ($1)", [BOSS]);
  await aal("aal2");
  for (const [user, tier] of [[SELLER, "elite"], [RIVAL, "elite"], [BUYER, "free"], [OTHER, "free"], [THIRD, "free"]] as const) {
    await call(user, "market_save_account", "Person " + user.slice(-2), false, null);
    await db.query("update private.market_accounts set tier = $2 where user_id = $1", [user, tier]);
  }
});

test("detailed search matches facts, and never assumes what a listing doesn't say", async () => {
  const m3 = await live(SELLER, car(38_000, { make: "BMW", model: "M3 Competition", year: 2019, mileage: 31000, fuel: "Petrol" }));
  const vague = await live(RIVAL, car(39_000));
  const find = async (facts: object) => (await call(null, "market_browse", "drive", "prestige", "", "", null, null, "low", 1, j(facts))).items.map((i: { id: string }) => i.id);
  assert.deepEqual(await find({ make: "bmw", model: "m3" }), [m3]);
  assert.deepEqual(await find({ mileage: { max: 40000 } }), [m3], "a car with no mileage isn't shown as low mileage");
  assert.deepEqual(await find({ year: { min: 2020 } }), []);
  assert.deepEqual(new Set(await find({})), new Set([m3, vague]));
  const home = { division: "estates", category: "apartment", price: 900_000, title: "Example high flat", summary: "A fictional flat used only for testing.", area: "London" };
  const flat = await live(SELLER, { ...home, facts: { floor: 34, bedrooms: 2, pool: true } });
  await live(RIVAL, { ...home, title: "Example low flat", facts: { floor: 3, bedrooms: 2, pool: false } });
  assert.deepEqual((await call(null, "market_browse", "estates", "prestige", "", "", null, null, "low", 1, j({ floor: { min: 30 }, pool: true }))).items.map((i: { id: string }) => i.id), [flat]);
  for (const bad of [{ wheels: 4 }, { year: "2019" }, { mileage: { max: "lots" } }, { fuel: "Steam" }]) await rejects(find(bad), /doesn't look right|Unknown detail|whole number|lowest or highest/);
  for (const bad of [{ year: 1700 }, { mileage: -1 }, { fuel: "Steam" }, { bedrooms: 2 }, { year: 20.5 }]) await rejects(call(SELLER, "market_save_listing", null, j(car(30_000, bad))), /doesn't look right|Unknown detail/);
});

test("a buying agent finds new cars and price cuts, inside its own experience", async () => {
  await agent(BUYER, { words: "aventador", high: 300_000, level: "signature" });
  await agent(BUYER, { words: "aventador", high: 300_000, level: "all", name: "Every price" });
  const finds = async () => (await call(BUYER, "market_account")).finds;
  assert.equal(await finds(), 0);
  const p = car(320_000, { make: "Example", model: "Aventador" }), one = await live(SELLER, p);
  assert.equal(await finds(), 0, "over budget");
  await call(SELLER, "market_save_listing", one, j({ ...p, price: 290_000 }));
  assert.equal(await finds(), 1);
  const [every, strict] = await call(BUYER, "market_agents");
  assert.deepEqual([every.total, strict.total, strict.items[0].id], [1, 1, one]);
  assert.equal(await finds(), 0, "looking clears the count");
  await call(SELLER, "market_save_listing", one, j({ ...p, price: 280_000 }));
  assert.equal((await call(BUYER, "market_agents"))[1].items[0].news, "reduced");
  await live(RIVAL, car(80_000, { model: "Aventador" }, { title: "Suspiciously cheap one" }));
  assert.deepEqual((await call(BUYER, "market_agents")).map((a: { total: number }) => a.total), [2, 1], "only the one that asked for every price sees Prestige");
  assert.deepEqual(await call(OTHER, "market_agents"), []);
  const [mine] = await call(BUYER, "market_agents");
  await call(OTHER, "market_delete_search", mine.id);
  assert.equal((await call(BUYER, "market_agents")).length, 2, "nobody else can remove it");
  for (let i = 0; i < 8; i++) await agent(BUYER, { name: "Extra " + i });
  await rejects(agent(BUYER, {}), /10 buying agents/);
});

test("a price is only called reduced when the higher one was really on show for 14 days", async () => {
  const p = car(50_000), one = await live(SELLER, p);
  const was = async () => (await call(null, "market_listing", one)).listing.was;
  await call(SELLER, "market_save_listing", one, j({ ...p, price: 45_000 }));
  assert.equal(await was(), null, "a price raised yesterday to be cut today doesn't count");
  await db.query("update private.market_listings set live_since = now() - interval '20 days', price_since = now() - interval '15 days' where id = $1", [one]);
  await call(SELLER, "market_save_listing", one, j({ ...p, price: 40_000 }));
  assert.equal(await was(), 45_000);
  await call(SELLER, "market_save_listing", one, j({ ...p, price: 46_000 }));
  assert.equal(await was(), null);
});

test("suggestions stay in the same experience, give a reason and can be switched off", async () => {
  const saved = await live(SELLER, car(61_000, { make: "Zonda" })), near = await live(RIVAL, car(66_000, { make: "zonda" })), dear = await live(RIVAL, car(150_000, { make: "Zonda" }));
  assert.deepEqual(await call(OTHER, "market_for_you"), []);
  await call(OTHER, "market_save", saved, true);
  const got = await call<{ id: string; because: string }[]>(OTHER, "market_for_you");
  assert.equal(got[0]!.id, near); assert.match(got[0]!.because, /Example car/);
  assert.ok(!got.some(g => g.id === dear || g.id === saved));
  await call(OTHER, "market_suggestions", false);
  assert.deepEqual(await call(OTHER, "market_for_you"), []);
});

test("a buyer request hides the buyer until they choose a seller", async () => {
  const wanted = await post(BUYER, { wants: { body: "Estate" } });
  const [shown] = await call(null, "market_requests", "drive", "prestige");
  assert.equal(shown.id, wanted);
  assert.doesNotMatch(j(shown), /Person|3000000|email|name/i);
  assert.deepEqual(await call(null, "market_requests", "drive", "signature"), []);
  await rejects(call(OTHER, "market_answer", wanted, null, "I might have one for you."), /needs an Essential/);
  await rejects(call(null, "market_answer", wanted, null, "I might have one for you."), /permission denied/);
  const mine = await live(SELLER, car(58_000)), theirs = await live(RIVAL, car(57_000));
  await rejects(call(SELLER, "market_answer", wanted, theirs, "This one would suit you."), /your own live listings/);
  await call(SELLER, "market_answer", wanted, mine, "This one would suit you.");
  await call(RIVAL, "market_answer", wanted, null, "I have one arriving soon.");
  await rejects(call(SELLER, "market_answer", wanted, mine, "Asking you again now."), /unique/);
  assert.equal((await call(BUYER, "market_account")).answers, 2);
  assert.equal((await call(SELLER, "market_my_answers"))[0].email, null);
  const answers = (await call(BUYER, "market_my_requests"))[0].answers, chosen = answers.find((a: { listing: unknown }) => a.listing);
  await rejects(call(SELLER, "market_share", chosen.id, "Pat Private", "pat@example.invalid", ""), /isn't available/);
  await call(BUYER, "market_share", chosen.id, "Pat Private", "pat@example.invalid", "");
  assert.equal((await call(SELLER, "market_my_answers"))[0].email, "pat@example.invalid");
  assert.doesNotMatch(j([await call(RIVAL, "market_my_answers"), await call(null, "market_requests", "drive", "all"), await call(BOSS, "market_owner_insight"), await call(BOSS, "market_owner")]), /pat@|Pat Private/);
  await call(OTHER, "market_close_request", wanted);
  assert.equal((await call(null, "market_requests", "drive", "all")).length, 1, "only the buyer can close it");
  await call(BUYER, "market_close_request", wanted);
  assert.equal((await call(null, "market_requests", "drive", "all")).length, 0);
  await rejects(call(RIVAL, "market_answer", wanted, null, "Too late for this one."), /has closed/);
});

test("requests are checked first, expire, and are limited", async () => {
  await call(OTHER, "market_post_request", j(request()));
  assert.deepEqual(await call(null, "market_requests", "drive", "all"), []);
  const old = await post(OTHER);
  await db.query("update private.market_wanted set expires_at = now() - interval '1 minute' where id = $1", [old]);
  assert.deepEqual(await call(null, "market_requests", "drive", "all"), []);
  assert.equal((await call(OTHER, "market_my_requests")).find((w: { id: string }) => w.id === old).status, "expired");
  for (let i = 0; i < 4; i++) await call(OTHER, "market_post_request", j(request()));
  await rejects(call(OTHER, "market_post_request", j(request())), /5 requests/);
  await rejects(call(THIRD, "market_post_request", j(request({ days: 3650 }))), /14, 30 or 90/);
});

test("public words can't carry contact details, and nobody can pose as LeadRevive", async () => {
  for (const summary of ["Email me on fast@cars.example for the details", "Ring 07700 900 123 after six o'clock", "Pictures at www.example.com for this car", "Call +44 7700 900123 if you want this"]) {
    await rejects(call(SELLER, "market_save_listing", null, j(car(9_000, {}, { summary }))), /Leave out emails/);
    await rejects(call(THIRD, "market_post_request", j(request({ detail: summary }))), /Leave out emails/);
  }
  await call(SELLER, "market_save_listing", null, j(car(9_000, {}, { summary: "0-60 in 3.2 seconds, 120,000 miles, serviced 04 2025 and 11 2026." })));
  await rejects(call(THIRD, "market_save_account", "Lead-Revive Support", true, null), /reserved/);
  await rejects(call(THIRD, "market_post_request", j(request({ division: "partners", detail: "I want a guaranteed return on some money." }))), /financial investment/);
});

test("offers: only the other side can accept, and only the amount they saw", async () => {
  const p = car(70_000), one = await live(SELLER, p), e = await enquire(BUYER, one);
  for (const stranger of [RIVAL, OTHER, BOSS]) { await rejects(talk(stranger, e), /isn't available/); await rejects(act(stranger, e, "say", { body: "Hello" }), /isn't available/); }
  await act(BUYER, e, "offer", { amount: 60_000, payment: "bank_transfer" });
  const first = (await talk(SELLER, e)).offers[0];
  await rejects(act(BUYER, e, "accept", { offer: first.id }), /other side/);
  await rejects(act(SELLER, e, "withdraw", { offer: first.id }), /other side/);
  await act(BUYER, e, "offer", { amount: 40_000, payment: "cash" });
  await rejects(act(SELLER, e, "accept", { offer: first.id }), /has changed/);
  await act(SELLER, e, "offer", { amount: 68_000 });
  await rejects(act(BUYER, e, "done"), /Nothing has been agreed/);
  const open = (await talk(BUYER, e)).offers.at(-1);
  assert.deepEqual([open.mine, open.state, open.amount], [false, "open", 68_000]);
  await act(BUYER, e, "accept", { offer: open.id });
  await rejects(act(SELLER, e, "offer", { amount: 90_000 }), /already agreed/);
  await act(BUYER, e, "done");
  let seen = await talk(SELLER, e);
  assert.deepEqual([seen.done_mine, seen.done_theirs, seen.offers.map((o: { state: string }) => o.state)], [false, true, ["replaced", "replaced", "accepted"]]);
  assert.equal((await call(SELLER, "market_my_listings")).find((l: { id: string }) => l.id === one).status, "live", "an agreement doesn't mark anything as sold");
  await act(SELLER, e, "cancel");
  seen = await talk(SELLER, e);
  assert.deepEqual([seen.done_theirs, seen.offers.at(-1).state], [false, "cancelled"]);
  for (const amount of [0, -1, 2_000_000_000]) await rejects(act(BUYER, e, "offer", { amount }), /check constraint/);
  await act(BUYER, e, "offer", { amount: 65_000 });
  await db.query("update private.market_offers set created_at = now() - interval '8 days' where state = 'open'");
  const stale = (await talk(SELLER, e)).offers.find((o: { state: string }) => o.state === "expired");
  await rejects(act(SELLER, e, "accept", { offer: stale.id }), /expired/);
  await call(SELLER, "market_close_listing", one, "sold");
  await rejects(act(BUYER, e, "offer", { amount: 65_000 }), /isn't for sale/);
});

test("messages, viewings and unread counts reach the right side", async () => {
  const one = await live(SELLER, car(71_000)), e = await enquire(THIRD, one);
  await act(SELLER, e, "say", { body: "Yes it is. When suits you?" });
  assert.equal((await call(THIRD, "market_account")).replies, 1);
  assert.equal((await talk(THIRD, e)).with, "Person 01", "the buyer sees the seller's trading name, not their email");
  assert.equal((await call(THIRD, "market_account")).replies, 0);
  const at = new Date(Date.now() + 864e5).toISOString();
  await act(THIRD, e, "visit", { at });
  await rejects(act(THIRD, e, "visit_agree", { at }), /has changed/);
  await act(SELLER, e, "visit_agree", { at });
  assert.equal((await talk(THIRD, e)).visit.agreed, true);
  await rejects(act(THIRD, e, "visit", { at: "2001-01-01T10:00:00Z" }), /next year/);
  assert.equal((await call(SELLER, "market_inbox")).find((x: { id: string }) => x.id === e).stage, "replied");
  await db.query("insert into private.market_messages (enquiry_id, from_seller, body) select $1, false, 'x' from generate_series(1, 50)", [e]);
  await rejects(act(THIRD, e, "say", { body: "One more" }), /50 messages/);
});

test("a seller's badge needs every check, and goes when their name changes", async () => {
  const one = await live(RIVAL, car(72_000));
  const badge = async () => (await call(null, "market_listing", one)).listing.checked;
  await rejects(call(RIVAL, "market_owner_check", RIVAL, "dealer", ["company", "premises", "phone"]), /don't have access/);
  await rejects(call(BOSS, "market_owner_check", RIVAL, "dealer", ["company"]), /Finish every check/);
  await rejects(call(BOSS, "market_owner_check", RIVAL, "royalty", ["company"]), /Finish every check/);
  assert.equal(await badge(), null);
  await call(BOSS, "market_owner_check", RIVAL, "dealer", ["company", "premises", "phone"]);
  assert.equal(await badge(), "dealer");
  await call(RIVAL, "market_save_account", "Person 02", true, null);
  assert.equal(await badge(), "dealer", "saving the same name keeps it");
  await call(RIVAL, "market_save_account", "A Famous Dealership", true, null);
  assert.equal(await badge(), null);
  await call(BOSS, "market_owner_check", RIVAL, "dealer", ["company", "premises", "phone"]);
  await db.query("update private.market_checks set expires_at = now()");
  assert.equal(await badge(), null, "it lapses");
});

test("the owner sees demand, never a small group's searches", async () => {
  for (const [i, who] of [OTHER, THIRD].entries()) await agent(who, { wants: { make: "Rarity" }, name: "Agent " + i });
  const terms = async () => (await call(BOSS, "market_owner_insight")).wanted_most.map((w: { term: string; people: number }) => [w.term, w.people]);
  assert.ok(!(await terms()).some(([t]: [string]) => t === "Rarity"));
  await agent(SELLER, { wants: { make: "Rarity" } }); await agent(SELLER, { wants: { make: "Rarity" } });
  assert.deepEqual((await terms()).find(([t]: [string]) => t === "Rarity"), ["Rarity", 3], "one person asking twice counts once");
  await rejects(call(SELLER, "market_owner_insight"), /don't have access/);
  await aal("aal1");
  for (const [fn, args] of [["market_owner_insight", []], ["market_owner_request", [id(9), true, null]], ["market_owner_check", [RIVAL, null, null]]] as const) await rejects(call(BOSS, fn, ...args), /authenticator/);
  await aal("aal2");
});

test("tables can't be read directly, and deleting an account takes everything with it", async () => {
  for (const t of ["messages", "offers", "wanted", "answers", "searches", "checks"]) await rejects(asUser(db, BUYER, () => db.query(`select * from private.market_${t}`)), /permission denied/);
  await call(BUYER, "market_delete_account");
  for (const [t, column] of [["searches", "user_id"], ["wanted", "buyer"], ["enquiries", "buyer"]]) assert.equal((await db.query(`select 1 from private.market_${t} where ${column} = $1`, [BUYER])).rows.length, 0, t);
  assert.equal((await db.query("select 1 from private.market_answers where email is not null")).rows.length, 0, "shared details go too");
});
