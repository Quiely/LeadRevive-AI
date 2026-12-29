import { useCallback, useState } from "react";
import type { Repo } from "../data/repo.ts";
import { SUPPORT_TOPICS, type AppProblem, type OwnerSupportRequest } from "../data/types.ts";
import { REQUEST_STATUS } from "./Help.tsx";
import { Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad } from "./UI.tsx";

const KINDS = { crash: "Screen stopped working", update: "Old version still open", background: "Background error" };

/** Fixed rules, shown to the owner. */
export function severity(p: AppProblem): "High" | "Medium" | "Low" {
  if (p.kind === "update") return "Low";
  return p.kind === "crash" || p.cameBack > 0 ? "High" : "Medium";
}

function Request({ item, repo, done }: { item: OwnerSupportRequest; repo: Repo; done: () => void }) {
  const [reply, setReply] = useState("");
  const action = useAction();
  const save = (text: string) => void action.run(async () => { await repo.answerSupport(item.id, text); setReply(""); done(); });
  return <article className="divider stack">
    <div className="row"><strong>{SUPPORT_TOPICS[item.topic]}</strong>
      <span className={`badge ${item.status === "open" ? "due" : "approved"}`}>{REQUEST_STATUS[item.status]}</span></div>
    <small>{item.business ?? "No business"} · {item.email ?? "no email"} · {formatDate(item.createdAt, true)}</small>
    <p className="support-text">{item.message}</p>
    {item.reply && <p className="notice support-text"><strong>You replied: </strong>{item.reply}</p>}
    {item.status === "open" && <>
      <label>Reply<textarea rows={3} maxLength={2000} value={reply} onChange={event => setReply(event.target.value)} /></label>
      <div className="actions">
        <button type="button" disabled={action.busy || !reply.trim()} onClick={() => save(reply)}>Send reply</button>
        <button type="button" className="ghost" disabled={action.busy || Boolean(reply.trim())} onClick={() => save("")}>Close without replying</button>
      </div></>}
    {action.error && <ErrorBox message={action.error} />}
    {item.status !== "open" && <div><button type="button" className="ghost" disabled={action.busy} onClick={() => {
      if (window.confirm("Delete this request permanently? The customer won't see it any more.")) void action.run(async () => { await repo.deleteSupport(item.id); done(); });
    }}>Delete request</button></div>}
  </article>;
}

function Problem({ item, repo, done }: { item: AppProblem; repo: Repo; done: () => void }) {
  const [note, setNote] = useState("");
  const action = useAction();
  return <article className="divider stack">
    <div className="row"><strong>{KINDS[item.kind]} · {title(item.screen)}</strong>
      <span className={`badge ${item.fixedAt ? "approved" : severity(item) === "High" ? "failed" : "due"}`}>{item.fixedAt ? "Fixed" : severity(item)}</span></div>
    <p className="support-text">{item.detail}</p>
    <small>{item.times} {item.times === 1 ? "time" : "times"} · first {formatDate(item.firstSeen, true)} · last {formatDate(item.lastSeen, true)} · version {item.version}
      {item.cameBack > 0 && ` · came back after a fix`}</small>
    {item.fixNote && <small>Last fix: {item.fixNote}</small>}
    {!item.fixedAt && <>
      <label>What fixed it?<input maxLength={300} value={note} onChange={event => setNote(event.target.value)} placeholder="For example, PR 12" /></label>
      {action.error && <ErrorBox message={action.error} />}
      <div><button type="button" className="ghost" disabled={action.busy || !note.trim()}
        onClick={() => void action.run(async () => { await repo.markProblemFixed(item.id, note); setNote(""); done(); })}>Mark as fixed</button></div></>}
  </article>;
}

export default function SupportInbox({ repo }: { repo: Repo }) {
  const load = useCallback(() => repo.supportInbox(), [repo]);
  const { data, error, retry } = useLoad(load);
  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading label="Opening customer requests…" />;
  const waiting = data.requests.filter(r => r.status === "open"), rest = data.requests.filter(r => r.status !== "open");
  const active = data.problems.filter(p => !p.fixedAt), fixed = data.problems.filter(p => p.fixedAt);
  return <div className="stack">
    <section className="panel stack">
      <div className="row"><h2>Customer requests</h2><small>{waiting.length} waiting</small></div>
      {waiting.length ? waiting.map(r => <Request key={r.id} item={r} repo={repo} done={retry} />) : <Empty>Nobody is waiting for a reply.</Empty>}
      <small>Replies appear in the customer's Help page. They don't get an email, so email them too if it's urgent.</small>
      {rest.length > 0 && <details className="divider"><summary>Answered and closed ({rest.length})</summary>
        {rest.map(r => <Request key={r.id} item={r} repo={repo} done={retry} />)}</details>}
    </section>
    <section className="panel stack">
      <div className="row"><h2>App problems</h2><small>{active.length} to fix</small></div>
      {active.length ? active.map(p => <Problem key={p.id} item={p} repo={repo} done={retry} />) : <Empty>No problems reported.</Empty>}
      <small>High: a screen stopped working, or a fixed problem came back. Reports leave out names, emails, phone numbers and messages.</small>
      {fixed.length > 0 && <details className="divider"><summary>Fixed ({fixed.length})</summary>
        {fixed.map(p => <Problem key={p.id} item={p} repo={repo} done={retry} />)}</details>}
    </section>
  </div>;
}
