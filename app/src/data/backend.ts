import type { ownerAccess } from "./ownerAccess.ts";
import type { PhotoFiles } from "./photoFiles.ts";
import type { MarketCall } from "../market/api.ts";
// How the app gets a Repo. Two kinds of backend:
//   - "local": the in-browser demo (fictional data, demo users, no email).
//   - "supabase": the live project, with magic-link email sign-in.
import type { Repo } from "./repo.ts";
import type { DemoUser } from "./types.ts";

export interface LocalBackend {
  readonly mode: "local";
  readonly demoUsers: readonly DemoUser[];
  signIn(userId: string): Repo;
  /** The marketplace as one demo user, or as a visitor. */
  market(userId: string | null): MarketCall;
  photos(userId: string | null): PhotoFiles;
  /** Wipes this browser's demo data and reloads the page. */
  resetDemo(): Promise<void>;
}

export interface CloudBackend {
  readonly mode: "supabase";
  readonly ownerAccess: ReturnType<typeof ownerAccess>;
  /** The marketplace as whoever is signed in, or as a visitor. */
  market(): MarketCall;
  photos(): PhotoFiles;
  /** Emails a one-time sign-in link. Resolves when the email has been requested. */
  sendSignInLink(email: string): Promise<void>;
  /**
   * Signs in with the code from the same email (this project sends 8 digits) (works across devices: read the email on a
   * phone, type the code on the computer). On success the onAuthChange callback fires.
   */
  verifyCode(email: string, code: string): Promise<void>;
  /** The signed-in user's Repo, or null when signed out. */
  currentRepo(): Promise<Repo | null>;
  /** Called with a Repo on sign-in and null on sign-out. Returns an unsubscribe function. */
  onAuthChange(callback: (repo: Repo | null) => void): () => void;
  /** The signed-in user's email, for display. */
  currentEmail(): Promise<string | null>;
  signOut(): Promise<void>;
}

export type Backend = LocalBackend | CloudBackend;
