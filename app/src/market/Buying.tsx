import { useCallback, useState, type FormEvent } from "react";
import { DIVISIONS } from "../../../src/shared/plans.ts";
import type { Division } from "../data/types.ts";
import { formatDate, useAction, useLoad } from "../components/UI.tsx";
import { levelFor, pounds, range, type Account, type Agent, type Answer, type BuyerRequest, type Card, type FactField, type MyListing, type MyRequest, type View } from "./api.ts";
import { BADGE, DIVISION, TIMING } from "./content.ts";
import { FactInputs } from "./FactInputs.tsx";
import { describe, readWish, toWants, type Wish } from "./helper.ts";
import { Field, Problem, Tile, type Shared } from "./Market.tsx";

type Props = Shared & { account: Account };
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const digits = (v: string) => Number(v.replace(/\D/g, "").slice(0, 10)) || null;

/** Buying agents and suggestions. An agent stays in one experience unless "every price" is chosen. */
export function Agents({ session, home, account, refresh }: Props) {
  const load = useCallback(async () => { const list = await session.call<Agent[]>("market_agents"); if (list.some(a => a.items.some(i => i.news))) setTimeout(refresh, 1500); return list; }, [session.call, refresh]);
  const loadSuggested = useCallback(() => session.call<(Card & { because: string })[]>("market_for_you"), [session.call, account.suggestions, account.saved.length]);
  const agents = useLoad(load), suggested = useLoad(loadSuggested), act = useAction();
  const [division, setDivision] = useState<Division>("drive"), [wish, setWish] = useState(""), [found, setFound] = useState<Wish | null>(null);
  const place = (d: Division, level: View) => level === "all" ? `every price in ${DIVISION[d].name}` : home.experiences.find(e => e.division === d && e.level === level)?.name ?? "price on request";
  const read = (e: FormEvent) => { e.preventDefault(); setFound(readWish(wish, division, home.experiences)); };
  const save = () => void act.run(async () => { await session.call("market_save_search", { p: { name: wish.trim().slice(0, 60), division, level: found!.level, words: found!.words, high: found!.high, wants: found!.wants } }); setWish(""); setFound(null); agents.retry(); });
  const fieldsFor = (d: Division) => home.fields.filter(f => f.division === d);
  return <div className="stack agents">
    <section className="wish"><h2>What are you looking for?</h2><p>Describe it once. Your buying agent checks every new listing and price cut, and shows them here.</p>
      <form onSubmit={read}><Field label="Look in"><select value={division} onChange={e => { setDivision(e.target.value as Division); setFound(null); }}>{DIVISIONS.map(d => <option key={d} value={d}>{DIVISION[d].name}</option>)}</select></Field>
        <Field label="In your own words"><input required minLength={3} maxLength={120} value={wish} onChange={e => { setWish(e.target.value); setFound(null); }} placeholder={{ drive: "BMW M3 under £40,000", estates: "London penthouse above the 30th floor", partners: "Partnership worth £50,000" }[division]} /></Field><button className="quiet">Read it back to me</button></form>
      {found && <div className="read-back" role="status"><h3>Your agent will look for</h3><ul>{found.words && <li>Listings that mention "{found.words}"</li>}{found.high && <li>Up to {pounds(found.high)}</li>}{describe(fieldsFor(division), found.wants).map(t => <li key={t}>{t}</li>)}</ul>
        <Field label="Where should it look?" hint={found.level === "all" ? "This mixes all three price ranges." : "It stays inside this price range."}><select value={found.level} onChange={e => setFound({ ...found, level: e.target.value as View })}>{home.experiences.filter(e => e.division === division).map(e => <option key={e.level} value={e.level}>{e.name}, {range(e)}</option>)}<option value="all">Every price</option></select></Field>
        <button type="button" disabled={act.busy} onClick={save}>Start looking</button></div>}
      {act.error && <Problem>{act.error}</Problem>}</section>
    {agents.error && <Problem retry={agents.retry}>{agents.error}</Problem>}
    {agents.data?.map(a => <section key={a.id} className="agent"><div className="between"><div><h2>{a.name}</h2><p className="where">Looking in {place(a.division, a.level)}{a.high ? `, up to ${pounds(a.high)}` : ""}{describe(fieldsFor(a.division), a.wants).map(t => `, ${t}`).join("")}</p></div>
        <button type="button" className="quiet" disabled={act.busy} aria-label={`Stop looking for ${a.name}`} onClick={() => void act.run(async () => { await session.call("market_delete_search", { p_id: a.id }); agents.retry(); refresh(); })}>Stop looking</button></div>
      {a.items.length ? <><p>{a.total} {a.total === 1 ? "match" : "matches"}{a.total > a.items.length && `, newest ${a.items.length} shown`}</p><div className="tile-grid">{a.items.map(i => <Tile key={i.id} card={i} note={i.news === "new" ? "New since your last look" : i.news === "reduced" ? "Price cut since your last look" : undefined} />)}</div></>
        : <p>Nothing matches yet. It will appear here as soon as a seller lists one. <a href="#/office/requests">Ask sellers directly</a> in the meantime.</p>}</section>)}
    <section className="tiles"><div className="between"><h2>Suggested for you</h2><label className="tick"><input type="checkbox" checked={account.suggestions} disabled={act.busy} onChange={e => { const on = e.target.checked; void act.run(async () => { await session.call("market_suggestions", { p_on: on }); refresh(); }); }} />Show suggestions</label></div>
      {!account.suggestions ? <p>Suggestions are off.</p> : suggested.data?.length ? <div className="tile-grid">{suggested.data.map(c => <Tile key={c.id} card={c} note={`Because you liked ${c.because}`} />)}</div>
        : <p>Save or ask about a listing and similar ones will appear here. We only use what you save and ask about, and keep to the same price range.</p>}</section>
  </div>;
}

