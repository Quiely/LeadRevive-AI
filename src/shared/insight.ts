// Lead insight: explainable rules, no AI and no personal characteristics. See docs/lead-insight.md.
//  * The score reads ONLY the customer's own message. Staff edits, status and replies never change it, so
//    checking it against results isn't flattered by things that were only known later.
//  * The points are starting assumptions, not findings. `accuracy` tests them on a dealer's own results.
//  * No win rate or forecast is given until there are enough results to support one.

export type Band = "strong" | "some" | "few" | "unknown";
export interface Signal { key: string; label: string; points: number }
export interface Score { points: number; band: Band; signals: Signal[] }

export const STRONG = 45, SOME = 20;
/** Finished enquiries needed: of each result to test the score, and in a band to show its win rate. */
export const MIN_EACH = 10, MIN_BAND = 20;

const RULES: (Signal & { match: RegExp })[] = [
  { key: "visit", label: "Asks to see or drive the car", points: 30,
    match: /\btest[- ]?drives?\b|\bviewings?\b|\b(?:see|view|look at|drive|try) (?:it|the car|this car|the vehicle|in person)\b|\b(?:come|came|pop|popped|swing|drop) (?:and see|to see|in|over|down|by|round)\b|\bvisit\b/g },
  { key: "ready", label: "Talks about buying, reserving or collecting", points: 30,
    match: /\b(?:deposit to (?:hold|secure)|(?:leave|pay|put down|take) a (?:holding )?deposit|reserve (?:it|the|this)|(?:buy|purchase|collect) (?:it|the|this)|(?:can|could) collect|ready to buy|cash buyer|cash waiting)\b/g },
  { key: "offer", label: "Makes an offer", points: 25,
    match: /\b(?:would|will|could) you (?:take|accept|consider|do) £? ?\d|\b(?:i can|i could|i'd|i would|my) offer\b/g },
  { key: "part_exchange", label: "Has a car to part exchange", points: 20,
    match: /\bpart[- ]?ex(?:change|changing)?\b|\bp\/?x\b|\btrad(?:e|ing)[- ]?in\b|\b(?:dealer|garage) (?:has )?(?:valued|offered)\b/g },
  { key: "finance", label: "Asks about finance", points: 15,
    match: /(?<!\boutstanding )\bfinanc(?:e|ing)\b(?! (?:owing|outstanding|on it\b))|\bmonthly payments?\b|\bper month\b|\bpcp\b|\bhire purchase\b/g },
  { key: "timing", label: "Mentions a day or a short timescale", points: 15,
    match: /\b(?:today|tonight|tomorrow|asap|as soon as possible|(?:this|next) (?:week|weekend|morning|afternoon|evening)|at the weekend|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/g },
  { key: "available", label: "Asks if it's still for sale", points: 10,
    match: /\bstill (?:available|for sale|got|have|in stock)\b|\bis (?:it|this|the [\w -]{1,40}) (?:available|for sale)\b/g },
  { key: "call", label: "Asks for a call", points: 10,
    match: /\b(?:call|ring|phone) me\b|\bgive (?:me|us) a (?:call|ring|bell)\b/g },
  { key: "checks", label: "Asks about condition or history", points: 5,
    match: /\bservice history\b|\bwarranty\b|\bmot\b|\b(?:previous )?owners\b|\bhpi\b|\bcondition\b/g },
];
const EARLY: Signal & { match: RegExp } = { key: "early", label: "Says they're only looking or it's a long way off", points: -25,
  match: /\b(?:just|only) (?:looking|browsing|curious|wondering what)\b|\b(?:not|isn't|aren't) (?:ready|looking) to buy\b|\bnext year\b|\bin (?:a few|six|several) months\b/g };

/** "I don't need finance", "no part exchange": the words just before, in the same clause, say no. */
const NEGATED = /\b(?:no|not|never|without|nor|don't|do not|doesn't|won't|wouldn't|didn't)\b[^.!?,;:\n]{0,30}$/;
const present = (text: string, rule: RegExp) =>
  [...text.matchAll(rule)].some((m) => !NEGATED.test(text.slice(Math.max(0, m.index - 60), m.index)));

export function scoreMessage(message: string | null | undefined): Score {
  const text = (message ?? "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[ \t]+/g, " ").trim();
  if (!text) return { points: 0, band: "unknown", signals: [] };
  const signals: Signal[] = RULES.filter((r) => present(text, r.match)).map(({ key, label, points }) => ({ key, label, points }));
  // "Early" phrases contain their own "not", so they aren't checked for negation.
  if (text.search(EARLY.match) >= 0) signals.push({ key: EARLY.key, label: EARLY.label, points: EARLY.points });
  const points = Math.max(0, Math.min(100, signals.reduce((n, s) => n + s.points, 0)));
  return { points, band: points >= STRONG ? "strong" : points >= SOME ? "some" : "few", signals };
}

export interface InsightLead {
  id: string; email: string | null; phone: string | null; status: string; optedOut: boolean; receivedAt: string;
  details: Record<string, string>;
}
export const isOpen = (l: InsightLead) => !l.optedOut && l.status !== "won" && l.status !== "lost";
export const scoreLead = (l: Pick<InsightLead, "details">) => scoreMessage(l.details.message);

/** Open enquiries sharing an email or phone within 30 days of each other. Possibly one person, possibly not. */
export function possibleDuplicates<T extends InsightLead>(leads: readonly T[]): T[][] {
  const open = leads.filter(isOpen).sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt) || a.id.localeCompare(b.id));
  const group = new Map<T, T[]>(), last = new Map<string, T>();
  for (const lead of open) {
    let mine = [lead];
    group.set(lead, mine);
    for (const key of [lead.email && "e:" + lead.email.trim().toLowerCase(), lead.phone && "p:" + lead.phone]) {
      if (!key) continue;
      const before = last.get(key);
      last.set(key, lead);
      const theirs = before && group.get(before)!;
      if (!before || !theirs || theirs === mine || Date.parse(lead.receivedAt) - Date.parse(before.receivedAt) > 30 * 86_400_000) continue;
      theirs.push(...mine);
      for (const member of mine) group.set(member, theirs);
      mine = theirs;
    }
  }
  return [...new Set(group.values())].filter((g) => g.length > 1);
}

export interface Rate { won: number; closed: number; rate: number; low: number; high: number }
/** 95% Wilson range: wide when there are few results, which is the point. */
export function winRate(won: number, closed: number): Rate {
  const z = 1.96, p = won / closed, d = 1 + z * z / closed;
  const mid = (p + z * z / (2 * closed)) / d;
  const half = z * Math.sqrt(p * (1 - p) / closed + z * z / (4 * closed * closed)) / d;
  return { won, closed, rate: p, low: Math.max(0, mid - half), high: Math.min(1, mid + half) };
}

export type Verdict = "too_few" | "unproven" | "works" | "backwards";
export interface Accuracy {
  verdict: Verdict; won: number; lost: number;
  /** How often a sale had scored higher than a lost enquiry. 0.5 is no better than tossing a coin. */
  separation: number | null;
  bands: { band: Exclude<Band, "unknown">; open: number; won: number; closed: number; rate: Rate | null }[];
  forecast: { expected: number; low: number; high: number; open: number } | null;
}

export function accuracy(leads: readonly InsightLead[]): Accuracy {
  const rows = leads.map((l) => ({ l, s: scoreLead(l) })).filter((r) => r.s.band !== "unknown");
  const won = rows.filter((r) => r.l.status === "won"), lost = rows.filter((r) => r.l.status === "lost");
  const enough = won.length >= MIN_EACH && lost.length >= MIN_EACH;
  let separation: number | null = null, verdict: Verdict = "too_few";
  if (enough) {
    let better = 0;
    for (const w of won) for (const x of lost) better += w.s.points > x.s.points ? 1 : w.s.points === x.s.points ? 0.5 : 0;
    const a = separation = better / (won.length * lost.length);
    // Hanley & McNeil (1982) standard error.
    const q1 = a / (2 - a), q2 = 2 * a * a / (1 + a);
    const se = Math.sqrt((a * (1 - a) + (won.length - 1) * (q1 - a * a) + (lost.length - 1) * (q2 - a * a)) / (won.length * lost.length));
    verdict = a - 1.96 * se > 0.5 ? "works" : a + 1.96 * se < 0.5 ? "backwards" : "unproven";
  }
  const bands = (["strong", "some", "few"] as const).map((band) => {
    const mine = rows.filter((r) => r.s.band === band), w = mine.filter((r) => r.l.status === "won").length;
    const closed = w + mine.filter((r) => r.l.status === "lost").length;
    return { band, open: mine.filter((r) => isOpen(r.l)).length, won: w, closed, rate: closed >= MIN_BAND ? winRate(w, closed) : null };
  });
  const active = bands.filter((b) => b.open);
  const sum = (pick: (r: Rate) => number) => active.reduce((n, b) => n + b.open * pick(b.rate!), 0);
  const forecast = verdict === "too_few" || !active.length || active.some((b) => !b.rate) ? null :
    { expected: sum((r) => r.rate), low: sum((r) => r.low), high: sum((r) => r.high), open: active.reduce((n, b) => n + b.open, 0) };
  return { verdict, won: won.length, lost: lost.length, separation, bands, forecast };
}

export interface NextStepInput {
  open: boolean; score: Score; reasons: readonly string[]; hasPhone: boolean;
  attempts: number; untried: "phone" | "email" | string | null; followUpOn: string | null;
}
/** One suggestion, with why. A person decides; nothing is sent. */
export function nextStep(i: NextStepInput): { action: string; why: string } | null {
  if (!i.open) return null;
  const has = (reason: string) => i.reasons.includes(reason), asked = (key: string) => i.score.signals.some((s) => s.key === key);
  const how = i.hasPhone ? "Call them" : "Reply";
  if (has("customer_replied")) return { action: `${how} back now`, why: "They got in touch and are waiting for you." };
  if (has("unanswered")) {
    if (asked("visit")) return { action: `${how} and offer a time to see the car`, why: "They asked to see or drive it and nobody has confirmed contact." };
    if (asked("ready")) return { action: `${how} and agree how to secure the car`, why: "They talked about buying it and nobody has confirmed contact." };
    if (asked("part_exchange")) return { action: `${how} and ask about their part exchange`, why: "They have a car to value and nobody has confirmed contact." };
    return { action: `${how} and answer their question`, why: "Nobody has confirmed contact yet." };
  }
  if (has("appointment_outcome")) return { action: "Record whether they came", why: "The appointment time has passed." };
  if (has("overdue_follow_up")) return { action: "Do the follow-up you planned", why: "Its date has passed." };
  if (has("gone_quiet")) {
    if (i.attempts >= 3) return { action: "Decide whether to close this enquiry", why: `${i.attempts} attempts with no reply logged.` };
    if (i.untried === "phone") return { action: "Try a phone call", why: "They've gone quiet and no call is logged." };
    if (i.untried === "email") return { action: "Try an email", why: "They've gone quiet and no email is logged." };
    return { action: "Book a follow-up date", why: "They've gone quiet and nothing is planned." };
  }
  return i.followUpOn ? { action: "Wait for the planned follow-up", why: `It's set for ${i.followUpOn.split("-").reverse().join("/")}.` }
    : { action: "Nothing is overdue", why: "Contact is up to date." };
}
