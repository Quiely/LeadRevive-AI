// Shapes the app works with. Mirrors supabase/migrations (snake_case there, camelCase here).
import type { Division, Tier } from "../../../src/shared/plans.ts";
export type { Division, Tier };

export type Role = "owner" | "admin" | "agent";

export interface TeamView {
  /** True for owners and admins. The database checks again on every change. */
  manage: boolean;
  /** Their confirmed sign-in address. Empty if the sign-in account has been deleted. */
  people: { id: string; email: string | null; role: Role; joined: string; you: boolean }[];
  invites: { id: string; email: string; role: "agent" | "admin"; expires: string; expired: boolean }[];
}
export interface Invitation { id: string; business: string; role: "agent" | "admin" }
export type LeadStatus = "new" | "contacted" | "qualified" | "appointment" | "won" | "lost";
export type MessageStatus = "draft" | "approved" | "sent" | "failed" | "cancelled";
export type Channel = "email" | "sms" | "manual";

export const LEAD_STATUSES: readonly LeadStatus[] = ["new", "contacted", "qualified", "appointment", "won", "lost"];

export interface DemoUser {
  id: string;
  name: string;
  email?: string;
  description: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  division: Division;
  tier: Tier;
  role: Role;
}

export interface Lead {
  id: string;
  workspaceId: string;
  clientId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  source: string;
  campaign: string | null;
  status: LeadStatus;
  stockRef: string | null;
  nextAction: string | null;
  lostReason: string | null;
  /** Division-specific fields, e.g. { vehicle, registration, askingPrice, budget, partExchange, finance } for Drive. */
  details: Record<string, string>;
  optedOut: boolean;
  /** Earliest pending follow-up date (YYYY-MM-DD), if any. */
  nextFollowUpOn: string | null;
  receivedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadInput {
  name: string;
  email?: string | null;
  phone?: string | null;
  source?: string;
  campaign?: string | null;
  stockRef?: string | null;
  nextAction?: string | null;
  details?: Record<string, string>;
  /** The marketplace/portal/website reference. With the source, imports are de-duplicated on it. */
  externalRef?: string | null;
  /** When the customer actually enquired (ISO), e.g. from a forwarded email. Defaults to now. */
  receivedAt?: string | null;
}

export interface LeadPatch {
  name?: string;
  email?: string | null;
  phone?: string | null;
  status?: LeadStatus;
  lostReason?: string | null;
  nextAction?: string | null;
  stockRef?: string | null;
  details?: Record<string, string>;
}

export interface Message {
  id: string;
  leadId: string;
  direction: "inbound" | "outbound";
  channel: Channel;
  recipient: string | null;
  body: string;
  status: MessageStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  /** Set when a person recorded sending it themselves ("I've sent it"). */
  sentBy: string | null;
  contentVersion: number;
  createdAt: string;
}

export interface Task {
  id: string;
  leadId: string;
  dueOn: string;
  state: "pending" | "approved" | "done" | "cancelled";
}

export interface Appointment {
  id: string;
  leadId: string;
  kind: "test_drive" | "viewing" | "valuation" | "call" | "meeting";
  startsAt: string;
  cancelledAt: string | null;
  outcome: AppointmentOutcome | null;
}

export type AppointmentOutcome = "attended" | "no_show";

export type ContactChannel = "phone" | "email" | "sms" | "whatsapp" | "in_person" | "other";
export const CONTACT_CHANNELS: readonly ContactChannel[] = ["phone", "email", "sms", "whatsapp", "in_person", "other"];

/** A confirmed contact, logged by a person (or by "I've sent it" / an attended appointment). Append-only. */
export interface ContactEvent {
  id: string;
  leadId: string;
  /** outbound = we contacted them; inbound = they contacted us. */
  direction: "outbound" | "inbound";
  channel: ContactChannel;
  note: string | null;
  messageId: string | null;
  occurredAt: string;
  createdBy: string | null;
}

export interface ContactInput {
  direction: ContactEvent["direction"];
  channel: ContactChannel;
  note?: string | null;
  /** ISO time; defaults to now. Up to 30 days back, never in the future. */
  occurredAt?: string | null;
}

export type AttentionReason = "unanswered" | "customer_replied" | "overdue_follow_up" | "appointment_outcome" | "gone_quiet";

/** One lead in the "Needs attention" queue, with every reason it's there. */
export interface AttentionItem {
  leadId: string;
  reasons: AttentionReason[];
  /** When the oldest reason started (ISO). */
  waitingSince: string;
  /** When each reason started (ISO). */
  since: Partial<Record<AttentionReason, string>>;
}

export type { ReplyTemplate } from "../../../src/shared/templates.ts";

export interface TemplateInput {
  /** The saved row to change; null to create one. */
  id: string | null;
  /** The version being edited; the save is refused if someone changed it meanwhile. */
  version: string | null;
  /** Set when saving the business's own version of a starter. */
  starterKey: string | null;
  name: string;
  body: string;
}

/** Another enquiry with the same email or phone: possibly the same person, possibly not. */
export interface RelatedEnquiry {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  interest: string | null;
  receivedAt: string;
}

export interface HistoryEntry {
  fromStatus: LeadStatus | null;
  toStatus: LeadStatus;
  changedAt: string;
}

export interface Usage {
  periodStart: string;
  used: number;
  limit: number;
  remaining: number;
  /** true from 80% of the allowance */
  warn: boolean;
}

/**
 * reused: true when an open (draft/approved) message already existed and is returned instead
 * of creating another one.
 */
export type DraftResult =
  | { ok: true; message: Message; reused: boolean }
  | { ok: false; reason: "limit_reached" | "opted_out" | "no_address" };

/** "What needs attention today" counts for the inbox header. Opted-out, won and lost leads excluded. */
export interface TodaySummary {
  newEnquiries: number;
  overdueFollowUps: number;
  followUpsDueToday: number;
  appointmentsToday: number;
  /** Leads in the "Needs attention" queue. */
  needsAttention: number;
}

/** Enquiries that ARRIVED in the period, and what has happened to them so far. */
export interface ReceivedFigures {
  enquiries: number;
  /** Confirmed contact only: never drafts or approvals. */
  replied: number;
  /** Enquiries whose two-business-hour reply time has passed, or that were answered. The base for replyInTime %. */
  replyDue: number;
  repliedInTime: number;
  /** Still open with no confirmed reply (including ones still within the two hours). */
  awaitingReply: number;
  /** Enquiries with at least one appointment that wasn't cancelled. */
  appointments: number;
  won: number;
  lost: number;
}

/** What was RECORDED in the period, whenever the enquiry arrived. */
export interface ActivityFigures {
  contactsMade: number;
  attended: number;
  noShow: number;
  won: number;
  lost: number;
}

export interface PeriodFigures {
  /** UK calendar days, inclusive (YYYY-MM-DD). */
  from: string;
  to: string;
  received: ReceivedFigures;
  activity: ActivityFigures;
}

export interface PerformanceReport extends PeriodFigures {
  /** The same number of days immediately before. */
  previous: PeriodFigures;
  /** Growth and Pro only (advanced_reports); null on Essential. */
  bySource: { source: string; enquiries: number; replied: number; won: number }[] | null;
  lostReasons: { reason: string; count: number }[] | null;
}

/** One car and the open enquiries about it. Won, lost and opted-out people are left out. */
export interface VehicleInterest {
  /** Stable id for this car, e.g. "registration:AB12CDE". */
  key: string;
  /** "name" = only the vehicle's name matches, so it could be two similar cars. */
  matchedBy: "registration" | "stock" | "name";
  vehicle: string | null;
  stockRef: string | null;
  /** No spaces; show with formatRegistration. */
  registration: string | null;
  /** The most recently entered price on any of this car's enquiries. */
  askingPrice: string | null;
  /** Lead id -> the asking price when that person enquired, where known. */
  enquiryPrices: Record<string, string>;
  /** An enquiry about this exact car has been marked won. */
  sold: boolean;
  /** Longest-waiting first; never empty. */
  leadIds: string[];
}

/** A business the platform owner might sell to. Business contact details only, never a dealer's customers. */
export interface Prospect {
  id: string;
  business: string;
  companyNumber: string | null;
  /** The day it was seen as active on Companies House. */
  checkedOn: string | null;
  town: string | null;
  website: string | null;
  contact: string | null;
  stage: "research" | "ready" | "contacted" | "replied" | "demo" | "offer" | "won" | "lost";
  offer: "enquiry_check" | "essential" | "growth" | "pro";
  valuePence: number;
  nextAction: string | null;
  nextOn: string | null;
  lostReason: string | null;
  demoOn: string | null;
  offerOn: string | null;
  closedOn: string | null;
  optedOutOn: string | null;
  /** Newest first. */
  contacts: ProspectContact[];
}
export interface ProspectContact {
  direction: "outbound" | "inbound";
  channel: "email" | "contact_form" | "linkedin" | "phone" | "meeting";
  happenedOn: string;
  note: string | null;
}
export type ProspectInput = { business: string } & Partial<Record<
  "companyNumber" | "checkedOn" | "town" | "website" | "contact" | "nextAction" | "nextOn" | "lostReason", string>> &
  Partial<Pick<Prospect, "stage" | "offer" | "valuePence">>;
export interface SalesPipeline { today: string; prospects: Prospect[] }

/** The platform owner's private figures. Business names, plans and counts only: never customer details. */
export interface OwnerDashboard {
  producedAt: string;
  totals: {
    dealers: number;
    newThisMonth: number;
    /** Has enquiries, and something changed in the last 7 days. */
    active7d: number;
    paying: number;
    trialing: number;
    pastDue: number;
    /** Active subscriptions valued at LIST price, in pence, before VAT, discounts and fees. Not money received. */
    payingPence: number;
    /** What every dealer would pay at list price, in pence. Not income. */
    listPence: number;
    enquiries30d: number;
  };
  /** The last six months, oldest first. */
  months: { month: string; joined: number }[];
  byPlan: { division: Division; tier: Tier; listPence: number; dealers: number }[];
  /** Newest first; test businesses last and left out of every total. */
  businesses: {
    id: string;
    name: string;
    division: Division;
    tier: Tier;
    isTest: boolean;
    createdAt: string;
    listPence: number;
    /** null = no subscription (billing isn't connected yet). */
    subscription: "trialing" | "active" | "past_due" | "cancelled" | "incomplete" | null;
    team: number;
    enquiries: number;
    enquiries30d: number;
    draftedThisMonth: number;
    enquiryLimit: number;
    lastActive: string;
  }[];
  databaseBytes: number;
}

export const SUPPORT_TOPICS = {
  using: "Using LeadRevive", sign_in: "Signing in", membership: "Membership", privacy: "Privacy or my data",
  problem: "Something isn't working", idea: "A suggestion", complaint: "A complaint",
} as const;
export type SupportTopic = keyof typeof SUPPORT_TOPICS;
export interface SupportRequest {
  id: string; topic: SupportTopic; message: string; status: "open" | "answered" | "closed";
  reply: string | null; createdAt: string; repliedAt: string | null;
}
export interface OwnerSupportRequest extends SupportRequest { email: string | null; business: string | null }
/** A group of identical app errors. Holds no customer information. */
export interface AppProblem {
  id: string; kind: "crash" | "update" | "background"; screen: string; detail: string; version: string; times: number;
  firstSeen: string; lastSeen: string; fixedAt: string | null; fixNote: string | null; cameBack: number;
}
export interface OwnerSupport { requests: OwnerSupportRequest[]; problems: AppProblem[] }
