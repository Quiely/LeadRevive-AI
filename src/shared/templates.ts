// Reply templates: placeholders, checks and filling in. Pure and dependency-free.
import { STARTERS } from "./starters.ts";
import type { Division } from "./plans.ts";

/** A ready-made reply every plan can use. */
export interface Starter {
  key: string;
  name: string;
  /** One short line: when to use it. */
  when: string;
  body: string;
}

/** A template as the screens see it: a starter, the business's version of one, or its own. */
export interface ReplyTemplate {
  /** Starter key, or the saved row's id for a brand-new template. */
  key: string;
  /** The saved row, or null for an untouched starter. */
  id: string | null;
  /** Changes on every save, so two people can't overwrite each other. Null for an untouched starter. */
  version: string | null;
  starterKey: string | null;
  name: string;
  when: string | null;
  body: string;
  /** The starter's original wording, when there is one (for "Go back to the original"). */
  original: string | null;
}

export const PLACEHOLDERS = [
  { token: "{first_name}", label: "Customer's first name" },
  { token: "{interest}", label: "What they asked about" },
  { token: "{business}", label: "Your business name" },
] as const;
export const MAX_TEMPLATE_LENGTH = 4000;
/** Always added by the app, so a template can't leave it out. */
export const OPT_OUT_LINE = "If you'd prefer not to hear from us again, just reply STOP.";

const TOKEN_RE = /\{(first_name|interest|business)\}/g;

/** Why a template can't be saved, in words for the dealer; null when it's fine. Mirrors guard_template(). */
export function templateProblem(name: string, body: string): string | null {
  if (!name.trim()) return "Give the template a name.";
  if (name.trim().length > 120) return "Keep the name under 120 characters.";
  if (!body.trim()) return "Write the reply first.";
  if (body.length > MAX_TEMPLATE_LENGTH) return "Keep the reply under 4,000 characters.";
  if (/[{}]/.test(body.replace(TOKEN_RE, ""))) return "Use only the placeholders {first_name}, {interest} and {business}, spelled exactly like that.";
  return null;
}

export interface TemplateValues { name: string; interest: string; business: string }

/** Fills the placeholders once (a customer called "{business}" isn't expanded) and adds the opt-out line. */
export function fillTemplate(body: string, values: TemplateValues): string {
  const map: Record<string, string> = {
    first_name: values.name.trim().split(/\s+/)[0] || "there",
    interest: values.interest.trim() || "your enquiry",
    business: values.business.trim(),
  };
  return body.replace(TOKEN_RE, (_, key: string) => map[key] ?? "").trim() + "\n\n" + OPT_OUT_LINE;
}

/** "[add a time]" notes the dealer still has to complete before approving. */
export function unfinishedNotes(body: string): string[] {
  return [...body.matchAll(/\[[^\[\]]+\]/g)].map((m) => m[0]);
}

export interface SavedTemplate { id: string; version: string; starterKey: string | null; name: string; body: string }

/** Starters (with the business's own versions in place) followed by its own templates, A to Z. */
export function mergeTemplates(division: Division, saved: readonly SavedTemplate[]): ReplyTemplate[] {
  const starters = STARTERS[division];
  const mine = new Map(saved.filter((t) => t.starterKey).map((t) => [t.starterKey, t]));
  const known = new Set(starters.map((s) => s.key));
  return [
    ...starters.map((s): ReplyTemplate => {
      const own = mine.get(s.key);
      return { key: s.key, id: own?.id ?? null, version: own?.version ?? null, starterKey: s.key, name: own?.name ?? s.name, when: s.when,
        body: own?.body ?? s.body, original: s.body };
    }),
    ...saved.filter((t) => !t.starterKey || !known.has(t.starterKey))
      .map((t): ReplyTemplate => ({ key: t.id, id: t.id, version: t.version, starterKey: null, name: t.name, when: null, body: t.body, original: null }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ];
}
