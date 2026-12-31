// Backup and restore of the database's rows. The structure comes from supabase/migrations, so a restore is
// "build a database from this repository, then put the rows back". Works on hosted Supabase (pg) and PGlite.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

export interface Queryable { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }
export interface TableCopy { name: string; columns: string[]; rows: string[]; digest: string }
export interface Backup { version: 1; takenAt: string; photos: number; tables: TableCopy[] }
export interface RestoreReport { rows: number; skipped: string[] }

/** Filled in by the migrations themselves, so finding rows here doesn't mean the database is in use. */
const REFERENCE = ["private.market_experiences", "private.market_fields", "private.market_memberships", "public.plan_features", "public.plans"];

const quote = (name: string) => name.split(".").map((part) => '"' + part.replaceAll('"', '""') + '"').join(".");
const digest = (rows: string[]) => createHash("sha256").update(JSON.stringify([...rows].sort())).digest("hex");

/** Everything in the app's schemas, plus who can sign in. Sessions and authenticator secrets are left out:
 *  after a restore people sign in again. Calculated columns are left for the database to work out. */
const TABLES = `
  select n.nspname || '.' || c.relname as name, array_agg(a.attname::text order by a.attnum) as columns
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
   where c.relkind = 'r' and (n.nspname in ('public', 'private')
      or (n.nspname = 'auth' and c.relname in ('users', 'identities')))
   group by 1 order by 1`;

/** Each row as JSON text, so big numbers and accents survive untouched. */
async function readRows(db: Queryable, name: string, columns: string[]): Promise<string[]> {
  return (await db.query(`select row_to_json(r)::text as j from (select ${columns.map(quote).join(", ")} from ${quote(name)}) r`)).rows.map((r) => r.j);
}

