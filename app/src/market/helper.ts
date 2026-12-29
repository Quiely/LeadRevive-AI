// Plain rules, not AI. Nothing here adds a fact that a person didn't type.
import type { Division } from "../data/types.ts";
import { levelFor, type Experience, type Facts, type FactField, type View, type Wants } from "./api.ts";

/** The one end of each number that buyers care about. */
export const edge = (key: string): "min" | "max" => key === "mileage" ? "max" : "min";

/** What's in the boxes, in the shape the database expects. */
export function toFacts(fields: FactField[], values: Record<string, string>): Facts {
  const out: Facts = {};
  for (const f of fields) { const v = (values[f.key] ?? "").trim(); if (v) out[f.key] = f.kind === "number" ? Number(v) : f.kind === "yesno" ? v === "true" : v; }
  return out;
}
export function toWants(fields: FactField[], values: Record<string, string>): Wants {
  const out: Wants = {};
  for (const [key, v] of Object.entries(toFacts(fields, values))) if (v !== false) out[key] = typeof v === "number" ? { [edge(key)]: v } : v;
  return out;
}
export const toValues = (facts: Facts): Record<string, string> => Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, String(v)]));

const number = new Intl.NumberFormat("en-GB");
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export function describe(fields: FactField[], wants: Wants): string[] {
  return fields.flatMap(f => { const v = wants[f.key]; if (v === undefined || v === false) return [];
    if (typeof v === "object") return [`${f.label} ${v.min !== undefined ? `from ${f.key === "year" ? v.min : number.format(v.min)}` : `up to ${number.format(v.max!)}`}`];
    return [v === true ? f.label : String(v)]; });
}

export interface Wish { words: string; high: number | null; wants: Wants; level: View }
/** Reads "BMW M3 under £40,000" or "London penthouse above the 30th floor". The person checks the result before it's saved. */
export function readWish(text: string, division: Division, experiences: Experience[]): Wish {
  let rest = " " + text.toLowerCase() + " ";
  let high: number | null = null;
  const wants: Wants = {};
  if (division === "estates") {
    rest = rest.replace(/\b(above|over|from)?\s*(the\s+)?(\d{1,3})(st|nd|rd|th)\s+floor( or (above|higher))?/, (_, above: string | undefined, _the, n: string) => { wants.floor = { min: Number(n) + (above === "above" || above === "over" ? 1 : 0) }; return " "; });
    rest = rest.replace(/\b(\d{1,2})[\s-]*bed(room)?s?\b/, (_, n: string) => { wants.bedrooms = { min: Number(n) }; return " "; });
  }
  rest = rest.replace(/\b(under|below|up to|max(imum)?|worth|around|about|for|budget( of)?)?\s*£\s*([\d,]+(?:\.\d+)?)\s*(k|m|million|thousand)?\b/, (_, _a, _b, _c, n: string, unit: string | undefined) => {
    high = Math.round(Number(n.replace(/,/g, "")) * (unit === "k" || unit === "thousand" ? 1e3 : unit ? 1e6 : 1)) || null; return " "; });
  const words = rest.replace(/[^\p{L}\p{N}%&.\- ]/gu, " ").split(/\s+/).map(w => w.replace(/^[.&-]+|[.&-]+$/g, "")).filter(w => w && !/^(a|an|the|in|with|and|or|for|to|of|near|my|i|want|need|looking|under|below|above|over|worth|please)$/.test(w)).join(" ").slice(0, 80).trim();
  return { words, high, wants, level: levelFor(experiences, division, high)?.level ?? "all" };
}

export function draft(division: Division, f: Facts, kind: string, area: string): { title: string; summary: string } {
  const s = (k: string) => f[k] === undefined || f[k] === false ? "" : String(f[k]);
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
  const sentence = (parts: string[]) => { const t = parts.filter(Boolean).join(", "); return t ? t[0]!.toUpperCase() + t.slice(1) + "." : ""; };
  const where = area.trim() ? ` in ${area.trim()}` : "";
  if (division === "drive") {
    const name = join(s("year"), s("make"), s("model")) || kind;
    return { title: name, summary: join(sentence([name + (s("colour") ? ` in ${s("colour").toLowerCase()}` : "")]), sentence([s("mileage") && `${number.format(Number(f.mileage))} miles`, s("fuel").toLowerCase(), s("transmission").toLowerCase(), s("body") === "SUV" ? "SUV" : s("body").toLowerCase()]), area.trim() && `The car is${where}.`) };
  }
  if (division === "estates") {
    const beds = s("bedrooms") ? `${s("bedrooms")}-bedroom ${kind.toLowerCase()}` : kind;
    return { title: beds + where, summary: join(sentence([beds + where]), sentence([s("bathrooms") && count(Number(f.bathrooms), "bathroom"), s("floor") && `floor ${s("floor")}`, s("size") && `${number.format(Number(f.size))} sq ft`]), sentence([f.parking ? "parking" : "", f.garden ? "a garden" : "", f.pool ? "a swimming pool" : ""])) };
  }
  return { title: join(s("industry"), kind.toLowerCase()) + where, summary: join(sentence([join(s("industry"), kind.toLowerCase()) + where]), s("team") && `Business size: ${s("team").toLowerCase()}.`, s("needs") && `Looking for: ${s("needs")}.`, s("starts") && `Available: ${s("starts").toLowerCase()}.`) };
}

/** What buyers usually look for, and whether this listing answers it. */
export function review(division: Division, fields: FactField[], l: { title: string; summary: string; price: number | null; facts: Facts; photos: number }): { good: number; total: number; tips: string[] } {
  const filled = fields.filter(f => l.facts[f.key] !== undefined).length, text = l.summary.toLowerCase();
  const checks: [boolean, string][] = [
    [filled >= Math.min(5, fields.length), `Fill in more of the details. Buyers' searches can only find what's there (${filled} of ${fields.length} filled in)`],
    [l.summary.trim().length >= 150, "Say more in the description. Aim for three or four sentences"],
    ...(division === "partners" ? [] : [[l.photos >= 5, `Add at least five photos (${l.photos} so far)`]] as [boolean, string][]),
    [l.price !== null, "Show a price. Buyers filtering by price won't see this listing"],
    ...(division === "drive" ? [[/service|histor/.test(text), "Mention the service history"], [/\bmot\b/.test(text), "Say when the MOT runs out"], [/owner/.test(text), "Say how many owners it's had"], [/scratch|mark|wear|fault|damage|clean|condition|unmarked/.test(text), "Describe the condition, including any faults"]]
      : division === "estates" ? [[/lease|freehold/.test(text), "Say whether it's freehold or leasehold"], [/charge|rent|council tax|costs/.test(text), "Mention the running costs"], [/station|school|walk|minutes|road/.test(text), "Say what's nearby"]]
      : [[/turnover|revenue|profit|paid|income|value/.test(text), "Give a figure for what it earns or pays"], [/month|year|week|term/.test(text), "Say how long it lasts or how soon it starts"]]) as [boolean, string][],
  ];
  return { good: checks.filter(c => c[0]).length, total: checks.length, tips: checks.filter(c => !c[0]).map(c => c[1]) };
}
