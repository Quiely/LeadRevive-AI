// Tells the owner when the app breaks, without sending what the customer was looking at.
// The database cleans every report again (20261228000004_support_and_errors.sql).
import { RepoError, type Repo } from "./repo.ts";

export type ProblemKind = "crash" | "update" | "background";

declare const __APP_VERSION__: string | undefined;
export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "local";

let send: Repo["reportProblem"] | null = null;
let screen = "start";
const sent = new Set<string>();
const MAX_A_VISIT = 10;

/** Only live accounts report. The demo keeps everything in the visitor's browser. */
export function reportFrom(repo: Repo | null): void {
  send = repo?.mode === "supabase" ? (kind, where, detail, version) => repo.reportProblem(kind, where, detail, version) : null;
  sent.clear();
}
export function onScreen(name: string): void { screen = name; }

/** A new version was published while this tab was open, so an old file no longer exists. */
export function isOldVersion(error: unknown): boolean {
  return /dynamically imported module|module script failed|unable to preload/i.test(error instanceof Error ? error.message : "");
}

export function describe(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown error";
  // Some browser errors quote the text they failed on, which could be a customer's message.
  const message = error.message.replace(/"[^"]*"?|“[^”]*”?|`[^`]*`?/g, "[text]").replace(/\S+@\S+/g, "[email]")
    .replace(/https?:\S+/g, "[link]").replace(/\+?\d[\d ()-]{4,}\d/g, "[number]");
  return `${error.name}: ${message}`.replace(/\s+/g, " ").slice(0, 200);
}

export function reportProblem(kind: ProblemKind, error: unknown): void {
  if (!send || error instanceof RepoError) return; // expected, already explained to the customer
  const detail = describe(error);
  const key = kind + screen + detail;
  if (sent.has(key) || sent.size >= MAX_A_VISIT) return;
  sent.add(key);
  // Reporting must never cause a second problem.
  try { send(kind, screen, detail, APP_VERSION).catch(() => {}); } catch { /* nothing more to do */ }
}

export function watchForProblems(target: Window): void {
  target.addEventListener("error", event => {
    if (!event.error || /ResizeObserver/.test(event.message)) return; // browser extensions and harmless layout notices
    reportProblem("background", event.error);
  });
  target.addEventListener("unhandledrejection", event => reportProblem("background", event.reason));
}
