// Turns a pasted (forwarded) enquiry email into lead fields. Pure and dependency-free, so the same
// code can run in the app (paste-to-import) and later in an Edge Function (forwarding address).
// It never guesses silently: anything uncertain is left null and reported in `warnings`, and the
// user always reviews the result before a lead is created.

import { normaliseRegistration, parsePounds } from "./vehicle.ts";

export type InboundSource = "marketplace" | "website" | "email" | "portal" | "other";

export interface ParsedEnquiry {
  name: string | null;
  email: string | null;
  phone: string | null;
  interest: string | null;
  externalRef: string | null;
  source: InboundSource;
  message: string | null;
  subject: string | null;
  receivedAt: string | null;
  /** Vehicle facts (Drive). Only from labelled lines, or clear wording for the yes/no ones. */
  stockRef: string | null;
  registration: string | null;
  askingPrice: string | null;
  partExchange: "Yes" | "No" | null;
  finance: "Yes" | "No" | null;
  warnings: string[];
}

export interface ParseOptions {
  /** The business's own addresses: never mistaken for the customer's. */
  ownAddresses?: readonly string[];
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+44\s?\(?0?\)?\s?|\b0)(?:\d[\s-]?){9,10}\b|\+[1-9](?:[\s-]?\d){7,14}\b/;
/** Mailbox names that belong to a business or a system, never a customer. */
const SERVICE_EMAIL_RE = /no-?reply|do-?not-?reply|notifications?@|alerts?@|mailer|bounce|^(?:inbox|sales|info|office|enquiries|hello|admin|team|website|leads?|system|support)@/i;
const SERVICE_NAME_RE = /\(fictional\)|no-?reply|notification|website|portal|marketplace|\bleads?\b|enquir|inbox|\bsales\b|\bteam\b|system|centre|motors|estates|agency|\bltd\b|limited/i;

