// Local backend: the real Supabase schema running in PGlite (in the browser, or in Node for tests).
// Every user call runs as role `authenticated` with auth.uid() set, so RLS, plan gates and the
// approval/opt-out triggers apply exactly as they will in production. "Backend" calls (usage
// metering) run as service_role, mirroring what an Edge Function will do.
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { RepoError, type Repo } from "./repo.ts";
import { templateDraft } from "./drafts.ts";
import { SUPABASE_STUB_SQL } from "./supabaseStub.ts";
import type {
  Appointment, DemoUser, Division, DraftResult, HistoryEntry, Lead, LeadInput, LeadPatch, Message, Task, TodaySummary, Usage,
  WorkspaceSummary,
} from "./types.ts";

type Tx = Transaction | PGlite;
type Row = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Demo data (local mode only). Everything is fictional; emails use the reserved .invalid domain.
// ---------------------------------------------------------------------------
export const DEMO_USERS: readonly DemoUser[] = [
  { id: "d0000000-0000-4000-8000-000000000001", name: "Sam Owner", description: "Owner of Demo Prestige Cars (Growth) and Example Estates (Essential)" },
  { id: "d0000000-0000-4000-8000-000000000002", name: "Alex Agent", description: "Sales agent at Demo Prestige Cars" },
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
    `insert into members (workspace_id, user_id, role) values ($1, $3, 'owner'), ($1, $4, 'agent'), ($2, $3, 'owner')`,
    [DEMO_DRIVE_WS, DEMO_ESTATES_WS, owner.id, agent.id]);
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const drive: Array<[string, string, string, Record<string, string>, string, number]> = [
    ["Jordan Example", "new", "DEMO-101", { vehicle: "Demo GT Coupé", budget: "89500", partExchange: "Yes", finance: "Yes" },
      "Arrived 21:47 as a forwarded marketplace enquiry, after the showroom closed. No reply yet.", -1],
    ["Casey Sample", "contacted", "DEMO-214", { vehicle: "Example Grand Tourer", budget: "112000", partExchange: "No", finance: "Unspecified" },
      "Brochure sent 9 days ago. No reply since. Follow-up due today.", -9],
    ["Morgan Fiction", "appointment", "DEMO-087", { vehicle: "Fictional Roadster", budget: "74000", partExchange: "Yes", finance: "No" },
      "Test drive booked for tomorrow at 11:00.", -4],
    ["Riley Demo", "qualified", "DEMO-330", { vehicle: "Example Touring SUV", budget: "68000", partExchange: "Unspecified", finance: "Yes" },
      "Finance pre-check requested. Prefers contact after 6pm.", -2],
    ["Quinn Fiction", "new", "DEMO-102", { vehicle: "Demo GT Coupé", budget: "", partExchange: "Unspecified", finance: "Unspecified" },
      "Asked if the car is still available.", 0],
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
  const [casey] = (await db.query<{ id: string }>("select id from leads where name = 'Casey Sample'")).rows;
  await db.query("insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, current_date)", [DEMO_DRIVE_WS, casey.id]);
  const [morgan] = (await db.query<{ id: string }>("select id from leads where name = 'Morgan Fiction'")).rows;
  await db.query(
    "insert into appointments (workspace_id, lead_id, kind, starts_at) values ($1, $2, 'test_drive', $3)",
    [DEMO_DRIVE_WS, morgan.id, new Date(new Date().setHours(11, 0, 0, 0) + 86_400_000).toISOString()]);
}

/** Creates the schema (once) in a PGlite database. `migrations` are the SQL files in order. */
export async function initLocalDatabase(db: PGlite, migrations: readonly string[], opts: { demo?: boolean } = {}): Promise<void> {
  const exists = (await db.query<{ ok: boolean }>("select to_regclass('public.plans') is not null as ok")).rows[0].ok;
  if (exists) return;
  await db.exec(SUPABASE_STUB_SQL);
  for (const sql of migrations) await db.exec(sql);
  if (opts.demo !== false) await seedDemo(db);
}

