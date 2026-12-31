import { ukDate } from "../data/ukDate.ts";
import { workOn, attentionRows } from "./inboxWork.ts";
import { useCallback, useEffect, useState } from "react";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import { scoreLead } from "../../../src/shared/insight.ts";
import type { Repo } from "../data/repo.ts";
import { LEAD_STATUSES } from "../data/types.ts";
import type { AttentionItem, AttentionReason, Lead, TodaySummary, WorkspaceSummary } from "../data/types.ts";
import { REASON_HELP, REASON_LABELS, attentionByLead, sinceText } from "./attention.ts";
import {
  Badge, Empty, ErrorBox, Loading, formatDate, title, today, useLoad,
} from "./UI.tsx";
import "./Inbox.css";

export type TodayFilter = "" | keyof TodaySummary;

interface Props {
  repo: Repo;
  ws: WorkspaceSummary;
  open: (id: string) => void;
  create: () => void;
  report: () => void;
  cars: () => void;
  insight: () => void;
  templates: () => void;
  businessData: () => void;
  team: () => void;
  search: string;
  setSearch: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  todayFilter: TodayFilter;
  setTodayFilter: (value: TodayFilter) => void;
  reason: AttentionReason | "";
  setReason: (reason: AttentionReason | "") => void;
  refresh: () => void;
  revision: number;
}

const labels: Record<keyof TodaySummary, string> = {
  needsAttention: "Needs attention",
  newEnquiries: "New enquiries",
  overdueFollowUps: "Overdue follow-ups",
  followUpsDueToday: "Follow-ups due today",
  appointmentsToday: "Today's appointments",
};

const pounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function budget(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw || !/^£?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) {
    return null;
  }
  const amount = Number(raw.replace(/[£,\s]/g, ""));
  return Number.isFinite(amount) ? pounds.format(amount) : null;
}

function daysBetween(earlier: string, later: string): number {
  // Compare calendar dates independently of daylight-saving transitions.
  return Math.round(
    (Date.parse(`${later}T00:00:00Z`) -
      Date.parse(`${earlier}T00:00:00Z`)) / 86_400_000
  );
}

