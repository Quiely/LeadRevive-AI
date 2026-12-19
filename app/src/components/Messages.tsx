import { useCallback, useState } from "react";
import type { Message } from "../data/types.ts";
import {
  Badge, Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad,
} from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

const reasons = {
  limit_reached: "Your enquiry allowance is used up. Upgrade or wait for the next allowance period. You can still capture enquiries.",
  opted_out: "This contact has opted out. Replies are blocked.",
  no_address: "Add an email or phone first using Edit contact details, then save the lead.",
};

interface MessageProps extends PanelProps {
  optedOut: boolean;
}

function MessageCard({
  message, repo, ws, refresh, optedOut,
}: MessageProps & { message: Message }) {
  const [body, setBody] = useState(message.body);
  const { busy, error, run } = useAction();
  const draft = message.status === "draft";
  const approved = message.status === "approved";
  const outbound = message.direction === "outbound";
  const changed = body !== message.body;
  const editable = draft && outbound && !optedOut;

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

  return (
    <article className="message stack" aria-busy={busy}>
      <div className="row">
        <div>
          <strong>{title(message.channel)} · {title(message.direction)}</strong>
          <small className="block">{formatDate(message.createdAt, true)}</small>
        </div>
        <Badge value={message.status} />
      </div>

      {draft && outbound && (
        <div className="notice">
          Template draft. AI drafting isn't switched on yet.
        </div>
      )}

      {approved && (
        <div className="notice">
          Approved. Sending isn't switched on yet, so nothing has been sent.
          <strong className="block">
            Recipient · {message.recipient || "No recipient recorded"}
          </strong>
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
            <button disabled={busy || changed || !body.trim()}
              onClick={() => mutate(
                () => repo.approveMessage(ws.id, message.id),
                "Message approved. Nothing has been sent."
              )}>
              Approve
            </button>
          </>}
          {approved && !optedOut && (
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
  const { repo, ws, id, revision, refresh, optedOut } = props;
  const load = useCallback(() => repo.listMessages(ws.id, id), [repo, ws.id, id]);
  const { data, error, loading, retry } = useLoad(load, revision);
  const action = useAction();

  function draft() {
    void action.run(async () => {
      const result = await repo.draftReply(ws.id, id);
      if (!result.ok) {
        action.setError(reasons[result.reason]);
        return;
      }
      refresh("Template draft created");
    });
  }

  return (
    <section className="panel stack" aria-busy={loading || action.busy}>
      <div className="row">
        <h2>Messages</h2>
        <button disabled={action.busy || loading || optedOut} onClick={draft}>
          {action.busy ? "Preparing…" : "Draft a reply"}
        </button>
      </div>
      {optedOut && <div className="notice danger">{reasons.opted_out}</div>}
      {action.error && <ErrorBox message={action.error} />}
      {error ? <ErrorBox message={error} retry={retry} />
        : !data ? <Loading label="Loading messages…" />
        : !data.length ? (
          <Empty>
            <strong>No messages yet</strong>
            <p>Prepare a template reply here. Sending is currently unavailable.</p>
          </Empty>
        ) : data.map(message => (
          <MessageCard {...props} message={message}
            key={`${message.id}-${message.contentVersion}-${message.status}`} />
        ))}
    </section>
  );
}
