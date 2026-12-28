import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { LEAD_STATUSES } from "../data/types.ts";
import type { Lead, LeadStatus } from "../data/types.ts";
import { ContactLog } from "./ContactLog.tsx";
import { CustomerData } from "./CustomerData.tsx";
import { InsightPanel } from "./InsightPanel.tsx";
import { Messages } from "./Messages.tsx";
import { Schedule } from "./Schedule.tsx";
import { VehicleCard } from "./VehicleCard.tsx";
import {
  Back, Badge, Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad,
} from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

interface DetailProps extends PanelProps {
  back: () => void;
  openCar: (key: string) => void;
  deleted: () => void;
  setDirty: (dirty: boolean) => void;
}

interface ProgressProps extends PanelProps {
  lead: Lead;
  setDirty: (dirty: boolean) => void;
}

/** Shown (and edited) in the vehicle panel for Drive. */
const VEHICLE_KEYS = new Set(["vehicle", "registration", "askingPrice", "budget", "partExchange", "finance"]);

function Contact({ lead, repo, ws, refresh }: PanelProps & { lead: Lead }) {
  const { error, busy, run } = useAction();
  const details = Object.entries(lead.details)
    .filter(([key, value]) => key !== "message" && value && !(ws.division === "drive" && VEHICLE_KEYS.has(key)));
  const message = lead.details.message;

  function optOut() {
    if (!window.confirm(
      `Mark ${lead.name} as opted out? This blocks all further messages to this contact from this workspace. Pending messages will be cancelled.`
    )) return;

    void run(async () => {
      await repo.optOut(ws.id, lead.id);
      refresh("Opt-out recorded. Pending messages cancelled.");
    });
  }

  return (
    <section className="panel stack">
      <h2>Contact & interest</h2>
      <dl className="facts">
        <dt>Email</dt><dd>{lead.email || "Not provided"}</dd>
        <dt>Phone</dt><dd>{lead.phone || "Not provided"}</dd>
        <dt>Source</dt><dd>{title(lead.source)}</dd>
        <dt>Received</dt><dd>{formatDate(lead.receivedAt, true)}</dd>
        {lead.stockRef && ws.division !== "drive" && <><dt>Stock ref</dt><dd>{lead.stockRef}</dd></>}
        {details.map(([key, value]) => (
          <div className="contents" key={key}>
            <dt>{title(key)}</dt><dd>{value}</dd>
          </div>
        ))}
      </dl>
      {message?.trim() && (
        <div className="divider stack" style={{ minWidth: 0 }}>
          <h3>Their message</h3>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {message}
          </p>
        </div>
      )}
      {error && <ErrorBox message={error} />}
      {lead.optedOut
        ? <div className="notice danger">
            Opted out. Further messages from this workspace are blocked.
          </div>
        : <button className="ghost danger" disabled={busy} onClick={optOut}>
          {busy ? "Recording…" : "Mark opted out"}
        </button>}
    </section>
  );
}

interface ProgressValues {
  status: LeadStatus;
  reason: string;
  next: string;
  email: string;
  phone: string;
}

function progressValues(lead: Lead): ProgressValues {
  return {
    status: lead.status,
    reason: lead.lostReason ?? "",
    next: lead.nextAction ?? "",
    email: lead.email ?? "",
    phone: lead.phone ?? "",
  };
}

