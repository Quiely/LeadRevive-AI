import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { CONTACT_CHANNELS } from "../data/types.ts";
import type { ContactChannel, ContactEvent, Lead } from "../data/types.ts";
import { CHANNEL_LABELS, REASON_HELP, REASON_LABELS, sinceText } from "./attention.ts";
import { chaseSince, chaseText } from "./chase.ts";
import { Empty, ErrorBox, Loading, formatDate, useAction, useLoad } from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

function localMinute(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function who(event: ContactEvent, me: string): string {
  if (event.messageId) return event.createdBy === me ? "You sent the approved message" : "A colleague sent the approved message";
  if (!event.createdBy) return event.direction === "outbound" ? "Recorded automatically" : "Customer contacted you";
  const person = event.createdBy === me ? "You" : "A colleague";
  return event.direction === "outbound" ? `${person} contacted them` : `They contacted you (logged by ${person.toLowerCase()})`;
}

/** What needs doing for this lead, plus a log of real contact in either direction. */
export function ContactLog({ repo, ws, id, revision, refresh, lead, setDirty }: PanelProps & { lead: Lead; setDirty: (dirty: boolean) => void }) {
  const load = useCallback(async () => {
    const [events, queue] = await Promise.all([repo.listContacts(ws.id, id), repo.attentionQueue(ws.id)]);
    return { events, needs: queue.find((item) => item.leadId === id) ?? null };
  }, [repo, ws.id, id]);
  const { data, error, loading, retry } = useLoad(load, revision);
  const action = useAction();

  const [direction, setDirection] = useState<ContactEvent["direction"]>("outbound");
  const [channel, setChannel] = useState<ContactChannel>("phone");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => setDirty(Boolean(note || when)), [note, when, setDirty]);
  // Open enquiries only: an opt-out, a sale or a lost deal must never read as a prompt to chase.
  const chase = data && !lead.optedOut && lead.status !== "won" && lead.status !== "lost"
    ? chaseText(chaseSince(data.events, lead)) : "";
  const outboundBlocked = lead.optedOut && direction === "outbound";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      let occurredAt: string | null = null;
      if (when) {
        const date = new Date(when);
        if (Number.isNaN(date.getTime())) {
          action.setError("Choose a valid date and time, or leave it blank for now.");
          return;
        }
        occurredAt = date.toISOString();
      }
      await repo.logContact(ws.id, id, { direction, channel, note: note.trim() || null, occurredAt });
      setWhen("");
      setNote("");
      refresh(direction === "outbound" ? "Contact logged" : "Customer contact logged");
    });
  }

  return (
    <section id="contact-log" tabIndex={-1} className="panel stack" aria-busy={loading || action.busy}>
      <h2>Contact log</h2>

      {data?.needs && (
        <div className="notice attention" role="status">
          <strong className="block">Needs attention</strong>
          <ul className="attention-reasons">
            {data.needs.reasons.map((reason) => (
              <li key={reason}>
                <strong>{REASON_LABELS[reason]}</strong>
                {sinceText(data.needs!, reason)}
                <span className="block">{REASON_HELP[reason]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {chase && <p className="chase">{chase}</p>}

      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          <label>
            Who got in touch
            <select value={direction} disabled={action.busy}
              onChange={(event) => setDirection(event.target.value === "inbound" ? "inbound" : "outbound")}>
              <option value="outbound">We contacted them</option>
              <option value="inbound">They contacted us</option>
            </select>
          </label>
          <label>
            How
            <select value={channel} disabled={action.busy}
              onChange={(event) => {
                const value = CONTACT_CHANNELS.find((item) => item === event.target.value);
                if (value) setChannel(value);
              }}>
              {CONTACT_CHANNELS.map((item) => <option key={item} value={item}>{CHANNEL_LABELS[item]}</option>)}
            </select>
          </label>
          <label>
            When (optional)
            <input type="datetime-local" value={when} max={localMinute(new Date())} disabled={action.busy}
              onChange={(event) => setWhen(event.target.value)} />
            <small>Leave blank for now. Up to 30 days back.</small>
          </label>
        </div>
        <label>
          Note (optional)
          <textarea rows={2} maxLength={1000} value={note} disabled={action.busy}
            placeholder="e.g. Left a voicemail about Saturday's test drive"
            onChange={(event) => setNote(event.target.value)} />
          <small>Keep it factual. Don't include sensitive details (health, finances, ID). Entries can't be edited; add a new one to correct a mistake.</small>
        </label>
        {outboundBlocked && (
          <div className="notice danger">This person has opted out, so outbound contact can't be logged.</div>
        )}
        {action.error && <ErrorBox message={action.error} />}
        <div className="actions">
          <button type="submit" disabled={action.busy || loading || outboundBlocked}>
            {action.busy ? "Logging…" : "Log contact"}
          </button>
          <small>Only log contact that really happened. Drafts and approvals don't count.</small>
        </div>
      </form>

      {error ? <ErrorBox message={error} retry={retry} />
        : !data ? <Loading label="Loading contact history…" />
        : !data.events.length ? <Empty>No contact logged yet.</Empty>
        : <ol className="timeline">
          {data.events.map((event) => (
            <li key={event.id}>
              <div>
                <strong>{who(event, repo.userId)}</strong>
                {" · "}{CHANNEL_LABELS[event.channel]}
              </div>
              {event.note && <span className="block" style={{ overflowWrap: "anywhere" }}>{event.note}</span>}
              <small>{formatDate(event.occurredAt, true)}</small>
            </li>
          ))}
        </ol>}
    </section>
  );
}
