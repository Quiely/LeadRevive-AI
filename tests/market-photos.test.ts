// Listing photos: who can add, see, swap and remove them?
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { freshDb, asUser, asAnon, rejects, type Db } from "./db/harness.ts";

const id = (n: number) => `31000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [SELLER, RIVAL, BUYER, BOSS] = [1, 2, 3, 4].map(id) as [string, string, string, string];
let db: Db, n = 0;
const as = <T>(user: string | null, run: () => Promise<T>) => user ? asUser(db, user, run) : asAnon(db, run);
const call = <T = any>(user: string | null, fn: string, ...args: unknown[]): Promise<T> =>
  as(user, async () => (await db.query<{ r: T }>(`select ${fn}(${args.map((_, i) => "$" + (i + 1)).join(", ")}) as r`, args)).rows[0]!.r);
const aal = (level: string) => db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ aal: level })]);
const listing = async (user: string) => (await call(user, "market_save_listing", null, JSON.stringify({ division: "drive", category: "sports", price: 40_000, title: `Example car ${++n}`, summary: "A fictional car used only for testing.", area: "Exampletown" }))).id as string;
const put = (user: string | null, name: string, type = "image/jpeg") => as(user, () => db.query("insert into storage.objects (bucket_id, name, metadata) values ('listing-photos', $1, $2)", [name, JSON.stringify({ mimetype: type, size: 1000 })]));
const sees = async (user: string | null, photo: string) => as(user, async () => (await db.query("select 1 from storage.objects where name = $1", [photo + ".jpg"])).rows.length === 1);
const drop = async (user: string, name: string) => as(user, async () => (await db.query("delete from storage.objects where name = $1 returning 1", [name])).rows.length);
const photo = async (user: string, on: string) => { const p = await call<string>(user, "market_photo_add", on); await put(user, p + ".jpg"); await put(user, p + "-s.jpg"); await call(user, "market_photo_done", p); return p; };
const approve = (...ids: string[]) => call(BOSS, "market_owner_photo_check", ids, true);

before(async () => {
  db = await freshDb();
  await db.query("insert into private.platform_owners (user_id) values ($1)", [BOSS]);
  await aal("aal2");
  for (const user of [SELLER, RIVAL, BUYER]) await call(user, "market_save_account", "Person " + user.slice(-2), false, null);
  await db.query("update private.market_accounts set tier = 'elite' where user_id = any ($1)", [[SELLER, RIVAL]]);
});

test("buyers see a photo only once it's checked, and only while the listing is for sale", async () => {
  const car = await listing(SELLER), p = await photo(SELLER, car);
  for (const who of [null, BUYER, RIVAL]) assert.equal(await sees(who, p), false);
  assert.equal(await sees(SELLER, p), true); assert.equal(await sees(BOSS, p), true);
  await approve(p);
  assert.equal(await sees(null, p), false, "the listing itself isn't approved yet");
  await call(BOSS, "market_owner_review", car, true, null);
  assert.equal(await sees(null, p), true);
  const later = await photo(SELLER, car);
  assert.equal(await sees(BUYER, later), false, "a photo added to a live listing waits too");
  assert.deepEqual((await call(null, "market_listing", car)).listing.photos, [p]);
  await approve(later); await call(SELLER, "market_photo_order", car, [later, p]);
  assert.deepEqual((await call(null, "market_listing", car)).listing.photos, [later, p]);
  await call(BOSS, "market_owner_photo_check", [p], false);
  assert.equal(await sees(null, p), false, "the owner can take one down");
  await call(SELLER, "market_close_listing", car, "withdrawn");
  assert.equal(await sees(null, later), false);
});

test("an approved photo can't be swapped, by its seller or anyone else", async () => {
  const car = await listing(SELLER), p = await photo(SELLER, car);
  await approve(p);
  assert.equal(await drop(SELLER, p + ".jpg"), 0, "the file stays while its photo exists");
  await rejects(put(SELLER, p + ".jpg"), /row-level security|duplicate/);
  assert.equal((await as(SELLER, () => db.query("update storage.objects set metadata = '{}' where name = $1 returning 1", [p + ".jpg"]))).rows.length, 0);
  await call(SELLER, "market_photo_remove", p);
  assert.equal(await drop(RIVAL, p + ".jpg"), 0);
  assert.equal(await drop(SELLER, p + ".jpg"), 1); assert.equal(await drop(SELLER, p + "-s.jpg"), 1);
  await rejects(put(SELLER, p + ".jpg"), /row-level security/, "a used name never works again");
});

test("nobody can upload without a reserved name, or to someone else's listing", async () => {
  const car = await listing(SELLER);
  await rejects(call(RIVAL, "market_photo_add", car), /isn't available/);
  await rejects(call(BUYER, "market_photo_add", car), /isn't available/);
  await rejects(call(null, "market_photo_add", car), /permission denied/);
  const p = await call<string>(SELLER, "market_photo_add", car);
  for (const [who, name] of [[RIVAL, p + ".jpg"], [null, p + ".jpg"], [SELLER, id(9) + ".jpg"], [SELLER, p + ".html"], [SELLER, "../" + p + ".jpg"]] as const) await rejects(put(who, name), /row-level security/);
  await put(SELLER, p + ".jpg");
  await rejects(call(SELLER, "market_photo_done", p), /didn't finish/);
  await put(SELLER, p + "-s.jpg", "text/html");
  await rejects(call(SELLER, "market_photo_done", p), /didn't finish/);
  assert.deepEqual((await call(SELLER, "market_my_photos")).filter((x: { listing: string }) => x.listing === car), []);
  await db.query("update private.market_photos set created_at = now() - interval '2 hours' where id = $1", [p]);
  await db.query("delete from storage.objects where name = $1", [p + "-s.jpg"]);
  await rejects(put(SELLER, p + "-s.jpg"), /row-level security/, "a reservation lasts an hour");
});

test("limits hold: 15 a listing, a share for each seller, and the free storage allowance", async () => {
  const car = await listing(RIVAL);
  for (let i = 0; i < 15; i++) await call(RIVAL, "market_photo_add", car);
  await rejects(call(RIVAL, "market_photo_add", car), /up to 15/);
  const other = await listing(RIVAL);
  await db.query("insert into storage.objects (bucket_id, name, owner_id, metadata) select 'listing-photos', 'x' || g, $1, '{\"size\":1}' from generate_series(1, 1560) g", [RIVAL]);
  await rejects(call(RIVAL, "market_photo_add", other), /too many photos/);
  await db.query("delete from storage.objects where name like 'x%'");
  await db.query("insert into storage.objects (bucket_id, name, metadata) values ('listing-photos', 'huge', '{\"size\":900000001}')");
  await rejects(call(RIVAL, "market_photo_add", other), /space is full/);
  await db.query("delete from storage.objects where name = 'huge'");
  await db.query("update private.market_accounts set tier = 'free' where user_id = $1", [RIVAL]);
  await rejects(call(RIVAL, "market_photo_add", other), /needs an Essential/);
});

test("deleting a listing leaves files that only the uploader or verified owner can clear", async () => {
  const car = await listing(SELLER), p = await photo(SELLER, car);
  await approve(p); await call(BOSS, "market_owner_review", car, true, null);
  await call(SELLER, "market_close_listing", car, "deleted");
  assert.equal(await sees(null, p), false); assert.equal(await sees(BUYER, p), false);
  await db.query("update storage.objects set created_at = now() - interval '2 hours' where name like $1", [p + "%"]);
  assert.ok((await call(BOSS, "market_owner_photos")).leftover.includes(p + ".jpg"));
  await aal("aal1");
  await rejects(call(BOSS, "market_owner_photos"), /authenticator/);
  await rejects(call(BOSS, "market_owner_photo_check", [p], true), /authenticator/);
  assert.equal(await drop(BOSS, p + ".jpg"), 0, "a password alone isn't enough");
  await aal("aal2");
  await rejects(call(SELLER, "market_owner_photos"), /access/);
  assert.equal(await drop(BOSS, p + ".jpg"), 1); assert.equal(await drop(SELLER, p + "-s.jpg"), 1);
});
