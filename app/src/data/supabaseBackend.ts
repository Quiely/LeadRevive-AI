// Live sign-in: one-time email links (no passwords). Uses only the publishable key; the session
// is stored by supabase-js in this browser.
import { createClient, type Session } from "@supabase/supabase-js";
import type { CloudBackend } from "./backend.ts";
import { RepoError } from "./repo.ts";
import { SupabaseRepo } from "./supabaseRepo.ts";
import { ownerAccess } from "./ownerAccess.ts";
import { supabasePhotos } from "./photoFiles.ts";
import { marketError } from "../market/api.ts";

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function friendlyAuth(error: { message?: string; status?: number; code?: string }): RepoError {
  const m = error.message ?? "";
  if (error.status === 429 || /rate limit|too many/i.test(m)) {
    return new RepoError("invalid", "Too many sign-in emails were requested. Please wait a few minutes and try again.");
  }
  if (/invalid.*email|email.*invalid/i.test(m)) return new RepoError("invalid", "That email address doesn't look right.");
  if (/not allowed|disabled/i.test(m)) return new RepoError("forbidden", "Sign-ups aren't open for this address yet.");
  if (/fetch|network/i.test(m)) return new RepoError("unknown", "Couldn't reach LeadRevive. Check your connection and try again.");
  return new RepoError("unknown", "We couldn't send the sign-in email. Please try again.");
}

export function openSupabaseBackend(config: SupabaseConfig): CloudBackend {
  const sb = createClient(config.url, config.publishableKey, {
    // "implicit": the emailed link works in any browser on the device, not only the one that asked
    // for it (PKCE's same-browser rule confused real use). Tokens arrive in the URL fragment, which
    // never reaches a server, and supabase-js clears it straight away.
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
  });
  const repos = new Map<string, SupabaseRepo>();
  const repoFor = (session: Session | null) => {
    if (!session) return null;
    const id = session.user.id;
    let repo = repos.get(id);
    if (!repo) {
      repo = new SupabaseRepo(sb, id);
      repos.set(id, repo);
    }
    return repo;
  };

  return {
    mode: "supabase",
    ownerAccess: ownerAccess(sb.auth.mfa),
    market: () => async <T>(fn: string, args: Record<string, unknown> = {}) => {
      const { data, error } = await sb.rpc(fn, args);
      if (error) throw marketError(error);
      return data as T;
    },

    photos: () => supabasePhotos(sb),

    async sendSignInLink(email) {
      const address = email.trim().toLowerCase();
      if (!EMAIL_RE.test(address)) throw new RepoError("invalid", "That email address doesn't look right.");
      const { error } = await sb.auth.signInWithOtp({
        email: address,
        options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true },
      });
      if (error) throw friendlyAuth(error);
    },

    async verifyCode(email, code) {
      const address = email.trim().toLowerCase();
      const token = code.replace(/\s+/g, "");
      if (!EMAIL_RE.test(address)) throw new RepoError("invalid", "That email address doesn't look right.");
      if (!/^\d{6,10}$/.test(token)) throw new RepoError("invalid", "Enter the code from the email: just the digits.");
      const { error } = await sb.auth.verifyOtp({ email: address, token, type: "email" });
      if (error) {
        if (/expired|invalid|not found/i.test(error.message ?? "")) {
          throw new RepoError("invalid", "That code didn't work. It may have expired or already been used, so request a new email.");
        }
        throw friendlyAuth(error);
      }
    },

    async currentRepo() {
      const { data } = await sb.auth.getSession();
      return repoFor(data.session);
    },

    onAuthChange(callback) {
      // Token refreshes fire this too; only tell the app when the signed-in user actually changes.
      let last: string | null | undefined;
      const { data } = sb.auth.onAuthStateChange((_event, session) => {
        const id = session?.user.id ?? null;
        if (id === last) return;
        last = id;
        // Defer: supabase-js advises not to await other auth calls inside this callback.
        setTimeout(() => callback(repoFor(session)), 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async currentEmail() {
      const { data } = await sb.auth.getSession();
      return data.session?.user.email ?? null;
    },

    async signOut() {
      repos.clear();
      const { error } = await sb.auth.signOut();
      if (error) throw friendlyAuth(error);
    },
  };
}
