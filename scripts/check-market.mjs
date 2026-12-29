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
  await db.exec("insert into private.market_photos (listing_id, state, position) select id, 'waiting', g from private.market_listings, generate_series(1, 2) g where title = 'Demo Executive L'");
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
  const fits = async (page, name) => {
    // A box can pass every accessibility rule and still be invisible.
    assert.deepEqual(await page.locator(".field input, .field select, .field textarea, .tick input").evaluateAll(all => all.filter(e => e.checkVisibility() && (getComputedStyle(e).opacity !== "1" || e.offsetWidth < 15)).map(e => e.outerHTML.slice(0, 120))), [], `${name}: hidden boxes`);
    for (const width of [320, 390, 768, 1280]) { await page.setViewportSize({ width, height: 850 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}`); } };

  async function shopper() {
    const page = await open(), button = name => page.getByRole("button", { name, exact: true });
    const go = async (hash, heading) => { await page.evaluate(h => { location.hash = h; }, hash); await page.getByRole("heading", { level: 1, name: heading }).waitFor(); };
    await page.goto(app + "/market?demo");
    await page.getByRole("heading", { level: 1, name: "Find it at the level you're looking for" }).waitFor();
    await accessible(page, "front"); await fits(page, "front");
    const seen = new Set(), looks = new Set();
    const pounds = text => Number(text.match(/£([\d,]+)/)[1].replace(/,/g, ""));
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

    // The buyer describes a car, is shown matches, then agrees a price with the seller.
    await go("/office", /office/); await button("Sign out").click();
    await as(/^Robin/); await go("/office/agents", /office/);
    await page.getByText("New since your last look").first().waitFor();
    await accessible(page, "agents"); await fits(page, "agents");
    await page.getByLabel("In your own words").fill("Hot hatch under £25k"); await button("Read it back to me").click();
    await page.getByText('Listings that mention "hot hatch"').waitFor(); await page.getByText("Up to £25,000").waitFor();
    assert.equal(await page.getByLabel(/^Where should it look/).inputValue(), "prestige", "£25,000 is the first pound of Prestige");
    await page.getByLabel(/^Where should it look/).selectOption("select"); await accessible(page, "agent read back"); await button("Start looking").click();
    const agent = page.locator(".agent", { hasText: "Hot hatch under £25k" });
    await agent.getByRole("link", { name: "Example Hot Hatch 2.0T" }).waitFor();
    assert.match(await agent.innerText(), /£19,995 was £21,995/);
    await go("/drive/select", /sensibly/);
    await page.getByText("More details").click(); await page.getByLabel("Mileage, at most").fill("30000");
    await page.getByRole("status").filter({ hasText: "2 listings" }).waitFor(); await accessible(page, "detailed search"); await fits(page, "detailed search");
    await button("Watch for this").click(); await page.getByText("Your buying agent is watching for this.").waitFor();
    await go("/office/sent", /office/); await page.getByRole("link", { name: "Open the conversation about Example Hot Hatch 2.0T" }).click();
    await page.getByRole("heading", { level: 1, name: "Example Hot Hatch 2.0T" }).waitFor(); await page.getByText("You offered £19,000").waitFor();
    await accessible(page, "conversation"); await fits(page, "conversation");
    await page.getByLabel("Your offer (£)").fill("19,500"); await button("Send offer").click(); await page.getByText("You offered £19,500").waitFor();
    await go("/office", /office/); await button("Sign out").click();
    await as(/^Example Motor House/); await accessible(page, "seller listings"); await fits(page, "seller listings");
    await go("/office/enquiries", /office/); await page.getByText("Offer on the table: £19,500").waitFor();
    await page.locator(".enquiries > li", { hasText: "Offer on the table: £19,500" }).getByRole("link", { name: /Open the conversation/ }).click();
    await button("Accept £19,500").click(); await page.getByRole("heading", { name: "Agreed in principle" }).waitFor();
    await page.getByText("no payment has been taken").waitFor(); await button("It's complete").click(); await page.getByText("You've said it's complete. Waiting for Robin Fiction.").waitFor();
    await accessible(page, "agreement");
    console.log("PASS buying agent, detailed search, offers and an agreement that claims no payment");

    // A seller answers a request. The buyer stays private until they choose.
    await go("/wanted/drive/select", /buyers want/); await accessible(page, "requests"); await fits(page, "requests");
    assert.doesNotMatch(await page.locator("main").innerText(), /Robin/);
    await page.getByRole("button", { name: /^I have one: Hot hatch/ }).click(); await page.getByLabel("Message to the buyer").fill("We have one that fits, with both keys.");
    await button("Send to the buyer").click(); await page.getByText("You've answered this.", { exact: false }).waitFor();
    await go("/office", /office/); await button("Add a listing").click();
    await page.getByLabel("Make", { exact: true }).fill("Example"); await page.getByLabel("Model", { exact: true }).fill("Runabout"); await page.getByLabel("Year", { exact: true }).fill("2019"); await page.getByLabel("Mileage", { exact: true }).fill("30500");
    await button("Write a first draft from these details").click();
    assert.equal(await page.getByLabel("Title", { exact: true }).inputValue(), "2019 Example Runabout");
    assert.equal(await page.getByLabel(/^Description/).inputValue(), "2019 Example Runabout. 30,500 miles.");
    await accessible(page, "listing helper"); await fits(page, "listing helper"); await button("Cancel").click();
    await button("Sign out").click(); await as(/^Robin/); await go("/office/requests", /office/);
    await button("Let Example Motor House contact me").click(); await page.getByLabel("Your name").fill("Robin Fiction"); await page.getByLabel("Email").fill("robin@example.invalid"); await accessible(page, "my requests"); await fits(page, "my requests");
    await button("Share my details").click(); await page.getByText("Example Motor House can now contact you").waitFor();
    await button("Post a request").click(); await accessible(page, "new request"); await fits(page, "new request");
    console.log("PASS buyer requests stay private, and the listing helper adds nothing");

    // A photo with a location hidden inside goes in. It must come out without it, and stay hidden until it's checked.
    await go("/drive/signature", /first sight/); await page.getByRole("link", { name: "Demo V12 Berlinetta" }).first().click();
    await page.getByAltText("Demo V12 Berlinetta, photo 1 of 3").waitFor(); await button("Next").click(); await page.getByAltText("Demo V12 Berlinetta, photo 2 of 3").waitFor();
    await accessible(page, "gallery"); await fits(page, "gallery");
    await go("/office", /office/); await button("Sign out").click(); await as(/^Example Motor House/);
    await button("Photos of Demo Executive L, 0 added").click(); await page.getByRole("heading", { name: "Photos of Demo Executive L" }).waitFor();
    const plain = await page.screenshot({ type: "jpeg" }), hidden = Buffer.from("Exif\0\0GPS 51.5007 -0.1246");
    const secret = Buffer.concat([plain.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, hidden.length + 2]), hidden, plain.subarray(2)]);
    assert.ok(secret.includes("GPS 51.5007"));
    await page.locator('input[type="file"]').setInputFiles([{ name: "front.jpg", mimeType: "image/jpeg", buffer: secret }, { name: "back.jpg", mimeType: "image/jpeg", buffer: plain }, { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<script>alert(1)</script>") }]);
    await page.getByText("Added 2 photos.", { exact: false }).waitFor(); await page.getByText("notes.jpg: That file can't be opened as a photo. Use a JPEG or PNG.").waitFor();
    const kept = Buffer.from((await page.getByAltText("Photo 1 of 2").getAttribute("src")).split(",")[1], "base64");
    assert.deepEqual([...kept.subarray(0, 2)], [0xff, 0xd8]); assert.ok(!kept.includes("GPS") && !kept.includes("Exif"), "hidden location data must be gone");
    await accessible(page, "photos"); await fits(page, "photos");
    if (process.env.LR_SHOT) await page.screenshot({ path: process.env.LR_SHOT.replace(".png", "-photos.png"), fullPage: true });
    const second = await page.getByAltText("Photo 2 of 2").getAttribute("src");
    await button("Make photo 2 the main photo").click(); await page.getByText("Main photo changed").waitFor();
    await page.waitForFunction(want => document.querySelector('img[alt="Photo 1 of 2"]')?.src === want, second);
    await button("Remove photo 2").click(); await page.getByText("Photo removed").waitFor(); await page.getByAltText("Photo 1 of 1").waitFor();
    await go("/drive/prestige", /./); await page.getByRole("link", { name: "Demo Executive L" }).first().click(); await page.getByText("Illustration, not the actual car").waitFor();
    console.log("PASS photos lose their hidden location, bad files are refused, and buyers wait for the check");
  }

  async function owner() {
    const page = await open();
    await page.exposeFunction("ownerCall", ownerCall);
    await page.goto(studio);
    await page.getByRole("heading", { name: "Nine experiences" }).waitFor();
    assert.equal(await page.getByRole("region", { name: "Experience figures" }).locator("tbody tr").count(), 9);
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
    await page.getByRole("heading", { name: "Photos to check (2)" }).waitFor(); await page.getByRole("button", { name: "Refuse photo 2 of Demo Executive L" }).click();
    await page.getByRole("heading", { name: "Photos to check (1)" }).waitFor(); await accessible(page, "owner photos"); await page.getByRole("button", { name: "Approve 1 photos of Demo Executive L" }).click();
    await page.getByRole("heading", { name: "Photos to check (0)" }).waitFor();
    await page.getByRole("heading", { name: "Supply and demand" }).waitFor();
    await page.getByText("Demo Business Exchange: no badge").click(); await page.getByRole("button", { name: "Give badge" }).click();
    assert.equal(await page.getByText("Demo Business Exchange now has a badge").count(), 0, "a badge needs every box ticked");
    const badge = page.locator("details[open]", { hasText: "Demo Business Exchange" });
    for (const box of await badge.getByRole("checkbox").all()) await box.check();
    await accessible(page, "owner badges"); await badge.getByRole("button", { name: "Give badge" }).click();
    await page.getByText("Demo Business Exchange now has a badge").waitFor();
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
