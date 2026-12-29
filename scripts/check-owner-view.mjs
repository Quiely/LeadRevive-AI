// Only called by check-browser. Bundle a separate UI harness in a temp folder.
// Neither the app's production entry nor the Pages output includes these fixtures.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";

export async function checkOwnerView({ page, preview, button, accessibility, checkWidths, origins, errors }) {
  const outDir = await mkdtemp(join(tmpdir(), "lr-owner-"));
  try {
    await build({ configFile: false, root: resolve("tests/browser/owner"), publicDir: resolve("app/public"),
      logLevel: "error", plugins: [react()], build: { outDir, emptyOutDir: true } });
    const owner = await preview(outDir);
    origins.add(owner);
    await page.goto(owner + "/?nonowner");
    await page.locator(".auth-setup").waitFor();
    assert.equal(await button("Your business").count(), 0);
    await page.goto(owner);
    await button("Your business").click();
    await button("Set up authenticator").click();
    await page.getByAltText("Authenticator setup code").waitFor();
    await checkWidths("Owner setup");
    await button("Close").click();
    await button("Your business").click();
    await button("Set up authenticator").click();
    const enter = async code => {
      await page.getByLabel("Six-digit authenticator code").fill(code);
      await button("Verify and continue").click();
    };
    await enter("999999");
    await page.getByText(/Code not accepted/).waitFor();
    assert.equal(await page.evaluate(() => window.ownerFixture.reads), 0);
    await enter("012345");
    await page.getByText("What to do next").waitFor();
    await page.getByText("Do 1 sales action due today or earlier").waitFor();
    await page.getByText("0 of 10", { exact: true }).waitFor();
    for (const item of await page.locator(".owner-dashboard summary").all()) await item.click();
    await checkWidths("Company view");
    await accessibility("Company view");
    await button("Open sales").click();
    await page.getByRole("heading", { name: "Businesses" }).waitFor();
    await button("Dealers").click();
    const dealer = page.getByRole("row").filter({hasText: "Example Motors"});
    await dealer.waitFor();
    await checkWidths("Private dashboard");
    await accessibility("Private dashboard on mobile");
    await page.setViewportSize({ width: 1280, height: 850 });
    await accessibility("Private dashboard on desktop");
    const totals = page.locator(".owner-figures");
    assert.match(await totals.innerText(), /£299/);
    assert.doesNotMatch(await totals.innerText(), /£598/);
    await page.getByLabel("Show accounts").selectOption("usage");
    assert.equal(await page.getByText("Fictional Garage").count(), 0);
    await page.getByLabel("Search dealers").fill("garage");
    await page.getByText("No dealers match these filters.").waitFor();
    await button("Clear filters").click();
    page.once("dialog", d => d.dismiss());
    await dealer.getByRole("button").click();
    assert.equal(await page.evaluate(() => window.ownerFixture.writes), 0);
    page.once("dialog", d => d.accept());
    await dealer.getByRole("button").click();
    await page.getByText(/Test businesses \(2\)/).waitFor();
    assert.equal(await page.evaluate(() => window.ownerFixture.writes), 1);
    assert.match(await totals.innerText(), /£0/);
    await button("Sales").click();
    await page.getByText("Needs 5 decided offers (0 so far)").waitFor();
    assert.match(await totals.innerText(), /£149/);
    await button(/Fictional Prestige/).click();
    await page.locator('select[name=channel]').selectOption("phone");
    await button("Save contact").click();
    await page.getByText(/don't cold call/).waitFor();
    await page.locator('select[name=channel]').selectOption("email");
    await button("Save contact").click();
    await page.getByText(/You contacted them · Email/).waitFor();
    await page.getByLabel("Import a CSV list").setInputFiles({ name: "list.csv", mimeType: "text/csv",
      buffer: Buffer.from('business,town\n"Second, Sample",Leeds\n,York\n') });
    await page.getByText("1 added. Line 3 has no business name.").waitFor();
    await button("Edit").click();
    await checkWidths("Sales pipeline", 1280);
    await accessibility("Sales pipeline on desktop");
    await page.setViewportSize({ width: 390, height: 850 });
    await accessibility("Sales pipeline on mobile");
    await button("Cancel").click();
    page.once("dialog", d => d.accept());
    await button("They said no thanks").click();
    await page.getByText(/Asked not to be contacted/).waitFor();
    assert.equal(await button("Save contact").count(), 0);
    await button("Support").click();
    await page.getByText("1 waiting").waitFor();
    await checkWidths("Support inbox");
    await accessibility("Support inbox");
    await page.getByLabel("Reply").fill("Reply to this email and we'll add them.");
    await button("Send reply").click();
    await page.getByText("Nobody is waiting for a reply.").waitFor();
    await page.getByLabel("What fixed it?").fill("PR 12");
    await button("Mark as fixed").click();
    await page.getByText("No problems reported.").waitFor();
    // Before the database update is applied, the studio says so instead of showing zero.
    await page.evaluate(() => { window.ownerFixture.supportOff = true; });
    await button("Company").click();
    await page.getByText("Not switched on").first().waitFor();
    await button("Support").click();
    await page.getByText("This part isn't switched on yet.").waitFor();
    // A screen that crashes must explain itself, report once and leave the rest of the app working.
    await page.evaluate(() => { window.ownerFixture.supportOff = false; window.ownerFixture.breakSupport = true; });
    await button("Dealers").click();
    const beforeCrash = errors.length;
    await button("Support").click();
    await page.getByText("This page stopped working").waitFor();
    await accessibility("Crash message");
    await button("Reload").waitFor();
    const reports = await page.evaluate(() => window.ownerFixture.reports);
    assert.deepEqual(reports.map(r => r.slice(0, 2)), [["crash", "studio"]]);
    assert.match(reports[0][2], /^TypeError: /);
    const expected = errors.splice(beforeCrash);
    assert.ok(expected.length > 0 && expected.every(e => /TypeError|Cannot read|error boundary/i.test(e)), expected.join("\n"));
    await button("Sign out").waitFor();
    await button("Reload").click();
    await button("Your business").click();
    await button("Set up authenticator").click();
    await enter("012345");
    await button("Dealers").click();
    await totals.waitFor();
    // Simulate a hidden page and loss of assurance. Stale data must not be remounted.
    await page.evaluate(() => {
      window.ownerFixture.verified = false;
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await button("Resume dashboard").waitFor();
    await page.evaluate(() => { delete document.hidden; });
    assert.equal(await totals.count(), 0);
    const before = await page.evaluate(() => window.ownerFixture.reads);
    await button("Resume dashboard").click();
    await page.getByLabel("Six-digit authenticator code").waitFor();
    assert.equal(await page.evaluate(() => window.ownerFixture.reads), before);
    await enter("012345");
    await button("Dealers").click();
    await totals.waitFor();
    await page.evaluate(() => { window.ownerFixture.refused = true; });
    await button("Refresh").click();
    await page.getByText("Access refused for this fixture").waitFor();
    assert.equal(await totals.count(), 0);
    await button("Sign out").click();
    await button("Email me a sign-in link").waitFor();
    console.log("PASS simulated owner setup, challenge, company view, account filters, test exclusion, sales pipeline, support inbox, crash recovery, resume, denied refresh and sign-out");
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}
