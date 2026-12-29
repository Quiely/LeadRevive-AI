import { useCallback, useState, type FormEvent } from "react";
import { DIVISIONS } from "../../../src/shared/plans.ts";
import type { Division } from "../data/types.ts";
import { formatDate, useAction, useLoad } from "../components/UI.tsx";
import { levelFor, monthly, pounds, priceOf, range, type Account, type Card, type Enquiry, type MyListing, type MyPhoto, type Sent, type Theme } from "./api.ts";
import { Agents, MyRequests } from "./Buying.tsx";
import { FactInputs } from "./FactInputs.tsx";
import { BENEFITS, CATEGORIES, DIVISION, STAGES, TIER_NAME } from "./content.ts";
import { draft, review, toFacts, toValues } from "./helper.ts";
import { Photos } from "./Photos.tsx";
import { names } from "./photo.ts";
import { Field, Problem, Tile, type Shared } from "./Market.tsx";

const TABS = [["", "Listings"], ["enquiries", "Enquiries"], ["agents", "Buying agents"], ["requests", "Requests"], ["saved", "Saved"], ["sent", "Sent"], ["membership", "Membership"], ["account", "Account"]] as const;
const STATUS = { pending: "Being checked", live: "Live", sold: "Sold", withdrawn: "Withdrawn", refused: "Needs changes" };
const canTrack = (a: Account) => a.tier === "professional" || a.tier === "elite";
type Props = Shared & { account: Account };

export function Office(props: Props & { tab: string }) {
  const { account, tab } = props, news: Record<string, number> = { enquiries: account.unread, agents: account.finds, requests: account.answers, sent: account.replies };
  return <section className="office">
    <header className="office-head"><div><h1>{account.name ? `${account.name}'s office` : "Your office"}</h1><p>{TIER_NAME[account.tier]} membership. {account.allowance ? `${account.used} of ${account.allowance} listings in use.` : "Browse, save and enquire."}</p></div>
      <button type="button" className="quiet" onClick={() => { location.hash = "#/"; props.session.signOut(); }}>Sign out</button></header>
    <nav className="office-tabs" aria-label="Your office">{TABS.map(([id, label]) => <a key={id} href={`#/office/${id}`} aria-current={tab === id ? "page" : undefined}>{label}{news[id] ? <span className="count">{news[id]} new</span> : null}</a>)}</nav>
    {tab === "enquiries" ? <Inbox {...props} /> : tab === "agents" ? <Agents {...props} /> : tab === "requests" ? <MyRequests {...props} /> : tab === "saved" ? <Saved {...props} /> : tab === "sent" ? <SentList {...props} />
      : tab === "membership" ? <Membership {...props} /> : tab === "account" ? <Details {...props} /> : <Listings {...props} />}
  </section>;
}

