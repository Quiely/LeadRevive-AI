import { useCallback, useEffect, useRef, useState } from "react";
import type { Repo } from "../data/repo.ts";
import type { Prospect, ProspectInput, SalesPipeline as Pipeline } from "../data/types.ts";
import { Empty, ErrorBox, Loading, formatDate, useAction, useLoad } from "./UI.tsx";
import { CHANNELS, MIN_DECIDED, OFFERS, STAGES, isDue, isOpen, isStale, parseProspects, summary } from "./sales.ts";

const pounds = (pence: number) => (pence / 100).toLocaleString("en-GB",
  { style: "currency", currency: "GBP", minimumFractionDigits: pence % 100 ? 2 : 0 });
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const options = (map: Record<string, string>) => Object.entries(map).map(([value, label]) =>
  <option key={value} value={value}>{label}</option>);

function Editor({ prospect, save, close, busy }: {
  prospect?: Prospect; save: (input: ProspectInput) => void; close: () => void; busy: boolean;
}) {
  const [stage, setStage] = useState<Prospect["stage"]>(prospect?.stage ?? "research");
  const p = prospect;
  return <form className="stack" onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save({ business: text(form, "business"), companyNumber: text(form, "companyNumber"), checkedOn: text(form, "checkedOn"),
      town: text(form, "town"), website: text(form, "website"), contact: text(form, "contact"), stage,
      offer: text(form, "offer") as Prospect["offer"], valuePence: Math.round(Number(text(form, "value") || 0) * 100),
      nextAction: text(form, "nextAction"), nextOn: text(form, "nextOn"), lostReason: text(form, "lostReason") });
  }}>
    <div className="sales-fields">
      <label>Business<input name="business" required maxLength={120} defaultValue={p?.business} autoComplete="off" /></label>
      <label>Company number<input name="companyNumber" pattern="[A-Za-z0-9]{8}" title="Eight letters or numbers"
        defaultValue={p?.companyNumber ?? ""} autoComplete="off" /></label>
      <label>Seen active on Companies House<input type="date" name="checkedOn" defaultValue={p?.checkedOn ?? ""} /></label>
      <label>Town<input name="town" maxLength={80} defaultValue={p?.town ?? ""} autoComplete="off" /></label>
      <label>Website<input name="website" maxLength={200} defaultValue={p?.website ?? ""} autoComplete="off" /></label>
      <label>Business email or form<input name="contact" maxLength={200} defaultValue={p?.contact ?? ""} autoComplete="off" /></label>
      <label>Stage<select value={stage} onChange={event => setStage(event.target.value as Prospect["stage"])}>{options(STAGES)}</select></label>
      <label>Offer<select name="offer" defaultValue={p?.offer ?? "enquiry_check"}>{options(OFFERS)}</select></label>
      <label>Deal value (£, excluding VAT)<input type="number" name="value" min="0" max="100000" step="0.01" defaultValue={(p?.valuePence ?? 0) / 100} /></label>
      {stage === "lost" ? <label>Why was it lost?<input name="lostReason" required maxLength={200} defaultValue={p?.lostReason ?? ""} /></label> :
        stage !== "won" && <>
          <label>Next action<input name="nextAction" maxLength={200} defaultValue={p?.nextAction ?? ""} /></label>
          <label>On<input type="date" name="nextOn" defaultValue={p?.nextOn ?? ""} /></label>
        </>}
    </div>
    <div className="actions">
      <button disabled={busy}>{busy ? "Saving…" : "Save business"}</button>
      <button type="button" className="ghost" disabled={busy} onClick={close}>Cancel</button>
    </div>
  </form>;
}