// ---------------------------------------------------------------------------
// Row mapping
// ---------------------------------------------------------------------------
const str = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : str(v));

function toLead(r: Row): Lead {
  return {
    id: str(r.id), workspaceId: str(r.workspace_id), clientId: strOrNull(r.client_id), name: str(r.name),
    email: strOrNull(r.email), phone: strOrNull(r.phone_e164), source: str(r.source), campaign: strOrNull(r.campaign),
    status: r.status as Lead["status"], stockRef: strOrNull(r.stock_ref), nextAction: strOrNull(r.next_action),
    lostReason: strOrNull(r.lost_reason), details: (r.details ?? {}) as Record<string, string>,
    optedOut: r.opted_out_at !== null && r.opted_out_at !== undefined, nextFollowUpOn: strOrNull(r.next_follow_up),
    receivedAt: str(r.received_at), createdAt: str(r.created_at), updatedAt: str(r.updated_at),
  };
}

/** Leads plus their earliest pending follow-up (tasks are RLS-filtered like everything else). */
const LEAD_SELECT = `select l.*, (select min(t.due_on)::text from tasks t
    where t.workspace_id = l.workspace_id and t.lead_id = l.id and t.state = 'pending') as next_follow_up
  from leads l`;

async function readLead(tx: Tx, workspaceId: string, leadId: string): Promise<Lead | null> {
  const [r] = (await tx.query<Row>(`${LEAD_SELECT} where l.workspace_id = $1 and l.id = $2`, [workspaceId, leadId])).rows;
  return r ? toLead(r) : null;
}

function toMessage(r: Row): Message {
  return {
    id: str(r.id), leadId: str(r.lead_id), direction: r.direction as Message["direction"],
    channel: r.channel as Message["channel"], recipient: strOrNull(r.recipient), body: str(r.body),
    status: r.status as Message["status"], approvedBy: strOrNull(r.approved_by), approvedAt: strOrNull(r.approved_at),
    sentAt: strOrNull(r.sent_at), contentVersion: Number(r.content_version), createdAt: str(r.created_at),
  };
}

const toTask = (r: Row): Task => ({
  id: str(r.id), leadId: str(r.lead_id), dueOn: str(r.due_on_text), state: r.state as Task["state"],
});
const toAppointment = (r: Row): Appointment => ({
  id: str(r.id), leadId: str(r.lead_id), kind: r.kind as Appointment["kind"], startsAt: str(r.starts_at),
  cancelledAt: strOrNull(r.cancelled_at),
});

/** Turns Postgres errors into messages a dealer can understand. */
function friendly(error: unknown): RepoError {
  if (error instanceof RepoError) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/opted out/i.test(message)) return new RepoError("opted_out", "This person has opted out, so nothing can be sent to them.");
  if (/leads_external_ref_uidx/.test(message)) {
    return new RepoError("duplicate", "This enquiry has already been imported (same source and reference).");
  }
  if (/row-level security/i.test(message)) {
    return new RepoError("plan", "That isn't available to you: your plan doesn't include it, or you don't have access.");
  }
  if (/permission denied|owner or admin|insufficient/i.test(message)) {
    return new RepoError("forbidden", message.includes("owner or admin") ? message : "You don't have permission to do that.");
  }
  if (/check constraint|violates|invalid input|cannot|must/i.test(message)) {
    if (/leads_email_check/.test(message)) return new RepoError("invalid", "That email address doesn't look right.");
    if (/leads_phone_e164_check/.test(message)) return new RepoError("invalid", "That phone number doesn't look right. UK numbers like 07700 900123 are fine; other countries start with +.");
    if (/lost_reason|leads_check/.test(message)) return new RepoError("invalid", "Please give a reason when marking a lead as lost.");
    return new RepoError("invalid", message.replace(/^error:\s*/i, ""));
  }
  return new RepoError("unknown", "Something went wrong. Please try again.");
}

