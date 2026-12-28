// The £149 enquiry check: turns five test enquiries into results, and compares dealers who agreed to it.
// Pure and dependency-free. How it works and its limits: docs/reply-benchmark.md.

/** UK wall-clock time, as read off an inbox: "2027-01-09 21:05". */
export type UkTime = string;
/** Monday to Sunday. null is closed. */
export type Hours = readonly (readonly [string, string] | null)[];

export interface TestEnquiry {
  question: string;
  sent: UkTime;
  /** First reply from a person. null means none came within five days. */
  replied: UkTime | null;
  /** An automatic "we got your message". Shown, but never counted as a reply. */
  automatic?: UkTime | null;
  answered: boolean;
  nextStep: boolean;
  followedUp: boolean;
}

export interface ReplyCheck {
  dealer: string;
  companyNumber: string;
  hours: Hours;
  /** Anything but true keeps this dealer out of every comparison. Needs their written permission. */
  benchmarkAllowed: boolean;
  enquiries: readonly TestEnquiry[];
  /** Optional: replaces the suggested changes with our own. */
  changes?: readonly string[];
  fictional?: boolean;
}

export const ENQUIRIES = 5;
export const WAIT_DAYS = 5;
/** Fewer than this many OTHER dealers and one of them could be guessed, or the comparison would mean little. */
export const MIN_DEALERS = 10;

const DAY = 86_400_000;
const london = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** The wall clock as if it were UTC, for calendar arithmetic. */
function wall(time: UkTime): number {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(time);
  const ms = m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 16).replace("T", " ") !== time) {
    throw new Error(`"${time}" isn't a real date and time. Use 2027-01-09 21:05.`);
  }
  return ms;
}

/** The real moment, allowing for British Summer Time. */
export function ukInstant(time: UkTime): number {
  const target = wall(time);
  for (const offset of [0, 3_600_000]) {
    const p = Object.fromEntries(london.formatToParts(target - offset).map(part => [part.type, part.value]));
    if (Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!) === target) return target - offset;
  }
  throw new Error(`"${time}" didn't happen: the clocks went forward.`);
}

const clock = (time: string): number => {
  const m = /^([01]\d|2[0-4]):([0-5]\d)$/.exec(time);
  if (!m || (m[1] === "24" && m[2] !== "00")) throw new Error(`"${time}" isn't an opening time. Use 09:00.`);
  return (+m[1]! * 60 + +m[2]!) * 60_000;
};

/** Minutes the dealer was open between two times. A 9pm enquiry answered at opening time scores 0. */
export function openMinutes(hours: Hours, from: UkTime, to: UkTime): number {
  const start = wall(from), end = wall(to);
  let total = 0;
  for (let day = Math.floor(start / DAY) * DAY; day < end; day += DAY) {
    const open = hours[(new Date(day).getUTCDay() + 6) % 7];
    if (open) total += Math.max(0, Math.min(end, day + clock(open[1])) - Math.max(start, day + clock(open[0])));
  }
  return Math.round(total / 60_000);
}

export interface EnquiryResult extends TestEnquiry { minutes: number | null; open: number | null; outOfHours: boolean }
export interface CheckResult {
  enquiries: EnquiryResult[];
  replied: number; answered: number; nextStep: number; followedUp: number;
  /** Middle result of the five. null when the middle one never got a reply. */
  typical: number | null;
  typicalOpen: number | null;
  changes: string[];
}

/** A missing reply sorts as the slowest, so ignoring people can never improve the figure. */
function middle(values: readonly (number | null)[]): number | null {
  const sorted = values.map(v => v ?? Infinity).sort((a, b) => a - b);
  const value = sorted[Math.floor((sorted.length - 1) / 2)]!;
  return value === Infinity ? null : value;
}