type Field = "name" | "firstName" | "lastName" | "email" | "phone" | "interest" | "ref" | "message" | "registration" | "price" | "partExchange" | "finance";
const LABELS: Record<Field, RegExp> = {
  name: /^(?:full\s+name|customer(?:'s)?\s+name|your\s+name|contact\s+name|applicant(?:'s)?\s+name|buyer\s+name|name)$/i,
  firstName: /^(?:first\s+name|forename|given\s+name)$/i,
  lastName: /^(?:last\s+name|surname|family\s+name)$/i,
  email: /^(?:e-?mail(?:\s+address)?|customer\s+e-?mail|contact\s+e-?mail|applicant\s+e-?mail|e)$/i,
  phone: /^(?:phone(?:\s+number)?|telephone|tel|mobile(?:\s+number)?|contact\s+(?:number|phone)|phone\/mobile|m|t)$/i,
  interest: /^(?:vehicle(?:\s+of\s+interest)?|car|listing|advert|model|property(?:\s+address)?|property\s+of\s+interest|address\s+to\s+value|campaign|client\s+campaign|interested\s+in|enquiry\s+about|regarding)$/i,
  ref: /^(?:ref(?:erence)?(?:\s+(?:no\.?|number|id))?|(?:enquiry|lead|listing|advert|property|form\s+submission|stock)\s+(?:id|ref(?:erence)?|no\.?|number))$/i,
  registration: /^(?:reg(?:istration)?(?:\s+(?:no\.?|number|mark|plate))?|number\s+plate|vrm|vehicle\s+reg(?:istration)?)$/i,
  price: /^(?:(?:advertised|asking|listed|sale|retail|vehicle|advert)\s+price|price)$/i,
  partExchange: /^(?:part[\s-]?ex(?:change)?|p\/?x|trade[\s-]?in)(?:\s+(?:required|wanted|interest|available|vehicle))?$/i,
  finance: /^finance(?:\s+(?:required|wanted|interest|needed))?$/i,
  message: /^(?:message|comments?|enquiry|your\s+enquiry|customer\s+(?:message|comments?)|applicant(?:'s)?\s+message|buyer(?:'s)?\s+message|your\s+message|notes|question|additional\s+(?:information|comments)|details\s+of\s+(?:your\s+)?enquiry)$/i,
};
const LABEL_LINE_RE = /^\s*([A-Za-z][A-Za-z'’/ .-]{0,40}?)\s*:\s*(.*)$/;
const HEADER_RE = /^(from|sent|date|to|cc|subject|reply-to)\s*:\s*(.*)$/i;
const SIGN_OFF_RE = /^(?:many\s+thanks|thanks(?:\s+again)?|thank\s+you|kind\s+regards|best\s+regards|warm\s+regards|regards|best(?:\s+wishes)?|cheers|all\s+the\s+best|speak\s+soon)[,.!]?$/i;
const FOOTER_RE = /^(?:--\s*$|sent\s+(?:from\s+my|via\b)|this\s+(?:email|message|notification)\s+(?:was|is|has)|this\s+is\s+an\s+automated|to\s+reply|you\s+(?:received|are\s+receiving)|reply\s+directly|please\s+(?:respond|reply|use|contact|do\s+not)|do\s+not\s+reply|contact\s+the\s+(?:applicant|customer|buyer|enquirer)|manage\s+(?:your\s+)?(?:alerts|notifications)|unsubscribe|view\s+(?:this\s+)?(?:enquiry|lead)|log\s+in\s+to|©|.*\s\|\s.*)/i;
const NAME_LINE_RE = /^[A-Z][A-Za-z'’-]+(?:\s+[A-Z][A-Za-z'’-]+){0,3}$/;

function clean(value: string | null | undefined): string | null {
  const v = value?.replace(/\s+/g, " ").trim().replace(/^["'“”]+|["'“”]+$/g, "").trim();
  return v ? v : null;
}

function splitAddress(value: string): { name: string | null; email: string | null } {
  const email = value.match(EMAIL_RE)?.[0] ?? null;
  const name = clean(value.replace(/<[^>]*>/, "").replace(EMAIL_RE, "").replace(/[<>()"]/g, ""));
  return { name, email: email?.toLowerCase() ?? null };
}

interface Section { headers: Record<string, string>; body: string[] }

/** Splits on forwarded/quoted header blocks; the LAST block is the original message. */
function sections(lines: string[]): Section[] {
  const out: Section[] = [{ headers: {}, body: [] }];
  let inHeaders = false;
  for (const line of lines) {
    const t = line.trim();
    if (/^-{2,}\s*(?:forwarded|original)\s+message\s*-{2,}$/i.test(t) || /^begin\s+forwarded\s+message:?$/i.test(t)) {
      out.push({ headers: {}, body: [] });
      inHeaders = true;
      continue;
    }
    const h = line.match(HEADER_RE);
    const current = out[out.length - 1];
    const bodyStarted = current.body.some((l) => l.trim());
    if (h && (inHeaders || !bodyStarted || h[1].toLowerCase() === "from")) {
      if (!inHeaders && bodyStarted) out.push({ headers: {}, body: [] }); // Outlook-style quoted block
      out[out.length - 1].headers[h[1].toLowerCase()] = h[2].trim();
      inHeaders = true;
      continue;
    }
    if (inHeaders && !t) {
      inHeaders = false;
      continue;
    }
    inHeaders = false;
    current.body.push(line);
  }
  return out;
}

const fieldOf = (label: string): Field | undefined =>
  (Object.keys(LABELS) as Field[]).find((k) => LABELS[k].test(label.trim()));

/** Where a labelled message (or the customer's own words) ends. */
function endsMessage(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (FOOTER_RE.test(t) || SIGN_OFF_RE.test(t)) return true;
  const m = t.match(LABEL_LINE_RE);
  return !!m && m[1].split(/\s+/).length <= 4 && !/[.?!]$/.test(m[1]);
}

/** Reads "Label: value" and "Label:\nvalue" pairs. */
function labelled(lines: string[]): { fields: Partial<Record<Field, string>>; used: Set<number> } {
  const fields: Partial<Record<Field, string>> = {};
  const used = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(LABEL_LINE_RE);
    if (!m) continue;
    const key = fieldOf(m[1]);
    if (!key) continue;
    used.add(i);
    let value = m[2].trim();
    if (key === "message") {
      const parts = value ? [value] : [];
      for (let j = i + 1; j < lines.length && !endsMessage(lines[j]); j++) {
        used.add(j);
        parts.push(lines[j]);
      }
      value = parts.join("\n").trim();
    } else if (!value && i + 1 < lines.length && lines[i + 1].trim() && !LABEL_LINE_RE.test(lines[i + 1])) {
      value = lines[i + 1].trim();
      used.add(i + 1);
    }
    if (value && fields[key] === undefined) fields[key] = value;
  }
  return { fields, used };
}

/**
 * Finds the signature: "Thanks,\n\nName" or, without a sign-off, a trailing name line followed only by
 * contact lines (phone, email). Returns the name and the line where the signature starts.
 */
function signature(lines: string[]): { name: string | null; start: number } {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!SIGN_OFF_RE.test(lines[i].trim())) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    const candidate = lines[j]?.trim() ?? "";
    return { name: NAME_LINE_RE.test(candidate) ? candidate : null, start: i };
  }
  let end = lines.length - 1;
  while (end >= 0 && (!lines[end].trim() || FOOTER_RE.test(lines[end].trim()))) end--;
  let k = end;
  while (k >= 0 && lines[k].trim() && (PHONE_RE.test(lines[k]) || EMAIL_RE.test(lines[k])) && lines[k].trim().length < 60) k--;
  // k is a name line followed by at least one contact line, and starts its own paragraph.
  if (k >= 0 && k < end && NAME_LINE_RE.test(lines[k].trim()) && (k === 0 || !lines[k - 1].trim())) {
    return { name: lines[k].trim(), start: k };
  }
  return { name: null, start: lines.length };
}

function detectSource(text: string): InboundSource {
  if (/market\s?place|drivemarket|listing\s+(?:id|ref)|your\s+(?:advert|listing)\b/i.test(text)) return "marketplace";
  if (/property\s+portal|homefinder|\bportal\b/i.test(text)) return "portal";
  if (/(?:your|the|our)\s+[\w ]{0,30}website|website\s+(?:form|enquiry)|web\s+form|contact\s+form|valuation\s+form/i.test(text)) return "website";
  if (/\bcampaign\b|lead[-\s]?gen|new\s+lead\s+received/i.test(text)) return "other";
  return "email";
}

const GENERIC_SUBJECT_RE = /^(?:new\s+)?(?:website\s+|online\s+|portal\s+)?(?:enquiry|inquiry|lead|message|question|contact|viewing\s+request|valuation\s+request|form\s+submission)\b/i;

function interestFromSubject(subject: string | null): string | null {
  if (!subject) return null;
  const s = subject.replace(/^(?:(?:re|fw|fwd)\s*:\s*)+/i, "").trim();
  const about = s.match(/(?:enquiry|inquiry|question|interest|viewing(?:\s+request)?|valuation(?:\s+request)?)\s+(?:about|for|on|re:?|regarding)\s+(?:the\s+|your\s+)?(.+)$/i);
  if (about) return clean(about[1].replace(/\s+[-–|]\s+.*$/, "").replace(/[?!.]+$/, ""));
  const first = s.split(/\s+[-–|]\s+/)[0].trim();
  if (!first || GENERIC_SUBJECT_RE.test(first) || /^(?:REF|ENQ|LEAD|ID)-?\d+$/i.test(first)) return null;
  return clean(first.replace(/[?!.]+$/, ""));
}

/** Last resort for short plain emails: "the (blue) Demo Sport still…" → "Demo Sport". */
function interestFromBody(text: string): string | null {
  const m = text.match(/\bthe\s+(?:(?:blue|black|white|red|grey|gray|silver|green|orange|yellow)\s+)?((?:[A-Z][A-Za-z0-9-]*)(?:\s+[A-Z][A-Za-z0-9-]*){1,3})\b/);
  return clean(m?.[1] ?? null);
}

const yesNo = (value: string | undefined): "Yes" | "No" | null =>
  /^(?:yes|y|true|required|wanted|interested)\b/i.test(value ?? "") ? "Yes" : /^(?:no|n|false|none|not\b)/i.test(value ?? "") ? "No" : null;

/**
 * Clear wording only. "no finance", "don't need finance", "not looking to part exchange" are No; a plain
 * mention is Yes; any other negative nearby ("not sure if you take part exchange") stays unknown.
 */
function wants(text: string, term: string): "Yes" | "No" | null {
  const not = "(?:\\bnot|\\bnever|n['’]t)";
  const direct = "(?:\\b(?:no|without|nothing\\s+to)|" + not + "\\s+(?:need(?:ing)?|want(?:ing)?|have|got|requir(?:e|ing)|after|bringing|looking\\s+(?:to|for|at)|interested\\s+in))";
  if (new RegExp(direct + "\\s+(?:(?:a|any|to|on|have|do|use|get|the)\\s+){0,3}" + term + "\\b", "i").test(text)) return "No";
  if (!new RegExp("\\b" + term + "\\b", "i").test(text)) return null;
  return new RegExp(not + "\\b(?:[^.?!\\w]+\\w+){0,7}[^.?!\\w]+" + term + "\\b", "i").test(text) ? null : "Yes";
}
const wantsPartExchange = (text: string) => wants(text, "(?:part[\\s-]?ex(?:change)?|p\\/?x|trade[\\s-]?in)");
function wantsFinance(text: string): "Yes" | "No" | null {
  if (/\bcash\s+buyer\b|\bpaying\s+(?:in\s+)?cash\b/i.test(text) || wants(text, "finance") === "No") return "No";
  return wants(text, "(?:monthly\\s+(?:payments?|cost)|pcp|hire\\s+purchase|(?:on|offer|arrange|need|want|about)\\s+finance|finance\\s+(?:options?|deals?|quotes?|examples?|packages?))");
}

export function parseEnquiryEmail(raw: string, options: ParseOptions = {}): ParsedEnquiry {
  const own = new Set((options.ownAddresses ?? []).map((a) => a.toLowerCase()));
  const warnings: string[] = [];
  const lines = raw.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/^\s*>+\s?/, "").replace(/\s+$/, ""));
  const all = sections(lines);
  const original = [...all].reverse().find((s) => s.body.some((l) => l.trim())) ?? all[all.length - 1];
  const headers = original.headers;
  const body = original.body;
  const { fields, used } = labelled(body);
  const fullText = lines.join("\n");
  const sig = signature(body);

  const usable = (email: string | null) => !!email && !own.has(email) && !SERVICE_EMAIL_RE.test(email);
  const from = headers.from ? splitAddress(headers.from) : { name: null, email: null };
  const replyTo = headers["reply-to"] ? splitAddress(headers["reply-to"]) : { name: null, email: null };
  const isPerson = (n: string | null) => !!n && !SERVICE_NAME_RE.test(n) && !EMAIL_RE.test(n);
  const labelledEmail = fields.email?.match(EMAIL_RE)?.[0]?.toLowerCase() ?? null;
  const bodyEmails = (body.join("\n").match(new RegExp(EMAIL_RE.source, "g")) ?? []).map((e) => e.toLowerCase());
  const signatureEmail = bodyEmails.find((e) => usable(e) && body.slice(sig.start).some((l) => l.toLowerCase().includes(e))) ?? null;

  // Email: labelled > Reply-To > From (when it's a person) > signature > any address in the body.
  const email = [labelledEmail, replyTo.email, isPerson(from.name) || !from.name ? from.email : null, signatureEmail,
    ...bodyEmails].find(usable) ?? null;

  // Name: labelled (or first + last) > signature > display name that belongs to the chosen email.
  const joined = clean([fields.firstName, fields.lastName].filter(Boolean).join(" "));
  const name = clean(fields.name) ?? joined ?? sig.name
    ?? (isPerson(replyTo.name) && replyTo.email === email ? replyTo.name : null)
    ?? (isPerson(from.name) && from.email === email ? from.name : null) ?? null;

  const phone = clean(fields.phone?.match(PHONE_RE)?.[0] ?? body.join("\n").match(PHONE_RE)?.[0] ?? null);
  const subject = clean(headers.subject ?? all.map((s) => s.headers.subject).find(Boolean) ?? null);
  const externalRef = clean(fields.ref) ?? fullText.match(/\b(?:REF|ENQ|LEAD|LST)-\d{3,}\b/i)?.[0] ?? null;

  // The customer's own words: the labelled message, else the body before the signature/footer,
  // without the labelled lines and the system's own intro line.
  let message: string | null = fields.message?.trim() || null;
  if (!message) {
    const kept: string[] = [];
    for (let i = 0; i < sig.start; i++) {
      const line = body[i].trim();
      if (used.has(i)) continue;
      if (FOOTER_RE.test(line)) break;
      if (/^(?:you\s+have\s+(?:a\s+)?(?:new|received)|new\s+(?:website\s+)?(?:enquiry|lead)|a\s+(?:customer|buyer)\s+has)/i.test(line)) continue;
      kept.push(body[i]);
    }
    message = kept.join("\n").trim() || null;
  }
  if (message) message = message.replace(/\n{3,}/g, "\n\n").slice(0, 2000);

  const interest = clean(fields.interest) ?? interestFromSubject(subject) ?? interestFromBody(message ?? "");

  const dateHeader = headers.date ?? headers.sent ?? null;
  const parsedDate = dateHeader ? Date.parse(dateHeader.replace(/\bat\b/i, "")) : Number.NaN;
  const receivedAt = Number.isNaN(parsedDate) ? null : new Date(parsedDate).toISOString();

  const stockRef = body.map((l) => l.match(/^\s*stock\s+(?:id|ref(?:erence)?|no\.?|number)\s*:\s*(\S.*)$/i)?.[1]).map(clean).find((v) => v && !/^(?:n\/?a|none|unknown|tbc|not\s+(?:supplied|known|given))$/i.test(v)) ?? null;
  const registration = normaliseRegistration(fields.registration);
  const price = parsePounds(fields.price);
  const words = [subject, message].filter(Boolean).join("\n");

  if (!name) warnings.push("Couldn't find the customer's name.");
  if (!email && !phone) warnings.push("Couldn't find an email address or phone number.");
  if (!interest) warnings.push("Couldn't tell what they're interested in.");

  return { name, email, phone, interest, externalRef, source: detectSource(fullText), message, subject, receivedAt,
    stockRef, registration, askingPrice: price === null ? null : String(price),
    partExchange: yesNo(fields.partExchange) ?? wantsPartExchange(words), finance: yesNo(fields.finance) ?? wantsFinance(words), warnings };
}
