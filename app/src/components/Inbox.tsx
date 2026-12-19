import { useCallback, useEffect, useState } from "react";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import type { Repo } from "../data/repo.ts";
import { LEAD_STATUSES } from "../data/types.ts";
import type { Lead, WorkspaceSummary } from "../data/types.ts";
import {
  Badge, Empty, ErrorBox, Loading, formatDate, title, today, useLoad,
} from "./UI.tsx";

interface Props {
  repo: Repo;
  ws: WorkspaceSummary;
  open: (id: string) => void;
  create: () => void;
  search: string;
  setSearch: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
}

export function Inbox({
  repo, ws, open, create, search, setSearch, status, setStatus,
}: Props) {
  const [query, setQuery] = useState(search);
  const plan = getPlan(ws.division, ws.tier);
  const prioritise = hasFeature(plan, "lead_prioritisation");

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search), 220);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const selected = LEAD_STATUSES.find(item => item === status);
    const [leads, tasks] = await Promise.all([
      repo.listLeads(ws.id, {
        ...(selected ? { status: selected } : {}),
        ...(query.trim() ? { search: query.trim() } : {}),
      }),
      prioritise ? repo.listTasks(ws.id) : Promise.resolve([]),
    ]);

    const date = today();
    const due = new Set(tasks
      .filter(task => task.state === "pending" && task.dueOn <= date)
      .map(task => task.leadId));

    const rank = (lead: Lead) =>
      due.has(lead.id) ? 0 : lead.status === "new" ? 1 : 2;

    return {
      leads: prioritise
        ? [...leads].sort((a, b) => rank(a) - rank(b))
        : leads,
      due,
    };
  }, [repo, ws.id, prioritise, query, status]);

  const { data, error, loading, retry } = useLoad(load);
  const filtered = Boolean(search || status);

  function clear() {
    setSearch("");
    setQuery("");
    setStatus("");
  }

  return (
    <section className="stack">
      <div className="row page-heading">
        <div>
          <h1>Leads inbox</h1>
          <p>{prioritise
            ? "Due follow-ups first, then new enquiries."
            : "Manage enquiries and keep track of next steps."}</p>
        </div>
        <button onClick={create}>
          <span aria-hidden="true">＋</span> New enquiry
        </button>
      </div>
      <div className="panel inbox">
        <div className="filters">
          <label>
            Search leads
            <input type="search" value={search}
              placeholder="Search enquiries…"
              onChange={event => setSearch(event.target.value)} />
          </label>
          <label>
            Status
            <select value={status}
              onChange={event => setStatus(event.target.value)}>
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

        <div aria-busy={loading || query !== search}>
          {error ? <ErrorBox message={error} retry={retry} />
            : loading || !data || query !== search
              ? <Loading label="Finding enquiries…" />
              : <>
                <div className="list-summary row">
                  <strong aria-live="polite">
                    {data.leads.length} {data.leads.length === 1 ? "lead" : "leads"}
                  </strong>
                  {prioritise && <small>Priority order</small>}
                </div>
                {!data.leads.length ? (
                  <Empty>
                    <h2>{filtered ? "No matching leads" : "Your inbox is clear"}</h2>
                    <p>{filtered
                      ? "Try a different search or status."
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
                      {data.leads.map(lead => (
                        <li key={lead.id}>
                          <button className="lead-grid lead-row"
                            onClick={() => open(lead.id)}>
                            <span className="identity">
                              <strong>{lead.name}</strong>
                              <span className="tags">
                                {lead.optedOut && <Badge value="opted_out" />}
                                {data.due.has(lead.id) &&
                                  <Badge value="follow-up due" />}
                              </span>
                            </span>
                            <span className="interest">
                              {lead.details.vehicle || lead.details.property ||
                                lead.details.campaign || "Interest unspecified"}
                            </span>
                            <span><Badge value={lead.status} /></span>
                            <span className="received">
                              <span className="sr-only">Received </span>
                              {formatDate(lead.receivedAt)}
                            </span>
                            <span className="arrow" aria-hidden="true">→</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>}
        </div>
      </div>
    </section>
  );
}
