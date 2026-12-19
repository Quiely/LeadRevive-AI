// Browser-only: opens the local demo database (persisted in IndexedDB) with the real migrations.
import { PGlite } from "@electric-sql/pglite";
import { initLocalDatabase, LocalRepo, DEMO_USERS } from "./localRepo.ts";
import type { Repo } from "./repo.ts";
import type { DemoUser } from "./types.ts";

const DATA_DIR = "idb://leadrevive-local-v1";
const migrationFiles = import.meta.glob("../../../supabase/migrations/*.sql", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>;
const migrations = Object.keys(migrationFiles).sort().map((k) => migrationFiles[k]);

export interface Backend {
  readonly mode: "local";
  readonly demoUsers: readonly DemoUser[];
  signIn(userId: string): Repo;
  /** Wipes this browser's demo data and reloads the page. */
  resetDemo(): Promise<void>;
}

export async function openLocalBackend(): Promise<Backend> {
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
