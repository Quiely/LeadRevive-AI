import { useCallback, useState, type FormEvent } from "react";
import { DIVISIONS } from "../../../src/shared/plans.ts";
import type { Division } from "../data/types.ts";
import { formatDate, useAction, useLoad } from "../components/UI.tsx";
import { levelFor, monthly, pounds, priceOf, range, type Account, type Card, type Enquiry, type MyListing, type Sent, type Theme } from "./api.ts";
import { BENEFITS, CATEGORIES, DIVISION, STAGES, TIER_NAME } from "./content.ts";
import { Field, Problem, Tile, type Shared } from "./Market.tsx";

const TABS = [["", "Listings"], ["enquiries", "Enquiries"], ["saved", "Saved"], ["sent", "Sent"], ["membership", "Membership"], ["account", "Account"]] as const;
const STATUS = { pending: "Being checked", live: "Live", sold: "Sold", withdrawn: "Withdrawn", refused: "Needs changes" };
const canTrack = (a: Account) => a.tier === "professional" || a.tier === "elite";
type Props = Shared & { account: Account };

export function Office(props: Props & { tab: string }) {
  const { account, tab } = props;
  return <section className="office">
    <header className="office-head"><div><h1>{account.name ? `${account.name}'s office` : "Your office"}</h1><p>{TIER_NAME[account.tier]} membership. {account.allowance ? `${account.used} of ${account.allowance} listings in use.` : "Browse, save and enquire."}</p></div>
      <button type="button" className="quiet" onClick={() => { location.hash = "#/"; props.session.signOut(); }}>Sign out</button></header>
    <nav className="office-tabs" aria-label="Your office">{TABS.map(([id, label]) => <a key={id} href={`#/office/${id}`} aria-current={tab === id ? "page" : undefined}>{label}{id === "enquiries" && account.unread > 0 && <span className="count">{account.unread} new</span>}</a>)}</nav>
    {tab === "enquiries" ? <Inbox {...props} /> : tab === "saved" ? <Saved {...props} /> : tab === "sent" ? <SentList {...props} />
      : tab === "membership" ? <Membership {...props} /> : tab === "account" ? <Details {...props} /> : <Listings {...props} />}
  </section>;
}

function Listings(props: Props) {
  const { session, account, refresh } = props;
  const load = useCallback(() => session.call<MyListing[]>("market_my_listings"), [session.call]);
  const { data, error, retry } = useLoad(load);
  const [editing, setEditing] = useState<MyListing | "new" | null>(null);
  const [said, setSaid] = useState("");
  const act = useAction();
  const done = (message: string) => { setEditing(null); setSaid(message); retry(); refresh(); };
  if (!account.allowance) return <div className="none"><h2>Have something to sell?</h2><p>Listing needs an Essential, Professional or Elite membership. Browsing and enquiring stay free.</p><a className="button" href="#/office/membership">Compare memberships</a></div>;
  if (editing) return <Editor {...props} listing={editing === "new" ? null : editing} close={() => setEditing(null)} done={done} />;
  const close = (l: MyListing, status: string, message: string) => { if (status === "deleted" && !confirm(`Delete "${l.title}" and its ${l.enquiries} enquiries? This can't be undone.`)) return;
    void act.run(async () => { await session.call("market_close_listing", { p_id: l.id, p_status: status }); done(message); }); };
  return <div className="stack">
    <div className="between"><p role="status">{said}</p><button type="button" disabled={account.used >= account.allowance} onClick={() => setEditing("new")}>Add a listing</button></div>
    {(error || act.error) && <Problem>{error || act.error}</Problem>}
    {data && !data.length && <div className="none"><h2>Nothing listed yet</h2><p>Add your first listing. We check it before buyers see it.</p></div>}
    <ul className="my-listings">{data?.map(l => <li key={l.id}>
      <div><h2>{l.title}</h2><p>{priceOf(l)} in {props.home.experiences.find(e => e.division === l.division && e.level === l.level)?.name ?? `${DIVISION[l.division].name}, price on request`}</p>
        <p className={`status status-${l.status}`}>{STATUS[l.status]}{l.review_note && l.status === "refused" && `: ${l.review_note}`}</p></div>
      <dl><div><dt>Enquiries</dt><dd>{l.enquiries}</dd></div>{l.figures && <><div><dt>Opens</dt><dd>{l.figures.opens}</dd></div><div><dt>Saves</dt><dd>{l.figures.saves}</dd></div></>}</dl>
      {l.market && l.price !== null && <p className="compare">{Math.abs(l.price - l.market.middle) < l.market.middle * .02 ? "About the middle price" : `${pounds(Math.abs(l.price - l.market.middle))} ${l.price > l.market.middle ? "above" : "below"} the middle price`} of {l.market.compared} other listings in this experience.</p>}
      <div className="buttons"><button type="button" className="quiet" onClick={() => setEditing(l)}>{l.status === "live" || l.status === "pending" ? "Edit" : "Edit and relist"}</button>
        {(l.status === "live" || l.status === "pending") && <><button type="button" className="quiet" disabled={act.busy} onClick={() => close(l, "sold", "Marked as sold")}>Mark sold</button><button type="button" className="quiet" disabled={act.busy} onClick={() => close(l, "withdrawn", "Withdrawn")}>Withdraw</button></>}
        <button type="button" className="quiet" disabled={act.busy} onClick={() => close(l, "deleted", "Deleted")}>Delete</button></div>
    </li>)}</ul>
  </div>;
}