function Listings(props: Props) {
  const { session, account, refresh } = props;
  const load = useCallback(() => session.call<MyListing[]>("market_my_listings"), [session.call]);
  const { data, error, retry } = useLoad(load);
  const [editing, setEditing] = useState<MyListing | "new" | null>(null);
  const loadPhotos = useCallback(() => session.call<MyPhoto[]>("market_my_photos"), [session.call]);
  const photos = useLoad(loadPhotos), count = (id: string) => photos.data?.filter(p => p.listing === id && p.state !== "refused").length ?? 0;
  const [showing, setShowing] = useState<Pick<MyListing, "id" | "title" | "division"> | null>(null);
  const [said, setSaid] = useState("");
  const act = useAction();
  const done = (message: string) => { setEditing(null); setSaid(message); retry(); refresh(); };
  if (!account.allowance) return <div className="none"><h2>Have something to sell?</h2><p>Listing needs an Essential, Professional or Elite membership. Browsing and enquiring stay free.</p><a className="button" href="#/office/membership">Compare memberships</a></div>;
  if (showing) return <Photos session={session} listing={showing} close={() => { setShowing(null); photos.retry(); }} />;
  if (editing) return <Editor {...props} listing={editing === "new" ? null : editing} close={() => setEditing(null)} done={(message, made) => { done(message); if (made) setShowing(made); }} />;
  const close = (l: MyListing, status: string, message: string) => { if (status === "deleted" && !confirm(`Delete "${l.title}" and its ${l.enquiries} enquiries? This can't be undone.`)) return;
    void act.run(async () => { await session.call("market_close_listing", { p_id: l.id, p_status: status }); done(message);
      if (status === "deleted") await clear(session, photos.data?.filter(p => p.listing === l.id)); }); };
  return <div className="stack">
    <div className="between"><p role="status">{said}</p><button type="button" disabled={account.used >= account.allowance} onClick={() => setEditing("new")}>Add a listing</button></div>
    {(error || act.error) && <Problem>{error || act.error}</Problem>}
    {data && !data.length && <div className="none"><h2>Nothing listed yet</h2><p>Add your first listing. We check it before buyers see it.</p></div>}
    <ul className="my-listings">{data?.map(l => <li key={l.id}>
      <div><h2>{l.title}</h2><p>{priceOf(l)} in {props.home.experiences.find(e => e.division === l.division && e.level === l.level)?.name ?? `${DIVISION[l.division].name}, price on request`}</p>
        <p className={`status status-${l.status}`}>{STATUS[l.status]}{l.review_note && l.status === "refused" && `: ${l.review_note}`}</p></div>
      <dl><div><dt>Enquiries</dt><dd>{l.enquiries}</dd></div>{l.figures && <><div><dt>Opens</dt><dd>{l.figures.opens}</dd></div><div><dt>Saves</dt><dd>{l.figures.saves}</dd></div></>}</dl>
      <Advice listing={l} fields={props.home.fields} photos={count(l.id)} />
      {l.market && l.price !== null && <p className="compare">{Math.abs(l.price - l.market.middle) < l.market.middle * .02 ? "About the middle price" : `${pounds(Math.abs(l.price - l.market.middle))} ${l.price > l.market.middle ? "above" : "below"} the middle price`} of {l.market.compared} other {l.market.same ? "listings for the same make and model" : "listings in this experience"}. These are asking prices, not sale prices.</p>}
      <div className="buttons"><button type="button" className="quiet" onClick={() => setEditing(l)}>{l.status === "live" || l.status === "pending" ? "Edit" : "Edit and relist"}</button><button type="button" className="quiet" aria-label={`Photos of ${l.title}, ${count(l.id)} added`} onClick={() => setShowing(l)}>Photos ({count(l.id)})</button>
        {(l.status === "live" || l.status === "pending") && <><button type="button" className="quiet" disabled={act.busy} onClick={() => close(l, "sold", "Marked as sold")}>Mark sold</button><button type="button" className="quiet" disabled={act.busy} onClick={() => close(l, "withdrawn", "Withdrawn")}>Withdraw</button></>}
        <button type="button" className="quiet" disabled={act.busy} onClick={() => close(l, "deleted", "Deleted")}>Delete</button></div>
    </li>)}</ul>
  </div>;
}

/** The rows are already gone, so nobody can see these. If tidying up fails, the owner is shown the leftovers. */
const clear = (session: Props["session"], photos: MyPhoto[] = []) => photos.length ? session.photos.remove(photos.flatMap(p => names(p.id))).catch(() => {}) : Promise.resolve();

