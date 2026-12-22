import { useCallback, useEffect, useState } from "react";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import type { Repo } from "../data/repo.ts";
import { LEAD_STATUSES } from "../data/types.ts";
import type { AttentionItem, Lead, TodaySummary, WorkspaceSummary } from "../data/types.ts";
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
  templates: () => void;
  businessData: () => void;
  search: string;
  setSearch: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  todayFilter: TodayFilter;
  setTodayFilter: (value: TodayFilter) => void;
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

function localDay(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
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

  const days = daysBetween(localDay(received), date);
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
  appointmentIds: ReadonlySet<string>,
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
      return lead.nextFollowUpOn === date;
    case "appointmentsToday":
      return appointmentIds.has(lead.id);
  }
  return true;
}

export function Inbox({
  repo, ws, open, create, report, cars, templates, businessData, search, setSearch, status, setStatus,
  todayFilter, setTodayFilter, revision,
}: Props) {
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
    () => repo.today(ws.id),
    [repo, ws.id]
  );

  const summary = useLoad(loadSummary, revision);

  useEffect(() => {
    // Refresh workspace counts when the local calendar day changes.
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(), now.getMonth(), now.getDate() + 1
    );
    const timer = window.setTimeout(
      summary.retry,
      midnight.getTime() - now.getTime() + 100
    );
    return () => window.clearTimeout(timer);
  }, [date, summary.retry]);

  // The hook keeps its previous result until its next effect. Never put a new filter's
  // label on the old rows, even for that first render after the selection changes.
  const selection = JSON.stringify([ws.id, query, status, todayFilter, date]);
  const load = useCallback(async () => {
    const selected = LEAD_STATUSES.find(item => item === status);
    const [leads, scheduled, queue] = await Promise.all([
      repo.listLeads(ws.id, {
        ...(selected ? { status: selected } : {}),
        ...(query.trim() ? { search: query.trim() } : {}),
      }),
      appointments && todayFilter === "appointmentsToday"
        ? repo.listAppointments(ws.id)
        : Promise.resolve([]),
      repo.attentionQueue(ws.id),
    ]);
    const attention = attentionByLead(queue);

    const appointmentIds = new Set(
      scheduled
        .filter(item =>
          !item.cancelledAt && localDay(new Date(item.startsAt)) === date)
        .map(item => item.leadId)
    );

    const visible = leads.filter(lead =>
      matchesToday(lead, todayFilter, date, appointmentIds, attention)
    );

    if (todayFilter === "needsAttention") {
      // Longest-waiting first.
      visible.sort((a, b) =>
        attention.get(a.id)!.waitingSince.localeCompare(attention.get(b.id)!.waitingSince));
      return { leads: visible, attention, selection };
    }

    if (prioritise) {
      visible.sort((a, b) => {
        const difference =
          priority(a, date, followUps) - priority(b, date, followUps);
        if (difference !== 0) return difference;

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
    repo, ws.id, prioritise, followUps, appointments,
    query, status, todayFilter, date, selection,
  ]);

  const { data: loaded, error, loading, retry } = useLoad(load, revision);
  const data = loaded?.selection === selection ? loaded.leads : undefined;
  const filtered = Boolean(search || status || todayFilter);

  function clear() {
    setSearch("");
    setQuery("");
    setStatus("");
    setTodayFilter("");
  }

  function chooseToday(key: keyof TodaySummary) {
    setSearch("");
    setQuery("");
    setStatus("");
    setTodayFilter(todayFilter === key ? "" : key);
  }

  return (
    <section className="stack">
      <div className="row page-heading">
        <div>
          <h1>Leads inbox</h1>
          <p>{prioritise
            ? "Overdue and due follow-ups first, then new enquiries."
            : "Manage enquiries and keep track of next steps."}</p>
        </div>
        <div className="actions">
          {ws.division === "drive" && (
            <button className="ghost" onClick={cars}>Interested buyers</button>
          )}
          <button className="ghost" onClick={report}>Performance report</button>
          <button className="ghost" onClick={templates}>Reply templates</button>
          <button onClick={create}>
            <span aria-hidden="true">＋</span> New enquiry
          </button>
        </div>
      </div>

      <section className="today-summary" aria-labelledby="today-heading"
        aria-busy={summary.loading}>
        <div className="row">
          <h2 id="today-heading">Today</h2>
          <small>{formatDate(date)}</small>
        </div>
        {summary.error
          ? <ErrorBox message={summary.error} retry={summary.retry} />
          : !summary.data
            ? <Loading label="Loading today's summary…" />
            : <div className="today-cards">
              {cards.map(key => (
                <button type="button" key={key}
                  className={`today-card ${key}`}
                  aria-pressed={todayFilter === key}
                  aria-controls="inbox-results"
                  onClick={() => chooseToday(key)}>
                  <span>{labels[key]}</span>
                  <strong>{summary.data?.[key]}</strong>
                </button>
              ))}
            </div>}
      </section>

      <div className="panel inbox">
        <div className="filters">
          <label>
            Search leads
            <input type="search" value={search}
              placeholder="Name, phone, email or interest…"
              onChange={event => setSearch(event.target.value)} />
          </label>
          <label>
            Status
            <select value={status}
              onChange={event => {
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

        <div id="inbox-results" aria-busy={loading || query !== search || (!data && !error)}>
          {error ? <ErrorBox message={error} retry={retry} />
            : loading || !data || query !== search
              ? <Loading label="Finding enquiries…" />
              : <>
                <div className="list-summary row">
                  <strong aria-live="polite" aria-atomic="true">
                    {todayFilter && `${labels[todayFilter]} · `}
                    {data.length} {data.length === 1 ? "lead" : "leads"}
                  </strong>
                  {todayFilter === "needsAttention"
                    ? <small>Longest waiting first</small>
                    : prioritise && <small>Priority order</small>}
                </div>
                {!data.length ? (
                  <Empty>
                    <h2>{todayFilter === "needsAttention" ? "Nothing needs attention"
                      : filtered ? "No matching leads" : "Your inbox is clear"}</h2>
                    <p>{todayFilter === "needsAttention"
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
                      {data.map(lead => {
                        const amount = budget(lead.details.budget);
                        const due = followUps ? dueLabel(lead, date) : null;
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
                  </>
                )}
              </>}
        </div>
      </div>
      {ws.role === "owner" && (
        <button className="back" onClick={businessData}>Export or delete your business data</button>
      )}
    </section>
  );
}
