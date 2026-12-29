// Checks the public marketing site (site/) against the app's single source of truth and the launch checklist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { FEATURE_STATUS, READY_DIVISIONS } from "../src/shared/features.ts";
import { PLANS, DIVISIONS, TIERS, type Feature } from "../src/shared/plans.ts";

const SITE = join(import.meta.dirname, "..", "site");
const read = (f: string): string => readFileSync(join(SITE, f), "utf8").replace(/\r\n/g, "\n"); // Git may check out CRLF on Windows
const pages = readdirSync(SITE).filter((f) => f.endsWith(".html"));
const index = read("index.html");
/** The error page is never listed, shared or indexed. */
const listed = pages.filter((f) => f !== "404.html");

const LABELS: Record<string, Feature> = {
  "Enquiry dashboard": "enquiry_dashboard",
  "Lead capture": "lead_capture",
  "AI response drafts": "ai_response_drafts",
  "Lead status tracking": "lead_status_tracking",
  "Basic reports": "basic_reports",
  "CSV export": "csv_export",
  "Lead prioritisation": "lead_prioritisation",
  "Automated follow-ups": "automated_followups",
  "Appointment scheduling": "appointment_scheduling",
  "Advanced reports": "advanced_reports",
  "Custom templates": "custom_templates",
  "Advanced AI workflows": "advanced_ai_workflows",
  "Custom automation": "custom_automation",
  "Premium integrations": "premium_integrations",
  "Advanced analytics": "advanced_analytics",
  "Priority support": "priority_support",
  "Report branding": "report_branding",
  "Multi-client management": "multi_client",
  "Full white-label with a custom domain and no LeadRevive branding": "white_label",
};

const CADENCE = { monthly: "Monthly", fortnightly: "Fortnightly", weekly: "Weekly" } as const;

test("the site shows exactly the nine memberships, matching src/shared/plans.ts", () => {
  let shown = 0;
  for (const division of DIVISIONS) {
    const group = index.match(new RegExp(`<div class="plan-group" id="${division}-plans">([\\s\\S]*?)\\n      </div>\\n`))?.[1];
    assert.ok(group, `missing plan group for ${division}`);
    const cards = [...group.matchAll(/<article class="panel plan">([\s\S]*?)<\/article>/g)].map((m) => m[1]!);
    assert.equal(cards.length, 3, `${division} should show 3 plans`);
    const inherited = new Set<Feature>();
    TIERS.forEach((tier, i) => {
      const plan = PLANS.find((p) => p.division === division && p.tier === tier)!;
      const card = cards[i]!;
      const where = `${division} ${tier}`;
      assert.match(card, new RegExp(`<h4>${tier[0]!.toUpperCase()}${tier.slice(1)}</h4>`), where);
      assert.ok(card.includes(`£${plan.pricePencePerMonth / 100}<small>/month</small>`), `${where} price`);
      assert.ok(card.includes(`${plan.enquiriesPerMonth} enquiries per month`), `${where} allowance`);
      assert.ok(card.includes(`${CADENCE[plan.reviewCadence]} performance report`), `${where} report cadence`);
      if (plan.clientLimit === null) assert.ok(!card.includes("client accounts"), `${where} shows no client limit`);
      else assert.ok(card.includes(`Up to ${plan.clientLimit} client accounts`), `${where} client limit`);
      for (const li of card.matchAll(/<li>([^<]+)<\/li>/g)) {
        const feature = LABELS[li[1]!];
        assert.ok(feature, `${where}: unknown feature label "${li[1]}"`);
        inherited.add(feature);
      }
      assert.deepEqual([...inherited].sort(), [...plan.features].sort(), `${where} features`);
      shown++;
    });
  }
  assert.equal(shown, PLANS.length);
  assert.equal(PLANS.length, 9);
});