function age(receivedAt: string, date: string): string {
  const received = new Date(receivedAt);
  if (Number.isNaN(received.getTime())) return "Date unavailable";

  const days = daysBetween(ukDate(received), date);
  if (days < 0) return formatDate(receivedAt);
  if (days === 0) return "Today";
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function actionable(lead: Lead): boolean {
  return !lead.optedOut && lead.status !== "won" && lead.status !== "lost";
}

function dueLabel(lead: Lead, date: string): string | null {
  const due = lead.nextFollowUpOn;
  if (!actionable(lead) || !due || due > date) return null;
  if (due === date) return "Follow-up due today";

  const days = daysBetween(due, date);
  return `Follow-up ${days} ${days === 1 ? "day" : "days"} overdue`;
}

function priority(lead: Lead, date: string, followUps: boolean): number {
  if (!actionable(lead)) return 4;
  if (followUps && lead.nextFollowUpOn) {
    if (lead.nextFollowUpOn < date) return 0;
    if (lead.nextFollowUpOn === date) return 1;
  }
  return lead.status === "new" ? 2 : 3;
}

function matchesToday(
  lead: Lead,
  filter: TodayFilter,
  date: string,
  workIds: ReadonlySet<string>,
  attention: ReadonlyMap<string, AttentionItem>,
): boolean {
  if (!filter) return true;
  if (!actionable(lead)) return false;

  switch (filter) {
    case "needsAttention":
      return attention.has(lead.id);
    case "newEnquiries":
      return lead.status === "new";
    case "overdueFollowUps":
      return Boolean(lead.nextFollowUpOn && lead.nextFollowUpOn < date);
    case "followUpsDueToday":
    case "appointmentsToday":
      return workIds.has(lead.id);
  }
  return true;
}

export function Inbox({
  repo, ws, open, create, report, cars, insight, templates, businessData, team, search, setSearch, status, setStatus,
  todayFilter, setTodayFilter, reason, setReason, refresh, revision,
}: Props) {
  const [page, setPage] = useState({ key: "", limit: 50 });
  const [query, setQuery] = useState(search);
  const [date, setDate] = useState(today);
  const plan = getPlan(ws.division, ws.tier);
  const prioritise = hasFeature(plan, "lead_prioritisation");
  const followUps = hasFeature(plan, "automated_followups");
  const appointments = hasFeature(plan, "appointment_scheduling");

  const cards: (keyof TodaySummary)[] = ["needsAttention", "newEnquiries"];
  if (followUps) cards.push("overdueFollowUps", "followUpsDueToday");
  if (appointments) cards.push("appointmentsToday");

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search), 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const checkDate = () => setDate(today());
    const timer = window.setInterval(checkDate, 30_000);
    window.addEventListener("focus", checkDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", checkDate);
    };
  }, []);

  const loadSummary = useCallback(
    async () => ({ date, counts: await repo.today(ws.id) }),
    [repo, ws.id, date]
  );

  const summary = useLoad(loadSummary, revision);

  // The hook keeps its previous result until its next effect. Never put a new filter's
  // label on the old rows, even for that first render after the selection changes.
  const selection = JSON.stringify([ws.id, query, status, todayFilter, date, revision]);
  const load = useCallback(async () => {
    const selected = LEAD_STATUSES.find(item => item === status);
    const [leads, scheduled, tasks, queue] = await Promise.all([
      repo.listLeads(ws.id, {
        ...(selected ? { status: selected } : {}),
        ...(query.trim() ? { search: query.trim() } : {}),
      }),
      appointments && todayFilter === "appointmentsToday"
        ? repo.listAppointments(ws.id)
        : Promise.resolve([]),
      followUps && todayFilter === "followUpsDueToday"
        ? repo.listTasks(ws.id)
        : Promise.resolve([]),
      repo.attentionQueue(ws.id),
    ]);
    const attention = attentionByLead(queue);

    const workIds = workOn(date, scheduled, tasks);

    const visible = leads.filter(lead =>
      matchesToday(lead, todayFilter, date, workIds, attention)
    );

    if (prioritise && todayFilter !== "needsAttention") {
      visible.sort((a, b) => {
        const difference =
          priority(a, date, followUps) - priority(b, date, followUps);
        if (difference !== 0) return difference;
        // Among enquiries nobody has picked up yet, the clearest buying signals first.
        if (ws.division === "drive" && actionable(a) && a.status === "new" && b.status === "new") {
          const signals = scoreLead(b).points - scoreLead(a).points;
          if (signals) return signals;
        }

        if (followUps && actionable(a) && actionable(b) &&
          a.nextFollowUpOn && b.nextFollowUpOn &&
          a.nextFollowUpOn < date && b.nextFollowUpOn < date) {
          return a.nextFollowUpOn.localeCompare(b.nextFollowUpOn);
        }
        return 0;
      });
    }

    return { leads: visible, attention, selection };
  }, [
    repo, ws.id, ws.division, prioritise, followUps, appointments,
    query, status, todayFilter, date, selection,
  ]);

  const { data: loaded, error, loading, retry } = useLoad(load, revision);
  const matching = loaded?.selection === selection ? loaded.leads : undefined;
  const attentionMode = todayFilter === "needsAttention";
  const data = matching && attentionMode && loaded
    ? attentionRows(matching, loaded.attention, reason) : matching;
  const key = selection + reason;
  const limit = page.key === key ? page.limit : 50;
  const reasons = Object.keys(REASON_LABELS) as AttentionReason[];
  const refreshing = loading || summary.loading;
  const filtered = Boolean(search || status || todayFilter);

  function clear() {
    setReason("");
    setSearch("");
    setQuery("");
    setStatus("");
    setTodayFilter("");
  }

  function chooseToday(key: keyof TodaySummary) {
    clear();
    setTodayFilter(todayFilter === key ? "" : key);
  }

  return (
    <section className="stack inbox-screen">
      <div className="row page-heading">
        <h1>Leads inbox</h1>
        <div className="actions">
          <button className="add-enquiry" onClick={create}>
            <span aria-hidden="true">＋</span> New enquiry
          </button>
          {ws.division === "drive" && (
            <button className="ghost" onClick={cars} aria-label="Interested buyers">
              <span className="long-label">Interested </span><span>buyers</span>
            </button>
          )}
          {ws.division === "drive" && prioritise && (
            <button className="ghost" onClick={insight} aria-label="Lead insight">
              <span className="long-label">Lead </span><span>insight</span>
            </button>
          )}
          <button className="ghost" onClick={report} aria-label="Performance report">
            <span className="long-label">Performance </span><span>report</span>
          </button>
          <button className="ghost" onClick={templates} aria-label="Reply templates">
            <span className="long-label">Reply </span><span>templates</span>
          </button>
        </div>
      </div>

      <section className="today-summary" aria-labelledby="today-heading"
        aria-busy={summary.loading}>
        <div className="row">
          <h2 id="today-heading">Today <small>{formatDate(date)} · UK</small></h2>
          <button type="button" className="refresh" aria-label="Refresh inbox"
            disabled={refreshing} onClick={refresh}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M20 5v6h-6M20 11a8 8 0 1 0-1.7 6"/>
            </svg>
            {refreshing ? "Updating…" : "Refresh"}
          </button>
        </div>
        {summary.error
          ? <ErrorBox message={summary.error} retry={summary.retry} />
          : summary.data?.date !== date || summary.loading
            ? <Loading label="Loading today's summary…" />
            : <div className="today-cards">
              {cards.map(key => (
                <button type="button" key={key}
                  className={`today-card ${key}`}
                  aria-pressed={todayFilter === key}
                  aria-controls="inbox-results"
                  onClick={() => chooseToday(key)}>
                  <span>{labels[key]}</span>
                  <strong>{summary.data?.counts[key]}</strong>
                </button>
              ))}
            </div>}
      </section>

      <div className="panel inbox">
        <div className="filters">
          <label>
            <span className="sr-only">Search leads</span>
            <input type="search" value={search}
              placeholder="Search leads" title="Name, phone, email, stock reference or interest"
              onChange={event => setSearch(event.target.value)} />
          </label>
          <label>
            <span className="sr-only">Status</span>
            <select value={status}
              onChange={event => {
                setReason("");
                setStatus(event.target.value);
                setTodayFilter("");
              }}>
              <option value="">All statuses</option>
              {LEAD_STATUSES.map(item => (
                <option key={item} value={item}>{title(item)}</option>
              ))}
            </select>
          </label>
          {filtered && <button className="ghost" onClick={clear}>
            Clear filters
          </button>}
        </div>

        {attentionMode && !error && !loading && query === search && matching && loaded && <div className="reason-filters" role="group" aria-label="Reason for attention">
          <button type="button" aria-pressed={!reason} onClick={() => setReason("")}>All reasons</button>
          {reasons.map(item => {
            const count = matching.filter(lead => loaded.attention.get(lead.id)?.reasons.includes(item)).length;
            if (!count && reason !== item) return null;
            return <button type="button" key={item} title={REASON_HELP[item]}
              aria-pressed={reason === item} onClick={() => setReason(item)}>
              {REASON_LABELS[item]} <b>{count}</b>
            </button>;
          })}
        </div>}
        <div id="inbox-results" tabIndex={-1} aria-busy={loading || query !== search || (!data && !error)}>
          {error ? <ErrorBox message={error} retry={retry} />
            : loading || !data || query !== search
              ? <Loading label="Finding enquiries…" />
              : <>
                <div className="list-summary row">
                  <strong aria-live="polite" aria-atomic="true">
                    {todayFilter && `${labels[todayFilter]} · `}
                    {reason && REASON_LABELS[reason] + " · "}
                    {data.length} {data.length === 1 ? "lead" : "leads"}
                  </strong>
                  {todayFilter === "needsAttention"
                    ? <small>Longest waiting first</small>
                    : prioritise && <small>Priority order</small>}
                </div>
                {!data.length ? (
                  <Empty>
                    <h2>{attentionMode && !reason && !search ? "Nothing needs attention"
                      : filtered ? "No matching leads" : "Your inbox is clear"}</h2>
                    <p>{attentionMode && !reason && !search
                      ? "No leads meet the attention rules right now. New enquiries appear after two business hours without a reply."
                      : filtered
                      ? "Try a different search or clear your filters."
                      : "Add your first fictional enquiry to get started."}</p>
                    <button className="ghost" onClick={filtered ? clear : create}>
                      {filtered ? "Clear filters" : "New enquiry"}
                    </button>
                  </Empty>
                ) : (
                  <>
                    <div className="lead-grid list-heading" aria-hidden="true">
                      <span>Lead</span><span>Interest</span>
                      <span>Status</span><span>Received</span><span />
                    </div>
                    <ul className="lead-list">
                      {data.slice(0, limit).map(lead => {
                        const amount = budget(lead.details.budget);
                        const due = followUps ? dueLabel(lead, date) : null;
                        const alsoDueToday = todayFilter === "followUpsDueToday" && lead.nextFollowUpOn !== date;
                        const needs = loaded?.attention.get(lead.id);
                        // The follow-up badge already says it; don't repeat it.
                        const reasons = (needs?.reasons ?? []).filter(r => !(due && r === "overdue_follow_up"));
                        const stock = ws.division === "drive"
                          ? lead.stockRef?.trim()
                          : null;

                        return (
                          <li key={lead.id}>
                            <button className="lead-grid lead-row"
                              onClick={() => open(lead.id)}>
                              <span className="identity">
                                <strong>{lead.name}</strong>
                                <span className="tags">
                                  {lead.optedOut && <Badge value="opted_out" />}
                                  {reasons.map(reason => (
                                    <span key={reason} className="badge attention"
                                      title={REASON_HELP[reason]}>
                                      {REASON_LABELS[reason]}
                                      {needs && sinceText(needs, reason)}
                                    </span>
                                  ))}
                                  {prioritise && ws.division === "drive" && actionable(lead) && scoreLead(lead).band === "strong" &&
                                    <span className="badge">Strong buying signals</span>}
                                  {alsoDueToday && <span className="badge due">Follow-up due today</span>}
                                  {due && (
                                    <span className={`badge ${
                                      lead.nextFollowUpOn === date
                                        ? "due" : "overdue"
                                    }`}>{due}</span>
                                  )}
                                </span>
                              </span>
                              <span className="interest">
                                <span className="block">
                                  {lead.details.vehicle || lead.details.property ||
                                    lead.details.campaign || lead.campaign ||
                                    "Interest unspecified"}
                                </span>
                                {(amount || stock) && (
                                  <small className="commercial-context">
                                    {amount && <span>Budget {amount}</span>}
                                    {stock && <span>Stock ref {stock}</span>}
                                  </small>
                                )}
                              </span>
                              <span><Badge value={lead.status} /></span>
                              <span className="received">
                                <span className="sr-only">Received </span>
                                <time dateTime={lead.receivedAt}
                                  title={formatDate(lead.receivedAt, true)}>
                                  {age(lead.receivedAt, date)}
                                </time>
                              </span>
                              <span className="arrow" aria-hidden="true">→</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {data.length > limit && <div className="more-leads">
                      <button type="button" className="ghost" onClick={() => {
                        setPage({ key, limit: limit + 50 });
                        requestAnimationFrame(() => document.querySelectorAll<HTMLButtonElement>(".lead-row")[limit]?.focus());
                      }}>
                        Show more · {limit} of {data.length}
                      </button>
                    </div>}
                  </>
                )}
              </>}
        </div>
      </div>
      <button className="back" onClick={team}>{ws.role === "agent" ? "Your team" : "Your team: add or remove staff"}</button>
      {ws.role === "owner" && (
        <button className="back" onClick={businessData}>Export or delete your business data</button>
      )}
    </section>
  );
}
