// The one interface the screens use. Every call runs as the signed-in user, so the database's
// security rules (RLS, plan gates, approval integrity) apply. Two implementations:
//   - localRepo.ts: the real schema in the browser (PGlite), for development and demos;
//   - a Supabase implementation, added when the hosted project exists (same interface).
import type { PhotoFiles } from "./photoFiles.ts";
import type {
  Invitation, TeamView, OwnerSupport, SupportRequest, SupportTopic,
  Appointment, AppointmentOutcome, AttentionItem, ContactEvent, ContactInput, Division, DraftResult, HistoryEntry, Lead, LeadInput, LeadPatch, Message, OwnerDashboard, PerformanceReport, ProspectContact, ProspectInput, SalesPipeline, RelatedEnquiry, ReplyTemplate, Task,
  TemplateInput, TodaySummary, Usage, VehicleInterest,
  WorkspaceSummary,
} from "./types.ts";

export interface Repo {
  readonly mode: "local" | "supabase";
  readonly userId: string;

  /** True only for the person who runs LeadRevive. The database decides; this just shows or hides the button. */
  isPlatformOwner(): Promise<boolean>;
  /** Business names, plans and counts. Refused for everyone else. */
  ownerDashboard(): Promise<OwnerDashboard>;
  /** The platform owner's own sales list. The database enforces the outreach rules; nothing is ever sent. */
  salesPipeline(): Promise<SalesPipeline>;
  saveProspect(id: string | null, input: ProspectInput): Promise<void>;
  logProspectContact(id: string, contact: ProspectContact): Promise<void>;
  optOutProspect(id: string): Promise<void>;
  deleteProspect(id: string): Promise<void>;
  /** Customer requests and app problems. Owner only. */
  /** The owner's marketplace controls. The database checks the owner and their second factor every time. */
  /** Files for the listing photos the owner is checking. */
  readonly photos: PhotoFiles;
  market<T>(fn: string, args?: Record<string, unknown>): Promise<T>;
  supportInbox(): Promise<OwnerSupport>;
  /** An empty reply closes the request. The reply appears in the customer's Help page; nothing is emailed. */
  answerSupport(id: string, reply: string): Promise<void>;
  /** Permanent. For privacy requests and messages that shouldn't be kept. */
  deleteSupport(id: string): Promise<void>;
  markProblemFixed(id: string, note: string): Promise<void>;
  setTestBusiness(workspaceId: string, isTest: boolean): Promise<void>;

  askSupport(workspaceId: string, topic: SupportTopic, message: string): Promise<void>;
  /** The signed-in user's own requests only. */
  mySupportRequests(): Promise<SupportRequest[]>;
  /** Anonymous technical description. Cleaned and limited by the database. Use data/problems.ts, not this. */
  reportProblem(kind: string, screen: string, detail: string, version: string): Promise<void>;

  listWorkspaces(): Promise<WorkspaceSummary[]>;
  team(workspaceId: string): Promise<TeamView>;
  /** Tied to that email address. Nothing is emailed: the owner tells them to sign in. */
  inviteStaff(workspaceId: string, email: string, role: "agent" | "admin"): Promise<void>;
  cancelInvite(workspaceId: string, inviteId: string): Promise<void>;
  setStaffRole(workspaceId: string, memberId: string, role: "agent" | "admin"): Promise<void>;
  /** Removes a colleague, or yourself. Takes effect at once. */
  removeStaff(workspaceId: string, memberId: string): Promise<void>;
  /** Invitations for the signed-in person's own verified email. */
  myInvitations(): Promise<Invitation[]>;
  /** The business joined, or null when declined. */
  answerInvitation(inviteId: string, accept: boolean): Promise<string | null>;
  /**
   * Creates a business on the Essential plan with the signed-in user as owner (first-time setup).
   * Limited to 3 owned workspaces per user.
   */
  createWorkspace(name: string, division: Division): Promise<WorkspaceSummary>;

  /** search matches name, email, phone (any UK/international format), stock ref and details. */
  listLeads(workspaceId: string, opts?: { status?: Lead["status"]; search?: string }): Promise<Lead[]>;
  getLead(workspaceId: string, leadId: string): Promise<Lead | null>;
  createLead(workspaceId: string, input: LeadInput): Promise<Lead>;
  updateLead(workspaceId: string, leadId: string, patch: LeadPatch): Promise<Lead>;
  /** Records an opt-out: flags the lead, suppresses its email/phone, cancels pending messages. */
  optOut(workspaceId: string, leadId: string): Promise<void>;
  history(workspaceId: string, leadId: string): Promise<HistoryEntry[]>;

