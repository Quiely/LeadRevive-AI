import { useCallback, useEffect, useRef, useState } from "react";
import type { Lead, Message } from "../data/types.ts";
import {
  Badge, Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad,
} from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

const reasons = {
  limit_reached: "Drafting allowance reached for new enquiries. You can still capture enquiries and redraft existing replies.",
  opted_out: "This contact has opted out. Replies are blocked.",
  no_address: "Add an email or phone first using Edit contact details, then save the lead.",
};

interface MessageProps extends PanelProps {
  lead: Lead;
  leadLoading: boolean;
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
  message, repo, ws, refresh, lead, leadLoading, focusRequest,
}: CardProps) {
  const [body, setBody] = useState(message.body);
  const { busy, error, run } = useAction();
  const card = useRef<HTMLElement>(null);
  const draft = message.status === "draft";
  const approved = message.status === "approved";
  const outbound = message.direction === "outbound";
  const changed = body !== message.body;
  const editable = draft && outbound && !lead.optedOut;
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
                    : <>Will be sent by {channel} to <bdi>{recipient}</bdi></>}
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
              busy || changed || !body.trim() || !recipient || leadLoading
            }
              onClick={() => mutate(
                () => repo.approveMessage(ws.id, message.id),
                "Message approved. Nothing has been sent."
              )}>
              Approve
            </button>
          </>}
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
  const [target, setTarget] = useState<{ id: string; request: number }>({
    id: "",
    request: 0,
  });

  function draft() {
    void action.run(async () => {
      const result = await repo.draftReply(ws.id, id);
      if (!result.ok) {
        action.setError(reasons[result.reason]);
        return;
      }

      setTarget(current => ({
        id: result.message.id,
        request: current.request + 1,
      }));
      refresh(result.reused
        ? "Opened your existing draft"
        : "Template draft created");
    });
  }

  return (
    <section className="panel stack" aria-busy={loading || action.busy}>
      <div className="row">
        <h2>Messages</h2>
        <button disabled={action.busy || loading || lead.optedOut || leadLoading}
          onClick={draft}>
          {action.busy ? "Preparing…" : "Draft a reply"}
        </button>
      </div>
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
          <MessageCard {...props} message={message}
            focusRequest={target.id === message.id ? target.request : 0}
            key={`${message.id}-${message.contentVersion}-${message.status}`} />
        ))}
    </section>
  );
}