/** Everyone can read what buyers want. Nobody can see who they are. */
export function Requests({ session, home, account, division, view }: Shared & { division: Division; view: View }) {
  const place = home.experiences.find(e => e.division === division && e.level === view);
  const load = useCallback(() => session.call<BuyerRequest[]>("market_requests", { p_division: division, p_level: view }), [session.call, division, view]);
  const { data, error, retry } = useLoad(load);
  const [open, setOpen] = useState("");
  return <section className="office"><header className="office-head"><div><h1>What {DIVISION[division].name} buyers want</h1><p>{place ? `Budgets in ${place.name}, ${range(place)}.` : "Every budget."} Buyers stay private until they choose a seller.</p></div><a className="button" href="#/office/requests">Post a request</a></header>
    <nav className="office-tabs" aria-label="Budget">{home.experiences.filter(e => e.division === division).map(e => <a key={e.level} href={`#/wanted/${division}/${e.level}`} aria-current={e.level === view ? "page" : undefined}>{e.name}</a>)}</nav>
    {error && <Problem retry={retry}>{error}</Problem>}
    {data && !data.length && <div className="none"><h2>No requests at this budget</h2><p>Looking for something yourself? Post a request and let sellers come to you.</p></div>}
    <ul className="enquiries">{data?.map(r => <li key={r.id}><RequestWords request={r} fields={home.fields} />
      {r.mine ? <p className="where">This is your request</p> : r.answered ? <p role="status">You've answered this. The buyer will share their details if they're interested.</p>
        : open === r.id && account ? <AnswerForm session={session} request={r} done={() => { setOpen(""); retry(); }} />
        : session.user ? account?.allowance ? <div><button type="button" className="quiet" aria-label={`I have one: ${r.title}`} onClick={() => setOpen(r.id)}>I have one</button></div> : <p className="where">Answering needs an <a href="#/office/membership">Essential membership or higher</a>.</p> : <p><a href="#/sign-in">Sign in to answer</a></p>}</li>)}</ul></section>;
}

