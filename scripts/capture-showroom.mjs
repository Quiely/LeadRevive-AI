// Photographs the demo for the showroom page (site/drive.html). Fictional data only. Run after app:build when screens change:
//   LR_CHROMIUM="path to Chrome or Edge" node scripts/capture-showroom.mjs
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".webp": "image/webp", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = "dist/app" + (path === "/" ? "/index.html" : path);
    res.writeHead(200, { "Content-Type": mime[file.slice(file.lastIndexOf("."))] ?? "application/octet-stream" }).end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(ok => server.listen(0, "127.0.0.1", ok));
const browser = await chromium.launch({ executablePath: process.env.LR_CHROMIUM });
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 620 }, deviceScaleFactor: 1.5, reducedMotion: "reduce", locale: "en-GB" });
  const paint = await browser.newPage();
  const button = name => page.getByRole("button", { name });
  const save = async (name, target) => {
    await target.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 20));
    const png = (await page.screenshot()).toString("base64");
    const webp = await paint.evaluate(async src => {
      const image = new Image(); image.src = "data:image/png;base64," + src; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", .8).split(",")[1];
    }, png);
    await writeFile(`site/showroom-${name}.webp`, Buffer.from(webp, "base64"));
    console.log(name, Math.round(webp.length * .75 / 1000) + " KB");
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/?demo`);
  await button(/Sam Owner/).click({ timeout: 60000 });
  await button(/Quinn Fiction/).waitFor();
  await save("inbox", page.getByRole("heading", { name: "Leads inbox" }));
  await button("Buyers").click();
  await page.getByText(/GT Coup/).first().waitFor();
  await save("buyers", page.locator("h1"));
  await button(/Leads inbox/).click();
  await button("Report").click();
  await page.getByText("Loading performance report", { exact: false }).waitFor({ state: "hidden" });
  await page.locator(".report").waitFor();
  await save("report", page.locator("h1").filter({ visible: true }).first());
  await button(/Leads inbox/).click();
  await button(/Quinn Fiction/).click();
  await page.getByText("Reply and offer a time to see the car").waitFor();
  await page.getByText(/Strong buying signals/).click();
  await save("insight", page.getByText("Reply and offer a time to see the car"));
  await button("Draft a reply").click();
  await page.getByRole("textbox", { name: "Reply", exact: true }).waitFor();
  await page.waitForTimeout(300); // the page scrolls to the draft
  await save("reply", page.locator("#reply-panel"));
} finally {
  await browser.close();
  server.close();
}