  listMessages(workspaceId: string, leadId: string): Promise<Message[]>;
  /**
   * Prepares a reply draft (template for now; AI later) and counts the enquiry against the allowance
   * (once per enquiry, atomically with the draft). If an open draft/approved message exists, returns
   * it with reused: true instead of creating another.
   */
  draftReply(workspaceId: string, leadId: string, templateKey?: string): Promise<DraftResult>;
  /** The filled-in wording for a lead, without saving anything (for previews and replacing an open draft). */
  templateText(workspaceId: string, leadId: string, templateKey: string): Promise<string>;
  /** Starter replies (with this business's versions in place), then its own. */
  listTemplates(workspaceId: string): Promise<ReplyTemplate[]>;
  /** Growth and Pro, owners and admins only. */
  saveTemplate(workspaceId: string, input: TemplateInput): Promise<void>;
  /** Removes a saved template. For a starter, that brings back the original wording. */
  deleteTemplate(workspaceId: string, id: string): Promise<void>;
  updateDraft(workspaceId: string, messageId: string, body: string): Promise<Message>;
  approveMessage(workspaceId: string, messageId: string): Promise<Message>;
  /** Back to draft (removes the approval). */
  unapproveMessage(workspaceId: string, messageId: string): Promise<Message>;
  cancelMessage(workspaceId: string, messageId: string): Promise<Message>;
  /** "I've sent it": records that the signed-in user sent an APPROVED message themselves. Counts as contact. */
  markSent(workspaceId: string, messageId: string): Promise<Message>;

  /** Confirmed contact for a lead, newest first. */
  listContacts(workspaceId: string, leadId: string): Promise<ContactEvent[]>;
  /** Logs real contact (call, email, visit...). Outbound contact clears "unanswered"; refused for opt-outs. */
  logContact(workspaceId: string, leadId: string, input: ContactInput): Promise<ContactEvent>;
  /** Leads that need attention, oldest first (RLS decides which leads the user can see). */
  attentionQueue(workspaceId: string): Promise<AttentionItem[]>;

  listTasks(workspaceId: string, leadId?: string): Promise<Task[]>;
  addFollowUp(workspaceId: string, leadId: string, dueOn: string): Promise<Task>;
  completeTask(workspaceId: string, taskId: string): Promise<Task>;
  listAppointments(workspaceId: string, leadId?: string): Promise<Appointment[]>;
  /** Rejects times in the past. */
  addAppointment(workspaceId: string, leadId: string, startsAt: string, kind: Appointment["kind"]): Promise<Appointment>;
  /** After the appointment: attended (counts as contact) or no-show. Recorded once. */
  recordOutcome(workspaceId: string, appointmentId: string, outcome: AppointmentOutcome): Promise<Appointment>;

  /** Other enquiries with the same email or phone. Owners and admins only, like the two below. */
  relatedEnquiries(workspaceId: string, leadId: string): Promise<RelatedEnquiry[]>;
  /** Everything held in the chosen enquiries: leadId plus any related ones someone has checked. Logged. */
  customerData(workspaceId: string, leadId: string, alsoIds: readonly string[]): Promise<Record<string, unknown>>;
  /** Permanent. Returns how many enquiries were deleted. */
  deleteCustomer(workspaceId: string, leadId: string, opts: { alsoIds: readonly string[]; stopContact: boolean }): Promise<number>;
  /** Everything the business holds. Owner only. Logged. */
  businessData(workspaceId: string): Promise<Record<string, unknown>>;
  /** Permanent, for the whole team. Owner only; confirmName must be the business's exact name. */
  deleteBusiness(workspaceId: string, confirmName: string): Promise<void>;

  usage(workspaceId: string): Promise<Usage>;
  today(workspaceId: string): Promise<TodaySummary>;
  /** Cars with open enquiries, most-wanted first. */
  vehicles(workspaceId: string): Promise<VehicleInterest[]>;
  /** Dealer performance for UK calendar days from..to inclusive (YYYY-MM-DD), up to a year. */
  report(workspaceId: string, from: string, to: string): Promise<PerformanceReport>;
}

export type RepoErrorKind = "forbidden" | "plan" | "not_found" | "invalid" | "opted_out" | "duplicate" | "unknown";

/** Friendly error the screens can show as-is. */
export class RepoError extends Error {
  readonly kind: RepoErrorKind;
  constructor(kind: RepoErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = "RepoError";
  }
}