function Editor({ session, home, listing, close, done }: Props & { listing: MyListing | null; close: () => void; done: (message: string) => void }) {
  const [division, setDivision] = useState<Division>(listing?.division ?? "drive");
  const [price, setPrice] = useState(listing ? listing.price === null ? "" : String(listing.price) : "");
  const [hidden, setHidden] = useState(listing ? listing.price === null : false);
  const { busy, error, run } = useAction();
  const place = levelFor(home.experiences, division, hidden || !price ? null : Number(price));
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const get = (k: string) => String(f.get(k) ?? "");
    void run(async () => { const r = await session.call<{ status: string; level: string | null }>("market_save_listing", { p_id: listing?.id ?? null, p: { division, category: get("category"), title: get("title"), summary: get("summary"), area: get("area"), price: hidden ? null : Number(price), reference: get("reference") } });
      done(r.status === "live" ? "Saved. Buyers see the change now." : "Saved. We'll check it before buyers see it."); }); };
  return <form className="editor stack" onSubmit={submit}><h2>{listing ? "Edit listing" : "Add a listing"}</h2>
    <Field label="What are you listing?"><select value={division} disabled={!!listing} onChange={e => setDivision(e.target.value as Division)}>{DIVISIONS.map(d => <option key={d} value={d}>{d === "drive" ? "A car" : d === "estates" ? "A property" : "A business opportunity"}</option>)}</select></Field>
    <Field label="Kind"><select name="category" key={division} defaultValue={listing?.category}>{Object.entries(CATEGORIES[division]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    <Field label="Title"><input name="title" required minLength={5} maxLength={90} defaultValue={listing?.title} /></Field>
    <Field label={division === "partners" ? "Value in pounds" : "Asking price in pounds"} hint={hidden ? `It will appear under ${DIVISION[division].name}, price on request.` : place ? `It will appear in ${place.name} (${range(place)}).` : "The price decides which experience it appears in."}>
      <input inputMode="numeric" required={!hidden} disabled={hidden} value={hidden ? "" : price} onChange={e => setPrice(e.target.value.replace(/\D/g, "").slice(0, 10))} /></Field>
    <label className="tick"><input type="checkbox" checked={hidden} onChange={e => setHidden(e.target.checked)} />Don't show a price</label>
    <Field label="Where is it?" hint="A town or region. Don't give a full address."><input name="area" required minLength={2} maxLength={60} defaultValue={listing?.area} /></Field>
    <Field label="Description"><textarea name="summary" required minLength={20} maxLength={2000} rows={6} defaultValue={listing?.summary} /></Field>
    <Field label={`${DIVISION[division].reference} (optional)`} hint="Never shown to buyers. It stops the same thing being advertised twice."><input name="reference" maxLength={40} defaultValue={listing?.reference ?? ""} /></Field>
    {!listing && division === "partners" && <label className="tick"><input type="checkbox" required />This isn't an offer of shares, loans, crypto or any other investment, and it doesn't promise a return.</label>}
    {!listing && <label className="tick"><input type="checkbox" required />I own this or have permission to advertise it, and the details are true.</label>}
    {error && <Problem>{error}</Problem>}<div className="buttons"><button disabled={busy}>{busy ? "Saving…" : "Save listing"}</button><button type="button" className="quiet" onClick={close}>Cancel</button></div></form>;
}

function Inbox({ session, account, refresh }: Props) {
  const load = useCallback(async () => { const list = await session.call<Enquiry[]>("market_inbox"); if (list.some(e => e.new)) setTimeout(refresh, 1500); return list; }, [session.call, refresh]);
  const { data, error } = useLoad(load);
  const { busy, error: failed, run } = useAction();
  const [saved, setSaved] = useState("");
  if (error) return <Problem>{error}</Problem>;
  if (data && !data.length) return <div className="none"><h2>No enquiries yet</h2><p>When a buyer asks about one of your listings, it arrives here. Only you can see it.</p></div>;
  return <div className="stack">{failed && <Problem>{failed}</Problem>}<p role="status">{saved}</p><ul className="enquiries">{data?.map(e => <li key={e.id} className={e.new ? "is-new" : ""}>
    <div className="between"><h2>{e.name}</h2><span>{e.new ? "New, " : ""}{formatDate(e.sent_at)}</span></div><p className="where">About {e.title}</p><p>{e.message}</p>
    <p><a href={`mailto:${e.email}`}>{e.email}</a>{e.phone && <> or <a href={`tel:${e.phone.replace(/[^\d+]/g, "")}`}>{e.phone}</a></>}</p>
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
    : <ul className="enquiries">{data?.map(s => <li key={s.id}><div className="between"><h2>{s.title}</h2><span>{formatDate(s.sent_at)}</span></div><p>{s.message}</p><p className="where">{s.read ? "The seller has seen this" : "Not opened by the seller yet"}</p></li>)}</ul>;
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
    <section className="danger"><h2>Delete your marketplace account</h2><p>Removes your listings, saved items, and every enquiry you've sent or received. This can't be undone.</p>{remove.error && <Problem>{remove.error}</Problem>}
      <button type="button" className="quiet" disabled={remove.busy} onClick={() => { if (confirm("Delete your marketplace account and everything in it? This can't be undone.")) void remove.run(async () => { await session.call("market_delete_account"); location.hash = "#/"; session.signOut(); }); }}>Delete my account</button></section></div>;
}
