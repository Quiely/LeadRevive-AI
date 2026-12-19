// Browser-only: opens the local demo database (persisted in IndexedDB) with the real migrations.
import { PGlite } from "@electric-sql/pglite";
import { initLocalDatabase, LocalRepo, DEMO_USERS } from "./localRepo.ts";
import type { LocalBackend } from "./backend.ts";

export type { Backend } from "./backend.ts";

const DATA_DIR = "idb://leadrevive-local-v1";
const migrationFiles = import.meta.glob("../../../supabase/migrations/*.sql", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>;
const migrations = Object.keys(migrationFiles).sort()
  .map((path) => ({ name: path.split("/").pop()!, sql: migrationFiles[path] }));

export async function openLocalBackend(): Promise<LocalBackend> {
  const db = await PGlite.create(DATA_DIR);
  await initLocalDatabase(db, migrations);
  return {
    mode: "local",
    demoUsers: DEMO_USERS,
    signIn: (userId) => {
      if (!DEMO_USERS.some((u) => u.id === userId)) throw new Error("Unknown demo user");
      return new LocalRepo(db, userId);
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
