// Local backend: the real Supabase schema running in PGlite (in the browser, or in Node for tests).
// Every call runs as role `authenticated` with auth.uid() set, so RLS, plan gates and the
// approval/opt-out triggers apply exactly as in production. Multi-step operations use the same
// database functions as the live app (migration 3), so one test suite covers both.
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { RepoError, type Repo } from "./repo.ts";
import { draftText, templatesFor } from "./drafts.ts";
import type { SavedTemplate } from "../../../src/shared/templates.ts";
import { STORAGE_STUB_SQL, SUPABASE_STUB_SQL } from "./supabaseStub.ts";
import {
  contactInsertRow, draftOutcome, friendly, leadInsertRow, leadPatchColumns, ownerFrom, prospectRow, prospectsFrom, supportFrom, supportRequest, reportFrom, searchTerms, str, toAppointment, toAttention, toContact, toLead, toMessage, toRelated, toSavedTemplate, toTask, toVehicle,
  templateColumns, templateNotSaved,
  todayFrom, toWorkspace, usageFrom, validateAppointment, validateFollowUp, type Row,
} from "./shared.ts";
import type {
  Invitation, TeamView, OwnerSupport, SupportRequest, SupportTopic,
  Appointment, AppointmentOutcome, AttentionItem, ContactEvent, ContactInput, DemoUser, Division, DraftResult, HistoryEntry, Lead, LeadInput, LeadPatch, Message, OwnerDashboard, PerformanceReport, ProspectContact, ProspectInput, SalesPipeline, RelatedEnquiry, ReplyTemplate, Task, TemplateInput, TodaySummary, Usage, VehicleInterest,
  WorkspaceSummary,
} from "./types.ts";

export { normalisePhone } from "./shared.ts";

type Tx = Transaction | PGlite;
// ---------------------------------------------------------------------------
// Demo data (local mode only). Everything is fictional; emails use the reserved .invalid domain.
// ---------------------------------------------------------------------------
export const DEMO_USERS: readonly DemoUser[] = [
  { id: "d0000000-0000-4000-8000-000000000001", name: "Sam Owner", email: "sam.owner@example.invalid", description: "Owner of Demo Prestige Cars (Growth) and Example Estates (Essential)" },
  { id: "d0000000-0000-4000-8000-000000000002", name: "Alex Agent", email: "alex.agent@example.invalid", description: "Sales agent at Demo Prestige Cars" },
];
const DEMO_DRIVE_WS = "d1000000-0000-4000-8000-000000000001";
const DEMO_ESTATES_WS = "d1000000-0000-4000-8000-000000000002";

