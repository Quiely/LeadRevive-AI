// Walks the marketplace demo and the owner's controls in a real browser. Run app:build first. Everything is fictional and local.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, readdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import axe from "axe-core";
import { chromium } from "playwright-core";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { PGlite } from "@electric-sql/pglite";
import { SUPABASE_STUB_SQL } from "../app/src/data/supabaseStub.ts";
import { seedMarket } from "../app/src/market/demo.ts";
import { marketError } from "../app/src/market/api.ts";

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".wasm": "application/wasm", ".data": "application/octet-stream" };
const headers = Object.fromEntries((await readFile("app/public/_headers", "utf8")).trim().split(/\r?\n/).slice(1).map(l => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()]));
const servers = [];
async function serve(directory) {
  const root = resolve(directory);
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    const path = resolve(root, "." + (pathname === "/" ? "/index.html" : pathname === "/market" ? "/market.html" : pathname));
    try { assert.ok(path.startsWith(root + sep)); res.writeHead(200, { ...headers, "Content-Type": mime[extname(path)] ?? "text/plain" }).end(await readFile(path)); } catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  servers.push(server);
  return "http://127.0.0.1:" + server.address().port;
}
async function ownerDatabase() {
  const db = new PGlite(), boss = "40000000-0000-4000-8000-000000000001", dir = "supabase/migrations/";
  await db.exec(SUPABASE_STUB_SQL);
  for (const file of (await readdir(dir)).filter(f => f.endsWith(".sql")).sort()) await db.exec(await readFile(dir + file, "utf8"));
  await seedMarket(db);
  await db.query("insert into private.platform_owners (user_id) values ($1)", [boss]);
  await db.exec("update private.market_listings set status = 'pending' where title in ('Example Five-door 1.2', 'Demo Executive L')");
  return async (fn, args) => {
    try {
      assert.match(fn, /^market_owner[a-z_]*$/);
      const names = Object.keys(args);
      const value = await db.transaction(async tx => {
        await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', '{\"aal\":\"aal2\"}', true)", [boss]);
        await tx.exec("set local role authenticated");
        return (await tx.query(`select ${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) r`, names.map(n => args[n]))).rows[0].r;
      });
      return { value };
    } catch (error) { return { error: marketError(error).message }; }
  };
}