function Detail({ p, today, repo, reload, close }: { p: Prospect; today: string; repo: Repo; reload: () => void; close: () => void }) {
  const [editing, setEditing] = useState(false);
  const action = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const run = (work: () => Promise<unknown>, after?: () => void) => void action.run(async () => { await work(); after?.(); reload(); });
  return <section className="panel stack" aria-labelledby="prospect-title">
    <div className="row">
      <h2 id="prospect-title" ref={heading} tabIndex={-1}>{p.business}</h2>
      <button type="button" className="ghost" onClick={close}>Close</button>
    </div>
    {action.error && <ErrorBox message={action.error} />}
    {p.optedOutOn ? <p className="notice danger">Asked not to be contacted on {formatDate(p.optedOutOn)}. Kept only so nobody contacts them again.</p> : <>
      {editing ? <Editor prospect={p} busy={action.busy} close={() => setEditing(false)}
        save={input => run(() => repo.saveProspect(p.id, input), () => setEditing(false))} /> : <>
        <p>{[p.town, p.website, p.contact].filter(Boolean).join(" · ") || "No contact details yet."}</p>
        <p>{p.companyNumber ? `Company ${p.companyNumber}` : "No company number"} · {p.checkedOn ?
          `seen active ${formatDate(p.checkedOn)}` : "not checked on Companies House"}</p>
        <div className="actions">
          <button type="button" className="ghost" onClick={() => setEditing(true)}>Edit</button>
          <button type="button" className="ghost" disabled={action.busy} onClick={() => {
            if (window.confirm(`${p.business}\nRecord that they asked not to be contacted? This can't be undone.`)) run(() => repo.optOutProspect(p.id));
          }}>They said no thanks</button>
          <button type="button" className="ghost" disabled={action.busy} onClick={() => {
            if (window.confirm(`${p.business}\nDelete this business and its contact history? This can't be undone.`)) run(() => repo.deleteProspect(p.id), close);
          }}>Delete</button>
        </div>
        <form className="stack divider" onSubmit={event => {
          event.preventDefault();
          const target = event.currentTarget, form = new FormData(target);
          run(() => repo.logProspectContact(p.id, { direction: text(form, "direction") as "outbound", channel: text(form, "channel") as "email",
            happenedOn: text(form, "happenedOn"), note: text(form, "note") }), () => target.reset());
        }}>
          <h3>Record a contact</h3>
          <p>This keeps a record. It doesn't send anything.</p>
          <div className="sales-fields">
            <label>Who got in touch?<select name="direction"><option value="outbound">I contacted them</option><option value="inbound">They contacted me</option></select></label>
            <label>How<select name="channel">{options(CHANNELS)}</select></label>
            <label>Date<input type="date" name="happenedOn" required max={today} defaultValue={today} /></label>
            <label>Note (optional)<input name="note" maxLength={500} autoComplete="off" /></label>
          </div>
          <div><button disabled={action.busy}>{action.busy ? "Saving…" : "Save contact"}</button></div>
        </form>
      </>}
    </>}
    <h3>Contact history</h3>
    {p.contacts.length ? <ol className="owner-plans">{p.contacts.map((c, i) => <li key={i}>
      {formatDate(c.happenedOn)} · {c.direction === "outbound" ? "You contacted them" : "They contacted you"} · {CHANNELS[c.channel]}{c.note && <p>{c.note}</p>}
    </li>)}</ol> : <p>No contact recorded.</p>}
  </section>;
}

