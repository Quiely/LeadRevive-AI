// Live backend: the same Repo interface over the Supabase project, using only the publishable key and
// the signed-in user's session. All rules are enforced by the database (RLS, triggers and the
// migration-3 functions, which the local test suite also exercises).
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepoError, type Repo } from "./repo.ts";
import { supabasePhotos } from "./photoFiles.ts";
import { marketError } from "../market/api.ts";
import { draftText, templatesFor } from "./drafts.ts";
import type { SavedTemplate } from "../../../src/shared/templates.ts";
import {
  contactInsertRow, draftOutcome, friendly, leadInsertRow, leadPatchColumns, ownerFrom, prospectRow, prospectsFrom, supportFrom, supportRequest, reportFrom, searchTerms, str, toAppointment, toAttention, toContact, toLead, toMessage, toRelated, toSavedTemplate, toTask, toVehicle,
  templateColumns, templateNotSaved,
  todayFrom, toWorkspace, usageFrom, validateAppointment, validateFollowUp, type Row,
} from "./shared.ts";
import type {
  Invitation, TeamView, OwnerSupport, SupportRequest, SupportTopic,
  Appointment, AppointmentOutcome, AttentionItem, ContactEvent, ContactInput, Division, DraftResult, HistoryEntry, Lead, LeadInput, LeadPatch, Message, OwnerDashboard, PerformanceReport, ProspectContact, ProspectInput, SalesPipeline, RelatedEnquiry, ReplyTemplate, Task, TemplateInput, TodaySummary, Usage, VehicleInterest,
  WorkspaceSummary,
} from "./types.ts";

type Result<T> = { data: T | null; error: unknown };

/** Throws a friendly RepoError for any Supabase error; otherwise returns the data. */
function must<T>(res: Result<T>): T {
  if (res.error) throw friendly(res.error);
  return res.data as T;
}

// The inbox joins work from several tables. A short server page is not
// necessarily the last one. Use the filtered count and a unique tie-breaker.
// If rows visibly shift mid-read, fail the whole list rather than show a false
// "all clear" or duplicates. Each request retains the same filters and RLS.
async function readPages(
  read: (start: number, end: number) => PromiseLike<Result<Row[]> & { count: number | null }>,
  identity: "id" | "lead_id" | "key" = "id",
): Promise<Row[]> {
  const rows: Row[] = [];
  const seen = new Set<unknown>();
  let total: number | undefined;
  const changed = () => new RepoError("unknown", "The list changed while loading. Refresh to see the latest entries.");
  do {
    const response = await read(rows.length, rows.length + 999);
    const batch = must(response);
    const count = response.count;
    if (count === null || !Number.isSafeInteger(count) || count < 0 || !Array.isArray(batch)) {
      throw new RepoError("unknown", "Couldn’t confirm the complete list. Please try again.");
    }
    total ??= count;
    if (total !== count || (!batch.length && rows.length < total) || rows.length + batch.length > total) {
      throw changed();
    }
    for (const row of batch) {
      if (!row[identity] || seen.has(row[identity])) throw changed();
      seen.add(row[identity]);
      rows.push(row);
    }
  } while (rows.length < total);
  return rows;
}

export class SupabaseRepo implements Repo {
  readonly mode = "supabase" as const;
  readonly userId: string;
  private readonly sb: SupabaseClient;