function RequestWords({ request: r, fields }: { request: BuyerRequest; fields: FactField[] }) {
  const facts = describe(fields.filter(f => f.division === r.division), r.wants);
  return <><div className="between"><h2>{r.title}</h2><span className="price">Up to {pounds(r.budget)}</span></div><p>{r.detail}</p><p className="where">{r.area}, {TIMING[r.timing]}. {facts.length > 0 && `${facts.join(", ")}. `}Open until {formatDate(r.expires_at)}.</p></>;
}

function AnswerForm({ session, request, done }: { session: Shared["session"]; request: BuyerRequest; done: () => void }) {
  const load = useCallback(() => session.call<MyListing[]>("market_my_listings"), [session.call]);
  const { data } = useLoad(load), { busy, error, run } = useAction();
  return <form className="stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(async () => { await session.call("market_answer", { p_id: request.id, p_listing: text(f, "listing") || null, p_message: text(f, "message") }); done(); }); }}>
    <Field label="Which of your listings fits?"><select name="listing"><option value="">None listed yet</option>{data?.filter(l => l.status === "live" && l.division === request.division).map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</select></Field>
    <Field label="Message to the buyer"><textarea name="message" required minLength={10} maxLength={1000} rows={3} /></Field>{error && <Problem>{error}</Problem>}<div><button disabled={busy}>Send to the buyer</button></div></form>;
}

export function MyRequests({ session, home, account, refresh }: Props) {
  const load = useCallback(async () => { const list = await session.call<MyRequest[]>("market_my_requests"); if (list.some(r => r.answers.some(a => a.new))) setTimeout(refresh, 1500); return list; }, [session.call, refresh]);
  const loadSent = useCallback(() => session.call<Answer[]>("market_my_answers"), [session.call]);
  const { data, error, retry } = useLoad(load), sent = useLoad(loadSent), act = useAction();
  const [adding, setAdding] = useState(false), [sharing, setSharing] = useState(""), [said, setSaid] = useState("");
  const state = { pending: "Being checked", live: "Sellers can see this", refused: "Needs changes", closed: "Closed", expired: "Expired" };
  if (adding) return <NewRequest session={session} home={home} close={() => setAdding(false)} done={() => { setAdding(false); setSaid("Posted. We'll check it before sellers see it."); retry(); }} />;
  return <div className="stack"><div className="between"><p>Say what you want and let sellers come to you. They never see who you are until you choose them.</p><button type="button" onClick={() => setAdding(true)}>Post a request</button></div>
    <p role="status">{said}</p>{(error || act.error) && <Problem>{error || act.error}</Problem>}
    {data && !data.length && <div className="none"><h2>No requests yet</h2><p>Useful when you can't find the right one listed.</p></div>}
    <ul className="enquiries">{data?.map(r => <li key={r.id}><RequestWords request={r} fields={home.fields} /><p className={`status status-${r.status}`}>{state[r.status]}{r.status === "refused" && r.review_note && `: ${r.review_note}`}</p>
      {r.answers.map(a => <div key={a.id} className={`reply${a.new ? " is-new" : ""}`}><h3>{a.seller}{a.checked && <span className="badge">{BADGE[a.checked]}</span>}</h3><p>{a.message}</p>{a.listing && <p><a href={`#/listing/${a.listing.id}`}>{a.listing.title}</a>{a.listing.price !== null && `, ${pounds(a.listing.price)}`}</p>}
        {a.shared ? <p className="where">You've shared your details with this seller</p> : sharing === a.id ? <form className="stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void act.run(async () => { await session.call("market_share", { p_answer: a.id, p_name: text(f, "name"), p_email: text(f, "email"), p_phone: text(f, "phone") }); setSharing(""); setSaid(`${a.seller} can now contact you`); retry(); }); }}>
            <p>Only {a.seller} will see these.</p><Field label="Your name"><input name="name" required minLength={2} maxLength={80} autoComplete="name" /></Field><Field label="Email"><input name="email" type="email" required maxLength={254} autoComplete="email" /></Field><Field label="Phone (optional)"><input name="phone" type="tel" maxLength={30} autoComplete="tel" /></Field>
            <div className="buttons"><button disabled={act.busy}>Share my details</button><button type="button" className="quiet" onClick={() => setSharing("")}>Cancel</button></div></form>
          : <button type="button" className="quiet" aria-label={`Let ${a.seller} contact me`} onClick={() => setSharing(a.id)}>Let them contact me</button>}</div>)}
      {(r.status === "live" || r.status === "pending") && <div><button type="button" className="quiet" disabled={act.busy} aria-label={`Close ${r.title}`} onClick={() => void act.run(async () => { await session.call("market_close_request", { p_id: r.id }); retry(); })}>Close this request</button></div>}</li>)}</ul>
    {account.allowance > 0 && <section className="stack"><h2>Requests you've answered</h2><p>{DIVISIONS.map(d => <a className="spaced" key={d} href={`#/wanted/${d}/${account.preferred[d] ?? "select"}`}>See what {DIVISION[d].name} buyers want</a>)}</p>
      {sent.data && !sent.data.length && <p>You haven't answered any yet.</p>}<ul className="enquiries">{sent.data?.map(a => <li key={a.id}><h3>{a.title}, up to {pounds(a.budget)}</h3><p>{a.message}</p>{a.email ? <p>{a.name} would like to hear from you: <a href={`mailto:${a.email}`}>{a.email}</a>{a.phone && `, ${a.phone}`}</p> : <p className="where">Waiting for the buyer to choose</p>}</li>)}</ul></section>}
  </div>;
}

function NewRequest({ session, home, close, done }: { session: Shared["session"]; home: Shared["home"]; close: () => void; done: () => void }) {
  const [division, setDivision] = useState<Division>("drive"), [budget, setBudget] = useState(""), [values, setValues] = useState<Record<string, string>>({});
  const { busy, error, run } = useAction(), place = levelFor(home.experiences, division, digits(budget)), fields = home.fields.filter(f => f.division === division);
  return <form className="editor stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(async () => { await session.call("market_post_request", { p: { division, title: text(f, "title"), detail: text(f, "detail"), area: text(f, "area"), budget: digits(budget), timing: text(f, "timing"), days: Number(text(f, "days")), wants: toWants(fields, values) } }); done(); }); }}>
    <h2>Post a request</h2><Field label="What do you want?"><select value={division} onChange={e => { setDivision(e.target.value as Division); setValues({}); }}>{DIVISIONS.map(d => <option key={d} value={d}>A {DIVISION[d].one === "opportunity" ? "business opportunity" : DIVISION[d].one}</option>)}</select></Field>
    <Field label="Short title"><input name="title" required minLength={5} maxLength={90} placeholder="Looking for a low-mileage hot hatch" /></Field>
    <Field label="Most you'd pay, in pounds" hint={place ? `Sellers in ${place.name} will see it.` : "Your budget decides which sellers see it."}><input inputMode="numeric" required value={budget} onChange={e => setBudget(e.target.value.replace(/\D/g, "").slice(0, 10))} /></Field>
    <Field label="What matters to you" hint="Leave out your name, phone number and email. Everyone can read this."><textarea name="detail" required minLength={20} maxLength={1000} rows={4} /></Field>
    <details><summary>Exact details (optional)</summary><FactInputs fields={fields} values={values} set={(k, v) => setValues(x => ({ ...x, [k]: v }))} searching /></details>
    <Field label="Where would you buy?"><input name="area" required minLength={2} maxLength={60} /></Field>
    <Field label="When do you want it?"><select name="timing">{Object.entries(TIMING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    <Field label="Keep it open for"><select name="days" defaultValue="30"><option value="14">14 days</option><option value="30">30 days</option><option value="90">90 days</option></select></Field>
    {error && <Problem>{error}</Problem>}<div className="buttons"><button disabled={busy}>Post request</button><button type="button" className="quiet" onClick={close}>Cancel</button></div></form>;
}

