// Optional browser release check. These servers expose only the two static build directories.
// Block any request to a real service, including sessions, production APIs or email.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright-core";
import axe from "axe-core";

const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2",
  ".webp": "image/webp", ".wasm": "application/wasm", ".data": "application/octet-stream" };
const servers = [];
async function preview(directory) {
  const root = resolve(directory);
  const lines = (await readFile(resolve(root,"_headers"), "utf8")).trim().split(/\r?\n/);
  assert.equal(lines.shift(), "/*");
  const headers = Object.fromEntries(lines.map(line => {
    const colon = line.indexOf(":");
    assert.ok(colon > 0);
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
  }));
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const path = resolve(root, "." + (url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname)));
      if (!path.startsWith(root + sep) || !mime[extname(path)]) throw new Error("File unavailable");
      const body = await readFile(path);
      res.writeHead(200, { ...headers, "Content-Type": mime[extname(path)] }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  servers.push(server);
  return "http://127.0.0.1:" + server.address().port;
}

let browser;
try {
  const site = await preview("site"), app = await preview("dist/app");
  browser = await chromium.launch(process.env.LR_CHROMIUM ? { executablePath: process.env.LR_CHROMIUM } : { channel: "chrome" });
  const page = await browser.newPage({ reducedMotion: "reduce", locale: "en-GB" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 180)); });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === site || url.origin === app || ["blob:", "data:"].includes(url.protocol)) return route.continue();
    errors.push("Unexpected connection to " + url.origin);
    return route.abort();
  });
  page.setDefaultTimeout(15000);
  const button = name => page.getByRole("button", { name, exact: typeof name === "string" });
  const pages = (await readdir("site")).filter(x => x.endsWith(".html"));
  for (const path of pages) {
    await page.goto(site + "/" + path);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390, 600, 768, 970, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + " at " + width);
    }
    await page.evaluate(axe.source);
    const failures = await page.evaluate(async () => (await window.axe.run({
      runOnly: ["wcag2a","wcag2aa","wcag21aa"] })).violations.map(v => [v.id, v.nodes.map(n => n.target)]));
    assert.deepEqual(failures, [], path);
  }
  console.log("PASS", pages.length, "marketing pages at 8 widths and desktop accessibility checks");
  // Serve this sample alias entirely from the local release folder.
  const alias = "https://review-1.leadrevive-site.pages.dev";
  await page.route(alias + "/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const response = await page.request.get(site + path, { maxRedirects: 0 });
    await route.fulfill({ response });
  });
  for (const path of ["/", "/drive.html"]) {
    await page.goto(alias + path);
    const demos = page.locator('a[href="https://review-1.leadrevive-app.pages.dev/?demo"]');
    assert.equal(await demos.count(), path === "/" ? 0 : 1);
    assert.equal(await page.locator('a[href="https://app.leadrevive.uk/"]').count(), 1);
  }
  console.log("PASS branch previews use their matching demo and leave sign-in alone");
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto(site);
  await page.locator(".hero a[href='#pilot']").click();
  await page.selectOption("#volume", "101–300");
  await page.selectOption("#priority", "Callback reminders");
  const email = new URL(await page.locator("#apply").getAttribute("href"));
  assert.equal(email.protocol, "mailto:");
  assert.equal(email.pathname, "hello@leadrevive.uk");
  assert.match(email.searchParams.get("body"), /101–300\r\nPriority: Callback reminders/);
  await page.goto(site);
  for (const label of ["Template", "Reminder", "New enquiry"]) {
    await page.locator("#sample-next").click();
    assert.ok((await page.locator("#sample-label").innerText()).includes(label));
  }
  assert.equal(await page.locator("#net").innerText(), "£1,201");
  await page.locator("#missed").fill("-1");
  assert.ok(await page.locator("#save-estimate").isDisabled());
  await page.locator("#missed").fill("0");
  assert.equal(await page.locator("#net").innerText(), "-£299");
  await button("Reset").click();
  const [download] = await Promise.all([page.waitForEvent("download"), button("Save scenario").click()]);
  assert.match(await readFile(await download.path(), "utf8"), /£1,201/);
  await page.locator("#drive-tab").press("ArrowLeft");
  assert.ok(await page.locator("#partners-plans").isVisible());
  await page.goto(site + "/starter.html");
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  assert.equal(await page.locator("#ticked").innerText(), "5 of 5 complete");
  await button("Start a new check").click();
  assert.equal(await page.locator("#ticked").innerText(), "0 of 5 complete");
  console.log("PASS interactive preview, scenario download, plan keyboard navigation and toolkit");

  await page.goto(app);
  await button("Email me a sign-in link").waitFor();
  assert.equal(await button("Start walkthrough").count(), 0);
  await page.goto(app + "/?demo");
  await button(/Sam Owner/).click({ timeout: 45000 });
  await button(/Quinn Fiction/).waitFor();
  // Observe DOM mutations, including the brief interval before an effect sets loading=true.
  await page.evaluate(() => {
    window.staleResult = false;
    const summary = document.querySelector("#inbox-results");
    new MutationObserver(() => {
      if (/Needs attention.*6 leads/.test(summary.textContent)) window.staleResult = true;
    }).observe(summary, { childList: true, subtree: true, characterData: true });
  });
  await button("Start walkthrough").click();
  await page.locator(".list-summary strong").filter({ hasText: /Needs attention/ }).waitFor();
  assert.equal(await page.evaluate(() => window.staleResult), false);
  await button(/Quinn Fiction/).click();
  await page.getByRole("link", {name:"Messages"}).click();
  await button("Draft a reply").click();
  await page.getByText(/Template draft\. AI drafting/).waitFor();
  await button("View results").click();
  await button("Print report").waitFor();
  assert.match(await page.getByRole("link", { name:"Request pilot details" }).getAttribute("href"),
    /^mailto:hello@leadrevive\.uk\?subject=Drive%20demo%20pilot%20request$/);
  await button("End walkthrough").click();
  await button("Sign out").click();
  await button(/Sam Owner/).waitFor();
  assert.deepEqual(errors, []);
  console.log("PASS email sign-in screen, isolated mobile dealer tour, draft, report, pilot link and sign-out");
} finally {
  await browser?.close();
  for (const server of servers) server.close();
}
