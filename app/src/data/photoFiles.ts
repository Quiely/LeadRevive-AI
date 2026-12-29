// Listing photo files: Supabase Storage when live, the browser's own database in the demo. The same database rules guard both.
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepoError } from "./repo.ts";

export interface PhotoFiles {
  upload(name: string, file: Blob): Promise<void>;
  /** Temporary addresses, for the files this person may see. The rest are left out. */
  urls(names: string[]): Promise<Record<string, string>>;
  remove(names: string[]): Promise<void>;
}
const BUCKET = "listing-photos";

export function supabasePhotos(sb: SupabaseClient): PhotoFiles {
  const files = () => sb.storage.from(BUCKET);
  return {
    async upload(name, file) {
      const { error } = await files().upload(name, file, { contentType: "image/jpeg", cacheControl: "3600" });
      if (error) throw new RepoError("unknown", "The photo didn't upload. Check your connection and try again.");
    },
    async urls(names) {
      const { data, error } = await files().createSignedUrls(names, 3600);
      if (error) throw new RepoError("unknown", "The photos couldn't be loaded.");
      return Object.fromEntries(data.flatMap(d => d.path && d.signedUrl && !d.error ? [[d.path, d.signedUrl]] : []));
    },
    async remove(names) {
      const { error } = await files().remove(names);
      if (error) throw new RepoError("unknown", "The photo files couldn't be cleared. They're hidden, and LeadRevive will remove them.");
    },
  };
}