const temporary = await mkdtemp(join(tmpdir(), "lr-market-"));
let browser;
try {
  const [app, ownerCall] = await Promise.all([serve("dist/app"), ownerDatabase(), build({ configFile: false, root: "tests/browser/market-owner", publicDir: resolve("app/public"), logLevel: "error", plugins: [react()], build: { outDir: temporary, emptyOutDir: true } })]);
  const studio = await serve(temporary);
  browser = await chromium.launch(process.env.LR_CHROMIUM ? { executablePath: process.env.LR_CHROMIUM } : { channel: "chrome" });
  const errors = [];
  const open = async () => {
    const page = await browser.newPage({ reducedMotion: "reduce", locale: "en-GB", viewport: { width: 1280, height: 850 } });
    page.setDefaultTimeout(20000);
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
    page.on("dialog", d => d.accept());
    await page.route("**/*", r => { const u = new URL(r.request().url()); if ([app, studio].includes(u.origin) || ["blob:", "data:"].includes(u.protocol)) return r.continue(); errors.push("Unexpected connection to " + u.origin); return r.abort(); });
    return page;
  };
  const accessible = async (page, name) => {
    await page.evaluate(axe.source);
    const found = await page.evaluate(async () => (await window.axe.run({ runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map(v => [v.id, v.nodes.slice(0, 4).map(n => [n.target, n.failureSummary])]));
    assert.deepEqual(found, [], name);
  };
  const fits = async (page, name) => { for (const width of [320, 390, 768, 1280]) { await page.setViewportSize({ width, height: 850 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}`); } };

  async function shopper() {
    const page = await open(), button = name => page.getByRole("button", { name, exact: true });
    const go = async (hash, heading) => { await page.evaluate(h => { location.hash = h; }, hash); await page.getByRole("heading", { level: 1, name: heading }).waitFor(); };
    await page.goto(app + "/market?demo");
    await page.getByRole("heading", { level: 1, name: "Find it at the level you're looking for" }).waitFor();
    await accessible(page, "front"); await fits(page, "front");
    const seen = new Set(), looks = new Set();
    const pounds = text => Number(text.replace(/[^\d]/g, ""));
    for (const [division, limits] of Object.entries({ drive: [25000, 100000], estates: [500000, 2000000], partners: [10000, 100000] })) {
      await go("/" + division, new RegExp(division, "i"));
      assert.equal(await page.locator(".choice").count(), 3);
      await accessible(page, division); await fits(page, division);
      for (const [i, level] of ["select", "prestige", "signature"].entries()) {
        await page.getByRole("link", { name: new RegExp("^Enter .*" + level, "i") }).click();
        await page.locator(`.layout-${level} .tile`).first().waitFor();
        const prices = (await page.locator(".tile .price").allInnerTexts()).map(pounds);
        const [low, high] = [[0, limits[0]], limits, [limits[1], Infinity]][i];
        assert.ok(prices.length >= 3 && prices.every(p => p >= low && p < high), `${division} ${level}: ${prices}`);
        for (const href of await page.locator(".tile h3 a").evaluateAll(all => all.map(a => a.getAttribute("href")))) { assert.ok(!seen.has(href), "a listing appears in two experiences"); seen.add(href); }
        looks.add(await page.locator("h1").innerText() + await page.locator("html").getAttribute("data-theme"));
        await accessible(page, `${division} ${level}`); await fits(page, `${division} ${level}`);
        await page.goBack();
      }
      assert.match(await page.locator(".choice-signature").innerText(), /your last visit/);
    }
    assert.equal(looks.size, 9);
    console.log("PASS nine experiences: right prices, no listing in two places, contrast, labels and four widths");

    // A seller moves a car by changing its price. A visitor sees it move.
    const as = async name => { await go("/sign-in", "Choose who to be"); await page.getByRole("button", { name }).click(); await page.getByRole("heading", { level: 1, name: /office/ }).waitFor(); };
    await as(/^Example Motor House/);
    await accessible(page, "office"); await fits(page, "office");
    const row = page.locator(".my-listings > li", { hasText: "Example Coupé S" });
    await row.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel(/^Asking price in pounds/).fill("100000");
    await page.getByText("It will appear in Drive Signature (£100,000 and above).").waitFor();
    await accessible(page, "listing form");
    await button("Save listing").click();
    await page.getByText("Saved. Buyers see the change now.").waitFor();
    await go("/drive/signature", /first sight/);
    await page.getByRole("link", { name: "Example Coupé S" }).waitFor();
    await go("/drive/prestige", /promising/);
    await page.getByRole("status").filter({ hasText: "3 listings" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Example Coupé S" }).count(), 0);
    console.log("PASS a new price moves a listing from Prestige to Signature");

    // A free member can look anywhere, ask and save, but not list.
    await go("/office", /office/); await button("Sign out").click();
    await as(/^Robin/);
    await page.getByText("Listing needs an Essential, Professional or Elite membership.", { exact: false }).waitFor();
    await go("/drive/signature", /first sight/);
    await page.getByLabel("Search", { exact: true }).fill("hybrid carbon");
    await page.getByRole("status").filter({ hasText: "1 listing" }).waitFor();
    await page.getByRole("link", { name: "Sample Hybrid One of 80" }).click();
    await page.getByRole("heading", { level: 1, name: "Sample Hybrid One of 80" }).waitFor();
    await button("Save for later").click(); await button("Saved. Remove it").waitFor();
    await accessible(page, "listing"); await fits(page, "listing");
    await page.getByLabel("Email").fill("robin@example.invalid"); await page.getByLabel("Your question").fill("Could I arrange to see this next week?");
    await button("Send enquiry").click();
    await page.getByRole("heading", { name: "Your enquiry has gone to the seller" }).waitFor();
    await go("/office/membership", /office/);
    for (const price of ["£0", "£2.99", "£5.99", "£9.99"]) await page.locator(".tiers .price", { hasText: price }).waitFor();
    await accessible(page, "memberships"); await fits(page, "memberships");
    await go("/office", /office/); await button("Sign out").click();
    await as(/^Example Motor House/);
    await go("/office/enquiries", /office/);
    await page.locator(".enquiries > li").first().waitFor();
    await page.locator(".enquiries > li").first().getByLabel("Where it's up to").selectOption("replied");
    await page.locator(".enquiries > li").first().getByRole("button", { name: "Save" }).click();
    await page.getByText(/^Saved .*enquiry$/).waitFor();
    await accessible(page, "enquiries");
    await go("/office", /office/); await button("Sign out").click();
    await as(/^Sample & Partners/); await go("/office/enquiries", /office/);
    await page.getByRole("heading", { name: "No enquiries yet" }).waitFor();
    console.log("PASS free buyer searches, saves and enquires; only the right seller gets it");
  }

  async function owner() {
    const page = await open();
    await page.exposeFunction("ownerCall", ownerCall);
    await page.goto(studio);
    await page.getByRole("heading", { name: "Nine experiences" }).waitFor();
    assert.equal(await page.locator(".market-table tbody tr").count(), 9);
    await accessible(page, "owner"); await fits(page, "owner");
    const waiting = page.locator("form", { hasText: "Example Five-door 1.2" });
    await waiting.getByRole("button", { name: "Approve" }).click();
    await page.getByText('"Example Five-door 1.2" is live').waitFor();
    await page.getByText(/^Drive Prestige, /).click();
    const settings = page.locator("details[open]");
    await settings.getByLabel("Starts at (£)").fill("20000"); await settings.getByRole("button", { name: "Save" }).click();
    await page.getByText("Saved Drive Prestige. 1 listing changed experience").waitFor();
    await page.getByText(/^Drive Prestige, /).click();
    await page.locator("details[open]").getByLabel("Starts at (£)").fill("200000"); await page.locator("details[open]").getByRole("button", { name: "Save" }).click();
    await page.getByText("Prestige must start above Select, and Signature above Prestige.").waitFor();
    const essential = page.locator("form", { hasText: "Essential, £2.99" });
    await essential.getByLabel("Listings").fill("5"); await essential.getByRole("button", { name: "Save" }).click();
    await page.getByText("Saved Essential").waitFor();
    await page.locator("strong", { hasText: "Changed membership" }).waitFor();
    if (process.env.LR_SHOT) await page.screenshot({ path: process.env.LR_SHOT, fullPage: true });
    console.log("PASS owner approves, moves a threshold, is stopped from overlapping ranges, and every change is recorded");
  }
  await Promise.all([shopper(), owner()]);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  for (const server of servers) server.close();
  await rm(temporary, { recursive: true, force: true });
}
