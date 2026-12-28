import type { SupabaseClient } from "@supabase/supabase-js";

type Authenticator = Pick<SupabaseClient["auth"]["mfa"],
  "listFactors" | "getAuthenticatorAssuranceLevel" | "enroll" | "unenroll" | "challengeAndVerify">;
export type Factor = { id: string; label: string };
export type Setup = { id: string; qr: string; secret: string };
export type OwnerAccess =
  | { state: "verified" }
  | { state: "setup" }
  | { state: "challenge"; factors: Factor[] };

const unavailable = "Couldn’t check your authenticator. Try again or sign back in.";

// UI routing only. Postgres independently checks allowlist membership and AAL2 on each call.
export function ownerAccess(mfa: Authenticator) {
  // Provider errors and network exceptions can include request details.
  async function safe<T>(request: () => Promise<T>): Promise<T> {
    try { return await request(); } catch { throw new Error(unavailable); }
  }

  async function check(): Promise<OwnerAccess> {
    const level = await safe(() => mfa.getAuthenticatorAssuranceLevel());
    if (level.error || !level.data?.currentLevel) throw new Error(unavailable);
    if (level.data.currentLevel === "aal2") return { state: "verified" };
    if (level.data.currentLevel !== "aal1") throw new Error(unavailable);
    const list = await safe(() => mfa.listFactors());
    if (list.error || !Array.isArray(list.data?.totp) || !Array.isArray(list.data.all)) throw new Error(unavailable);
    const factors = list.data.totp.filter(f => f.status === "verified" && f.id)
      .map((f, i) => ({ id: f.id, label: f.friendly_name || "Authenticator " + (i + 1) }));
    if (factors.length) return { state: "challenge", factors };
    if (level.data.nextLevel === "aal2" || list.data.all.some(f => f.status === "verified")) {
      throw new Error("No supported authenticator found. Use the account recovery procedure.");
    }
    return { state: "setup" };
  }

  // An abandoned setup leaves an unverified factor behind, and Supabase refuses a new one with the
  // same name while it exists. Verified factors are never touched (that also needs AAL2 server-side).
  async function clearUnfinished(): Promise<void> {
    const list = await safe(() => mfa.listFactors());
    if (list.error || !Array.isArray(list.data?.all)) throw new Error(unavailable);
    for (const factor of list.data.all.filter(f => f.factor_type === "totp" && f.status === "unverified")) {
      const { error } = await safe(() => mfa.unenroll({ factorId: factor.id }));
      if (error) throw new Error("Couldn’t clear an unfinished setup. Try again in a few minutes.");
    }
  }

  return {
    check,
    async start(): Promise<Setup> {
      if ((await check()).state !== "setup") throw new Error(unavailable);
      await clearUnfinished();
      const { data, error } = await safe(() => mfa.enroll({ factorType: "totp", issuer: "LeadRevive" }));
      if (error || !data?.id || !/^data:image\/svg\+xml(?:;[^,]*)?,.+/.test(data.totp?.qr_code ?? "") || !data.totp.secret) {
        throw new Error("Couldn’t start setup. Check TOTP is enabled and try again.");
      }
      return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
    },
    async verify(factorId: string, code: string): Promise<void> {
      if (!factorId || !/^\d{6}$/.test(code)) throw new Error("Enter six digits from your authenticator.");
      const { error } = await safe(() => mfa.challengeAndVerify({ factorId, code }));
      if (error) throw new Error("Code not accepted. Check your device time and try a fresh code.");
      if ((await check()).state !== "verified") throw new Error(unavailable);
    },
  };
}
