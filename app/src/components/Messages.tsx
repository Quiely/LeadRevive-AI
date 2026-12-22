import { useCallback, useEffect, useRef, useState } from "react";
import type { Lead, Message } from "../data/types.ts";
import {
  Badge, Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad,
} from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";
import { unfinishedNotes } from "../../../src/shared/templates.ts";

const reasons = {
  limit_reached: "Drafting allowance reached for new enquiries. You can still capture enquiries and redraft existing replies.",
  opted_out: "This contact has opted out. Replies are blocked.",
  no_address: "Add an email or phone first using Edit contact details, then save the lead.",
};

interface MessageProps extends PanelProps {
  lead: Lead;
  leadLoading: boolean;
  setDirty: (dirty: boolean) => void;
}

interface CardProps extends MessageProps {
  message: Message;
  focusRequest: number;
}

function recipientFor(message: Message, lead: Lead): string | null {
  switch (message.channel) {
    case "email":
      return lead.email?.trim() || null;
    case "sms":
      return lead.phone?.trim() || null;
    case "manual":
      return message.recipient?.trim() || lead.email?.trim() ||
        lead.phone?.trim() || null;
  }
}

function channelName(channel: Message["channel"]): string {
  return channel === "sms" ? "SMS" : channel;
}

function MessageCard({
  message, repo, ws, refresh, lead, leadLoading, focusRequest, setDirty,
}: CardProps) {
  const [body, setBody] = useState(message.body);
  const { busy, error, run } = useAction();
  const card = useRef<HTMLElement>(null);
  const draft = message.status === "draft";
  const approved = message.status === "approved";
  const outbound = message.direction === "outbound";
  const changed = body !== message.body;
  const notes = draft && outbound ? unfinishedNotes(body) : [];
  const [copied, setCopied] = useState("");
  const editable = draft && outbound && !lead.optedOut;
  // Only the one open outbound draft can affect navigation. Historical cards
  // must not reset the active editor when they render.
  useEffect(() => {
    if (!editable || !changed) return;
    setDirty(true);
    return () => setDirty(false);
  }, [editable, changed, setDirty]);
  const recipient = recipientFor(message, lead);
  const channel = channelName(message.channel);

  useEffect(() => {
    if (focusRequest > 0) {
      card.current?.focus();
    }
  }, [focusRequest]);

  function mutate(action: () => Promise<Message>, confirmation: string) {
    void run(async () => {
      await action();
      refresh(confirmation);
    });
  }

  function cancel() {
    if (!window.confirm("Cancel this message? It will remain in the message history.")) {
      return;
    }
    mutate(() => repo.cancelMessage(ws.id, message.id), "Message cancelled");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.body);
      setCopied("Copied. Nothing has been sent: paste it into your own email or phone.");
    } catch {
      setCopied("Couldn't copy. Select the text above and copy it yourself.");
    }
  }

  function markSent() {
    if (!window.confirm(
      `Only confirm if you have actually sent this exact message to ${message.recipient ?? "the customer"}. ` +
      "It will be logged as contact and can't be undone."
    )) {
      return;
    }
    mutate(() => repo.markSent(ws.id, message.id), "Logged as sent. This enquiry has had a reply.");
  }

  return (
    <article className="message stack" aria-busy={busy}
      ref={card} tabIndex={-1}
      aria-label={`${title(message.direction)} ${channel} ${message.status}`}>
      <div className="row">
        <div>
          <strong>
            {message.channel === "sms" ? "SMS" : title(message.channel)}
            {" · "}{title(message.direction)}
          </strong>
          <small className="block">{formatDate(message.createdAt, true)}</small>
        </div>
        <Badge value={message.status} />
      </div>

      {draft && outbound && (
        <div className="notice">
          Template draft. AI drafting and sending are currently unavailable.
          {!lead.optedOut && (
            <strong className="block">
              {leadLoading
                ? "Checking saved contact details…"
                : !recipient
                  ? `No recipient available for ${channel}. Update the contact details before approval.`
                  : message.channel === "manual"
                    ? <>Manual delivery to <bdi>{recipient}</bdi></>
                    : <>Review {channel} recipient · <bdi>{recipient}</bdi></>}
            </strong>
          )}
        </div>
      )}

      {outbound && (approved || message.approvedBy || message.approvedAt) && (
        <div className="notice">
          <strong className="block">
            {message.approvedBy
              ? message.approvedBy === repo.userId
                ? "Approved by you"
                : "Approved by a colleague"
              : "Approval recorded"}
          </strong>
          {message.approvedAt && (
            <time className="block" dateTime={message.approvedAt}>
              {formatDate(message.approvedAt, true)}
            </time>
          )}
          <strong className="block">
            Recipient · <bdi>{message.recipient || "No recipient recorded"}</bdi>
          </strong>
          {approved && (
            <span className="block">
              LeadRevive doesn't send messages yet. Copy it into your own email or phone, send it, then click
              “I've sent it” so we know the customer has had a reply.
            </span>
          )}
          {message.status === "sent" && message.sentAt && (
            <span className="block">
              {message.sentBy
                ? message.sentBy === repo.userId ? "Sent by you" : "Sent by a colleague"
                : "Sent"}
              {" · "}<time dateTime={message.sentAt}>{formatDate(message.sentAt, true)}</time>
            </span>
          )}
        </div>
      )}

      {editable
        ? <label>
          Reply
          <textarea rows={9} value={body} disabled={busy}
            onChange={event => setBody(event.target.value)} />
        </label>
        : <p className="message-body">{message.body}</p>}

      {error && <ErrorBox message={error} />}
      {editable && changed && (
        <small>Save your changes before approving this reply.</small>
      )}
      {editable && notes.length > 0 && (
        <div className="notice attention">
          Finish {notes.length === 1 ? "this note" : "these notes"} before approving: {notes.join(" ").slice(0, 300)}
        </div>
      )}
      {copied && <small role="status">{copied}</small>}

      {outbound && (draft || approved) && (
        <div className="actions">
          {editable && <>
            <button className="ghost" disabled={busy || !changed || !body.trim()}
              onClick={() => mutate(
                () => repo.updateDraft(ws.id, message.id, body), "Draft saved"
              )}>
              Save
            </button>
            <button disabled={
              busy || changed || !body.trim() || !recipient || leadLoading || notes.length > 0
            }
              onClick={() => mutate(
                () => repo.approveMessage(ws.id, message.id),
                "Message approved. Nothing has been sent."
              )}>
              Approve
            </button>
          </>}
          {approved && !lead.optedOut && (
            <button className="ghost" disabled={busy} onClick={() => void copy()}>Copy text</button>
          )}
          {approved && !lead.optedOut && (
            <button disabled={busy || leadLoading} onClick={markSent}>
              I've sent it
            </button>
          )}
          {approved && !lead.optedOut && (
            <button className="ghost" disabled={busy}
              onClick={() => mutate(
                () => repo.unapproveMessage(ws.id, message.id),
                "Approval removed"
              )}>
              Back to draft
            </button>
          )}
          <button className="ghost danger" disabled={busy} onClick={cancel}>
            Cancel
          </button>
          {busy && <small role="status">Updating…</small>}
        </div>
      )}
    </article>
  );
}