test("every feature that isn't built is under In development, and nothing built is", () => {
  let checked = 0;
  for (const [i, [, card]] of [...index.matchAll(/<article class="panel plan">([\s\S]*?)<\/article>/g)].entries()) {
    const ready = (READY_DIVISIONS as readonly string[]).includes(DIVISIONS[Math.floor(i / 3)]!);
    for (const [, kind, list] of card!.matchAll(/<ul class="list( proposed)?">([\s\S]*?)<\/ul>/g)) {
      for (const [, label] of list!.matchAll(/<li>([^<]+)<\/li>/g)) {
        assert.equal(!ready || FEATURE_STATUS[LABELS[label!]!].status === "planned", Boolean(kind), `card ${i}: ${label}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 40, "only checked " + checked);
});

test("the privacy notice matches docs/legal/facts.md on the points we got wrong before", () => {
  const notice = read("privacy.html");
  assert.ok(!/Resend[^<]*EU region/i.test(notice), "Resend stores data in the US");
  assert.match(notice, /Resend stores its records in the United States/);
  assert.match(notice, /acknowledge your complaint within 30 days/, "required since 19 June 2026");
  assert.ok(!/act on our instructions/.test(notice), "not true of a personal Gmail inbox");
});

test("every internal link and anchor resolves", () => {
  for (const page of pages) {
    const html = read(page);
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(href!)) continue;
      if (href!.startsWith("#")) assert.ok(ids.has(href!.slice(1)), `${page}: broken anchor ${href}`);
      else assert.ok(existsSync(join(SITE, href!.split("#")[0]!)), `${page}: missing file ${href}`);
    }
    for (const [, src] of html.matchAll(/src="([^":]+)"/g)) assert.ok(existsSync(join(SITE, src!)), `${page}: missing ${src}`);
  }
});

test("external links point only at our own domains or the ICO", () => {
  for (const page of pages) {
    for (const [, href] of read(page).matchAll(/href="(https?:[^"]+)"/g)) {
      assert.match(href!, /^https:\/\/(leadrevive\.uk|app\.leadrevive\.uk|ico\.org\.uk)\//, `${page}: ${href}`);
    }
  }
});

test("contact details use the business address, not a personal inbox", () => {
  for (const page of pages) {
    const html = read(page);
    assert.ok(!/gmail\.com/i.test(html), `${page} still shows a Gmail address`);
    assert.ok(html.includes("hello@leadrevive.uk"), `${page} should show hello@leadrevive.uk`);
  }
});

test("each page has search and social-sharing metadata", () => {
  for (const page of listed) {
    const html = read(page);
    for (const needle of [
      '<meta name="description"',
      '<link rel="canonical" href="https://leadrevive.uk/',
      '<meta property="og:title"',
      '<meta property="og:description"',
      '<meta property="og:url" content="https://leadrevive.uk/',
      '<meta property="og:image" content="https://leadrevive.uk/og-image.jpg"',
      '<meta name="twitter:card" content="summary_large_image"',
      '<link rel="icon"',
    ]) assert.ok(html.includes(needle), `${page} is missing ${needle}`);
  }
  for (const f of ["robots.txt", "sitemap.xml", "og-image.jpg", "favicon.svg"]) assert.ok(existsSync(join(SITE, f)), `missing ${f}`);
  assert.match(read("robots.txt"), /Sitemap: https:\/\/leadrevive\.uk\/sitemap\.xml/);
});

test("a wrong address gets a real error page that works from any folder", () => {
  const html = read("404.html");
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.ok(!read("sitemap.xml").includes("404"));
  for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.match(link!, /^(\/|https:|mailto:|#)/, `${link} would break at /a/b`);
});

test("every page links to the terms, privacy notice and contact page", () => {
  for (const page of pages) for (const target of ["terms", "privacy", "contact"]) {
    assert.match(read(page), new RegExp(`href="/?${target}\\.html"`), `${page} has no link to ${target}`);
  }
});

test("the terms and the offer page agree on what the customer is promised", () => {
  for (const promise of [/£149/, /Cancel before the first test enquiry goes out/, /within 10 working days of the last enquiry, you get your money back/,
    /within 60 days, we take the £149 off your first paid month/, /Nothing renews/]) {
    for (const page of ["terms.html", "enquiry-check.html"]) assert.match(read(page), promise, page);
  }
});

test("no secrets in anything that gets published", () => {
  const roots = [SITE, join(import.meta.dirname, "..", "app")];
  // Real key shapes only (the sb_publishable_ key in app/src/config.ts is public by design).
  const secret = /(sb_secret_|eyJhbGciOi[A-Za-z0-9_-]{10,}\.eyJ|re_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|postgres(ql)?:\/\/[^\s"']*:[^\s"'@]+@)/;
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.name === "node_modules" ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  for (const file of roots.flatMap(walk)) {
    if (!/\.(html|css|js|ts|tsx|json|txt|xml|svg)$|_headers$/.test(file)) continue;
    assert.ok(!secret.test(readFileSync(file, "utf8")), `possible secret in ${file}`);
  }
});

test("all proposed division links resolve to a specific group and each page has a unique canonical", () => {
  const catalog = read("sitemap.xml");
  for (const page of listed) {
    const html = read(page);
    const slug = page === "index.html" ? "" : page.replace(/\.html$/, "");
    const url = "https://leadrevive.uk/" + slug;
    assert.ok(html.includes('<link rel="canonical" href="' + url + '">'));
    assert.ok(catalog.includes("<loc>" + url + "</loc>"));
    for (const [, file, anchor] of html.matchAll(/href="([a-z]+\.html)#([^"]+)"/g)) {
      assert.ok(read(file!).includes('id="' + anchor + '"'), page + " has broken link to " + anchor);
    }
  }
});

test("the static site has no trackers, inline handlers, submitted forms or external scripts", () => {
  const headers = read("_headers");
  for (const directive of ["default-src 'none'", "connect-src 'none'", "script-src 'self'",
    "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) assert.ok(headers.includes(directive));
  for (const page of pages) {
    assert.doesNotMatch(read(page), /<form\b|\son\w+\s*=|\sstyle=|<script(?! src="[\w.-]+\.js")/i);
  }
  for (const name of readdirSync(SITE).filter(f => f.endsWith(".js"))) {
    assert.doesNotMatch(read(name), /innerHTML|sendBeacon|fetch\(|XMLHttpRequest|localStorage|document\.cookie/);
  }
});

test("the app policy permits the configured backend and local Wasm demo without general script eval", () => {
  const app = join(SITE, "..", "app");
  const headers = readFileSync(join(app, "public", "_headers"), "utf8");
  const endpoint = readFileSync(join(app, "src", "config.ts"), "utf8").match(/url: "(https:[^"]+)"/)?.[1];
  assert.ok(endpoint && headers.includes("connect-src 'self' " + endpoint + ";"));
  assert.match(headers, /script-src 'self' 'wasm-unsafe-eval';/);
  assert.doesNotMatch(headers, /'unsafe-eval'|'unsafe-inline'|\*\.supabase/);
  for (const h of ["frame-ancestors 'none'", "no-store", "noindex", "nosniff"]) assert.ok(headers.includes(h));
});

test("Drive calculator options match proposed plan fees plus the free first month", () => {
  const fees = [...index.matchAll(/<option value="(\d+)">/g)].map(m => Number(m[1]));
  assert.deepEqual(fees, [...PLANS.filter(p => p.division === "drive").map(p => p.pricePencePerMonth / 100), 0]);
  assert.match(index, /Starter · £10\/month/);
  assert.match(read("starter.html"), /free preview/i);
});

test("the website and app share one set of colours, and no page weighs too much", () => {
  for (const page of pages) assert.match(read(page), /tokens\.css[\s\S]*styles\.css/, page);
  const app = readFileSync(join(SITE, "..", "app", "src", "styles.css"), "utf8");
  assert.ok(app.startsWith('@import "../../site/tokens.css";'));
  for (const css of [app, read("styles.css")]) assert.doesNotMatch(css, /--(?:gold|obsidian|platinum|good|muted):/, "colours belong in tokens.css");
  for (const file of readdirSync(SITE).filter((f) => /\.(webp|png|jpg)$/.test(f))) {
    assert.ok(statSync(join(SITE, file)).size <= 160_000, file + " is over 160 KB");
  }
});

test("the homepage puts applications first and has a direct email fallback", () => {
  assert.doesNotMatch(index, /\?demo/);
  assert.match(index, /class="button" href="#pilot">Apply for access/);
  assert.match(index, /id="apply" href="mailto:hello@leadrevive\.uk\?subject=Drive%20pilot%20application/);
  assert.match(index, /href="mailto:hello@leadrevive\.uk">hello@leadrevive\.uk/);
  assert.match(index, /pilot uses fictional enquiries only/);
});

test("the public repository holds no personal email address", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: join(SITE, ".."), encoding: "utf8" }).split("\0").filter((f) => /\.(md|json|html|m?[jt]sx?|sql|ya?ml|css)$/.test(f));
  assert.ok(files.length > 50);
  for (const file of files) {
    if (!existsSync(join(SITE, "..", file))) continue;
    assert.doesNotMatch(readFileSync(join(SITE, "..", file), "utf8"), /[\w.+-]+@(?:gmail|googlemail|outlook|hotmail|icloud|yahoo)\.[a-z]/i, file);
  }
});
