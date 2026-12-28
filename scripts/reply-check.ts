// Makes the enquiry check report: npm run reply-check -- data/checks/dealer.json
// Compares with other finished checks in the same folder, only where each dealer gave permission.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { MIN_DEALERS, benchmark, duration, reportHtml, runCheck, type ReplyCheck } from "../src/shared/replyCheck.ts";

const file = process.argv[2];
if (!file?.endsWith(".json")) { console.error("Usage: npm run reply-check -- data/checks/dealer.json"); process.exit(1); }
const path = resolve(file), folder = dirname(path);
const read = (name: string) => JSON.parse(readFileSync(name, "utf8")) as ReplyCheck;
const out = path.replace(/\.json$/, ".html");

try {
  const check = read(path);
  if (!check.fictional) {
    // This repository is public. Real results belong in the ignored data/ folder.
    try { for (const name of [path, out]) execFileSync("git", ["check-ignore", "-q", name], { cwd: folder, stdio: "ignore" }); }
    catch { throw new Error("Real dealers' results must stay in the private data/ folder, not in the public repository."); }
  }
  const now = new Date();
  const result = runCheck(check, now);
  const others = readdirSync(folder).filter(name => name.endsWith(".json")).flatMap(name => {
    try { const other = read(join(folder, name)); return Array.isArray(other.enquiries) && Array.isArray(other.hours) ? [other] : []; } catch { return []; }
  });
  const compare = benchmark(check, others, now);
  writeFileSync(out, reportHtml(check, result, compare));
  console.log(`Report saved: ${out}`);
  console.log(`Replied to ${result.replied} of 5. Typical first reply: ${duration(result.typical)}.`);
  console.log(compare ? `Compared with ${compare.dealers} other dealers.` : `No comparison: it needs ${MIN_DEALERS} other dealers who gave permission.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