export function Messages(props: MessageProps) {
  const { repo, ws, id, revision, refresh, lead, leadLoading } = props;
  const load = useCallback(() => repo.listMessages(ws.id, id), [repo, ws.id, id]);
  const { data, error, loading, retry } = useLoad(load, revision);
  const action = useAction();
  const [editing, setEditing] = useState(false);
  useEffect(() => props.setDirty(editing), [editing, props.setDirty]);
  const loadTemplates = useCallback(() => repo.listTemplates(ws.id), [repo, ws.id]);
  const templates = useLoad(loadTemplates, revision);
  const [choice, setChoice] = useState("general");
  const chosen = templates.data?.find(item => item.key === choice) ?? templates.data?.[0];
  const [target, setTarget] = useState<{ id: string; request: number }>({
    id: "",
    request: 0,
  });

  function draft() {
    void action.run(async () => {
      const result = await repo.draftReply(ws.id, id, chosen?.key);
      if (!result.ok) {
        action.setError(reasons[result.reason]);
        return;
      }

      let replaced = false;
      if (result.reused && chosen) {
        // There's already an open reply: only swap its wording if the person says so.
        const text = await repo.templateText(ws.id, id, chosen.key);
        if (text !== result.message.body && window.confirm(
          `This enquiry already has an open reply. Replace its wording with “${chosen.name}”? ` +
          (result.message.status === "approved"
            ? "The current wording will be lost and it will need approving again."
            : "The current wording will be lost.")
        )) {
          await repo.updateDraft(ws.id, result.message.id, text);
          replaced = true;
        }
      }

      setTarget(current => ({
        id: result.message.id,
        request: current.request + 1,
      }));
      refresh(replaced ? `Reply changed to “${chosen?.name}”`
        : result.reused ? "Opened your existing draft" : "Template draft created");
    });
  }

  return (
    <section id="reply-panel" className="panel stack" tabIndex={-1} aria-busy={loading || action.busy}>
      <div className="row">
        <h2>Messages</h2>
      </div>
      {!lead.optedOut && (
        <div className="inline-form">
          <label>
            Start from
            <select value={chosen?.key ?? ""} disabled={action.busy || !templates.data}
              onChange={event => setChoice(event.target.value)}>
              {templates.data?.map(item => (
                <option key={item.key} value={item.key}>{item.name}</option>
              ))}
            </select>
          </label>
          <button disabled={editing || action.busy || loading || leadLoading || !chosen}
            onClick={draft}>
            {action.busy ? "Preparing…" : "Draft a reply"}
          </button>
        </div>
      )}
      {chosen?.when && !lead.optedOut && <small>{chosen.when}</small>}
      {templates.error && <ErrorBox message={templates.error} retry={templates.retry} />}
      {lead.optedOut && <div className="notice danger">{reasons.opted_out}</div>}
      {action.error && <ErrorBox message={action.error} />}
      {error && <ErrorBox message={error} retry={retry} />}
      {!data
        ? !error && <Loading label="Loading messages…" />
        : !data.length ? (
          <Empty>
            <strong>No messages yet</strong>
            <p>Prepare a template reply here, approve it, send it yourself, then mark it as sent.</p>
          </Empty>
        ) : data.map(message => (
          <MessageCard {...props} setDirty={setEditing} message={message}
            focusRequest={target.id === message.id ? target.request : 0}
            key={`${message.id}-${message.contentVersion}-${message.status}`} />
        ))}
    </section>
  );
}