async function seedDemo(db: PGlite): Promise<void> {
  const [owner, agent] = DEMO_USERS;
  await db.query(
    `insert into workspaces (id, name, division, tier) values
       ($1, 'Demo Prestige Cars', 'drive', 'growth'), ($2, 'Example Estates', 'estates', 'essential')`,
    [DEMO_DRIVE_WS, DEMO_ESTATES_WS]);
  await db.query(
    `insert into members (workspace_id, user_id, role, email) values ($1, $3, 'owner', $5), ($1, $4, 'agent', $6), ($2, $3, 'owner', $5)`,
    [DEMO_DRIVE_WS, DEMO_ESTATES_WS, owner.id, agent.id, owner.email, agent.email]);
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const drive: Array<[string, string, string, Record<string, string>, string, number]> = [
    ["Jordan Example", "new", "DEMO-101", { vehicle: "Demo GT Coupé", registration: "DEMO1", askingPrice: "87950", budget: "89500", partExchange: "Yes", finance: "Yes",
      message: "Is the GT still available? I'd like a test drive on Saturday and I have a car to part exchange. What would finance look like?" },
      "Arrived 21:47 as a forwarded marketplace enquiry, after the showroom closed. No reply yet.", -1],
    ["Casey Sample", "contacted", "DEMO-214", { vehicle: "Example Grand Tourer", registration: "DEMO2", askingPrice: "114950", budget: "112000", partExchange: "No", finance: "Unspecified",
      message: "Please could you send me a brochure? I'm just looking for now." },
      "Brochure sent 9 days ago. No reply since. Follow-up due today.", -9],
    ["Morgan Fiction", "appointment", "DEMO-087", { vehicle: "Fictional Roadster", budget: "74000", partExchange: "Yes", finance: "No" },
      "Test drive booked for tomorrow at 11:00.", -4],
    ["Riley Demo", "qualified", "DEMO-330", { vehicle: "Example Touring SUV", budget: "68000", partExchange: "Unspecified", finance: "Yes" },
      "Finance pre-check requested. Prefers contact after 6pm.", -2],
    ["Quinn Fiction", "new", "DEMO-101", { vehicle: "Demo GT Coupé", registration: "DEMO1", askingPrice: "87950", budget: "", partExchange: "Unspecified", finance: "Unspecified",
      message: "Hi, is this still available? Could I come and see it this week?" },
      "Asked if the car is still available. Nobody has replied.", -4], // always overdue, whatever day the demo is opened
  ];
  let n = 0;
  for (const [name, status, stock, details, nextAction, offset] of drive) {
    n++;
    await db.query(
      `insert into leads (workspace_id, name, email, source, status, stock_ref, details, next_action, received_at)
       values ($1, $2, $3, 'website', $4, $5, $6, $7, $8)`,
      [DEMO_DRIVE_WS, name, `demo-${n}@example.invalid`, status, stock, JSON.stringify(details), nextAction, day(offset)]);
  }
  await db.query(
    `insert into leads (workspace_id, name, email, source, status, details, lost_reason, received_at)
     values ($1, 'Avery Sample', 'demo-lost@example.invalid', 'website', 'lost', $2, 'Bought elsewhere: our first reply took 2 days', $3)`,
    [DEMO_DRIVE_WS, JSON.stringify({ vehicle: "Example Touring SUV", budget: "64000" }), day(-15)]);
  await db.query(
    `insert into leads (workspace_id, name, email, source, status, details, received_at)
     values ($1, 'Pat Placeholder', 'demo-estates@example.invalid', 'website', 'new', $2, $3)`,
    [DEMO_ESTATES_WS, JSON.stringify({ property: "Example Gardens, Plot 01", intent: "Buy", budget: "650000" }), day(-1)]);
  // Keep the story consistent (ChatGPT review): Jordan's enquiry came in yesterday at 21:47 UK time,
  // forwarded from a car marketplace listing.
  await db.query(
    `update leads set source = 'marketplace',
       received_at = ((((now() at time zone 'Europe/London')::date - 1) + time '21:47') at time zone 'Europe/London')
     where workspace_id = $1 and name = 'Jordan Example'`, [DEMO_DRIVE_WS]);
  // Leads that have moved on were really contacted: log it, so only genuine gaps need attention.
  for (const [name, channel, note, offset] of [
    ["Casey Sample", "email", "Sent the brochure.", -8.9],
    ["Morgan Fiction", "phone", "Booked the test drive.", -3.8],
    ["Riley Demo", "phone", "Talked through finance options.", -1.9],
  ] as const) {
    await db.query(
      `insert into lead_events (workspace_id, lead_id, direction, channel, note, occurred_at, created_by)
       select workspace_id, id, 'outbound', $2, $3, $4, $5 from leads where workspace_id = $1 and name = $6`,
      [DEMO_DRIVE_WS, channel, note, day(offset), agent.id, name]);
  }
  const [casey] = (await db.query<{ id: string }>("select id from leads where name = 'Casey Sample'")).rows;
  await db.query("insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, (now() at time zone 'Europe/London')::date)", [DEMO_DRIVE_WS, casey.id]);
  const [morgan] = (await db.query<{ id: string }>("select id from leads where name = 'Morgan Fiction'")).rows;
  await db.query(
    `insert into appointments (workspace_id, lead_id, kind, starts_at)
      values ($1, $2, 'test_drive', (((now() at time zone 'Europe/London')::date + 1) + time '11:00') at time zone 'Europe/London')`,
    [DEMO_DRIVE_WS, morgan.id]);
}

export interface Migration {
  /** File name, e.g. 20261219000003_app_functions.sql. Applied in name order. */
  name: string;
  sql: string;
}

/**
 * Creates or upgrades the local database: applies any migrations it hasn't applied yet, recording
 * them in local_meta.applied (outside `public`, so it never reaches the app). Demo data is seeded
 * once, on a brand-new database.
 */