/** Throws in plain English if the check isn't finished or the record can't be right. */
export function runCheck(check: ReplyCheck, now: Date): CheckResult {
  if (!check.dealer.trim()) throw new Error("Add the dealer's name.");
  if (!/^[A-Z0-9]{8}$/.test(check.companyNumber)) throw new Error("Add the 8-character company number.");
  if (check.hours.length !== 7) throw new Error("Give opening hours for all seven days. Use null for closed.");
  for (const day of check.hours) if (day && clock(day[0]) >= clock(day[1])) throw new Error("A day closes before it opens.");
  if (check.enquiries.length !== ENQUIRIES) throw new Error(`The check is ${ENQUIRIES} enquiries. This has ${check.enquiries.length}.`);

  const enquiries = check.enquiries.map((e, i): EnquiryResult => {
    const label = `Enquiry ${i + 1}`;
    const sent = ukInstant(e.sent);
    if (sent > now.getTime()) throw new Error(`${label} hasn't been sent yet.`);
    if (e.automatic && ukInstant(e.automatic) < sent) throw new Error(`${label}'s automatic reply is before it was sent.`);
    const outOfHours = openMinutes(check.hours, e.sent, new Date(wall(e.sent) + 60_000).toISOString().slice(0, 16).replace("T", " ")) === 0;
    if (e.replied === null) {
      if (now.getTime() < sent + WAIT_DAYS * DAY) throw new Error(`${label} is still inside its ${WAIT_DAYS} days. Wait before calling it unanswered.`);
      if (e.answered || e.nextStep) throw new Error(`${label} had no reply, so it can't have answered the question or offered a next step.`);
      return { ...e, minutes: null, open: null, outOfHours };
    }
    const replied = ukInstant(e.replied);
    if (replied < sent) throw new Error(`${label} was answered before it was sent.`);
    if (replied > now.getTime()) throw new Error(`${label}'s reply is in the future.`);
    if (replied > sent + WAIT_DAYS * DAY) throw new Error(`${label}'s reply came after ${WAIT_DAYS} days. Record it as no reply.`);
    return { ...e, minutes: Math.round((replied - sent) / 60_000), open: openMinutes(check.hours, e.sent, e.replied), outOfHours };
  });

  const count = (test: (e: EnquiryResult) => boolean) => enquiries.filter(test).length;
  const result = {
    enquiries,
    replied: count(e => e.replied !== null), answered: count(e => e.answered),
    nextStep: count(e => e.nextStep), followedUp: count(e => e.followedUp),
    typical: middle(enquiries.map(e => e.minutes)), typicalOpen: middle(enquiries.map(e => e.open)),
  };
  return { ...result, changes: check.changes?.length ? [...check.changes] : suggest(result) };
}

/** At most three, worst first. An empty list means we found nothing worth changing, and the report says so. */
function suggest(r: Omit<CheckResult, "changes">): string[] {
  const missed = r.enquiries.filter(e => e.replied === null);
  const list: string[] = [];
  if (missed.length) list.push(missed.every(e => e.outOfHours)
    ? "Give one named person every enquiry that arrived while you were closed, first thing each opening day."
    : "Check one list of unanswered enquiries at opening and before closing, with one named person responsible for it.");
  if (r.enquiries.some(e => e.open !== null && e.open > 120)) list.push("Aim to reply within two opening hours, and have someone cover busy periods.");
  if (r.replied > r.answered) list.push("Answer the question the buyer asked before anything else.");
  if (r.replied > r.nextStep) list.push("End every reply with an offer: a time to visit, a call or a video.");
  if (r.followedUp < ENQUIRIES) list.push("If the buyer goes quiet, contact them once more within two working days.");
  return list.slice(0, 3);
}

export interface Benchmark { dealers: number; typical: number | null; slowerThanYou: number }

/**
 * Compares opening-hours reply time with other dealers who gave permission. null until there are enough.
 * These are dealers who chose a check, so never call this "the average UK dealer".
 */
export function benchmark(mine: ReplyCheck, all: readonly ReplyCheck[], now: Date): Benchmark | null {
  const latest = new Map<string, { sent: number; value: number }>();
  for (const check of all) {
    if (check.benchmarkAllowed !== true || check.companyNumber === mine.companyNumber) continue;
    if (Boolean(check.fictional) !== Boolean(mine.fictional)) continue;
    let value: number;
    try { value = runCheck(check, now).typicalOpen ?? Infinity; } catch { continue; } // unfinished checks don't count
    const sent = Math.max(...check.enquiries.map(e => ukInstant(e.sent)));
    if (sent >= (latest.get(check.companyNumber)?.sent ?? 0)) latest.set(check.companyNumber, { sent, value });
  }
  if (latest.size < MIN_DEALERS) return null;
  const values = [...latest.values()].map(v => v.value);
  const own = runCheck(mine, now).typicalOpen ?? Infinity;
  return { dealers: values.length, typical: middle(values.map(v => v === Infinity ? null : v)), slowerThanYou: values.filter(v => v > own).length };
}

