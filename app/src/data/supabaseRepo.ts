// Live backend: the same Repo interface over the Supabase project, using only the publishable key and
// the signed-in user's session. All rules are enforced by the database (RLS, triggers and the
// migration-3 functions, which the local test suite also exercises).
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepoError, type Repo } from "./repo.ts";
import { templateDraft } from "./drafts.ts";
import {
  draftOutcome, friendly, leadInsertRow, leadPatchColumns, searchTerms, str, toAppointment, toLead, toMessage, toTask,
  todayFrom, toWorkspace, usageFrom, validateAppointment, validateFollowUp, type Row,
} from "./shared.ts";
import type {
  Appointment, Division, DraftResult, HistoryEntry, Lead, LeadInput, LeadPatch, Message, Task, TodaySummary, Usage,
  WorkspaceSummary,
} from "./types.ts";

type Result<T> = { data: T | null; error: unknown };

/** Throws a friendly RepoError for any Supabase error; otherwise returns the data. */
function must<T>(res: Result<T>): T {
  if (res.error) throw friendly(res.error);
  return res.data as T;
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
    let query = this.sb.from("lead_overview").select("*").eq("workspace_id", workspaceId);
    if (opts.status) query = query.eq("status", opts.status);
    const any: string[] = [];
    if (text) any.push(...["name", "email", "stock_ref", "details_text"].map((c) => `${c}.ilike."*${text}*"`));
    if (phone) any.push(`phone_e164.like."*${phone}*"`);
    if (any.length) query = query.or(any.join(","));
    return must<Row[]>(await query.order("received_at", { ascending: false })).map(toLead);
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

  async draftReply(workspaceId: string, leadId: string): Promise<DraftResult> {
    const [lead, ws] = await Promise.all([
      this.getLead(workspaceId, leadId),
      this.listWorkspaces().then((all) => all.find((w) => w.id === workspaceId)),
    ]);
    if (!lead) throw new RepoError("not_found", "That lead couldn't be found.");
    if (!ws) throw new RepoError("forbidden", "You don't have access to this workspace.");
    const outcome = draftOutcome(await this.rpc<Row>("draft_reply", {
      p_workspace: workspaceId, p_lead: leadId, p_body: templateDraft(ws.division, lead.name, lead.details, ws.name),
    }));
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

  async listTasks(workspaceId: string, leadId?: string): Promise<Task[]> {
    let query = this.sb.from("tasks").select("*").eq("workspace_id", workspaceId).neq("state", "cancelled");
    if (leadId) query = query.eq("lead_id", leadId);
    return must<Row[]>(await query.order("due_on")).map(toTask);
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
    let query = this.sb.from("appointments").select("*").eq("workspace_id", workspaceId).is("cancelled_at", null);
    if (leadId) query = query.eq("lead_id", leadId);
    return must<Row[]>(await query.order("starts_at")).map(toAppointment);
  }
  async addAppointment(workspaceId: string, leadId: string, startsAt: string, kind: Appointment["kind"]): Promise<Appointment> {
    const at = validateAppointment(startsAt);
    return toAppointment(must<Row>(await this.sb.from("appointments")
      .insert({ workspace_id: workspaceId, lead_id: leadId, starts_at: at, kind }).select("*").single()));
  }

  async usage(workspaceId: string): Promise<Usage> {
    return usageFrom(await this.rpc<Row | null>("workspace_usage", { p_workspace: workspaceId }));
  }

  async today(workspaceId: string): Promise<TodaySummary> {
    return todayFrom(await this.rpc<Row>("today_summary", { p_workspace: workspaceId }));
  }
}
