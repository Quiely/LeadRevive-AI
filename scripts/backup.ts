// Free, encrypted copy of the hosted database, proven by restoring it on this computer every time.
//   npm run backup                              take a backup and test it
//   npm run backup -- check <file>              test an existing file
//   npm run backup -- restore <file> <project> [region]  put it into a NEW, EMPTY Supabase project that has the migrations
// The database password and the passphrase are typed here, hidden, and never saved, logged or passed as arguments.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { SUPABASE } from "../app/src/config.ts";
import { freshDb } from "../tests/db/harness.ts";
import { open, rehearse, restoreInto, seal, takeBackup, type Backup } from "./backup-lib.ts";

const REGION = "eu-central-1"; // Frankfurt, where the live project is
const FOLDER = fileURLToPath(new URL("../data/backups/", import.meta.url));
// Supabase signs its database certificates itself. This is its root, matched against the copy in github.com/supabase/cli.
const CA = readFileSync(new URL("supabase-root-ca.pem", import.meta.url), "utf8");
for (const name of Object.keys(process.env)) if (name.startsWith("PG")) delete process.env[name];

function askHidden(label: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) throw new Error("Run this in a terminal window, so what you type stays hidden");
  process.stdout.write(label);
  return new Promise((resolve, reject) => {
    let text = "";
    const finish = (error?: Error) => {
      input.setRawMode(false);
      input.pause();
      input.off("data", onData);
      process.stdout.write("\n");
      if (error) reject(error); else resolve(text);
    };
    const onData = (chunk: Buffer) => {
      for (const c of chunk.toString("utf8")) {
        if (c === "\r" || c === "\n") return finish();
        if (c === "\u0003") return finish(new Error("Stopped. Nothing was changed."));
        if (c === "\u007f" || c === "\b") text = [...text].slice(0, -1).join("");
        else if (c >= " ") text += c;
      }
    };
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

/** Finds which of Supabase's shared connection points serves this project, without sending a password. */
async function findHost(project: string, region: string): Promise<string> {
  for (const n of [0, 1]) {
    const host = `aws-${n}-${region}.pooler.supabase.com`;
    let asked = false;
    const probe = new Client({ ...settings(host, project), password: () => { asked = true; throw new Error("probe only"); } });
    probe.on("error", () => {});
    await probe.connect().catch(() => {});
    await probe.end().catch(() => {});
    if (asked) return host;
  }
  throw new Error(`Couldn't find project ${project} in ${region}. Is it paused? Check the Supabase dashboard, then try again.`);
}
const settings = (host: string, project: string) => ({ host, port: 5432, user: `postgres.${project}`, database: "postgres",
  ssl: { ca: CA, rejectUnauthorized: true, servername: host }, connectionTimeoutMillis: 15_000, statement_timeout: 120_000 });

async function withDatabase<T>(project: string, work: (db: Client) => Promise<T>, region = REGION): Promise<T> {
  const host = await findHost(project, region);
  const db = new Client({ ...settings(host, project), password: await askHidden(`Database password for ${project} (hidden): `) });
  await db.connect();
  try { return await work(db); } finally { await db.end(); }
}

function describe(backup: Backup) {
  for (const t of backup.tables) if (t.rows.length) console.log(`  ${t.name.padEnd(30)} ${t.rows.length}`);
  if (backup.photos) console.log(`WARNING: ${backup.photos} uploaded photos are NOT in this backup. Only their records are.`);
}

async function prove(path: string, passphrase: string) {
  const backup = await open(readFileSync(path), passphrase);
  const report = await rehearse(backup, freshDb);
  describe(backup);
  console.log(`PASS ${report.rows} rows restored into a practice database and matched exactly.`);
  if (report.skipped.length) console.log(`Saved but not practised: ${report.skipped.join(", ")} (only a real Supabase project has these).`);
}

async function main() {
  const [action = "take", file, project, region = REGION] = process.argv.slice(2);
  if (action === "take") {
    const live = new URL(SUPABASE.url).hostname.split(".")[0]!;
    const backup = await withDatabase(live, takeBackup);
    console.log("Copied. Now choose a passphrase. Without it the backup can't be opened by anyone, including you.");
    const passphrase = await askHidden("Passphrase, at least 12 characters (hidden): ");
    if (passphrase !== await askHidden("Same passphrase again: ")) throw new Error("Those didn't match. Nothing was saved.");
    mkdirSync(FOLDER, { recursive: true });
    const path = join(FOLDER, `leadrevive-${backup.takenAt.slice(0, 16).replace(":", "")}.lrbackup`);
    writeFileSync(path, await seal(backup, passphrase), { flag: "wx" });
    await prove(path, passphrase);
    console.log(`Saved data/backups/${basename(path)}`);
  } else if (action === "check" && file) {
    await prove(file, await askHidden("Passphrase (hidden): "));
  } else if (action === "restore" && file && /^[a-z]{20}$/.test(project ?? "") && /^[a-z]+-[a-z]+-\d$/.test(region)) {
    const backup = await open(readFileSync(file), await askHidden("Passphrase (hidden): "));
    const report = await withDatabase(project!, (db) => restoreInto(db, backup), region);
    console.log(`PASS ${report.rows} rows restored into ${project} and matched exactly.`);
  } else {
    throw new Error("Use: npm run backup | npm run backup -- check <file> | npm run backup -- restore <file> <project ref> [region]");
  }
}

main().catch((error: Error) => { console.error("FAIL " + error.message); process.exitCode = 1; });