export default function SalesPipeline({ repo }: { repo: Repo }) {
  const load = useCallback(() => repo.salesPipeline(), [repo]);
  const { data, loading, error, retry } = useLoad<Pipeline>(load);
  const [stage, setStage] = useState("open");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState("");
  const [adding, setAdding] = useState(false);
  const [imported, setImported] = useState("");
  const action = useAction();

  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading label="Getting your sales pipeline…" />;
  const { today, prospects } = data;
  const s = summary(prospects, today);
  const term = search.trim().toLowerCase();
  const shown = prospects.filter(p => `${p.business} ${p.town ?? ""}`.toLowerCase().includes(term) &&
    (stage === "all" || (stage === "open" ? isOpen(p) : stage === "due" ? isDue(p, today) : stage === "stale" ? isStale(p, today) : p.stage === stage)));
  const selected = prospects.find(p => p.id === openId);
  const steps: [string, number][] = [["Contacted", s.contacted], ["Replied", s.replied], ["Demo", s.demos], ["Offer made", s.offered], ["Won", s.won]];

  async function importFile(file: File) {
    setImported("");
    const { rows, problems } = parseProspects(await file.text());
    let added = 0;
    for (const row of rows) {
      try { await repo.saveProspect(null, row); added++; }
      catch (err) { problems.push(`${row.business}: ${err instanceof Error ? err.message : "couldn't be added"}`); }
    }
    setImported([`${added} added.`, ...problems].join(" "));
    retry();
  }

  return <div className="stack" aria-busy={loading}>
    <dl className="owner-figures">
      <div className="panel"><dt>Actions due</dt><dd>{s.due}</dd><dd><small>Today or overdue</small></dd></div>
      <div className="panel"><dt>Offers waiting</dt><dd>{pounds(s.offersPence)}</dd><dd><small>{pounds(s.openPence)} across all open deals</small></dd></div>
      <div className="panel"><dt>Agreed deals</dt><dd>{pounds(s.wonPence)}</dd><dd><small>Not proof of payment</small></dd></div>
      <div className="panel"><dt>Forecast</dt><dd>{s.forecastPence === null ? "—" : pounds(s.forecastPence)}</dd>
        <dd><small>{s.forecastPence === null ? `Needs ${MIN_DECIDED} decided offers (${s.decided} so far)` : "Offers waiting at your own win rate"}</small></dd></div>
    </dl>
    <section className="panel stack">
      <h2>From first message to sale</h2>
      <ol className="owner-chart">{steps.map(([label, count]) => <li key={label}><span>{label}</span>
        <div className="owner-track" aria-hidden="true"><div style={{ width: `${count / Math.max(1, ...steps.map(x => x[1])) * 100}%` }} /></div>
        <strong>{count}</strong></li>)}</ol>
    </section>
    {s.stale > 0 && <p className="notice attention">{s.stale} with no reply for 90 days. Your outreach rules say to delete them.
      {" "}<button type="button" className="ghost" onClick={() => { setStage("stale"); setSearch(""); }}>Show them</button></p>}
    {selected && <Detail key={selected.id} p={selected} today={today} repo={repo} reload={retry} close={() => setOpenId("")} />}
    <section className="panel stack">
      <div className="row"><h2>Businesses</h2><small role="status">{shown.length} of {prospects.length} shown</small></div>
      {action.error && <ErrorBox message={action.error} />}
      {adding ? <Editor busy={action.busy} close={() => setAdding(false)} save={input => void action.run(async () => {
        await repo.saveProspect(null, input); setAdding(false); retry();
      })} /> : <div className="actions">
        <button type="button" onClick={() => setAdding(true)}>Add a business</button>
        <label className="sales-import">Import a CSV list
          <input type="file" accept=".csv,text/csv" disabled={action.busy} onChange={event => {
            const input = event.currentTarget, file = input.files?.[0];
            if (file) void action.run(async () => { await importFile(file); input.value = ""; });
          }} /></label>
      </div>}
      <p role="status">{action.busy ? "Working…" : imported}</p>
      <div className="owner-filters">
        <label>Search businesses<input type="search" autoComplete="off" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label>Show<select value={stage} onChange={event => setStage(event.target.value)}>
          <option value="open">All open</option><option value="due">Action due</option><option value="stale">No reply for 90 days</option>
          {options(STAGES)}<option value="all">Everything</option></select></label>
      </div>
      {shown.length ? <ul className="sales-list">{shown.map(p => <li key={p.id}>
        <button type="button" className="ghost" aria-expanded={p.id === openId} onClick={() => setOpenId(p.id)}>
          <strong>{p.business}</strong>
          <span className={`badge ${p.stage === "won" ? "won" : p.stage === "lost" ? "lost" : ""}`}>{p.optedOutOn ? "Do not contact" : STAGES[p.stage]}</span>
          <span>{p.nextOn ? `${p.nextAction ?? "Next action"} · ${formatDate(p.nextOn)}` : p.nextAction ?? p.town ?? ""}</span>
          {isDue(p, today) && <span className="badge due">Due</span>}
        </button></li>)}</ul> :
        <Empty>{prospects.length ? "No businesses match." : "No businesses yet. Add one, or import your list."}</Empty>}
    </section>
    <small>Private to you. Nothing here is sent automatically or taken from dealers' accounts.</small>
  </div>;
}
