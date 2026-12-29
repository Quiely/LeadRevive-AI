// Browser-only: opens the local demo database (persisted in IndexedDB) with the real migrations.
import { PGlite } from "@electric-sql/pglite";
import { initLocalDatabase, LocalRepo, DEMO_USERS } from "./localRepo.ts";
import type { LocalBackend } from "./backend.ts";
import { marketError } from "../market/api.ts";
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
  try { await initLocalDatabase(db, migrations); await seedMarket(db); } finally { db.syncToFs = save; }
  await db.syncToFs();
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
        return await db.transaction(async (tx) => {
          await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
          await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
          const values = names.map((n) => typeof args[n] === "object" && args[n] !== null ? JSON.stringify(args[n]) : args[n]);
          return (await tx.query<{ r: T }>(`select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) as r`, values)).rows[0]!.r;
        });
      } catch (error) {
        throw marketError(error);
      }
    },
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
