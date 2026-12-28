// Figures and list import for the owner's sales pipeline. No guessed percentages: a forecast needs real results first.
import type { Prospect, ProspectInput } from "../data/types.ts";

export const STAGES = { research: "To check", ready: "Ready to contact", contacted: "Contacted", replied: "Replied",
  demo: "Demo", offer: "Offer made", won: "Won", lost: "Lost" } as const;
export const OFFERS = { enquiry_check: "Enquiry check", essential: "Drive Essential", growth: "Drive Growth", pro: "Drive Pro" } as const;
export const CHANNELS = { email: "Email", contact_form: "Contact form", linkedin: "LinkedIn", phone: "Phone", meeting: "Meeting or demo" } as const;
/** Fewer decided offers than this and a win rate would mean nothing. */
export const MIN_DECIDED = 5;

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86400000;
export const isOpen = (p: Prospect) => p.stage !== "won" && p.stage !== "lost";
const replied = (p: Prospect) => p.contacts.some((c) => c.direction === "inbound");
/** No reply 90 days after the last message: docs/outreach-rules.md says delete it. */
export const isStale = (p: Prospect, today: string) => !p.optedOutOn && isOpen(p) && p.contacts.length > 0 && !replied(p) &&
  daysBetween(p.contacts[0]!.happenedOn, today) >= 90;
export const isDue = (p: Prospect, today: string) => isOpen(p) && p.nextOn !== null && p.nextOn <= today;

export function summary(all: Prospect[], today: string) {
  const sum = (rows: Prospect[]) => rows.reduce((n, p) => n + p.valuePence, 0);
  const contacted = all.filter((p) => p.contacts.some((c) => c.direction === "outbound"));
  const offered = all.filter((p) => p.offerOn);
  const decided = offered.filter((p) => !isOpen(p));
  const won = all.filter((p) => p.stage === "won");
  const offers = sum(all.filter((p) => p.stage === "offer"));
  return {
    openPence: sum(all.filter(isOpen)), offersPence: offers, wonPence: sum(won),
    contacted: contacted.length, replied: contacted.filter(replied).length,
    demos: all.filter((p) => p.demoOn).length, offered: offered.length, won: won.length, decided: decided.length,
    due: all.filter((p) => isDue(p, today)).length, stale: all.filter((p) => isStale(p, today)).length,
    /** Offers waiting, at the win rate actually achieved. Null until there are enough results. */
    forecastPence: decided.length < MIN_DECIDED ? null :
      Math.round(offers * decided.filter((p) => p.stage === "won").length / decided.length),
  };
}

const COLUMNS: Record<string, keyof ProspectInput> = { business: "business", company_number: "companyNumber", checked_on: "checkedOn",
  town: "town", website: "website", contact: "contact" };

function csvRows(text: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!, row = rows[rows.length - 1]!;
    if (quoted && c === '"' && text[i + 1] === '"') { row[row.length - 1] += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (!quoted && c === ",") row.push("");
    else if (!quoted && c === "\n") rows.push([""]);
    else if (quoted || c !== "\r") row[row.length - 1] += c;
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function parseProspects(text: string): { rows: ProspectInput[]; problems: string[] } {
  const [head = [], ...body] = csvRows(text.replace(/^\uFEFF/, ""));
  const keys = head.map((h) => COLUMNS[h.trim().toLowerCase()]);
  if (!keys.includes("business")) return { rows: [], problems: ["The first line needs a “business” column."] };
  const rows: ProspectInput[] = [], problems: string[] = [];
  body.forEach((cells, i) => {
    const entries = cells.flatMap((c, n) => keys[n] && c.trim() ? [[keys[n], c.trim()]] : []);
    const row = Object.fromEntries(entries) as ProspectInput;
    if (row.business) rows.push(row); else problems.push(`Line ${i + 2} has no business name.`);
  });
  return { rows, problems };
}