function ProgressForm({ lead, repo, ws, refresh, setDirty }: ProgressProps) {
  const [saved, setSaved] = useState(() => progressValues(lead));
  const [values, setValues] = useState(() => progressValues(lead));
  const { status, reason, next, email, phone } = values;
  const { busy, error, run, setError } = useAction();

  const dirty = status !== saved.status ||
    (status === "lost" && reason !== saved.reason) ||
    next !== saved.next ||
    (!lead.optedOut && (email !== saved.email || phone !== saved.phone));

  useEffect(() => {
    setDirty(dirty);
  }, [dirty, setDirty]);

  useEffect(() => {
    return () => setDirty(false);
  }, [setDirty]);

  function change(patch: Partial<ProgressValues>) {
    setValues(current => ({ ...current, ...patch }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (status === "lost" && !reason.trim()) {
      setError("Enter a reason for losing this enquiry.");
      return;
    }

    void run(async () => {
      const updated = await repo.updateLead(ws.id, lead.id, {
        status,
        lostReason: status === "lost" ? reason.trim() : null,
        nextAction: next.trim() || null,
        ...(!lead.optedOut ? {
          email: email.trim() || null,
          phone: phone.trim() || null,
        } : {}),
      });

      const confirmed = progressValues(updated);
      setSaved(confirmed);
      setValues(confirmed);
      setDirty(false);
      refresh("Lead updated");
    });
  }

  return (
    <form className="panel stack" onSubmit={submit}>
      <div className="row">
        <h2>Manage lead</h2>
        {dirty && <small role="status">Unsaved changes</small>}
      </div>
      <label>
        Status
        <select value={status} disabled={busy}
          onChange={event => {
            const value = LEAD_STATUSES.find(item => item === event.target.value);
            if (value) change({ status: value });
          }}>
          {LEAD_STATUSES.map(item => (
            <option value={item} key={item}>{title(item)}</option>
          ))}
        </select>
      </label>
      {status === "lost" && (
        <label>
          Lost reason (required)
          <input required value={reason} disabled={busy}
            onChange={event => change({ reason: event.target.value })} />
        </label>
      )}
      <label>
        Next action
        <textarea rows={3} value={next} disabled={busy}
          placeholder="What needs to happen next?"
          onChange={event => change({ next: event.target.value })} />
      </label>
      {!lead.optedOut && (
        <details>
          <summary>Edit contact details</summary>
          <div className="stack inset">
            <label>
              Email
              <input type="email" value={email} disabled={busy}
                onChange={event => change({ email: event.target.value })} />
            </label>
            <label>
              Phone
              <input type="tel" value={phone} disabled={busy}
                placeholder="07700 900123"
                onChange={event => change({ phone: event.target.value })} />
            </label>
          </div>
        </details>
      )}
      {error && <ErrorBox message={error} />}
      <button disabled={busy} type="submit">
        {busy ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}

function History({ repo, ws, id, revision }: PanelProps) {
  const load = useCallback(() => repo.history(ws.id, id), [repo, ws.id, id]);
  const { data, error, retry, loading } = useLoad(load, revision);

  return (
    <section className="panel stack" aria-busy={loading}>
      <h2>Status history</h2>
      {error ? <ErrorBox message={error} retry={retry} />
        : !data ? <Loading />
        : !data.length ? <Empty>No status changes yet.</Empty>
        : <ol className="timeline">
          {data.map((entry, index) => (
            <li key={`${entry.changedAt}-${index}`}>
              <div>
                {entry.fromStatus ? `${title(entry.fromStatus)} → ` : "Created · "}
                <strong>{title(entry.toStatus)}</strong>
              </div>
              <small>{formatDate(entry.changedAt, true)}</small>
            </li>
          ))}
        </ol>}
    </section>
  );
}

export function LeadDetail(props: DetailProps) {
  const { repo, ws, id, revision, back, setDirty } = props;
  // Track each editor separately. Saving a vehicle must not clear a draft warning.
  const [progressDirty, setProgressDirty] = useState(false);
  const [vehicleDirty, setVehicleDirty] = useState(false);
  const [messageDirty, setMessageDirty] = useState(false);
  const [contactDirty, setContactDirty] = useState(false);
  useEffect(() => setDirty(progressDirty || vehicleDirty || messageDirty || contactDirty),
    [progressDirty, vehicleDirty, messageDirty, contactDirty, setDirty]);
  useEffect(() => () => setDirty(false), [setDirty]);
  const load = useCallback(() => repo.getLead(ws.id, id), [repo, ws.id, id]);
  const { data: lead, error, retry, loading } = useLoad(load, revision);

  return (
    <div className="stack">
      <Back onClick={back} />
      {error && <ErrorBox message={error} retry={retry} />}
      {lead === undefined
        ? !error && <Loading label="Opening enquiry…" />
        : lead === null ? <Empty>This enquiry is no longer available.</Empty>
        : <>
          <div className="row page-heading" aria-busy={loading}>
            <div>
              <div className="actions">
                <h1>{lead.name}</h1>
                <Badge value={lead.status} />
                {lead.optedOut && <Badge value="opted_out" />}
              </div>
              <p>{lead.details.vehicle || lead.details.property ||
                lead.details.campaign || lead.campaign || "General enquiry"}</p>
            </div>
            {loading && <Loading label="Refreshing…" />}
          </div>
          <nav className="lead-shortcuts" aria-label="Jump to enquiry section">
            <a href="#contact-log">Contact log</a>
            <a href="#reply-panel">Replies</a>
            <a href="#schedule">Follow-ups &amp; appointments</a>
          </nav>
          <div className="detail-grid">
            <div className="stack">
              <Contact {...props} lead={lead} />
              <ProgressForm {...props} lead={lead}
                key={lead.id} setDirty={setProgressDirty} />
              <History {...props} />
              <CustomerData {...props} lead={lead} key={`data-${lead.id}`} />
            </div>
            <div className="stack">
              <InsightPanel {...props} lead={lead} />
              <VehicleCard {...props} lead={lead} setDirty={setVehicleDirty} />
              <ContactLog {...props} lead={lead} setDirty={setContactDirty} />
              <Messages {...props} lead={lead} setDirty={setMessageDirty} leadLoading={loading || Boolean(error)} />
              <div id="schedule" className="stack" tabIndex={-1}><Schedule {...props} /></div>
            </div>
          </div>
        </>}
    </div>
  );
}
