// Shared by the local (PGlite) and Supabase repos: row mapping, friendly errors and input tidying.
import { RepoError } from "./repo.ts";
import type {
  AppProblem, OwnerSupport, SupportRequest,
  Appointment, AttentionItem, AttentionReason, ContactEvent, ContactInput, Division, DraftResult, Lead, LeadInput, LeadPatch,
  Message, OwnerDashboard, Prospect, ProspectContact, ProspectInput, SalesPipeline, PerformanceReport, PeriodFigures, RelatedEnquiry, Task, TemplateInput, TodaySummary, Usage, VehicleInterest, WorkspaceSummary,
} from "./types.ts";
import { CONTACT_CHANNELS } from "./types.ts";
import { templateProblem, type SavedTemplate } from "../../../src/shared/templates.ts";
import { normaliseRegistration, parsePounds } from "../../../src/shared/vehicle.ts";

export type Row = Record<string, unknown>;

export const str = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
export const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : str(v));

export function toLead(r: Row): Lead {
  return {
    id: str(r.id), workspaceId: str(r.workspace_id), clientId: strOrNull(r.client_id), name: str(r.name),
    email: strOrNull(r.email), phone: strOrNull(r.phone_e164), source: str(r.source), campaign: strOrNull(r.campaign),
    status: r.status as Lead["status"], stockRef: strOrNull(r.stock_ref), nextAction: strOrNull(r.next_action),
    lostReason: strOrNull(r.lost_reason), details: (r.details ?? {}) as Record<string, string>,
    optedOut: r.opted_out_at !== null && r.opted_out_at !== undefined, nextFollowUpOn: strOrNull(r.next_follow_up),
    receivedAt: str(r.received_at), createdAt: str(r.created_at), updatedAt: str(r.updated_at),
  };
}

export function toMessage(r: Row): Message {
  return {
    id: str(r.id), leadId: str(r.lead_id), direction: r.direction as Message["direction"],
    channel: r.channel as Message["channel"], recipient: strOrNull(r.recipient), body: str(r.body),
    status: r.status as Message["status"], approvedBy: strOrNull(r.approved_by), approvedAt: strOrNull(r.approved_at),
    sentAt: strOrNull(r.sent_at), sentBy: strOrNull(r.sent_by), contentVersion: Number(r.content_version), createdAt: str(r.created_at),
  };
}

/** due_on arrives as text from Supabase, and as `due_on_text` from the local queries (avoids time-zone shifts). */
export const toTask = (r: Row): Task => ({
  id: str(r.id), leadId: str(r.lead_id), dueOn: str(r.due_on_text ?? r.due_on).slice(0, 10), state: r.state as Task["state"],
});

export const toAppointment = (r: Row): Appointment => ({
  id: str(r.id), leadId: str(r.lead_id), kind: r.kind as Appointment["kind"], startsAt: str(r.starts_at),
  cancelledAt: strOrNull(r.cancelled_at), outcome: (r.outcome ?? null) as Appointment["outcome"],
});

export const toContact = (r: Row): ContactEvent => ({
  id: str(r.id), leadId: str(r.lead_id), direction: r.direction as ContactEvent["direction"],
  channel: r.channel as ContactEvent["channel"], note: strOrNull(r.note), messageId: strOrNull(r.message_id),
  occurredAt: str(r.occurred_at), createdBy: strOrNull(r.created_by),
});

/** Postgres arrays arrive as JS arrays (PGlite, PostgREST) or, rarely, as '{a,b}' text. */
export const toAttention = (r: Row): AttentionItem => ({
  leadId: str(r.lead_id),
  reasons: (Array.isArray(r.reasons) ? r.reasons : String(r.reasons ?? "").replace(/^{|}$/g, "").split(",").filter(Boolean)) as AttentionReason[],
  waitingSince: str(r.waiting_since),
  since: (r.reason_since ?? {}) as AttentionItem["since"],
});

