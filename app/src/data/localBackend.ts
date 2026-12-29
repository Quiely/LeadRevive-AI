// Browser-only: opens the local demo database (persisted in IndexedDB) with the real migrations.
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { initLocalDatabase, LocalRepo, DEMO_USERS } from "./localRepo.ts";
import type { LocalBackend } from "./backend.ts";
import { marketError } from "../market/api.ts";
import { dataUrl, seedPhotos } from "../market/demo-photos.ts";
import { seedMarket } from "../market/demo.ts";

export type { Backend } from "./backend.ts";

const DATA_DIR = "idb://leadrevive-local-v1";
const migrationFiles = import.meta.glob("../../../supabase/migrations/*.sql", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>;
const migrations = Object.keys(migrationFiles).sort()
  .map((path) => ({ name: path.split("/").pop()!, sql: migrationFiles[path] }));

export async function openLocalBackend(): Promise<LocalBackend> {
  const db = await PGlite.create(DATA_DIR);
  // PGlite saves the whole database after every step. Saving once, at the end of set-up, more than halves a new
  // visitor's wait, and closing the tab midway can't leave a half-built demo. Don't use relaxedDurability: it raised errors.
  const save = db.syncToFs.bind(db);
  db.syncToFs = async () => {};
  try { await initLocalDatabase(db, migrations); await seedMarket(db); if (/market/.test(location.pathname)) await seedPhotos(db).catch(() => {}); } finally { db.syncToFs = save; }
  await db.syncToFs();
  /** One step as a demo user or visitor, under the same rules as the live project. */
  const as = <T,>(userId: string | null, run: (tx: Transaction) => Promise<T>) => db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
    await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
    return run(tx);
  });
  return {
    mode: "local",
    demoUsers: DEMO_USERS,
    signIn: (userId) => {
      if (!DEMO_USERS.some((u) => u.id === userId)) throw new Error("Unknown demo user");
      return new LocalRepo(db, userId);
    },
    market: (userId) => async <T>(fn: string, args: Record<string, unknown> = {}) => {
      const names = Object.keys(args);
      if (!/^market_[a-z_]+$/.test(fn) || !names.every((n) => /^p(_[a-z]+)*$/.test(n))) throw new Error("Unknown action");
      try {
        return await as(userId, async (tx) => {
          const values = names.map((n) => typeof args[n] === "object" && args[n] !== null && !Array.isArray(args[n]) ? JSON.stringify(args[n]) : args[n]);
          return (await tx.query<{ r: T }>(`select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as r`, values)).rows[0]!.r;
        });
      } catch (error) {
        throw marketError(error);
      }
    },
    photos: (userId) => ({
      upload: async (name, file) => { const data = await dataUrl(file);
        await as(userId, (tx) => tx.query("insert into storage.objects (bucket_id, name, metadata, data) values ('listing-photos', $1, $2, $3)", [name, JSON.stringify({ mimetype: file.type, size: file.size }), data])); },
      urls: (names) => as(userId, async (tx) => Object.fromEntries((await tx.query<{ name: string; data: string }>("select name, data from storage.objects where name = any ($1)", [names])).rows.map((r) => [r.name, r.data]))),
      remove: async (names) => { await as(userId, (tx) => tx.query("delete from storage.objects where name = any ($1)", [names])); },
    }),
    resetDemo: async () => {
      await db.close();
      await new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase("/pglite/leadrevive-local-v1");
        request.onsuccess = request.onerror = request.onblocked = () => resolve();
      });
      location.reload();
    },
  };
}