  constructor(sb: SupabaseClient, userId: string) {
    this.sb = sb;
    this.userId = userId;
  }

  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    return must<T>(await this.sb.rpc(fn, args));
  }

  get photos() { return supabasePhotos(this.sb); }
  async market<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args);
    if (error) throw marketError(error);
    return data as T;
  }
  async supportInbox(): Promise<OwnerSupport> {
    return supportFrom(await this.rpc<Row>("support_inbox", {}));
  }
  async answerSupport(id: string, reply: string): Promise<void> {
    await this.rpc<unknown>("answer_support", { p_id: id, p_reply: reply });
  }
  async deleteSupport(id: string): Promise<void> {
    await this.rpc<unknown>("delete_support", { p_id: id });
  }
  async markProblemFixed(id: string, note: string): Promise<void> {
    await this.rpc<unknown>("mark_problem_fixed", { p_id: id, p_note: note });
  }
  async askSupport(workspaceId: string, topic: SupportTopic, message: string): Promise<void> {
    await this.rpc<unknown>("ask_support", { p_workspace: workspaceId, p_topic: topic, p_message: message });
  }
  async mySupportRequests(): Promise<SupportRequest[]> {
    return (await this.rpc<Row[]>("my_support_requests", {})).map(supportRequest);
  }
  async reportProblem(kind: string, screen: string, detail: string, version: string): Promise<void> {
    await this.rpc<unknown>("report_problem", { p_kind: kind, p_screen: screen, p_detail: detail, p_version: version });
  }
  team(workspaceId: string): Promise<TeamView> { return this.rpc<TeamView>("team", { p_workspace: workspaceId }); }
  async inviteStaff(workspaceId: string, email: string, role: "agent" | "admin"): Promise<void> { await this.rpc<unknown>("invite_staff", { p_workspace: workspaceId, p_email: email, p_role: role }); }
  async cancelInvite(workspaceId: string, inviteId: string): Promise<void> { await this.rpc<unknown>("cancel_invite", { p_workspace: workspaceId, p_invite: inviteId }); }
  async setStaffRole(workspaceId: string, memberId: string, role: "agent" | "admin"): Promise<void> {
    const rows = must<Row[]>(await this.sb.from("members").update({ role }).eq("workspace_id", workspaceId).eq("id", memberId).select("id"));
    if (!rows.length) throw new RepoError("not_found", "That person is no longer on your team.");
  }
  async removeStaff(workspaceId: string, memberId: string): Promise<void> { await this.rpc<unknown>("remove_staff", { p_workspace: workspaceId, p_member: memberId }); }
  myInvitations(): Promise<Invitation[]> { return this.rpc<Invitation[]>("my_invitations", {}); }
  answerInvitation(inviteId: string, accept: boolean): Promise<string | null> { return this.rpc<string | null>("answer_invitation", { p_invite: inviteId, p_accept: accept }); }
  async isPlatformOwner(): Promise<boolean> {
    return (await this.rpc<unknown>("is_platform_owner", {})) === true;
  }
  async ownerDashboard(): Promise<OwnerDashboard> {
    return ownerFrom(await this.rpc<Row>("owner_dashboard", {}));
  }
  async salesPipeline(): Promise<SalesPipeline> {
    return prospectsFrom(await this.rpc<Row>("sales_pipeline", {}));
  }
  async saveProspect(id: string | null, input: ProspectInput): Promise<void> {
    await this.rpc<unknown>("save_prospect", { p_id: id, p: prospectRow(input) });
  }
  async logProspectContact(id: string, contact: ProspectContact): Promise<void> {
    await this.rpc<unknown>("log_prospect_contact", { p_id: id, p_direction: contact.direction, p_channel: contact.channel, p_on: contact.happenedOn, p_note: contact.note });
  }
  async optOutProspect(id: string): Promise<void> {
    await this.rpc<unknown>("opt_out_prospect", { p_id: id });
  }
  async deleteProspect(id: string): Promise<void> {
    await this.rpc<unknown>("delete_prospect", { p_id: id });
  }
  async setTestBusiness(workspaceId: string, isTest: boolean): Promise<void> {
    await this.rpc<unknown>("set_test_business", { p_workspace: workspaceId, p_is_test: isTest });
  }

  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    const rows = must<Row[]>(await this.sb.from("members")
      .select("role, workspaces(id, name, division, tier)").eq("user_id", this.userId));
    return rows
      .filter((r) => r.workspaces)
      .map((r) => toWorkspace({ ...(r.workspaces as Row), role: r.role }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createWorkspace(name: string, division: Division): Promise<WorkspaceSummary> {
    const id = await this.rpc<string>("create_my_workspace", { p_name: name, p_division: division });
    const ws = (await this.listWorkspaces()).find((w) => w.id === str(id));
    if (!ws) throw new RepoError("unknown", "The workspace was created but couldn't be loaded. Please reload.");
    return ws;
  }

  async listLeads(workspaceId: string, opts: { status?: Lead["status"]; search?: string } = {}): Promise<Lead[]> {
    const { text, phone, matchesNothing } = searchTerms(opts.search);
    if (matchesNothing) return [];
    const any: string[] = [];
    if (text) any.push(...["name", "email", "stock_ref", "details_text"].map((c) => `${c}.ilike."*${text}*"`));
    if (phone) any.push(`phone_e164.like."*${phone}*"`);
    const rows = await readPages((start, end) => {
      let query = this.sb.from("lead_overview").select("*", { count: "exact" }).eq("workspace_id", workspaceId);
      if (opts.status) query = query.eq("status", opts.status);
      if (any.length) query = query.or(any.join(","));
      return query.order("received_at", { ascending: false }).order("id").range(start, end);
    });
    return rows.map(toLead);
  }

  async getLead(workspaceId: string, leadId: string): Promise<Lead | null> {
    const row = must<Row | null>(await this.sb.from("lead_overview").select("*")
      .eq("workspace_id", workspaceId).eq("id", leadId).maybeSingle());
    return row ? toLead(row) : null;
  }

  async createLead(workspaceId: string, input: LeadInput): Promise<Lead> {
    const row = leadInsertRow(workspaceId, input);
    if (row.received_at === null) delete row.received_at; // database default: now()
    const created = must<Row>(await this.sb.from("leads").insert(row).select("id").single());
    const lead = await this.getLead(workspaceId, str(created.id));
    if (!lead) throw new RepoError("unknown", "The enquiry was saved but couldn't be loaded. Please reload.");
    return lead;
  }

  async updateLead(workspaceId: string, leadId: string, patch: LeadPatch): Promise<Lead> {
    const columns = leadPatchColumns(patch);
    if (Object.keys(columns).length > 0) {
      const changed = must<Row[]>(await this.sb.from("leads").update(columns)
        .eq("workspace_id", workspaceId).eq("id", leadId).select("id"));
      if (changed.length === 0) throw new RepoError("not_found", "That lead couldn't be found, or you can't edit it.");
    }
    const lead = await this.getLead(workspaceId, leadId);
    if (!lead) throw new RepoError("not_found", "That lead couldn't be found.");
    return lead;
  }

  async optOut(workspaceId: string, leadId: string): Promise<void> {
    await this.rpc("opt_out_lead", { p_workspace: workspaceId, p_lead: leadId });
  }

  async history(workspaceId: string, leadId: string): Promise<HistoryEntry[]> {
    const rows = must<Row[]>(await this.sb.from("lead_status_history").select("from_status, to_status, changed_at")
      .eq("workspace_id", workspaceId).eq("lead_id", leadId).order("id"));
    return rows.map((r) => ({
      fromStatus: (r.from_status ?? null) as HistoryEntry["fromStatus"], toStatus: r.to_status as HistoryEntry["toStatus"],
      changedAt: str(r.changed_at),
    }));
  }

  async listMessages(workspaceId: string, leadId: string): Promise<Message[]> {
    return must<Row[]>(await this.sb.from("messages").select("*").eq("workspace_id", workspaceId).eq("lead_id", leadId)
      .order("created_at").order("id")).map(toMessage);
  }

  private async savedTemplates(workspaceId: string): Promise<SavedTemplate[]> {
    return must<Row[]>(await this.sb.from("templates").select("*").eq("workspace_id", workspaceId)
      .order("name").order("id")).map(toSavedTemplate);
  }
  private async workspace(workspaceId: string): Promise<WorkspaceSummary> {
    const ws = (await this.listWorkspaces()).find((w) => w.id === workspaceId);
    if (!ws) throw new RepoError("forbidden", "You don't have access to this workspace.");
    return ws;
  }

  async listTemplates(workspaceId: string): Promise<ReplyTemplate[]> {
    const [ws, saved] = await Promise.all([this.workspace(workspaceId), this.savedTemplates(workspaceId)]);
    return templatesFor(ws, saved);
  }
  async templateText(workspaceId: string, leadId: string, templateKey?: string): Promise<string> {
    const lead = await this.getLead(workspaceId, leadId);
    if (!lead) throw new RepoError("not_found", "That lead couldn't be found.");
    const [ws, saved] = await Promise.all([this.workspace(workspaceId), this.savedTemplates(workspaceId)]);
    return draftText(ws, lead, templatesFor(ws, saved), templateKey);
  }
  async saveTemplate(workspaceId: string, input: TemplateInput): Promise<void> {
    const { name, body } = templateColumns(input);
    const rows = must<Row[]>(input.id
      ? await this.sb.from("templates").update({ name, body }).eq("workspace_id", workspaceId).eq("id", input.id).eq("updated_at", input.version ?? "").select("id")
      : await this.sb.from("templates").insert({ workspace_id: workspaceId, starter_key: input.starterKey, name, body }).select("id"));
    if (rows.length === 0) throw templateNotSaved((await this.savedTemplates(workspaceId)).find((t) => t.id === input.id), input.version);
  }
  async deleteTemplate(workspaceId: string, id: string): Promise<void> {
    const rows = must<Row[]>(await this.sb.from("templates").delete().eq("workspace_id", workspaceId).eq("id", id).select("id"));
    if (rows.length === 0) throw new RepoError("forbidden", "Only an owner or admin can change templates.");
  }

  async draftReply(workspaceId: string, leadId: string, templateKey?: string): Promise<DraftResult> {
    const body = await this.templateText(workspaceId, leadId, templateKey);
    // One database call: reuse an open draft, or count the enquiry and create the draft atomically.
    const outcome = draftOutcome(await this.rpc<Row>("draft_reply", { p_workspace: workspaceId, p_lead: leadId, p_body: body }));
    if (!outcome.ok) return outcome;
    const message = (await this.listMessages(workspaceId, leadId)).find((m) => m.id === outcome.messageId);
    if (!message) throw new RepoError("unknown", "The draft was created but couldn't be loaded. Please reload.");
    return { ok: true, message, reused: outcome.reused };
  }

  private async setMessage(workspaceId: string, messageId: string, columns: Row): Promise<Message> {
    const rows = must<Row[]>(await this.sb.from("messages").update(columns)
      .eq("workspace_id", workspaceId).eq("id", messageId).select("*"));
    if (rows.length === 0) throw new RepoError("not_found", "That message can't be changed any more.");
    return toMessage(rows[0]);
  }

  async updateDraft(workspaceId: string, messageId: string, body: string): Promise<Message> {
    if (!body.trim()) throw new RepoError("invalid", "The message can't be empty.");
    return this.setMessage(workspaceId, messageId, { body });
  }
  async approveMessage(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, { status: "approved" });
  }
  async unapproveMessage(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, { status: "draft" });
  }
  async cancelMessage(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, { status: "cancelled" });
  }
  async markSent(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, { status: "sent" });
  }

  async listContacts(workspaceId: string, leadId: string): Promise<ContactEvent[]> {
    return must<Row[]>(await this.sb.from("lead_events").select("*").eq("workspace_id", workspaceId).eq("lead_id", leadId)
      .order("occurred_at", { ascending: false }).order("created_at", { ascending: false })).map(toContact);
  }
  async logContact(workspaceId: string, leadId: string, input: ContactInput): Promise<ContactEvent> {
    return toContact(must<Row>(await this.sb.from("lead_events")
      .insert(contactInsertRow(workspaceId, leadId, input)).select("*").single()));
  }
  async attentionQueue(workspaceId: string): Promise<AttentionItem[]> {
    const rows = await readPages((start, end) => this.sb
      .rpc("attention_queue", { p_workspace: workspaceId }, { count: "exact" }).range(start, end), "lead_id");
    return rows.map(toAttention);
  }

  async listTasks(workspaceId: string, leadId?: string): Promise<Task[]> {
    const rows = await readPages((start, end) => {
      let query = this.sb.from("tasks").select("*", { count: "exact" }).eq("workspace_id", workspaceId).neq("state", "cancelled");
      if (leadId) query = query.eq("lead_id", leadId);
      return query.order("due_on").order("id").range(start, end);
    });
    return rows.map(toTask);
  }
  async addFollowUp(workspaceId: string, leadId: string, dueOn: string): Promise<Task> {
    validateFollowUp(dueOn);
    return toTask(must<Row>(await this.sb.from("tasks")
      .insert({ workspace_id: workspaceId, lead_id: leadId, due_on: dueOn }).select("*").single()));
  }
  async completeTask(workspaceId: string, taskId: string): Promise<Task> {
    const rows = must<Row[]>(await this.sb.from("tasks").update({ state: "done" })
      .eq("workspace_id", workspaceId).eq("id", taskId).select("*"));
    if (rows.length === 0) throw new RepoError("not_found", "That task couldn't be found.");
    return toTask(rows[0]);
  }
  async listAppointments(workspaceId: string, leadId?: string): Promise<Appointment[]> {
    const rows = await readPages((start, end) => {
      let query = this.sb.from("appointments").select("*", { count: "exact" }).eq("workspace_id", workspaceId).is("cancelled_at", null);
      if (leadId) query = query.eq("lead_id", leadId);
      return query.order("starts_at").order("id").range(start, end);
    });
    return rows.map(toAppointment);
  }
  async addAppointment(workspaceId: string, leadId: string, startsAt: string, kind: Appointment["kind"]): Promise<Appointment> {
    const at = validateAppointment(startsAt);
    return toAppointment(must<Row>(await this.sb.from("appointments")
      .insert({ workspace_id: workspaceId, lead_id: leadId, starts_at: at, kind }).select("*").single()));
  }
  async recordOutcome(workspaceId: string, appointmentId: string, outcome: AppointmentOutcome): Promise<Appointment> {
    const rows = must<Row[]>(await this.sb.from("appointments").update({ outcome })
      .eq("workspace_id", workspaceId).eq("id", appointmentId).select("*"));
    if (rows.length === 0) throw new RepoError("not_found", "That appointment couldn't be found.");
    return toAppointment(rows[0]);
  }

  async relatedEnquiries(workspaceId: string, leadId: string): Promise<RelatedEnquiry[]> {
    return (await this.rpc<Row[]>("related_enquiries", { p_workspace: workspaceId, p_lead: leadId })).map(toRelated);
  }
  async customerData(workspaceId: string, leadId: string, alsoIds: readonly string[]): Promise<Row> {
    return this.rpc<Row>("customer_data", { p_workspace: workspaceId, p_lead: leadId, p_leads: [leadId, ...alsoIds] });
  }
  async deleteCustomer(workspaceId: string, leadId: string, opts: { alsoIds: readonly string[]; stopContact: boolean }): Promise<number> {
    return Number(await this.rpc<unknown>("delete_customer", { p_workspace: workspaceId, p_lead: leadId, p_leads: [leadId, ...opts.alsoIds], p_stop_contact: opts.stopContact }));
  }
  async businessData(workspaceId: string): Promise<Row> {
    return this.rpc<Row>("business_data", { p_workspace: workspaceId });
  }
  async deleteBusiness(workspaceId: string, confirmName: string): Promise<void> {
    await this.rpc<unknown>("delete_business", { p_workspace: workspaceId, p_confirm_name: confirmName });
  }

  async usage(workspaceId: string): Promise<Usage> {
    return usageFrom(await this.rpc<Row | null>("workspace_usage", { p_workspace: workspaceId }));
  }

  async today(workspaceId: string): Promise<TodaySummary> {
    return todayFrom(await this.rpc<Row>("today_summary", { p_workspace: workspaceId }));
  }

  async vehicles(workspaceId: string): Promise<VehicleInterest[]> {
    const rows = await readPages((start, end) => this.sb
      .rpc("vehicles_of_interest", { p_workspace: workspaceId }, { count: "exact" }).range(start, end), "key");
    return rows.map(toVehicle);
  }

  async report(workspaceId: string, from: string, to: string): Promise<PerformanceReport> {
    return reportFrom(await this.rpc<Row>("performance_report", { p_workspace: workspaceId, p_from: from, p_to: to }));
  }
}