export function duration(minutes: number | null): string {
  if (minutes === null) return "No reply";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (hours < 24) return `${hours} hr${rest ? ` ${rest} min` : ""}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? "s" : ""}${hours % 24 ? ` ${hours % 24} hr` : ""}`;
}

const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const when = (time: UkTime) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(wall(time));

/** A single file to print or save as a PDF. No scripts and nothing loaded from the internet. */
export function reportHtml(check: ReplyCheck, result: CheckResult, compare: Benchmark | null): string {
  const yes = (value: boolean) => value ? "Yes" : "No";
  const figure = (label: string, value: string) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  return `<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Enquiry check: ${escape(check.dealer)}</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;color:#17212b;max-width:820px;margin:0 auto;padding:32px 20px}
h1{line-height:1.15;margin:.2em 0}h2{margin-top:1.8em}.brand{font-weight:700}
.note{background:#fff3d6;padding:12px 16px;border-radius:8px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}dl div{border:1px solid #cbd5dc;border-radius:10px;padding:12px}
dt{font-size:.85rem;color:#475663}dd{margin:0;font-size:1.35rem;font-weight:700}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.92rem}th,td{text-align:left;padding:8px;border-bottom:1px solid #cbd5dc;vertical-align:top}
small{color:#475663}li{margin:.4em 0}@media print{body{padding:0}h2,tr,li{break-inside:avoid}}
</style></head><body>
<p class="brand">LeadRevive AI</p>
<h1>Enquiry check: ${escape(check.dealer)}</h1>
${check.fictional ? '<p class="note"><strong>Example with made-up figures.</strong> This is not a real dealership.</p>' : ""}
<dl>${figure("Replied to", `${result.replied} of ${ENQUIRIES}`)}${figure("Typical first reply", duration(result.typical))}${figure("Counting opening hours only", duration(result.typicalOpen))}${figure("Offered a next step", `${result.nextStep} of ${ENQUIRIES}`)}</dl>
<p><small>Typical is the middle of the five results. An enquiry with no reply counts as the slowest.</small></p>
<h2>The five enquiries</h2>
<div class="scroll"><table><thead><tr><th scope="col">Sent</th><th scope="col">Question</th><th scope="col">First reply</th><th scope="col">Opening hours only</th><th scope="col">Answered</th><th scope="col">Next step</th><th scope="col">Followed up</th></tr></thead><tbody>
${result.enquiries.map(e => `<tr><td>${when(e.sent)}${e.outOfHours ? "<br><small>while closed</small>" : ""}</td><td>${escape(e.question)}</td><td>${e.minutes === null ? `None in ${WAIT_DAYS} days` : duration(e.minutes)}${e.automatic ? "<br><small>automatic message received</small>" : ""}</td><td>${e.open === null ? "–" : duration(e.open)}</td><td>${yes(e.answered)}</td><td>${yes(e.nextStep)}</td><td>${yes(e.followedUp)}</td></tr>`).join("\n")}
</tbody></table></div>
<h2>What to change first</h2>
${result.changes.length ? `<ol>${result.changes.map(c => `<li>${escape(c)}</li>`).join("")}</ol>` : "<p>Nothing. Every enquiry was answered quickly, with a next step and a follow-up. Keep doing what you're doing.</p>"}
${compare ? `<h2>How you compare</h2><p>Counting opening hours only, you were faster than ${compare.slowerThanYou} of ${compare.dealers} other dealers we have checked. ${compare.typical === null ? "Typically, they didn't reply at all" : `Their typical first reply took ${duration(compare.typical)}`}.</p><p><small>These dealers chose to have a check and agreed to be included without being named. They may not represent every UK dealer.</small></p>` : ""}
<h2>What this can't tell you</h2>
<p>Five enquiries show how your process behaved on five occasions. They don't measure lost sales, and we can't promise that faster replies will increase them.</p>
</body></html>
`;
}