export async function initLocalDatabase(db: PGlite, migrations: readonly Migration[], opts: { demo?: boolean } = {}): Promise<void> {
  const fresh = !(await db.query<{ ok: boolean }>("select to_regclass('public.plans') is not null as ok")).rows[0].ok;
  await db.exec(`create schema if not exists local_meta;
    create table if not exists local_meta.applied (name text primary key, applied_at timestamptz not null default now());`);
  if (fresh) {
    await db.exec(SUPABASE_STUB_SQL);
  } else await db.exec(STORAGE_STUB_SQL); // Demos opened before photos existed.
  if (!fresh && (await db.query("select 1 from local_meta.applied limit 1")).rows.length === 0) {
    // Demo databases made before tracking existed had exactly the first two migrations.
    for (const m of migrations.filter((x) => x.name < "20261219000003")) {
      await db.query("insert into local_meta.applied (name) values ($1) on conflict do nothing", [m.name]);
    }
  }
  const done = new Set((await db.query<{ name: string }>("select name from local_meta.applied")).rows.map((r) => r.name));
  for (const m of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (done.has(m.name)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.sql);
      await tx.query("insert into local_meta.applied (name) values ($1)", [m.name]);
    });
  }
  if (fresh && opts.demo !== false) await seedDemo(db);
}

// ---------------------------------------------------------------------------
// Repo
// ---------------------------------------------------------------------------
/** Leads plus their earliest pending follow-up: the lead_overview view (RLS applies; migration 3). */
const LEAD_SELECT = "select l.* from lead_overview l";

async function readLead(tx: Tx, workspaceId: string, leadId: string): Promise<Lead | null> {
  const [r] = (await tx.query<Row>(`${LEAD_SELECT} where l.workspace_id = $1 and l.id = $2`, [workspaceId, leadId])).rows;
  return r ? toLead(r) : null;
}

export class LocalRepo implements Repo {
  readonly mode = "local" as const;
  readonly userId: string;
  private readonly db: PGlite;

  constructor(db: PGlite, userId: string) {
    this.db = db;
    this.userId = userId;
  }