const CHANNELS = new Set<string>(CONTACT_CHANNELS);
/** Database columns for a contact log entry, validated. */
export function contactInsertRow(workspaceId: string, leadId: string, input: ContactInput): Row {
  if (input.direction !== "outbound" && input.direction !== "inbound") throw new RepoError("invalid", "Choose who contacted whom.");
  if (!CHANNELS.has(input.channel)) throw new RepoError("invalid", "Choose how you were in touch.");
  const note = blank(input.note);
  if (note && note.length > 1000) throw new RepoError("invalid", "Notes can be up to 1,000 characters.");
  let occurredAt: string | null = null;
  if (input.occurredAt) {
    const t = Date.parse(input.occurredAt);
    if (Number.isNaN(t)) throw new RepoError("invalid", "That time isn't valid.");
    if (t > Date.now() + 5 * 60_000) throw new RepoError("invalid", "Contact can't be logged in the future.");
    occurredAt = new Date(t).toISOString();
  }
  return { workspace_id: workspaceId, lead_id: leadId, direction: input.direction, channel: input.channel, note,
    ...(occurredAt ? { occurred_at: occurredAt } : {}) };
}

export const toWorkspace = (r: Row): WorkspaceSummary => ({
  id: str(r.id), name: str(r.name), division: r.division as Division, tier: r.tier as WorkspaceSummary["tier"],
  role: r.role as WorkspaceSummary["role"],
});

/** From public.workspace_usage(). */
export function usageFrom(json: Row | null): Usage {
  if (!json) throw new RepoError("forbidden", "You don't have access to this workspace.");
  const limit = Number(json.limit);
  const used = Number(json.used);
  return { periodStart: str(json.period_start), used, limit, remaining: Math.max(limit - used, 0), warn: used >= limit * 0.8 };
}

/** From public.today_summary(). */
export function todayFrom(json: Row): TodaySummary {
  return {
    newEnquiries: Number(json.new_enquiries), overdueFollowUps: Number(json.overdue),
    followUpsDueToday: Number(json.due_today), appointmentsToday: Number(json.appointments_today),
    needsAttention: Number(json.needs_attention ?? 0),
  };
}

function periodFrom(json: Row): PeriodFigures {
  const r = json.received as Row;
  const a = json.activity as Row;
  return {
    from: str(json.from), to: str(json.to),
    received: {
      enquiries: Number(r.enquiries), replied: Number(r.replied), replyDue: Number(r.reply_due),
      repliedInTime: Number(r.replied_in_time), awaitingReply: Number(r.awaiting_reply),
      appointments: Number(r.appointments), won: Number(r.won), lost: Number(r.lost),
    },
    activity: {
      contactsMade: Number(a.contacts_made), attended: Number(a.attended), noShow: Number(a.no_show),
      won: Number(a.won), lost: Number(a.lost),
    },
  };
}

/** From public.performance_report(). */
export function reportFrom(json: Row): PerformanceReport {
  return {
    ...periodFrom(json), previous: periodFrom(json.previous as Row),
    bySource: (json.by_source ?? null) as PerformanceReport["bySource"],
    lostReasons: (json.lost_reasons ?? null) as PerformanceReport["lostReasons"],
  };
}

/** From public.owner_dashboard(). */
export function prospectsFrom(j: Row): SalesPipeline {
  const opt = (v: unknown) => (v == null ? null : String(v));
  return { today: str(j.today), prospects: (j.prospects as Row[]).map((p) => ({
    id: str(p.id), business: str(p.business), companyNumber: opt(p.company_number), checkedOn: opt(p.checked_on), town: opt(p.town),
    website: opt(p.website), contact: opt(p.contact), stage: p.stage as Prospect["stage"], offer: p.offer as Prospect["offer"],
    valuePence: Number(p.value_pence), nextAction: opt(p.next_action), nextOn: opt(p.next_on), lostReason: opt(p.lost_reason),
    demoOn: opt(p.demo_on), offerOn: opt(p.offer_on), closedOn: opt(p.closed_on), optedOutOn: opt(p.opted_out_on),
    contacts: (p.contacts as Row[]).map((c) => ({ direction: c.direction, channel: c.channel,
      happenedOn: str(c.happened_on), note: opt(c.note) }) as ProspectContact),
  })) };
}
export function prospectRow(p: ProspectInput): Row {
  return { business: p.business, company_number: p.companyNumber, checked_on: p.checkedOn, town: p.town, website: p.website,
    contact: p.contact, stage: p.stage, offer: p.offer, value_pence: p.valuePence, next_action: p.nextAction, next_on: p.nextOn,
    lost_reason: p.lostReason };
}