// ---------------------------------------------------------------------------
// Repo
// ---------------------------------------------------------------------------
export class LocalRepo implements Repo {
  readonly mode = "local" as const;
  readonly userId: string;
  private readonly db: PGlite;

  constructor(db: PGlite, userId: string) {
    this.db = db;
    this.userId = userId;
  }

  private async asUser<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        await becomeUser(tx, this.userId);
        return fn(tx);
      });
    } catch (error) {
      throw friendly(error);
    }
  }

  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      `select w.id, w.name, w.division, w.tier, m.role from workspaces w
       join members m on m.workspace_id = w.id and m.user_id = auth.uid() order by w.name`)).rows.map((r) => ({
      id: str(r.id), name: str(r.name), division: r.division as Division, tier: r.tier as WorkspaceSummary["tier"],
      role: r.role as WorkspaceSummary["role"],
    })));
  }

  async listLeads(workspaceId: string, opts: { status?: Lead["status"]; search?: string } = {}): Promise<Lead[]> {
    const raw = opts.search?.trim() ?? "";
    const search = raw ? `%${raw.replace(/[\\%_]/g, (c) => "\\" + c)}%` : null;
    // Phone search: "07700 900123", "+44 7700…" and partial digits all match the stored +44… number.
    const phone = /^[\d\s+()\-.]{4,}$/.test(raw) ? normalisePhone(raw)?.replace(/^\+?/, "") ?? null : null;
    return this.asUser(async (tx) => (await tx.query<Row>(
      `${LEAD_SELECT} where l.workspace_id = $1
         and ($2::lead_status is null or l.status = $2)
         and ($3::text is null or l.name ilike $3 or l.email ilike $3 or l.stock_ref ilike $3 or l.details::text ilike $3
              or ($4::text is not null and l.phone_e164 like '%' || $4 || '%'))
       order by l.received_at desc`, [workspaceId, opts.status ?? null, search, phone])).rows.map(toLead));
  }

  async getLead(workspaceId: string, leadId: string): Promise<Lead | null> {
    return this.asUser((tx) => readLead(tx, workspaceId, leadId));
  }

  async createLead(workspaceId: string, input: LeadInput): Promise<Lead> {
    const name = input.name?.trim();
    if (!name) throw new RepoError("invalid", "Please enter the customer's name.");
    let receivedAt: string | null = null;
    if (input.receivedAt) {
      const t = Date.parse(input.receivedAt);
      if (Number.isNaN(t)) throw new RepoError("invalid", "The enquiry date isn't a valid date.");
      // A forwarded email can't be from the future; small clock differences are tolerated.
      receivedAt = new Date(Math.min(t, Date.now())).toISOString();
    }
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<{ id: string }>(
        `insert into leads (workspace_id, name, email, phone_e164, source, campaign, stock_ref, next_action, details,
                            external_ref, received_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, coalesce($11::timestamptz, now())) returning id`,
        [workspaceId, name, blank(input.email), normalisePhone(input.phone), input.source?.trim() || "manual",
          blank(input.campaign), blank(input.stockRef), blank(input.nextAction), JSON.stringify(input.details ?? {}),
          blank(input.externalRef), receivedAt])).rows;
      return (await readLead(tx, workspaceId, r.id))!;
    });
  }

  async updateLead(workspaceId: string, leadId: string, patch: LeadPatch): Promise<Lead> {
    const columns: Record<string, unknown> = {};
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
    if (patch.details !== undefined) columns.details = JSON.stringify(patch.details);
    const keys = Object.keys(columns);
    return this.asUser(async (tx) => {
      if (keys.length > 0) {
        const sets = keys.map((k, i) => `${k} = $${i + 3}`).join(", ");
        const changed = await tx.query(`update leads set ${sets} where workspace_id = $1 and id = $2`,
          [workspaceId, leadId, ...keys.map((k) => columns[k])]);
        if (!changed.affectedRows) throw new RepoError("not_found", "That lead couldn't be found, or you can't edit it.");
      }
      const lead = await readLead(tx, workspaceId, leadId);
      if (!lead) throw new RepoError("not_found", "That lead couldn't be found.");
      return lead;
    });
  }

  async optOut(workspaceId: string, leadId: string): Promise<void> {
    await this.asUser(async (tx) => {
      const [r] = (await tx.query<Row>(
        "update leads set opted_out_at = coalesce(opted_out_at, now()) where workspace_id = $1 and id = $2 returning *",
        [workspaceId, leadId])).rows;
      if (!r) throw new RepoError("not_found", "That lead couldn't be found, or you can't edit it.");
      for (const contact of [r.email, r.phone_e164]) {
        if (contact === null || contact === undefined) continue;
        await tx.query(
          `insert into suppressions (workspace_id, client_id, contact_sha256) values ($1, $2, contact_sha256($3))
           on conflict do nothing`, [workspaceId, r.client_id ?? null, contact]);
      }
      await tx.query(
        "update messages set status = 'cancelled' where workspace_id = $1 and lead_id = $2 and status in ('draft', 'approved')",
        [workspaceId, leadId]);
      await tx.query(
        `update tasks set state = 'cancelled', cancelled_at = now()
         where workspace_id = $1 and lead_id = $2 and state = 'pending' and can_use_feature($1, 'automated_followups')`,
        [workspaceId, leadId]);
    });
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

  async draftReply(workspaceId: string, leadId: string): Promise<DraftResult> {
    // One transaction: if creating the draft fails, the allowance isn't used up either (ChatGPT review).
    return this.asUser(async (tx) => {
      const lead = await readLead(tx, workspaceId, leadId);
      if (!lead) throw new RepoError("not_found", "That lead couldn't be found.");
      if (lead.optedOut) return { ok: false, reason: "opted_out" } as const;
      const [open] = (await tx.query<Row>(
        `select * from messages where workspace_id = $1 and lead_id = $2 and direction = 'outbound'
           and status in ('draft', 'approved') order by created_at desc, id limit 1`, [workspaceId, leadId])).rows;
      if (open) return { ok: true, message: toMessage(open), reused: true } as const;
      const channel = lead.email ? "email" : lead.phone ? "sms" : null;
      if (!channel) return { ok: false, reason: "no_address" } as const;
      const [ws] = (await tx.query<Row>("select name, division from workspaces where id = $1", [workspaceId])).rows;
      if (!ws) throw new RepoError("forbidden", "You don't have access to this workspace.");

      // Usage metering is a backend step (service role), as an Edge Function will do it.
      await becomeBackend(tx);
      const allowance = (await tx.query<{ r: { allowed: boolean } }>(
        "select consume_enquiry_allowance($1, $2) as r", [workspaceId, leadId])).rows[0].r;
      await becomeUser(tx, this.userId);
      if (!allowance.allowed) return { ok: false, reason: "limit_reached" } as const;

      const body = templateDraft(ws.division as Division, lead.name, lead.details, str(ws.name));
      const [r] = (await tx.query<Row>(
        `insert into messages (workspace_id, lead_id, direction, channel, body, status)
         values ($1, $2, 'outbound', $3, $4, 'draft') returning *`, [workspaceId, leadId, channel, body])).rows;
      return { ok: true, message: toMessage(r), reused: false } as const;
    });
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

  async listTasks(workspaceId: string, leadId?: string): Promise<Task[]> {
    return this.asUser(async (tx) => (await tx.query<Row>(
      `select *, due_on::text as due_on_text from tasks where workspace_id = $1 and ($2::uuid is null or lead_id = $2) and state <> 'cancelled'
       order by due_on`, [workspaceId, leadId ?? null])).rows.map(toTask));
  }
  async addFollowUp(workspaceId: string, leadId: string, dueOn: string): Promise<Task> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) throw new RepoError("invalid", "Please choose a date.");
    return this.asUser(async (tx) => toTask((await tx.query<Row>(
      "insert into tasks (workspace_id, lead_id, due_on) values ($1, $2, $3) returning *, due_on::text as due_on_text", [workspaceId, leadId, dueOn])).rows[0]));
  }
  async completeTask(workspaceId: string, taskId: string): Promise<Task> {
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<Row>("update tasks set state = 'done' where workspace_id = $1 and id = $2 returning *, due_on::text as due_on_text",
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
    if (Number.isNaN(Date.parse(startsAt))) throw new RepoError("invalid", "Please choose a date and time.");
    if (Date.parse(startsAt) < Date.now() - 60_000) throw new RepoError("invalid", "Appointments need to be in the future.");
    return this.asUser(async (tx) => toAppointment((await tx.query<Row>(
      "insert into appointments (workspace_id, lead_id, starts_at, kind) values ($1, $2, $3, $4) returning *",
      [workspaceId, leadId, new Date(startsAt).toISOString(), kind])).rows[0]));
  }

  async usage(workspaceId: string): Promise<Usage> {
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<Row>(
        `select p.enquiries_per_month as lim,
                to_char(date_trunc('month', now() at time zone 'Europe/London'), 'YYYY-MM-DD') as period,
                coalesce((select u.enquiries_used from usage_periods u where u.workspace_id = w.id
                          and u.period_start = date_trunc('month', now() at time zone 'Europe/London')::date), 0) as used
         from workspaces w join plans p on p.division = w.division and p.tier = w.tier where w.id = $1`, [workspaceId])).rows;
      if (!r) throw new RepoError("forbidden", "You don't have access to this workspace.");
      const limit = Number(r.lim);
      const used = Number(r.used);
      return { periodStart: str(r.period), used, limit, remaining: Math.max(limit - used, 0), warn: used >= limit * 0.8 };
    });
  }

  async today(workspaceId: string): Promise<TodaySummary> {
    // "Today" is the UK calendar day. Opted-out, won and lost leads need no action, so they're excluded.
    return this.asUser(async (tx) => {
      const [r] = (await tx.query<Row>(
        `with d as (select (now() at time zone 'Europe/London')::date as today),
              active as (select id from leads where workspace_id = $1 and opted_out_at is null and status not in ('won', 'lost'))
         select
           (select count(*) from leads where workspace_id = $1 and status = 'new' and opted_out_at is null) as new_enquiries,
           (select count(*) from tasks t, d where t.workspace_id = $1 and t.state = 'pending' and t.due_on < d.today
              and t.lead_id in (select id from active)) as overdue,
           (select count(*) from tasks t, d where t.workspace_id = $1 and t.state = 'pending' and t.due_on = d.today
              and t.lead_id in (select id from active)) as due_today,
           (select count(*) from appointments a, d where a.workspace_id = $1 and a.cancelled_at is null
              and (a.starts_at at time zone 'Europe/London')::date = d.today
              and a.lead_id in (select id from active)) as appointments_today`, [workspaceId])).rows;
      return {
        newEnquiries: Number(r.new_enquiries), overdueFollowUps: Number(r.overdue),
        followUpsDueToday: Number(r.due_today), appointmentsToday: Number(r.appointments_today),
      };
    });
  }
}

/** Act as the signed-in user for the rest of this transaction (RLS applies). */
async function becomeUser(tx: Tx, userId: string): Promise<void> {
  await tx.exec("reset role");
  await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
  await tx.exec("set local role authenticated");
}

/** Act as the backend (service role, bypasses RLS) for the rest of this transaction, like an Edge Function. */
async function becomeBackend(tx: Tx): Promise<void> {
  await tx.exec("reset role");
  await tx.query("select set_config('request.jwt.claim.sub', '', true)");
  await tx.exec("set local role service_role");
}

function blank(value: string | null | undefined): string | null {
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