  /** Runs as the signed-in user (role authenticated, auth.uid() set): RLS and triggers apply. */
  private async asUser<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
          [this.userId, JSON.stringify({ sub: this.userId, email: DEMO_USERS.find((u) => u.id === this.userId)?.email ?? "" })]);
        await tx.exec("set local role authenticated");
        return fn(tx);
      });
    } catch (error) {
      throw friendly(error);
    }
  }

  private async rpc<T = Row>(fn: string, args: unknown[]): Promise<T> {
    const placeholders = args.map((_, i) => `$${i + 1}`).join(", ");
    return this.asUser(async (tx) => (await tx.query<{ r: T }>(`select public.${fn}(${placeholders}) as r`, args)).rows[0].r);
  }

  readonly photos = { upload: () => this.market<void>(), urls: () => this.market<Record<string, string>>(), remove: () => this.market<void>() };
  async market<T>(): Promise<T> {
    throw new RepoError("forbidden", "The marketplace controls are only for LeadRevive's owner.");
  }
  async supportInbox(): Promise<OwnerSupport> {
    return supportFrom(await this.rpc<Row>("support_inbox", []));
  }
  async answerSupport(id: string, reply: string): Promise<void> {
    await this.rpc<unknown>("answer_support", [id, reply]);
  }
  async deleteSupport(id: string): Promise<void> {
    await this.rpc<unknown>("delete_support", [id]);
  }
  async markProblemFixed(id: string, note: string): Promise<void> {
    await this.rpc<unknown>("mark_problem_fixed", [id, note]);
  }
  async askSupport(workspaceId: string, topic: SupportTopic, message: string): Promise<void> {
    await this.rpc<unknown>("ask_support", [workspaceId, topic, message]);
  }
  async mySupportRequests(): Promise<SupportRequest[]> {
    return (await this.rpc<Row[]>("my_support_requests", [])).map(supportRequest);
  }
  async reportProblem(kind: string, screen: string, detail: string, version: string): Promise<void> {
    await this.rpc<unknown>("report_problem", [kind, screen, detail, version]);
  }
  team(workspaceId: string): Promise<TeamView> { return this.rpc<TeamView>("team", [workspaceId]); }
  async inviteStaff(workspaceId: string, email: string, role: "agent" | "admin"): Promise<void> { await this.rpc<unknown>("invite_staff", [workspaceId, email, role]); }
  async cancelInvite(workspaceId: string, inviteId: string): Promise<void> { await this.rpc<unknown>("cancel_invite", [workspaceId, inviteId]); }
  async setStaffRole(workspaceId: string, memberId: string, role: "agent" | "admin"): Promise<void> {
    await this.asUser(async (tx) => {
      const { rows } = await tx.query("update members set role = $3 where workspace_id = $1 and id = $2 returning id", [workspaceId, memberId, role]);
      if (!rows.length) throw new RepoError("not_found", "That person is no longer on your team.");
    });
  }
  async removeStaff(workspaceId: string, memberId: string): Promise<void> { await this.rpc<unknown>("remove_staff", [workspaceId, memberId]); }
  myInvitations(): Promise<Invitation[]> { return this.rpc<Invitation[]>("my_invitations", []); }
  answerInvitation(inviteId: string, accept: boolean): Promise<string | null> { return this.rpc<string | null>("answer_invitation", [inviteId, accept]); }
  async isPlatformOwner(): Promise<boolean> {
    return (await this.rpc<unknown>("is_platform_owner", [])) === true;
  }
  async ownerDashboard(): Promise<OwnerDashboard> {
    return ownerFrom(await this.rpc<Row>("owner_dashboard", []));
  }
  async salesPipeline(): Promise<SalesPipeline> {
    return prospectsFrom(await this.rpc<Row>("sales_pipeline", []));
  }
  async saveProspect(id: string | null, input: ProspectInput): Promise<void> {
    await this.rpc<unknown>("save_prospect", [id, prospectRow(input)]);
  }
  async logProspectContact(id: string, contact: ProspectContact): Promise<void> {
    await this.rpc<unknown>("log_prospect_contact", [id, contact.direction, contact.channel, contact.happenedOn, contact.note]);
  }
  async optOutProspect(id: string): Promise<void> {
    await this.rpc<unknown>("opt_out_prospect", [id]);
  }
  async deleteProspect(id: string): Promise<void> {
    await this.rpc<unknown>("delete_prospect", [id]);
  }
  async setTestBusiness(workspaceId: string, isTest: boolean): Promise<void> {
    await this.rpc<unknown>("set_test_business", [workspaceId, isTest]);
  }

  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      `select w.id, w.name, w.division, w.tier, m.role from workspaces w
       join members m on m.workspace_id = w.id and m.user_id = auth.uid() order by w.name`)).rows.map(toWorkspace));
  }

  async createWorkspace(name: string, division: Division): Promise<WorkspaceSummary> {
    const id = await this.rpc<string>("create_my_workspace", [name, division]);
    const ws = (await this.listWorkspaces()).find((w) => w.id === str(id));
    if (!ws) throw new RepoError("unknown", "The workspace was created but couldn't be loaded. Please reload.");
    return ws;
  }

  async listLeads(workspaceId: string, opts: { status?: Lead["status"]; search?: string } = {}): Promise<Lead[]> {
    const { text, phone, matchesNothing } = searchTerms(opts.search);
    if (matchesNothing) return [];
    const like = text ? `%${text}%` : null;
    return this.asUser(async (tx) => (await tx.query<Row>(
      `${LEAD_SELECT} where l.workspace_id = $1
         and ($2::lead_status is null or l.status = $2)
         and (($3::text is null and $4::text is null)
              or l.name ilike $3 or l.email ilike $3 or l.stock_ref ilike $3 or l.details_text ilike $3
              or l.phone_e164 like '%' || $4 || '%')
       order by l.received_at desc, l.id`, [workspaceId, opts.status ?? null, like, phone])).rows.map(toLead));
  }

  async getLead(workspaceId: string, leadId: string): Promise<Lead | null> {
    return this.asUser((tx) => readLead(tx, workspaceId, leadId));
  }

  async createLead(workspaceId: string, input: LeadInput): Promise<Lead> {
    const row = leadInsertRow(workspaceId, input);
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<{ id: string }>(
        `insert into leads (workspace_id, name, email, phone_e164, source, campaign, stock_ref, next_action, details,
                            external_ref, received_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, coalesce($11::timestamptz, now())) returning id`,
        [row.workspace_id, row.name, row.email, row.phone_e164, row.source, row.campaign, row.stock_ref, row.next_action,
          JSON.stringify(row.details), row.external_ref, row.received_at])).rows;
      return (await readLead(tx, workspaceId, r.id))!;
    });
  }

  async updateLead(workspaceId: string, leadId: string, patch: LeadPatch): Promise<Lead> {
    const columns = leadPatchColumns(patch);
    const keys = Object.keys(columns);
    return this.asUser(async (tx) => {
      if (keys.length > 0) {
        const sets = keys.map((k, i) => `${k} = $${i + 3}`).join(", ");
        const values = keys.map((k) => (k === "details" ? JSON.stringify(columns[k]) : columns[k]));
        const changed = await tx.query(`update leads set ${sets} where workspace_id = $1 and id = $2`,
          [workspaceId, leadId, ...values]);
        if (!changed.affectedRows) throw new RepoError("not_found", "That lead couldn't be found, or you can't edit it.");
      }
      const lead = await readLead(tx, workspaceId, leadId);
      if (!lead) throw new RepoError("not_found", "That lead couldn't be found.");
      return lead;
    });
  }

  async optOut(workspaceId: string, leadId: string): Promise<void> {
    await this.rpc("opt_out_lead", [workspaceId, leadId]);
  }

  async history(workspaceId: string, leadId: string): Promise<HistoryEntry[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      "select from_status, to_status, changed_at from lead_status_history where workspace_id = $1 and lead_id = $2 order by id",
      [workspaceId, leadId])).rows.map((r) => ({
      fromStatus: (r.from_status ?? null) as HistoryEntry["fromStatus"], toStatus: r.to_status as HistoryEntry["toStatus"],
      changedAt: str(r.changed_at),
    })));
  }

  async listMessages(workspaceId: string, leadId: string): Promise<Message[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      "select * from messages where workspace_id = $1 and lead_id = $2 order by created_at, id", [workspaceId, leadId])).rows.map(toMessage));
  }

  private async savedTemplates(workspaceId: string): Promise<SavedTemplate[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      "select *, updated_at::text as version from templates where workspace_id = $1 order by name, id", [workspaceId])).rows.map(toSavedTemplate));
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
    const changed = await this.asUser(async (tx) => {
      const done = input.id
        ? await tx.query("update templates set name = $3, body = $4 where workspace_id = $1 and id = $2 and updated_at = $5::timestamptz", [workspaceId, input.id, name, body, input.version])
        : await tx.query("insert into templates (workspace_id, starter_key, name, body) values ($1, $2, $3, $4)", [workspaceId, input.starterKey, name, body]);
      return done.affectedRows;
    });
    if (!changed) throw templateNotSaved((await this.savedTemplates(workspaceId)).find((t) => t.id === input.id), input.version);
  }
  async deleteTemplate(workspaceId: string, id: string): Promise<void> {
    await this.asUser(async (tx) => {
      const done = await tx.query("delete from templates where workspace_id = $1 and id = $2", [workspaceId, id]);
      if (!done.affectedRows) throw new RepoError("forbidden", "Only an owner or admin can change templates.");
    });
  }

  async draftReply(workspaceId: string, leadId: string, templateKey?: string): Promise<DraftResult> {
    const body = await this.templateText(workspaceId, leadId, templateKey);
    // One database call: reuse an open draft, or count the enquiry and create the draft atomically.
    const outcome = draftOutcome(await this.rpc<Row>("draft_reply", [workspaceId, leadId, body]));
    if (!outcome.ok) return outcome;
    const message = (await this.listMessages(workspaceId, leadId)).find((m) => m.id === outcome.messageId);
    if (!message) throw new RepoError("unknown", "The draft was created but couldn't be loaded. Please reload.");
    return { ok: true, message, reused: outcome.reused };
  }

  private async setMessage(workspaceId: string, messageId: string, sql: string, params: unknown[]): Promise<Message> {
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<Row>(`update messages set ${sql} where workspace_id = $1 and id = $2 returning *`,
        [workspaceId, messageId, ...params])).rows;
      if (!r) throw new RepoError("not_found", "That message can't be changed any more.");
      return toMessage(r);
    });
  }

  async updateDraft(workspaceId: string, messageId: string, body: string): Promise<Message> {
    if (!body.trim()) throw new RepoError("invalid", "The message can't be empty.");
    return this.setMessage(workspaceId, messageId, "body = $3", [body]);
  }
  async approveMessage(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, "status = 'approved'", []);
  }
  async unapproveMessage(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, "status = 'draft'", []);
  }
  async cancelMessage(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, "status = 'cancelled'", []);
  }
  async markSent(workspaceId: string, messageId: string): Promise<Message> {
    return this.setMessage(workspaceId, messageId, "status = 'sent'", []);
  }

  async listContacts(workspaceId: string, leadId: string): Promise<ContactEvent[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      "select * from lead_events where workspace_id = $1 and lead_id = $2 order by occurred_at desc, created_at desc",
      [workspaceId, leadId])).rows.map(toContact));
  }
  async logContact(workspaceId: string, leadId: string, input: ContactInput): Promise<ContactEvent> {
    const row = contactInsertRow(workspaceId, leadId, input);
    return this.asUser(async (tx) => toContact((await tx.query<Row>(
      `insert into lead_events (workspace_id, lead_id, direction, channel, note, occurred_at)
       values ($1, $2, $3, $4, $5, coalesce($6::timestamptz, now())) returning *`,
      [row.workspace_id, row.lead_id, row.direction, row.channel, row.note, row.occurred_at ?? null])).rows[0]));
  }
  async attentionQueue(workspaceId: string): Promise<AttentionItem[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      "select * from attention_queue($1)", [workspaceId])).rows.map(toAttention));
  }

  async listTasks(workspaceId: string, leadId?: string): Promise<Task[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      `select *, due_on::text as due_on_text from tasks where workspace_id = $1 and ($2::uuid is null or lead_id = $2)
         and state <> 'cancelled' order by due_on`, [workspaceId, leadId ?? null])).rows.map(toTask));
  }
  async addFollowUp(workspaceId: string, leadId: string, dueOn: string): Promise<Task> {
    validateFollowUp(dueOn);
    return this.asUser(async (tx) => toTask((await tx.query<Row>(
      "insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, $3) returning *, due_on::text as due_on_text",
      [workspaceId, leadId, dueOn])).rows[0]));
  }
  async completeTask(workspaceId: string, taskId: string): Promise<Task> {
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<Row>(
        "update tasks set state = 'done' where workspace_id = $1 and id = $2 returning *, due_on::text as due_on_text",
        [workspaceId, taskId])).rows;
      if (!r) throw new RepoError("not_found", "That task couldn't be found.");
      return toTask(r);
    });
  }
  async listAppointments(workspaceId: string, leadId?: string): Promise<Appointment[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      `select * from appointments where workspace_id = $1 and ($2::uuid is null or lead_id = $2) and cancelled_at is null
       order by starts_at`, [workspaceId, leadId ?? null])).rows.map(toAppointment));
  }
  async addAppointment(workspaceId: string, leadId: string, startsAt: string, kind: Appointment["kind"]): Promise<Appointment> {
    const at = validateAppointment(startsAt);
    return this.asUser(async (tx) => toAppointment((await tx.query<Row>(
      "insert into appointments (workspace_id, lead_id, starts_at, kind) values ($1, $2, $3, $4) returning *",
      [workspaceId, leadId, at, kind])).rows[0]));
  }
  async recordOutcome(workspaceId: string, appointmentId: string, outcome: AppointmentOutcome): Promise<Appointment> {
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<Row>(
        "update appointments set outcome = $3 where workspace_id = $1 and id = $2 returning *",
        [workspaceId, appointmentId, outcome])).rows;
      if (!r) throw new RepoError("not_found", "That appointment couldn't be found.");
      return toAppointment(r);
    });
  }

  async relatedEnquiries(workspaceId: string, leadId: string): Promise<RelatedEnquiry[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      "select * from related_enquiries($1, $2)", [workspaceId, leadId])).rows.map(toRelated));
  }
  async customerData(workspaceId: string, leadId: string, alsoIds: readonly string[]): Promise<Row> {
    return this.rpc<Row>("customer_data", [workspaceId, leadId, [leadId, ...alsoIds]]);
  }
  async deleteCustomer(workspaceId: string, leadId: string, opts: { alsoIds: readonly string[]; stopContact: boolean }): Promise<number> {
    return Number(await this.rpc<unknown>("delete_customer", [workspaceId, leadId, [leadId, ...opts.alsoIds], opts.stopContact]));
  }
  async businessData(workspaceId: string): Promise<Row> {
    return this.rpc<Row>("business_data", [workspaceId]);
  }
  async deleteBusiness(workspaceId: string, confirmName: string): Promise<void> {
    await this.rpc<unknown>("delete_business", [workspaceId, confirmName]);
  }

  async usage(workspaceId: string): Promise<Usage> {
    return usageFrom(await this.rpc<Row | null>("workspace_usage", [workspaceId]));
  }

  async today(workspaceId: string): Promise<TodaySummary> {
    return todayFrom(await this.rpc<Row>("today_summary", [workspaceId]));
  }

  async vehicles(workspaceId: string): Promise<VehicleInterest[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      "select * from vehicles_of_interest($1)", [workspaceId])).rows.map(toVehicle));
  }

  async report(workspaceId: string, from: string, to: string): Promise<PerformanceReport> {
    return reportFrom(await this.rpc<Row>("performance_report", [workspaceId, from, to]));
  }
}