/** What the figures say, and what would help. Rates wait for enough openings to mean something. */
function Advice({ listing: l, fields, photos }: { listing: MyListing; fields: Shared["home"]["fields"]; photos: number }) {
  if (l.status !== "live" && l.status !== "pending") return null;
  const r = review(l.division, fields.filter(f => f.division === l.division), { ...l, photos }), f = l.figures;
  return <div className="advice">{f && <p>{[f.opens >= 20 && (l.enquiries ? `${(l.enquiries / f.opens * 100).toFixed(1)} enquiries for every 100 opens` : `No enquiries from ${f.opens} opens yet`), f.reply_hours !== null && `you first reply in about ${f.reply_hours < 1 ? "an hour" : `${Math.round(f.reply_hours)} hours`}`].filter(Boolean).join(", ") || "More figures appear once it has been opened 20 times"}. {f.wanted > 0 && <a href={`#/wanted/${l.division}/${l.level}`}>{f.wanted} {f.wanted === 1 ? "buyer's request fits" : "buyers' requests fit"} this</a>}</p>}
    {r.tips.length ? <details><summary>Answers {r.good} of the {r.total} things buyers look for</summary><ul>{r.tips.map(t => <li key={t}>{t}</li>)}</ul></details> : <p>Answers everything buyers usually look for.</p>}</div>;
}

