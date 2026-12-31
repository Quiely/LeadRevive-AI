// Runs after app:build. Stops a release that is unsafe to publish or has quietly become much bigger.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";

const DIR = "dist/app/assets/";
// Compressed KB. Raise one deliberately, in the same PR as the reason.
const LIMITS = { "index.js": 45, "preload-helper.js": 80, "market.js": 20, "localBackend.js": 215, "supabaseBackend.js": 75, "OwnerDashboard.js": 18, "index.css": 10, "market.css": 8 }; // preload-helper holds React, shared by both pages. localBackend is the demo only: it carries every migration (215 since staff invites)
const names = readdirSync(DIR);
assert.ok(!names.some(n => n.endsWith(".map")), "Source maps must not be published");
const secret = /sb_secret_[A-Za-z0-9]{8,}|service_role["'\s:]+eyJ|re_[A-Za-z0-9]{20,}|sk_(?:live|test)_[A-Za-z0-9]{8,}|sk-[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|postgres(?:ql)?:\/\/[^\s"']*:[^\s"'@]+@/;
for (const name of names.filter(n => /\.(js|css)$/.test(n))) {
  assert.ok(!secret.test(readFileSync(DIR + name, "utf8")), "Possible secret in " + name);
}
for (const [label, limit] of Object.entries(LIMITS)) {
  const [stem, type] = label.split(".");
  const found = names.filter(n => n.startsWith(stem + "-") && n.endsWith("." + type));
  assert.ok(found.length, "Missing " + label);
  const kb = Math.max(...found.map(n => gzipSync(readFileSync(DIR + n)).length)) / 1000;
  assert.ok(kb <= limit, `${label} is ${kb.toFixed(1)} KB compressed; the limit is ${limit}`);
  console.log(`${label}: ${kb.toFixed(1)} of ${limit} KB`);
}
console.log("PASS bundle size, no source maps, no secrets");