export function ownerFrom(j: Row): OwnerDashboard {
  const t = j.totals as Row;
  return {
    producedAt: str(j.produced_at),
    totals: {
      dealers: Number(t.dealers), newThisMonth: Number(t.new_this_month), active7d: Number(t.active_7d), paying: Number(t.paying),
      trialing: Number(t.trialing), pastDue: Number(t.past_due), payingPence: Number(t.paying_pence), listPence: Number(t.list_pence),
      enquiries30d: Number(t.enquiries_30d),
    },
    months: (j.months as Row[]).map((m) => ({ month: str(m.month), joined: Number(m.joined) })),
    byPlan: (j.by_plan as Row[]).map((x) => ({ division: x.division as Division, tier: x.tier as WorkspaceSummary["tier"],
      listPence: Number(x.list_pence), dealers: Number(x.dealers) })),
    businesses: (j.businesses as Row[]).map((b) => ({
      id: str(b.id), name: str(b.name), division: b.division as Division, tier: b.tier as WorkspaceSummary["tier"], isTest: b.is_test === true,
      createdAt: str(b.created_at), listPence: Number(b.list_pence),
      subscription: (b.subscription ?? null) as OwnerDashboard["businesses"][number]["subscription"], team: Number(b.team),
      enquiries: Number(b.enquiries), enquiries30d: Number(b.enquiries_30d), draftedThisMonth: Number(b.drafted_this_month),
      enquiryLimit: Number(b.enquiry_limit), lastActive: str(b.last_active),
    })),
    databaseBytes: Number(j.database_bytes),
  };
}

export const toRelated = (r: Row): RelatedEnquiry => ({
  id: str(r.id), name: str(r.name), email: strOrNull(r.email), phone: strOrNull(r.phone_e164),
  interest: strOrNull(r.interest), receivedAt: str(r.received_at),
});

export const toSavedTemplate = (r: Row): SavedTemplate => ({
  id: str(r.id), version: str(r.version ?? r.updated_at), starterKey: strOrNull(r.starter_key), name: str(r.name), body: str(r.body),
});

/** Why a template save changed nothing: someone else saved first, or this person may not edit. */
export function templateNotSaved(now: SavedTemplate | undefined, version: string | null): RepoError {
  return now && now.version !== version
    ? new RepoError("duplicate", "Someone on your team has changed this template since you opened it. Copy your wording, then reopen it.")
    : new RepoError("forbidden", "Only an owner or admin can change templates.");
}

/** Checks a template before saving; throws words for the dealer. */
export function templateColumns(input: TemplateInput): { name: string; body: string } {
  const body = input.body.replace(/\r\n/g, "\n").trim();
  const problem = templateProblem(input.name, body);
  if (problem) throw new RepoError("invalid", problem);
  return { name: input.name.trim(), body };
}

/** From public.draft_reply(); the caller loads the message by id. */
export function draftOutcome(json: Row): { ok: true; messageId: string; reused: boolean } | Extract<DraftResult, { ok: false }> {
  if (json.ok === true) return { ok: true, messageId: str(json.message_id), reused: json.reused === true };
  return { ok: false, reason: json.reason as "limit_reached" | "opted_out" | "no_address" };
}