async function inTransaction<T>(db: Queryable, start: string, work: () => Promise<T>): Promise<T> {
  await db.query(start);
  try {
    await db.query("set local timezone = 'UTC'");
    // If access rules would hide rows from this account, fail instead of saving part of a table.
    await db.query("set local row_security = off");
    const result = await work();
    await db.query("commit");
    return result;
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

/** One consistent moment across every table. Read only. */
export function takeBackup(db: Queryable): Promise<Backup> {
  return inTransaction(db, "begin isolation level repeatable read read only", async () => {
    const tables: TableCopy[] = [];
    for (const { name, columns } of (await db.query(TABLES)).rows) {
      const rows = await readRows(db, name, columns);
      tables.push({ name, columns, rows, digest: digest(rows) });
    }
    const hasPhotos = (await db.query("select to_regclass('storage.objects') is not null as yes")).rows[0].yes;
    const photos = hasPhotos ? (await db.query("select count(*)::int as n from storage.objects")).rows[0].n : 0;
    return { version: 1, takenAt: new Date().toISOString(), photos, tables };
  });
}

/** Puts the rows back into an empty database built from the migrations, then checks every table matches. */
export function restoreInto(db: Queryable, backup: Backup, options: { rehearsal?: boolean } = {}): Promise<RestoreReport> {
  return inTransaction(db, "begin", async () => {
    const here = new Map<string, string[]>((await db.query(TABLES)).rows.map((t) => [t.name, t.columns]));
    for (const name of here.keys()) {
      if (!REFERENCE.includes(name) && (await db.query(`select 1 from ${quote(name)} limit 1`)).rows.length) {
        throw new Error(`This database already has rows in ${name}. Restore into an empty one.`);
      }
    }
    const report: RestoreReport = { rows: 0, skipped: [] };
    const present = backup.tables.filter((t) => {
      // The local practice database only imitates Supabase's sign-in tables. Anything else missing is a real problem.
      const imitation = options.rehearsal && t.name.startsWith("auth.");
      if (here.has(t.name) && !imitation) return true;
      if (!imitation) throw new Error(`${t.name} is in the backup but not in this database`);
      report.skipped.push(t.name);
      return false;
    });
    // Rows arrive finished, so triggers and foreign keys stay quiet until the end of this transaction.
    await db.query("set local session_replication_role = replica");
    for (const { name } of present) await db.query(`delete from ${quote(name)}`);
    for (const t of present) {
      if (digest(t.rows) !== t.digest) throw new Error(`${t.name}: the backup's rows don't match its own record`);
      const missing = t.columns.filter((c) => !here.get(t.name)!.includes(c));
      if (missing.length) throw new Error(`${t.name} has no column ${missing.join(", ")} here`);
      const columns = t.columns.map(quote).join(", ");
      for (let i = 0; i < t.rows.length; i += 500) {
        await db.query(`insert into ${quote(t.name)} (${columns}) overriding system value
          select ${columns} from json_populate_recordset(null::${quote(t.name)}, $1::json)`, [`[${t.rows.slice(i, i + 500).join(",")}]`]);
      }
      if (digest(await readRows(db, t.name, t.columns)) !== t.digest) throw new Error(`${t.name}: the restored rows don't match the backup`);
      report.rows += t.rows.length;
    }
    await checkLinks(db);
    // Numbered columns carry on after the highest restored number.
    for (const s of (await db.query(`select n.nspname || '.' || c.relname as name, a.attname::text as col
        from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
       where a.attidentity <> '' and n.nspname in ('public', 'private')`)).rows) {
      await db.query(`select setval(pg_get_serial_sequence($1, $2), coalesce(max(${quote(s.col)}), 1), max(${quote(s.col)}) is not null) from ${quote(s.name)}`, [quote(s.name), s.col]);
    }
    return report;
  });
}

/** Triggers and foreign keys were quiet while loading, and Postgres doesn't look back, so check every link here. */
async function checkLinks(db: Queryable) {
  for (const k of (await db.query(`select c.conname as name, cn.nspname || '.' || ct.relname as child, pn.nspname || '.' || pt.relname as parent,
        (select array_agg(a.attname::text order by x.n) from unnest(c.conkey) with ordinality x(num, n) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = x.num) as cols,
        (select array_agg(a.attname::text order by x.n) from unnest(c.confkey) with ordinality x(num, n) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = x.num) as refs
        from pg_constraint c join pg_class ct on ct.oid = c.conrelid join pg_namespace cn on cn.oid = ct.relnamespace
        join pg_class pt on pt.oid = c.confrelid join pg_namespace pn on pn.oid = pt.relnamespace
       where c.contype = 'f' and (cn.nspname in ('public', 'private') or (cn.nspname = 'auth' and ct.relname = 'identities'))`)).rows) {
    const cols: string[] = k.cols, refs: string[] = k.refs;
    const lost = await db.query(`select 1 from ${quote(k.child)} c where ${cols.map((c) => `c.${quote(c)} is not null`).join(" and ")}
      and not exists (select 1 from ${quote(k.parent)} p where ${cols.map((c, i) => `p.${quote(refs[i]!)} = c.${quote(c)}`).join(" and ")}) limit 1`);
    if (lost.rows.length) throw new Error(`A row in ${k.child} points at something missing from ${k.parent} (${k.name})`);
  }
}

/** Proves a backup restores, using a throwaway database on this computer. */
export async function rehearse(backup: Backup, emptyDb: () => Promise<Queryable>): Promise<RestoreReport> {
  return restoreInto(await emptyDb(), backup, { rehearsal: true });
}

const MAGIC = Buffer.from("LRBACKUP1");
const keyFrom = (passphrase: string, salt: Buffer) => scryptSync(passphrase.normalize("NFC"), salt, 32, { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });

/** Compressed, then encrypted with AES-256-GCM, which also detects any change to the file. */
export async function seal(backup: Backup, passphrase: string): Promise<Buffer> {
  if (passphrase.length < 12) throw new Error("Use a passphrase of at least 12 characters");
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(passphrase, salt), iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(gzipSync(JSON.stringify(backup))), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export async function open(file: Buffer, passphrase: string): Promise<Backup> {
  const at = MAGIC.length;
  if (file.length < at + 44 || !file.subarray(0, at).equals(MAGIC)) throw new Error("This isn't a LeadRevive backup");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(passphrase, file.subarray(at, at + 16)), file.subarray(at + 16, at + 28), { authTagLength: 16 });
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(file.subarray(at + 28, at + 44));
  let plain: Buffer;
  try {
    plain = Buffer.concat([decipher.update(file.subarray(at + 44)), decipher.final()]);
  } catch {
    throw new Error("The passphrase is wrong, or the file is damaged");
  }
  return JSON.parse(gunzipSync(plain).toString("utf8"));
}