function Editor({ session, home, listing, close, done }: Props & { listing: MyListing | null; close: () => void; done: (message: string, made?: Pick<MyListing, "id" | "title" | "division">) => void }) {
  const [division, setDivision] = useState<Division>(listing?.division ?? "drive");
  const [price, setPrice] = useState(listing ? listing.price === null ? "" : String(listing.price) : "");
  const [hidden, setHidden] = useState(listing ? listing.price === null : false);
  const [values, setValues] = useState(toValues(listing?.facts ?? {})), [category, setCategory] = useState(listing?.category ?? "everyday");
  const [title, setTitle] = useState(listing?.title ?? ""), [summary, setSummary] = useState(listing?.summary ?? ""), [area, setArea] = useState(listing?.area ?? "");
  const fields = home.fields.filter(f => f.division === division);
  const { busy, error, run } = useAction();
  const write = () => { if (summary.trim() && !confirm("Replace the title and description you've written?")) return; const d = draft(division, toFacts(fields, values), CATEGORIES[division][category] ?? "", area); setTitle(d.title); setSummary(d.summary); };
  const place = levelFor(home.experiences, division, hidden || !price ? null : Number(price));
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const get = (k: string) => String(f.get(k) ?? "");
    void run(async () => { const r = await session.call<{ id: string; status: string; level: string | null }>("market_save_listing", { p_id: listing?.id ?? null, p: { division, category, title, summary, area, facts: toFacts(fields, values), price: hidden ? null : Number(price), reference: get("reference") } });
      done(r.status === "live" ? "Saved. Buyers see the change now." : "Saved. We'll check it before buyers see it.", listing ? undefined : { id: r.id, title, division }); }); };
  return <form className="editor stack" onSubmit={submit}><h2>{listing ? "Edit listing" : "Add a listing"}</h2>
    <Field label="What are you listing?"><select value={division} disabled={!!listing} onChange={e => { const d = e.target.value as Division; setDivision(d); setValues({}); setCategory(Object.keys(CATEGORIES[d])[0]!); }}>{DIVISIONS.map(d => <option key={d} value={d}>{d === "drive" ? "A car" : d === "estates" ? "A property" : "A business opportunity"}</option>)}</select></Field>
    <Field label="Kind"><select value={category} onChange={e => setCategory(e.target.value)}>{Object.entries(CATEGORIES[division]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    <fieldset className="exact"><legend>Details</legend><p className="where">Buyers search on these. Leave blank anything you're not sure of.</p><FactInputs fields={fields} values={values} set={(k, v) => setValues(x => ({ ...x, [k]: v }))} /></fieldset>
    <Field label={division === "partners" ? "Value in pounds" : "Asking price in pounds"} hint={hidden ? `It will appear under ${DIVISION[division].name}, price on request.` : place ? `It will appear in ${place.name} (${range(place)}).` : "The price decides which experience it appears in."}>
      <input inputMode="numeric" required={!hidden} disabled={hidden} value={hidden ? "" : price} onChange={e => setPrice(e.target.value.replace(/\D/g, "").slice(0, 10))} /></Field>
    <label className="tick"><input type="checkbox" checked={hidden} onChange={e => setHidden(e.target.checked)} />Don't show a price</label>
    <Field label="Where is it?" hint="A town or region. Don't give a full address."><input name="area" required minLength={2} maxLength={60} value={area} onChange={e => setArea(e.target.value)} /></Field>
    <div><button type="button" className="quiet" onClick={write}>Write a first draft from these details</button><p className="where">It only uses what you've entered above. Check every word before you save.</p></div>
    <Field label="Title"><input name="title" required minLength={5} maxLength={90} value={title} onChange={e => setTitle(e.target.value)} /></Field>
    <Field label="Description" hint="Leave out phone numbers, emails and links."><textarea name="summary" required minLength={20} maxLength={2000} rows={6} value={summary} onChange={e => setSummary(e.target.value)} /></Field>
    <Field label={`${DIVISION[division].reference} (optional)`} hint="Never shown to buyers. It stops the same thing being advertised twice."><input name="reference" maxLength={40} defaultValue={listing?.reference ?? ""} /></Field>
    {!listing && division === "partners" && <label className="tick"><input type="checkbox" required />This isn't an offer of shares, loans, crypto or any other investment, and it doesn't promise a return.</label>}
    {!listing && <label className="tick"><input type="checkbox" required />I own this or have permission to advertise it, and the details are true.</label>}
    {error && <Problem>{error}</Problem>}<div className="buttons"><button disabled={busy}>{busy ? "Saving…" : listing ? "Save listing" : "Save and add photos"}</button><button type="button" className="quiet" onClick={close}>Cancel</button></div></form>;
}

function Inbox({ session, account, refresh }: Props) {
  const load = useCallback(async () => { const list = await session.call<Enquiry[]>("market_inbox"); if (list.some(e => e.new)) setTimeout(refresh, 1500); return list; }, [session.call, refresh]);
  const { data, error } = useLoad(load);
  const { busy, error: failed, run } = useAction();
  const [saved, setSaved] = useState("");
  if (error) return <Problem>{error}</Problem>;
  if (data && !data.length) return <div className="none"><h2>No enquiries yet</h2><p>When a buyer asks about one of your listings, it arrives here. Only you can see it.</p></div>;
  return <div className="stack">{failed && <Problem>{failed}</Problem>}<p role="status">{saved}</p><ul className="enquiries">{data?.map(e => <li key={e.id} className={e.new ? "is-new" : ""}>
    <div className="between"><h2>{e.name}</h2><span>{e.new ? "New, " : e.news ? "New reply, " : ""}{formatDate(e.sent_at)}</span></div><p className="where">About {e.title}{e.offer !== null && `. Offer on the table: ${pounds(e.offer)}`}</p><p>{e.message}</p>
    <p><a href={`mailto:${e.email}`}>{e.email}</a>{e.phone && <> or <a href={`tel:${e.phone.replace(/[^\d+]/g, "")}`}>{e.phone}</a></>}</p>
    <div><a className="button" href={`#/talk/${e.id}`} aria-label={`Open the conversation with ${e.name}`}>Reply or discuss a price</a></div>
    {canTrack(account) ? <form className="track" onSubmit={ev => { ev.preventDefault(); const f = new FormData(ev.currentTarget); void run(async () => { await session.call("market_track", { p_id: e.id, p_stage: String(f.get("stage")), p_follow_up: String(f.get("follow")) || null }); setSaved(`Saved ${e.name}'s enquiry`); }); }}>
      <Field label="Where it's up to"><select name="stage" defaultValue={e.stage}>{Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field><Field label="Follow up on"><input type="date" name="follow" defaultValue={e.follow_up ?? ""} /></Field><button className="quiet" disabled={busy}>Save</button></form>
      : <small>Professional adds progress tracking and follow-up dates.</small>}</li>)}</ul></div>;
}

function Saved({ session, account }: Props) {
  const load = useCallback(() => session.call<Card[]>("market_saved_listings"), [session.call, account.saved.length]);
  const { data, error } = useLoad(load);
  if (error) return <Problem>{error}</Problem>;
  return data && !data.length ? <div className="none"><h2>Nothing saved</h2><p>Open a listing and choose "Save for later".</p><a className="button" href="#/">Look round</a></div> : <div className="tile-grid">{data?.map(c => <Tile key={c.id} card={c} />)}</div>;
}

function SentList({ session }: Props) {
  const load = useCallback(() => session.call<Sent[]>("market_sent"), [session.call]);
  const { data, error } = useLoad(load);
  if (error) return <Problem>{error}</Problem>;
  return data && !data.length ? <div className="none"><h2>No enquiries sent</h2><p>Questions you ask sellers are kept here for a year.</p></div>
    : <ul className="enquiries">{data?.map(s => <li key={s.id}><div className="between"><h2>{s.title}</h2><span>{formatDate(s.sent_at)}</span></div><p>{s.message}</p><p className="where">{s.read ? "The seller has seen this" : "Not opened by the seller yet"}</p><div><a className="button" href={`#/talk/${s.id}`} aria-label={`Open the conversation about ${s.title}`}>{s.news ? "Read the new reply" : "Message or make an offer"}</a></div></li>)}</ul>;
}

function Membership({ home, account }: Props) {
  return <div className="stack"><p>Memberships change what you can do as a seller. Everyone can browse all nine experiences.</p>
    <div className="tiers">{home.memberships.map(m => <article key={m.tier} className={m.tier === account.tier ? "yours" : ""}><h2>{TIER_NAME[m.tier]}</h2><p className="price">{monthly(m.pence)}<small> a month</small></p>
      <ul>{m.listings > 0 && <li>{m.listings} listings at a time</li>}{BENEFITS[m.tier].map(b => <li key={b}>{b}</li>)}</ul><p className="where">{m.tier === account.tier ? "Your membership" : m.tier === "free" ? "" : "Not on sale yet"}</p></article>)}</div>
    {account.agreed_pence !== null && <p>You agreed to pay {monthly(account.agreed_pence)} a month. Changes to the prices above don't affect that.</p>}
    <p className="where">Card payments aren't connected, so nobody can be charged. Paid memberships will open once checkout has been tested.</p></div>;
}

function Details({ session, account, refresh }: Props) {
  const { busy, error, run } = useAction(), remove = useAction();
  const [said, setSaid] = useState("");
  return <div className="stack"><form className="stack editor" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(async () => { await session.call("market_save_account", { p_name: String(f.get("name")), p_trade: f.get("trade") === "on", p_theme: String(f.get("theme") ?? "") || null }); setSaid("Saved"); refresh(); }); }}>
      <Field label="Name buyers see"><input name="name" maxLength={80} defaultValue={account.name} autoComplete="organization" /></Field><label className="tick"><input type="checkbox" name="trade" defaultChecked={account.trade} />I sell as a business</label>
      {account.tier === "elite" ? <Field label="Office look"><select name="theme" defaultValue={account.theme ?? ""}><option value="">Standard</option>{([["pearl", "Pearl"], ["midnight", "Midnight"], ["obsidian", "Obsidian"]] as [Theme, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field> : <small>Elite lets you choose how your office looks.</small>}
      {error && <Problem>{error}</Problem>}<p role="status">{said}</p><button disabled={busy}>Save</button></form>
    <section className="danger"><h2>Delete your marketplace account</h2><p>Removes your listings, saved items, buying agents, requests, and every enquiry you've sent or received. This can't be undone.</p>{remove.error && <Problem>{remove.error}</Problem>}
      <button type="button" className="quiet" disabled={remove.busy} onClick={() => { if (confirm("Delete your marketplace account and everything in it? This can't be undone.")) void remove.run(async () => { const mine = await session.call<MyPhoto[]>("market_my_photos"); await session.call("market_delete_account"); await clear(session, mine); location.hash = "#/"; session.signOut(); }); }}>Delete my account</button></section></div>;
}
