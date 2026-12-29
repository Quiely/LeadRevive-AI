import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { FEATURE_STATUS, READY_DIVISIONS } from "../../../src/shared/features.ts";
import { getPlan } from "../../../src/shared/plans.ts";
import type { Repo } from "../data/repo.ts";
import { SUPPORT_TOPICS, type SupportTopic, type WorkspaceSummary } from "../data/types.ts";
import { Back, ErrorBox, Loading, formatDate, title, useAction, useLoad } from "./UI.tsx";

const EMAIL = <a href="mailto:hello@leadrevive.uk">hello@leadrevive.uk</a>;
const STATUS = { working: "Working", limited: "Working, with a limit", planned: "Not available yet" };
export const REQUEST_STATUS = { open: "Waiting for a reply", answered: "Answered", closed: "Closed" };

const QUESTIONS: [string, string][] = [
  ["How do I add an enquiry?", "Choose New enquiry in the inbox. Paste the email you received and check the details, or type them in."],
  ["Does LeadRevive send messages for me?", "No. You review each reply and send it yourself, then record that you sent it. A draft never counts as contact."],
  ["Why is an enquiry in Needs attention?", "Nobody has recorded a reply within two opening hours, a follow-up is overdue, an appointment needs its outcome recorded, or the buyer has gone quiet. Open it to see which."],
  ["How do I record a call?", "Open the enquiry and use the contact log. That clears No reply yet."],
  ["What if a customer asks us to stop contacting them?", "Open the enquiry and record the opt-out. Waiting replies are cancelled and new ones are blocked."],
  ["How do I delete a customer's information?", "Business owners and admins can open the enquiry and delete that customer. It can't be undone."],
  ["What happens at my monthly limit?", "You can still add enquiries. Drafting pauses for new ones until next month. Redrafts are free."],
  ["My sign-in code doesn't work", "Codes work once and expire. Check your junk folder, then ask for a new one and use the newest email."],
  ["Can I use real customer information?", "Not yet. Please use made-up enquiries until we've agreed terms with your business."],
];

export function Help({ repo, ws, back, setDirty }: {
  repo: Repo; ws: WorkspaceSummary; back: () => void; setDirty: (dirty: boolean) => void;
}) {
  const plan = getPlan(ws.division, ws.tier);
  const load = useCallback(() => repo.mySupportRequests(), [repo]);
  const { data, error, loading, retry } = useLoad(load);
  const [topic, setTopic] = useState<SupportTopic>("using");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const action = useAction();
  const local = repo.mode === "local";

  function submit(event: FormEvent) {
    event.preventDefault();
    setSent(false);
    void action.run(async () => {
      await repo.askSupport(ws.id, topic, message);
      setMessage("");
      setDirty(false);
      setSent(true);
      retry();
    });
  }

  return <section className="stack">
    <Back onClick={back} />
    <div className="page-heading"><h1>Help and your plan</h1></div>
    <section className="panel stack">
      <h2>Common questions</h2>
      <div>{QUESTIONS.map(([question, answer]) => <details className="divider" key={question}>
        <summary>{question}</summary><p className="inset">{answer}</p></details>)}</div>
    </section>
    <section className="panel stack">
      <h2>Ask us</h2>
      {local && <p className="notice">This is the demo. Your message stays in this browser and nobody will see it. To reach us, email {EMAIL}.</p>}
      <form className="stack" onSubmit={submit}>
        <label>What's it about?
          <select value={topic} onChange={event => setTopic(event.target.value as SupportTopic)}>
            {Object.entries(SUPPORT_TOPICS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        <label>Your message
          <textarea required minLength={10} maxLength={2000} rows={5} value={message}
            onChange={event => { setMessage(event.target.value); setDirty(event.target.value !== ""); }} /></label>
        <small>Please leave out customers' names and contact details, passwords and sign-in codes.</small>
        {action.error && <><ErrorBox message={action.error} /><p>You can also email {EMAIL}.</p></>}
        <div><button disabled={action.busy}>{action.busy ? "Sending…" : local ? "Try it" : "Send"}</button></div>
        <p role="status">{sent && (local ? "Saved in this demo only." : "Sent. The reply will appear below.")}</p>
      </form>
    </section>
    <section className="panel stack">
      <h2>Your requests</h2>
      {error ? <><ErrorBox message={error} retry={retry} /><p>Please email {EMAIL} instead.</p></> :
        !data ? loading && <Loading label="Loading your requests…" /> :
        data.length ? <div>{data.map(r => <article className="divider stack" key={r.id}>
          <div className="row"><strong>{SUPPORT_TOPICS[r.topic]}</strong><span className="badge">{REQUEST_STATUS[r.status]}</span></div>
          <p className="support-text">{r.message}</p>
          {r.reply && <p className="notice support-text"><strong>Our reply: </strong>{r.reply}</p>}
          <small>Sent {formatDate(r.createdAt, true)}{r.repliedAt && ` · replied ${formatDate(r.repliedAt, true)}`}</small>
        </article>)}</div> : <p>You haven't asked us anything yet.</p>}
    </section>
    <section className="panel stack">
      <h2>Your membership</h2>
      <div className={`member-card tier-${plan.tier}`}>
        <div className="row"><span>LeadRevive {title(ws.division)}</span><span>{local ? "Demo" : "Early access"}</span></div>
        <strong>{title(plan.tier)}</strong>
        <div className="row"><span>{ws.name}</span><span>{plan.enquiriesPerMonth} enquiries a month</span></div>
      </div>
      <p>Proposed price £{plan.pricePencePerMonth / 100} a month, excluding VAT, for {plan.enquiriesPerMonth} enquiries. You aren't being charged. To change or stop your plan, ask us above and choose Membership.</p>
      {!(READY_DIVISIONS as readonly string[]).includes(ws.division) &&
        <p className="notice attention">This version is still in development. Drive, for car dealers, is the one being prepared for customers.</p>}
      <ul className="feature-list">{[...plan.features].map(key => { const f = FEATURE_STATUS[key]; return <li key={key}>
        <div className="row"><span>{f.label}</span><span className={f.status === "planned" ? "badge" : "badge approved"}>{STATUS[f.status]}</span></div>
        {f.note && <small>{f.note}</small>}</li>; })}</ul>
    </section>
  </section>;
}
