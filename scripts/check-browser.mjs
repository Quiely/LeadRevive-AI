import { checkOwnerView } from "./check-owner-view.mjs";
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
  const origins = new Set([site, app]);
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (origins.has(url.origin) || ["blob:", "data:"].includes(url.protocol)) return route.continue();
    errors.push("Unexpected connection to " + url.origin);
    return route.abort();
  });
  page.setDefaultTimeout(15000);
  const button = name => page.getByRole("button", { name, exact: typeof name === "string" });
  const checkWidths = async (name, restore = 390) => {
    for (const width of [320, 360, 390, 600, 768, 970, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " at " + width);
    }
    await page.setViewportSize({ width: restore, height: 850 });
  };
  const accessibility = async name => {
    await page.evaluate(axe.source);
    const violations = await page.evaluate(async () => (await window.axe.run({
      runOnly: ["wcag2a","wcag2aa","wcag21aa"] })).violations.map(v => [v.id, v.nodes.map(n => [n.target,n.failureSummary])]));
    assert.deepEqual(violations, [], name);
  };
  const pages = (await readdir("site")).filter(x => x.endsWith(".html"));
  for (const path of pages) {
    await page.goto(site + "/" + path);
    await page.evaluate(() => document.fonts.ready);
    await checkWidths(path, 1440);
    // Axe reports identical text and background colours as "needs review", not as a failure.
    assert.deepEqual(await page.locator("a.button").evaluateAll(all => all.filter(el => {
      const s = getComputedStyle(el); return s.color === s.backgroundColor; }).map(el => el.innerText)), [], path + " unreadable buttons");
    await accessibility(path);
    await page.setViewportSize({ width: 360, height: 850 });
    await accessibility(path + " mobile");
  }
  console.log("PASS", pages.length, "marketing pages at 8 widths with desktop and mobile accessibility checks");
  const basic = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 360, height: 850 } });
  await basic.route("**/*", route => new URL(route.request().url()).origin === site ? route.continue() : route.abort());
  await basic.goto(site);
  assert.equal(await basic.locator(".plan:visible").count(), 9);
  assert.equal(await basic.locator("#apply").isVisible(), true);
  assert.match(await basic.locator("#apply").getAttribute("href"), /^mailto:hello@leadrevive\.uk/);
  assert.equal(await basic.locator("#application").isVisible(), false);
  await basic.goto(site + "/drive.html");
  assert.equal(await basic.locator("#stops article:visible").count(), 5);
  assert.equal(await basic.locator(".tour-stops").isVisible(), false);
  await basic.close();
  console.log("PASS pricing and email application without JavaScript");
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
  assert.match(await page.locator("#pilot-fit").innerText(), /exceeds.*100.*Growth/);
  await page.locator("#draft-preview summary").click();
  const emailText = email.searchParams.get("body").replaceAll("\r\n", "\n");
  assert.equal(await page.locator("#draft-body").inputValue(), emailText);
  // Mock both clipboard paths without changing the operating system clipboard.
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async text => { window.copiedText = text; } }, configurable: true,
  }));
  await button("Copy email text").click();
  assert.equal(await page.evaluate(() => window.copiedText), emailText);
  await page.selectOption("#volume", "Up to 100");
  await page.selectOption("#priority", "Reporting");
  assert.equal(await page.locator("#pilot-fit").innerText(), "");
  assert.equal(await page.locator("#copy-status").innerText(), "");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await button("Copy email text").click();
  await page.getByText(/text is selected/).waitFor();
  assert.equal(await page.locator("#draft-body").evaluate(el =>
    el.selectionStart === 0 && el.selectionEnd === el.value.length), true);
  await checkWidths("Webmail application");
  await accessibility("Open application");
  await button(/Casey Sample/).press("Enter");
  await page.getByText("Pick up the conversation.").waitFor();
  await button(/Morgan Fiction/).click();
  assert.equal(await page.locator("#desk-detail article:visible").count(), 1);
  assert.match(await page.locator("#desk-detail").innerText(), /11 am/);
  await page.getByRole("link", {name: "Model the Pro fee"}).click();
  assert.equal(await page.locator("#net").innerText(), "£501");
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
  await page.goto(site + "/drive.html");
  for (const [stop, heading] of [["The results", /replies achieved/], ["Who to call first", /ring first/]]) {
    await button(stop).click();
    assert.equal(await page.locator("#stops article:visible").count(), 1);
    assert.match(await page.locator("#stops h2:visible").innerText(), heading);
    assert.equal(await button(stop).getAttribute("aria-pressed"), "true");
    await page.waitForFunction(() => [...document.querySelectorAll("#stops article:not([hidden]) img")].every(i => i.complete && i.naturalWidth));
  }
  await page.goto(site + "/starter.html");
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  assert.equal(await page.locator("#ticked").innerText(), "5 of 5 complete");
  await button("Start a new check").click();
  assert.equal(await page.locator("#ticked").innerText(), "0 of 5 complete");
  console.log("PASS interactive preview, scenario download, plan keyboard navigation and toolkit");

  await page.goto(app);
  await button("Email me a sign-in link").waitFor();
  assert.equal(await button("Start walkthrough").count(), 0);
  await checkWidths("Sign-in");
  await accessibility("Sign-in");
  await page.goto(app + "/?demo");
  await button(/Sam Owner/).waitFor({ timeout: 60000 });
  await checkWidths("Demo entrance");
  await accessibility("Demo entrance");
  await button(/Sam Owner/).click();
  await button(/Quinn Fiction/).waitFor();
  await checkWidths("Dealer inbox");
  await accessibility("Dealer inbox");
  const firstRow = await page.locator(".lead-row").first().boundingBox();
  assert.ok(firstRow && firstRow.y + 36 <= 850, "First buyer visible at 390 × 850");
  const confirmLeave = async (trigger, discard) => {
    const dialog = page.waitForEvent("dialog").then(async d => {
      const message = d.message();
      if (discard) await d.accept(); else await d.dismiss();
      return message;
    });
    await trigger.click();
    assert.match(await dialog, /unsaved changes/);
  };
  await button("Help").click();
  await page.getByText("Does LeadRevive send messages for me?").click();
  await page.getByText("This is the demo.", { exact: false }).waitFor();
  await page.getByText("You haven't asked us anything yet.").waitFor();
  await page.getByLabel("Your message").fill("How do I add a colleague?");
  await confirmLeave(button("Sign out"), false);
  await button("Try it").click();
  await page.getByText("Waiting for a reply").waitFor();
  await page.getByText("Saved in this demo only.").waitFor();
  assert.equal(await page.getByLabel("Your message").inputValue(), "");
  await page.reload(); // the demo set-up saves once at the end, so prove later work is saved too
  await button("Help").click();
  await page.getByText("How do I add a colleague?").waitFor();
  await checkWidths("Help");
  await accessibility("Help");
  await button(/Leads inbox/).click();
  await button("Lead insight").click();
  await page.getByText(/Not enough results yet\. It needs at least 10 sales/).waitFor();
  await page.getByText("No forecast yet.", { exact: false }).waitFor();
  await checkWidths("Lead insight");
  await accessibility("Lead insight");
  await button(/Quinn Fiction/).click();
  await page.getByText("Reply and offer a time to see the car").waitFor();
  await page.getByText(/Strong buying signals · 55 points/).click();
  await page.getByText("Asks if it's still for sale").waitFor();
  await checkWidths("Suggested next step");
  await accessibility("Suggested next step");
  await button(/Leads inbox/).click();
  await button("New enquiry").click();
  await page.locator("input[name=name]:visible").fill("Fictional buyer");
  await confirmLeave(button("Sign out"), false);
  assert.equal(await page.locator("input[name=name]:visible").inputValue(), "Fictional buyer");
  await confirmLeave(button("Cancel"), true);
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
  const unanswered = page.getByRole("group", {name:"Reason for attention"}).getByRole("button", {name:/No reply yet/});
  await unanswered.click();
  await button(/Quinn Fiction/).waitFor();
  assert.equal(await unanswered.getAttribute("aria-pressed"), "true");
  assert.equal(await button(/Riley Demo/).count(), 0);
  await button("Refresh inbox").click();
  await button(/Quinn Fiction/).waitFor();
  assert.equal(await unanswered.getAttribute("aria-pressed"), "true");
  await checkWidths("Filtered queue");
  await accessibility("Filtered queue");
  await button(/Quinn Fiction/).click();
  await page.getByRole("link", {name:"Messages"}).click();
  await button("Draft a reply").click();
  await page.getByText(/Template draft\. AI drafting/).waitFor();
  const reply = page.getByRole("textbox", { name: "Reply", exact: true });
  const initial = await reply.inputValue();
  await reply.fill("Personal draft");
  await confirmLeave(button("View results"), false);
  assert.equal(await reply.inputValue(), "Personal draft");
  await reply.fill(initial);
  const note = page.getByRole("textbox", { name: /Note .optional/ });
  await note.fill("Fictional note");
  await confirmLeave(button("View results"), false);
  await note.fill("");
  await checkWidths("Draft and contact log");
  await accessibility("Draft and contact log");
  await button("View results").click();
  await button("Print report").waitFor();
  assert.match(await page.getByRole("link", { name:"Request pilot details" }).getAttribute("href"),
    /^mailto:hello@leadrevive\.uk\?subject=Drive%20demo%20pilot%20request$/);
  await checkWidths("Performance report");
  await accessibility("Performance report");
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator(".report h1").isVisible(), true);
  assert.equal(await page.locator(".report-ident strong").innerText(), "Fictional data · Drive Growth");
  assert.equal(await page.locator(".drive-guide, .topbar, .report-controls").filter({visible: true}).count(), 0);
  await page.emulateMedia({ media: "screen" });
  await button("End walkthrough").click();
  await button("Sign out").click();
  await button(/Sam Owner/).waitFor();
  console.log("PASS email sign-in screen, isolated mobile dealer tour, lead insight, draft, report, pilot link and sign-out");
  await checkOwnerView({ page, preview, button, accessibility, checkWidths, origins, errors });
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  for (const server of servers) server.close();
}