/** Our own RAISE messages are written for people; pass those through as-is. */
const OWN_MESSAGE_RE = /^(?:please |only |you |your |a workspace|an opt-out for this person|this customer|that invitation|that person|the owner can|records cannot|this person|this lead|that lead|the lead|message status|a (?:sent|draft|approved|cancelled|failed) message|client limit|this plan|appointments|this appointment|contact can|use "i|record the outcome|the outcome has)/i;

/**
 * Turns Postgres/PostgREST errors into messages a dealer can understand.
 * Works with PGlite errors (Error with .code) and supabase-js errors ({ message, code }).
 */
export function friendly(error: unknown): RepoError {
  if (error instanceof RepoError) return error;
  const e = (error ?? {}) as { message?: unknown; code?: unknown };
  const message = String(e.message ?? error ?? "").replace(/^error:\s*/i, "").trim();
  const code = String(e.code ?? "");
  if (code === "PGRST202") return new RepoError("unknown", "This part isn't switched on yet.");
  if (/opted out/i.test(message)) return new RepoError("opted_out", "This person has opted out, so nothing can be sent to them.");
  if (/leads_external_ref_uidx/.test(message) || (code === "23505" && /external_ref/.test(message))) {
    return new RepoError("duplicate", "This enquiry has already been imported (same source and reference).");
  }
  if (/templates_starter_uidx/.test(message)) {
    return new RepoError("duplicate", "Someone on your team has just saved their own version of this reply. Reload to see it.");
  }
  if (/row-level security/i.test(message)) {
    return new RepoError("plan", "That isn't available to you: your plan doesn't include it, or you don't have access.");
  }
  if (code === "P0002" || /couldn.t be found/i.test(message)) {
    return new RepoError("not_found", OWN_MESSAGE_RE.test(message) ? message : "That couldn't be found.");
  }
  if (code === "42501" || /permission denied|insufficient/i.test(message)) {
    return new RepoError("forbidden", OWN_MESSAGE_RE.test(message) ? message : "You don't have permission to do that.");
  }
  if (/leads_email_check/.test(message)) return new RepoError("invalid", "That email address doesn't look right.");
  if (/leads_phone_e164_check/.test(message)) {
    return new RepoError("invalid", "That phone number doesn't look right. UK numbers like 07700 900123 are fine; other countries start with +.");
  }
  if (/lost_reason|leads_check/.test(message)) return new RepoError("invalid", "Please give a reason when marking a lead as lost.");
  if (OWN_MESSAGE_RE.test(message)) return new RepoError("invalid", message);
  if (/^(?:23|22)/.test(code) || /check constraint|violates|invalid input/i.test(message)) {
    return new RepoError("invalid", "Some of those details aren't valid. Please check and try again.");
  }
  if (/failed to fetch|network|timeout/i.test(message)) {
    return new RepoError("unknown", "Couldn't reach LeadRevive. Check your connection and try again.");
  }
  return new RepoError("unknown", "Something went wrong. Please try again.");
}

export function blank(value: string | null | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

/**
 * Accepts the ways UK users type numbers ("07700 900123", "+44 (0)7700-900123", "0044 7700…")
 * and returns E.164 ("+447700900123"). Anything else is returned tidied, for the database to judge.
 */
export function normalisePhone(value: string | null | undefined): string | null {
  const raw = blank(value);
  if (!raw) return null;
  let digits = raw.replace(/\(0\)/g, "").replace(/[\s\-().]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  if (/^0\d{9,10}$/.test(digits)) digits = "+44" + digits.slice(1);
  if (/^44\d{9,10}$/.test(digits)) digits = "+" + digits;
  return digits;
}

/** Validates/normalises the received time of an imported enquiry (never in the future). */
export function receivedAtOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  if (Number.isNaN(t)) throw new RepoError("invalid", "The enquiry date isn't a valid date.");
  return new Date(Math.min(t, Date.now())).toISOString();
}

/** Search text safe for both SQL ILIKE and PostgREST filters; plus a phone needle if it looks like a number. */
export function searchTerms(search: string | undefined): { text: string | null; phone: string | null; matchesNothing: boolean } {
  const raw = search?.trim() ?? "";
  const text = raw.replace(/[%_*,()"\\]/g, " ").replace(/\s+/g, " ").trim() || null;
  const phone = /^[\d\s+()\-.]{4,}$/.test(raw) ? normalisePhone(raw)?.replace(/^\+?/, "") ?? null : null;
  // Someone searched only for symbols (e.g. "%"): that matches no lead rather than every lead.
  return { text, phone, matchesNothing: raw.length > 0 && !text && !phone };
}

export const toVehicle = (r: Row): VehicleInterest => ({
  key: str(r.key), matchedBy: r.matched_by as VehicleInterest["matchedBy"], vehicle: strOrNull(r.vehicle),
  stockRef: strOrNull(r.stock_ref), registration: strOrNull(r.registration), askingPrice: strOrNull(r.asking_price),
  enquiryPrices: (r.enquiry_prices ?? {}) as Record<string, string>,
  sold: r.sold === true, leadIds: (r.lead_ids as unknown[]).map(str),
});

/** Trims details, drops blanks, and stores registrations and prices in one form so matching works. */
export function tidyDetails(details: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(details)) {
    const v = blank(value);
    if (!v) continue;
    if (key === "registration") {
      const reg = normaliseRegistration(v);
      if (!reg) throw new RepoError("invalid", "That registration doesn't look right. Use letters and numbers only, like AB12 CDE.");
      out[key] = reg;
    } else if (key === "askingPrice") {
      const amount = parsePounds(v);
      if (amount === null) throw new RepoError("invalid", "Enter the asking price as a number, like £14,995.");
      out[key] = String(amount);
    } else {
      out[key] = v;
    }
  }
  return out;
}

/** Database columns for a new lead, validated and tidied. */
export function leadInsertRow(workspaceId: string, input: LeadInput): Row {
  const name = input.name?.trim();
  if (!name) throw new RepoError("invalid", "Please enter the customer's name.");
  return {
    workspace_id: workspaceId, name, email: blank(input.email), phone_e164: normalisePhone(input.phone),
    source: input.source?.trim() || "manual", campaign: blank(input.campaign), stock_ref: blank(input.stockRef),
    next_action: blank(input.nextAction), details: tidyDetails(input.details ?? {}), external_ref: blank(input.externalRef),
    received_at: receivedAtOrNull(input.receivedAt),
  };
}

/** Database columns to update for a lead patch, validated and tidied. */
export function leadPatchColumns(patch: LeadPatch): Row {
  const columns: Row = {};
  if (patch.name !== undefined) {
    if (!patch.name.trim()) throw new RepoError("invalid", "Please enter the customer's name.");
    columns.name = patch.name.trim();
  }
  if (patch.email !== undefined) columns.email = blank(patch.email);
  if (patch.phone !== undefined) columns.phone_e164 = normalisePhone(patch.phone);
  if (patch.status !== undefined) columns.status = patch.status;
  if (patch.lostReason !== undefined) columns.lost_reason = blank(patch.lostReason);
  if (patch.nextAction !== undefined) columns.next_action = blank(patch.nextAction);
  if (patch.stockRef !== undefined) columns.stock_ref = blank(patch.stockRef);
  if (patch.details !== undefined) columns.details = tidyDetails(patch.details);
  return columns;
}

export function validateAppointment(startsAt: string): string {
  const t = Date.parse(startsAt);
  if (Number.isNaN(t)) throw new RepoError("invalid", "Please choose a date and time.");
  if (t < Date.now() - 60_000) throw new RepoError("invalid", "Appointments need to be in the future.");
  return new Date(t).toISOString();
}

export function validateFollowUp(dueOn: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) throw new RepoError("invalid", "Please choose a date.");
  return dueOn;
}

export function supportRequest(r: Row): SupportRequest {
  return { id: str(r.id), topic: r.topic as SupportRequest["topic"], message: str(r.message), status: r.status as SupportRequest["status"],
    reply: strOrNull(r.reply), createdAt: str(r.created_at), repliedAt: strOrNull(r.replied_at) };
}
export function supportFrom(j: Row): OwnerSupport {
  return {
    requests: (j.requests as Row[]).map(r => ({ ...supportRequest(r), email: strOrNull(r.email), business: strOrNull(r.business) })),
    problems: (j.problems as Row[]).map(p => ({ id: str(p.id), kind: p.kind as AppProblem["kind"], screen: str(p.screen), detail: str(p.detail),
      version: str(p.version), times: Number(p.times), firstSeen: str(p.first_seen), lastSeen: str(p.last_seen),
      fixedAt: strOrNull(p.fixed_at), fixNote: strOrNull(p.fix_note), cameBack: Number(p.came_back) })),
  };
}
