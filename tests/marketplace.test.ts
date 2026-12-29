// The marketplace's promises: the right experience for every price, private enquiries, and an owner nobody can impersonate.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, asUser, asAnon, rejects, type Db } from "./db/harness.ts";

const id = (n: number) => `30000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [SELLER, RIVAL, BUYER, BOSS, SMALL, MID] = [1, 2, 3, 4, 5, 6].map(id) as [string, string, string, string, string, string];
let db: Db, n = 0;
type Card = { id: string; level: string | null; title: string; price: number | null };
const call = <T = unknown>(user: string | null, fn: string, ...args: unknown[]) => {
  const run = async () => (await db.query<{ r: T }>(`select ${fn}(${args.map((_, i) => "$" + (i + 1)).join(", ")}) as r`, args)).rows[0]!.r;
  return user ? asUser(db, user, run) : asAnon(db, run);
};
const aal = (level: string) => db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ aal: level })]);
const CATEGORY = { drive: "sports", estates: "house", partners: "contract" } as const;
const listing = (division: keyof typeof CATEGORY, price: number | null, extra = {}) => ({ division, price, category: CATEGORY[division],
  title: `Example item ${++n}`, summary: "A fictional listing used only for testing.", area: "Exampletown", ...extra });
const add = (user: string, p: object) => call<{ id: string; level: string | null; status: string }>(user, "market_save_listing", null, JSON.stringify(p));
const approve = (l: string) => call(BOSS, "market_owner_review", l, true, null);
const browse = (division: string, level: string, user: string | null = null, ...rest: unknown[]) =>
  call<{ total: number; items: Card[] }>(user, "market_browse", division, level, ...rest);
const join = async (user: string, tier: string, until = "null") => {
  await call(user, "market_save_account", "Seller " + user.slice(-2), true, null);
  await db.query(`update private.market_accounts set tier = $2, paid_until = ${until} where user_id = $1`, [user, tier]);
};

before(async () => {
  db = await freshDb();
  await db.query("insert into private.platform_owners (user_id) values ($1)", [BOSS]);
  await aal("aal2");
  await join(SELLER, "elite"); await join(RIVAL, "elite"); await join(SMALL, "essential"); await join(MID, "professional");
});

test("every boundary lands in exactly one experience, to the pound", async () => {
  const cases = { drive: [25_000, 100_000], estates: [500_000, 2_000_000], partners: [10_000, 100_000] } as const;
  for (const [division, [prestige, signature]] of Object.entries(cases) as [keyof typeof CATEGORY, readonly [number, number]][]) {
    for (const [price, level] of [[1, "select"], [prestige - 1, "select"], [prestige, "prestige"], [signature - 1, "prestige"], [signature, "signature"], [1_000_000_000, "signature"], [null, null]] as const) {
      const made = await add(SELLER, listing(division, price));
      assert.equal(made.level, level, `${division} at ${price}`);
      await approve(made.id);
      for (const other of ["select", "prestige", "signature", "undisclosed"]) {
        const shown = (await browse(division, other)).items.some(i => i.id === made.id);
        assert.equal(shown, other === (level ?? "undisclosed"), `${division} at ${price} in ${other}`);
      }
      assert.ok((await browse(division, "all")).items.some(i => i.id === made.id));
    }
  }
  for (const [division, price, level] of [["drive", 15_000, "select"], ["drive", 65_000, "prestige"], ["drive", 350_000, "signature"], ["estates", 3_000_000, "signature"]] as const) {
    assert.equal((await add(RIVAL, listing(division, price))).level, level, "the owner's own examples");
  }
});

test("a new price moves a live listing at once; new words need checking again", async () => {
  const item = listing("drive", 24_000), { id } = await add(SELLER, item);
  await approve(id);
  assert.deepEqual(await call(SELLER, "market_save_listing", id, JSON.stringify({ ...item, price: 120_000 })), { id, level: "signature", status: "live" });
  assert.ok(!(await browse("drive", "select")).items.some(i => i.id === id));
  assert.ok((await browse("drive", "signature")).items.some(i => i.id === id));
  const reworded = await call<{ status: string }>(SELLER, "market_save_listing", id, JSON.stringify({ ...item, price: 120_000, title: "Something else entirely" }));
  assert.equal(reworded.status, "pending");
  assert.ok(!(await browse("drive", "all")).items.some(i => i.id === id));
});

test("nobody can choose their own experience, approve themselves or feature themselves", async () => {
  const made = await add(SELLER, listing("drive", 9_000, { level: "signature", status: "live", featured: true }));
  assert.deepEqual([made.level, made.status], ["select", "pending"]);
  for (const sql of ["update private.market_listings set level = 'signature'", "select * from private.market_listings", "select private.market_log('x', '{}')"]) {
    await rejects(asUser(db, SELLER, () => db.query(sql)), /permission denied/);
  }
  await db.query("update private.market_listings set level = 'signature' where id = $1", [made.id]);
  assert.equal((await db.query<{ level: string }>("select level from private.market_listings where id = $1", [made.id])).rows[0]!.level, "select", "even the database owner can't");
});

test("bad prices, wrong categories, repeats and investments are refused", async () => {
  for (const price of [0, -5, 1_000_000_001]) await rejects(add(SELLER, listing("drive", price)), /check constraint/);
  await rejects(add(SELLER, listing("drive", 9_000, { category: "mansion" })), /market_category/);
  const first = listing("drive", 9_000, { reference: "AB12 CDE" });
  await add(SELLER, first);
  await rejects(add(SELLER, { ...first, reference: "", title: first.title.toUpperCase() + "!" }), /market_no_repeat/);
  await rejects(add(RIVAL, listing("drive", 9_500, { reference: "ab12cde" })), /market_no_reference_repeat/);
  for (const summary of ["Guaranteed returns of 12% a year for early backers", "Shares for sale in a promising young company"]) {
    await rejects(add(SELLER, listing("partners", 9_000, { summary })), /financial investment/);
  }
});

test("membership decides what sellers can do, never what anyone can see", async () => {
  const all = (await browse("drive", "signature")).total;
  assert.ok(all > 0);
  for (const user of [null, BUYER, SMALL, SELLER]) assert.equal((await browse("drive", "signature", user)).total, all);
  await call(BUYER, "market_save_account", "A Buyer", false, null);
  await rejects(add(BUYER, listing("drive", 5_000)), /needs an Essential/);
  for (let i = 0; i < 3; i++) await add(SMALL, listing("drive", 5_000));
  await rejects(add(SMALL, listing("drive", 5_000)), /allows 3 listings/);
  await rejects(call(SMALL, "market_save_account", "Small", true, "obsidian"), /Elite/);
  await call(SELLER, "market_save_account", "Seller", true, "obsidian");
  const figures = async (u: string) => (await call<{ figures: object | null; market: object | null }[]>(u, "market_my_listings"))[0]!;
  assert.equal((await figures(SMALL)).figures, null);
  await add(MID, listing("drive", 60_000));
  assert.deepEqual([(await figures(MID)).figures !== null, (await figures(MID)).market], [true, null]);
});

test("when a membership runs out its listings leave the marketplace and come back when it's renewed", async () => {
  const { id } = await add(MID, listing("estates", 700_000));
  await approve(id);
  const shown = async () => (await browse("estates", "prestige")).items.some(i => i.id === id);
  assert.equal(await shown(), true);
  await join(MID, "professional", "now() - interval '1 minute'");
  assert.equal(await shown(), false);
  await rejects(call(null, "market_listing", id), /isn't available/);
  await join(MID, "professional", "now() + interval '1 day'");
  assert.equal(await shown(), true);
});

test("a buyer's details reach that seller only", async () => {
  const { id } = await add(SELLER, listing("drive", 77_000, { reference: "SECRET1" }));
  await rejects(call(BUYER, "market_enquire", id, "Pat Private", "pat@example.invalid", "", "Is this still available?"), /isn't available/);
  await approve(id);
  await call(BUYER, "market_enquire", id, "Pat Private", "pat@example.invalid", "07700 900123", "Is this still available?");
  await rejects(call(BUYER, "market_enquire", id, "Pat Private", "pat@example.invalid", "", "Asking a second time"), /unique/);
  await rejects(call(SELLER, "market_enquire", id, "Me", "me@example.invalid", "", "My own listing"), /your own/);
  await rejects(call(null, "market_enquire", id, "Anon", "a@example.invalid", "", "Not signed in here"), /permission denied/);
  assert.equal((await call<{ unread: number }>(SELLER, "market_account")).unread, 1);
  assert.match(JSON.stringify(await call(SELLER, "market_inbox")), /pat@example\.invalid/);
  assert.equal((await call<{ unread: number }>(SELLER, "market_account")).unread, 0);
  assert.deepEqual(await call(RIVAL, "market_inbox"), []);
  const [mine] = await call<{ id: string }[]>(SELLER, "market_inbox");
  await rejects(call(RIVAL, "market_track", mine!.id, "won", null), /isn't available/);
  await call(SELLER, "market_track", mine!.id, "replied", "2027-01-05");
  const everythingElse = JSON.stringify([await call(null, "market_home"), await browse("drive", "all"), await call(null, "market_listing", id), await call(BOSS, "market_owner"), await call(RIVAL, "market_my_listings")]);
  assert.doesNotMatch(everythingElse, /Pat Private|pat@|900123/);
  assert.doesNotMatch(JSON.stringify([await browse("drive", "all"), await call(null, "market_listing", id)]), /SECRET1|30000000-/, "nor the registration or the seller's account id");
});

test("search, filters, sorting and price limits stay inside the experience", async () => {
  const { id } = await add(RIVAL, listing("drive", 48_000, { title: "Zephyr 100% Coupé", category: "premium", area: "Leeds" }));
  await approve(id);
  const ids = async (...rest: unknown[]) => (await browse("drive", "prestige", null, ...rest)).items.map(i => i.id);
  for (const words of ["zephyr", "LEEDS coupé", "100%"]) assert.deepEqual(await ids(words), [id], words);
  assert.deepEqual(await ids("zephyr nowhere"), []);
  assert.deepEqual(await ids("", "premium"), [id]);
  assert.deepEqual(await ids("", "", 47_000, 49_000), [id]);
  assert.deepEqual((await browse("drive", "signature", null, "zephyr")).total, 0);
  const prices = (await browse("drive", "prestige", null, "", "", null, null, "low")).items.map(i => i.price!);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  await rejects(browse("drive", "everything"), /Choose an experience/);
});

test("only the owner with a verified code can change anything, and every change is recorded", async () => {
  const calls: [string, unknown[]][] = [["market_owner", []], ["market_owner_review", [id(9), true, null]], ["market_owner_feature", [id(9), true]],
    ["market_owner_experience", ["drive", "select", "Mine", 0, "pearl", "", true]], ["market_owner_membership", ["elite", 1, 1000]], ["market_owner_grant", [SELLER, "elite", 5]]];
  for (const [fn, args] of calls) {
    await rejects(call(SELLER, fn, ...args), /don't have access/);
    await rejects(call(null, fn, ...args), /permission denied/);
    await aal("aal1");
    await rejects(call(BOSS, fn, ...args), /authenticator/);
    await aal("aal2");
  }
  const { id: item } = await add(RIVAL, listing("drive", 27_000));
  await approve(item);
  const moved = await call<number>(BOSS, "market_owner_experience", "drive", "prestige", "Drive Prestige", 30_000, "midnight", "New this week", true);
  assert.ok(moved >= 1);
  assert.ok((await browse("drive", "select", null, "", "", 27_000, 27_000)).items.some(i => i.id === item), "existing listings move with the threshold");
  await rejects(call(BOSS, "market_owner_experience", "drive", "prestige", "Drive Prestige", 100_000, "midnight", "", true), /unique/);
  await rejects(call(BOSS, "market_owner_experience", "drive", "prestige", "Drive Prestige", 200_000, "midnight", "", true), /must start above/);
  await rejects(call(BOSS, "market_owner_experience", "drive", "select", "Drive Select", 5, "pearl", "", true), /check constraint/);
  const { changes } = await call<{ changes: { action: string; detail: { listings_moved?: number } }[] }>(BOSS, "market_owner");
  assert.deepEqual([changes[0]!.action, changes[0]!.detail.listings_moved], ["changed experience", moved]);
  await call(BOSS, "market_owner_experience", "drive", "signature", "Drive Signature", 100_000, "obsidian", "", false);
  assert.equal((await browse("drive", "signature")).total, 0, "a closed experience shows nothing");
  await call(BOSS, "market_owner_experience", "drive", "signature", "Drive Signature", 100_000, "obsidian", "", true);
});

test("a price change never touches what existing members agreed, and free memberships aren't income", async () => {
  await db.query("update private.market_accounts set agreed_pence = 599 where user_id = $1", [MID]);
  await call(BOSS, "market_owner_membership", "professional", 799, 20);
  const me = await call<{ agreed_pence: number; allowance: number }>(MID, "market_account");
  assert.deepEqual([me.agreed_pence, me.allowance], [599, 20]);
  await rejects(call(BOSS, "market_owner_grant", MID, "elite", 30), /pays already/);
  await call(BOSS, "market_owner_grant", BUYER, "essential", 30);
  const { memberships } = await call<{ memberships: { tier: string; members: number; paying: number }[] }>(BOSS, "market_owner");
  assert.deepEqual(memberships.map(m => [m.tier, m.paying]), [["free", 0], ["essential", 0], ["professional", 1], ["elite", 0]]);
});

test("deleting an account removes listings and enquiries on both sides", async () => {
  await call(BUYER, "market_delete_account");
  assert.deepEqual(await call(SELLER, "market_inbox"), []);
  await call(RIVAL, "market_delete_account");
  assert.equal((await db.query("select 1 from private.market_listings where seller = $1", [RIVAL])).rows.length, 0);
});
