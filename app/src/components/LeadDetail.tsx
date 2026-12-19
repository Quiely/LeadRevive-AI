import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { LEAD_STATUSES } from "../data/types.ts";
import type { Lead, LeadStatus } from "../data/types.ts";
import { Messages } from "./Messages.tsx";
import { Schedule } from "./Schedule.tsx";
import {
  Back, Badge, Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad,
} from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

function Contact({ lead, repo, ws, refresh }: PanelProps & { lead: Lead }) {
  const { error, busy, run } = useAction();
  const details = Object.entries(lead.details).filter(([, value]) => value);

  function optOut() {
    if (!window.confirm(
      `Mark ${lead.name} as opted out? This blocks all future messages to their email and phone and cancels pending messages.`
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
        {lead.stockRef && <><dt>Stock ref</dt><dd>{lead.stockRef}</dd></>}
        {details.map(([key, value]) => (
          <div className="contents" key={key}>
            <dt>{title(key)}</dt><dd>{value}</dd>
          </div>
        ))}
      </dl>
      {error && <ErrorBox message={error} />}
      {lead.optedOut
        ? <div className="notice danger">Opted out. Future messages are blocked.</div>
        : <button className="ghost danger" disabled={busy} onClick={optOut}>
          {busy ? "Recording…" : "Mark opted out"}
        </button>}
    </section>
  );
}

function ProgressForm({ lead, repo, ws, refresh }: PanelProps & { lead: Lead }) {
  const [status, setStatus] = useState<LeadStatus>(lead.status);
  const [reason, setReason] = useState(lead.lostReason ?? "");
  const [next, setNext] = useState(lead.nextAction ?? "");
  const [email, setEmail] = useState(lead.email ?? "");
  const [phone, setPhone] = useState(lead.phone ?? "");
  const { busy, error, run, setError } = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "lost" && !reason.trim()) {
      setError("Enter a reason for losing this enquiry.");
      return;
    }

    void run(async () => {
      await repo.updateLead(ws.id, lead.id, {
        status,
        lostReason: status === "lost" ? reason.trim() : null,
        nextAction: next.trim() || null,
        ...(!lead.optedOut ? {
          email: email.trim() || null,
          phone: phone.trim() || null,
        } : {}),
      });
      refresh("Lead updated");
    });
  }

  return (
    <form className="panel stack" onSubmit={submit}>
      <h2>Manage lead</h2>
      <label>
        Status
        <select value={status} disabled={busy}
          onChange={event => {
            const value = LEAD_STATUSES.find(item => item === event.target.value);
            if (value) setStatus(value);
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
            onChange={event => setReason(event.target.value)} />
        </label>
      )}
      <label>
        Next action
        <textarea rows={3} value={next} disabled={busy}
          placeholder="What needs to happen next?"
          onChange={event => setNext(event.target.value)} />
      </label>
      {!lead.optedOut && (
        <details>
          <summary>Edit contact details</summary>
          <div className="stack inset">
            <label>Email<input type="email" value={email} disabled={busy}
              onChange={event => setEmail(event.target.value)} /></label>
            <label>Phone<input type="tel" value={phone} disabled={busy}
              placeholder="07700 900123"
              onChange={event => setPhone(event.target.value)} /></label>
          </div>
        </details>
      )}
      {error && <ErrorBox message={error} />}
      <button disabled={busy} type="submit">{busy ? "Saving…" : "Save changes"}</button>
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

export function LeadDetail(props: PanelProps & { back: () => void }) {
  const { repo, ws, id, revision, back } = props;
  const load = useCallback(() => repo.getLead(ws.id, id), [repo, ws.id, id]);
  const { data: lead, error, retry, loading } = useLoad(load, revision);

  return (
    <div className="stack">
      <Back onClick={back} />
      {error ? <ErrorBox message={error} retry={retry} />
        : lead === undefined ? <Loading label="Opening enquiry…" />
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
                lead.details.campaign || "General enquiry"}</p>
            </div>
            {loading && <Loading label="Refreshing…" />}
          </div>
          <div className="detail-grid">
            <div className="stack">
              <Contact {...props} lead={lead} />
              <ProgressForm {...props} lead={lead}
                key={JSON.stringify([lead.status, lead.lostReason, lead.nextAction,
                  lead.email, lead.phone, lead.optedOut])} />
              <History {...props} />
            </div>
            <div className="stack">
              <Messages {...props} optedOut={lead.optedOut} />
              <Schedule {...props} />
            </div>
          </div>
        </>}
    </div>
  );
}
