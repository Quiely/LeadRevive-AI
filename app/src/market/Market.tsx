import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { DIVISIONS } from "../../../src/shared/plans.ts";
import type { Division } from "../data/types.ts";
import { useAction, useLoad } from "../components/UI.tsx";
import photo from "../../../site/drive.webp";
import { pounds, priceOf, range, type Account, type Card, type Experience, type Home, type Level, type MarketCall, type Results, type View } from "./api.ts";
import { FactInputs } from "./FactInputs.tsx";
import { BADGE, BADGE_MEANS, CATEGORIES, COPY, DIVISION } from "./content.ts";
import { describe, toWants } from "./helper.ts";
import type { PhotoFiles } from "../data/photoFiles.ts";
import { Photo, PhotoSource } from "./Photo.tsx";
import { photoUrls } from "./photo.ts";
import { MARKET_USERS } from "./demo-users.ts";
import { CardScene, HERO, Scene } from "./Scene.tsx";

// Only people who open their office download it.
const Office = lazy(() => import("./Office.tsx").then(m => ({ default: m.Office })));
const Talk = lazy(() => import("./Talk.tsx").then(m => ({ default: m.Talk })));
const Requests = lazy(() => import("./Buying.tsx").then(m => ({ default: m.Requests })));

export interface Session {
  demo: boolean; user: string | null; call: MarketCall; photos: PhotoFiles; signOut: () => void;
  signIn?: (id: string) => void; reset?: () => Promise<void>;
  sendLink?: (email: string) => Promise<void>; verify?: (email: string, code: string) => Promise<void>;
}
export interface Shared { session: Session; home: Home; account: Account | null; refresh: () => void }

const LAST = "leadrevive.market.preferred";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const pathNow = () => location.hash.slice(1).split("/").filter(Boolean).map(decodeURIComponent);

/** Pages live in the address, so Back, bookmarks and shared links work. Changing page cross-fades where the browser can. */
function usePath(): string[] {
  const [path, setPath] = useState(pathNow);
  useEffect(() => {
    const change = () => {
      const show = () => { flushSync(() => setPath(pathNow())); scrollTo(0, 0); document.getElementById("page")?.focus({ preventScroll: true }); };
      if (document.startViewTransition && !still()) document.startViewTransition(show); else show();
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  return path;
}

function remembered(): Partial<Record<Division, Level>> {
  try { return JSON.parse(localStorage.getItem(LAST) ?? "{}") as Partial<Record<Division, Level>>; } catch { return {}; }
}

export function Problem({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return <div className="problem" role="alert"><p>{children}</p>{retry && <button type="button" className="quiet" onClick={retry}>Try again</button>}</div>;
}

export function Market({ session }: { session: Session }) {
  const path = usePath();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  const loadHome = useCallback(() => session.call<Home>("market_home"), [session.call]);
  const loadAccount = useCallback(() => session.user ? session.call<Account>("market_account") : Promise.resolve(null), [session.call, session.user]);
  const home = useLoad(loadHome, revision), account = useLoad(loadAccount, revision);
  const [first, second, third] = path;
  const division = DIVISIONS.find(d => d === first);
  const experience = home.data?.experiences.find(e => e.division === division && e.level === second);
  const office = first === "office" || first === "talk";
  const theme = experience?.theme ?? (office ? account.data?.theme : null) ?? "obsidian";

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.title = `${experience?.name ?? (division ? DIVISION[division].name : office ? "Your office" : "Marketplace")} · LeadRevive`;
  }, [theme, experience?.name, division, office]);

  const waiting = account.data ? account.data.unread + account.data.replies + account.data.answers + account.data.finds : 0;
  const wanted = first === "wanted" ? DIVISIONS.find(d => d === second) : undefined;
  const shared = home.data && { session, home: home.data, account: account.data ?? null, refresh };
  const urls = useMemo(() => photoUrls(session.photos), [session.photos]);
  return <PhotoSource.Provider value={urls}><div className="market">
    <a className="skip" href="#page" onClick={e => { e.preventDefault(); document.getElementById("page")?.focus(); }}>Skip to content</a>
    {session.demo && <p className="demo-bar">Demonstration. Every listing, price and person here is fictional, and nothing leaves this browser.</p>}
    <header className="market-top">
      <a className="mark" href="#/" aria-label="LeadRevive marketplace home"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 3H29V24L24 29H3V8Z" /></svg>LeadRevive</a>
      <nav aria-label="Marketplace">{DIVISIONS.map(d => <a key={d} href={`#/${d}`} aria-current={d === division ? "page" : undefined}>{DIVISION[d].name}</a>)}</nav>
      {session.user ? <a className="office-link" href="#/office" aria-current={office ? "page" : undefined}>Your office{waiting ? <span className="count">{waiting} new</span> : null}</a>
        : <a className="office-link" href="#/sign-in">Sign in</a>}
    </header>
    <main id="page" tabIndex={-1}>
      <Suspense fallback={<p className="waiting" role="status">Opening…</p>}>{home.error ? <section className="plain"><h1>The marketplace isn't open yet</h1>
          <p>{/switched on/.test(home.error) ? "We're still building it. You can look round the demonstration, with fictional listings." : home.error}</p>
          <div className="buttons"><a className="button" href="market?demo">Open the demonstration</a><button type="button" className="quiet" onClick={home.retry}>Try again</button></div></section>
        : !shared ? <p className="waiting" role="status">Setting out the listings…</p>
        : first === "sign-in" ? <SignIn session={session} />
        : office ? session.user ? shared.account ? first === "talk" && second ? <Talk key={second} {...shared} id={second} /> : <Office {...shared} account={shared.account} tab={second ?? ""} /> : <p className="waiting" role="status">{account.error || "Opening your office…"}</p> : <SignIn session={session} />
        : first === "listing" && second ? <Listing key={second} {...shared} id={second} />
        : wanted ? <Requests key={wanted + third} {...shared} division={wanted} view={(["prestige", "signature", "all"].includes(third ?? "") ? third : "select") as View} />
        : division && second && (experience?.available || second === "all" || second === "undisclosed") ? <Experiences key={division + second} {...shared} division={division} view={second as View} experience={experience} />
        : division ? <Choose {...shared} division={division} />
        : <Front {...shared} />}</Suspense>
    </main>
    <footer className="market-foot"><p>LeadRevive introduces buyers and sellers. It doesn't sell, inspect or value anything listed here, and it doesn't arrange investments.</p>
      <p><a href="https://leadrevive.uk/privacy">Privacy</a><a href="https://leadrevive.uk/terms">Terms</a><a href="https://leadrevive.uk/contact">Contact</a></p></footer>
  </div></PhotoSource.Provider>;
}

function Front({ home }: Shared) {
  return <>
    <section className="front"><img src={photo} alt="" width="1600" height="900" /><div><h1>Find it at the level you're looking for</h1>
      <p>Cars, property and business opportunities, each in three separate marketplaces. One account opens them all.</p></div></section>
    <div className="doors">{DIVISIONS.map((d, i) => <a key={d} className={`door door-${d}`} href={`#/${d}`}>
      <Scene name={HERO[d].signature} tint={i} /><h2>{DIVISION[d].name}</h2><p>{DIVISION[d].line}</p>
      <span>{home.experiences.filter(e => e.division === d).reduce((n, e) => n + e.listings, home.undisclosed[d] ?? 0)} listings</span></a>)}</div>
  </>;
}

function Choose({ home, account, division }: Shared & { division: Division }) {
  const last = account?.preferred[division] ?? remembered()[division];
  const extra = home.undisclosed[division] ?? 0;
  return <section className="choose">
    <h1>{DIVISION[division].name}</h1><p>{DIVISION[division].line} Choose a price range to go in. Your membership never limits where you can look.</p>
    <div className="choices">{home.experiences.filter(e => e.division === division).map(e => <article key={e.level} data-theme={e.theme} className={`choice choice-${e.level}`}>
      <div className="choice-art">{division === "drive" && e.level === "signature" ? <img src={photo} alt="" loading="lazy" /> : <Scene name={HERO[division][e.level]} />}</div>
      <div><h2>{e.name}</h2><p className="range">{range(e)}</p><p>{COPY[division][e.level].line}</p>
        <p>{e.available ? `${e.listings} ${e.listings === 1 ? "listing" : "listings"}` : "Closed for now"}{last === e.level && ", your last visit"}</p>
        {e.available && <a className="button" href={`#/${division}/${e.level}`}>Enter {e.name}</a>}</div>
    </article>)}</div>
    <p className="aside-links"><a href={`#/${division}/all`}>Browse every price together</a>{extra > 0 && <a href={`#/${division}/undisclosed`}>Price on request ({extra})</a>}</p>
  </section>;
}

function Experiences({ session, home, account, refresh, division, view, experience }: Shared & { division: Division; view: View; experience?: Experience }) {
  const fields = useMemo(() => home.fields.filter(f => f.division === division), [home.fields, division]);
  const watch = useAction(), [watched, setWatched] = useState("");
  const blank = { search: "", category: "", min: "", max: "", sort: "featured", facts: {} as Record<string, string> };
  const [filters, setFilters] = useState(blank);
  const [asked, setAsked] = useState({ ...blank, page: 1 });
  const level = experience?.level ?? "select", copy = COPY[division][level];
  const name = experience?.name ?? (view === "undisclosed" ? `${DIVISION[division].name}, price on request` : `All of ${DIVISION[division].name}`);
  useEffect(() => { const t = setTimeout(() => setAsked(a => ({ ...filters, page: filters.search === a.search && filters.category === a.category && filters.min === a.min && filters.max === a.max && filters.sort === a.sort && filters.facts === a.facts ? a.page : 1 })), 250); return () => clearTimeout(t); }, [filters]);
  const load = useCallback(() => session.call<Results>("market_browse", { p_division: division, p_level: view, p_search: asked.search, p_category: asked.category,
    p_min: asked.min ? Number(asked.min) : null, p_max: asked.max ? Number(asked.max) : null, p_sort: asked.sort, p_page: asked.page, p_facts: toWants(fields, asked.facts) }), [session.call, division, view, asked, fields]);
  const { data, error, loading, retry } = useLoad(load);
  useEffect(() => {
    if (!experience) return;
    try { localStorage.setItem(LAST, JSON.stringify({ ...remembered(), [division]: experience.level })); } catch { /* Not remembered, still usable. */ }
    if (session.user && account?.preferred[division] !== experience.level) session.call("market_prefer", { p_division: division, p_level: experience.level }).then(refresh, () => {});
    // Only when the experience changes: saving again on every refresh would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [division, experience?.level]);
  const untouched = !asked.search && !asked.category && !asked.min && !asked.max && asked.sort === "featured" && asked.page === 1 && !Object.values(asked.facts).some(Boolean);
  const label = [asked.search, asked.category && CATEGORIES[division][asked.category], ...describe(fields, toWants(fields, asked.facts)), asked.max && `up to £${Number(asked.max).toLocaleString("en-GB")}`].filter(Boolean).join(", ").slice(0, 60);
  const chosen = untouched && experience ? data?.items.filter(i => i.featured) ?? [] : [];
  const rest = data?.items.filter(i => !chosen.includes(i)) ?? [];
  const set = (key: Exclude<keyof typeof blank, "facts">) => (value: string) => setFilters(f => ({ ...f, [key]: value }));
  const kinds = experience ? copy.suits : Object.keys(CATEGORIES[division]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;

  return <div className={`experience layout-${experience ? level : "all"}`}>
    <header className="hero">
      <div className="hero-art">{experience ? division === "drive" && level === "signature" ? <img src={photo} alt="" width="1600" height="900" /> : <Scene name={HERO[division][level]} /> : null}</div>
      <div className="hero-words"><p className="hero-name">{name}{experience && <span>{range(experience)}</span>}</p><h1>{experience ? copy.title : view === "all" ? "Every price, side by side" : "Ask, and the owner will tell you"}</h1>
        <p>{experience ? copy.line : view === "all" ? "You asked to see everything, so all three price ranges are mixed here." : "These sellers have chosen not to publish a price."}</p></div>
      <nav className="levels" aria-label={`${DIVISION[division].name} price ranges`}>{home.experiences.filter(e => e.division === division && e.available).map(e => <a key={e.level} href={`#/${division}/${e.level}`} aria-current={e.level === view ? "page" : undefined}>{e.name.replace(DIVISION[division].name + " ", "")}<small>{range(e)}</small></a>)}</nav>
    </header>
    {experience?.banner && <p className="banner">{experience.banner}</p>}
    <div className="floor">
      <form className="filters" role="search" aria-label={`Search ${name}`} onSubmit={e => e.preventDefault()}>
        <Field label="Search"><input type="search" maxLength={80} value={filters.search} onChange={e => set("search")(e.target.value)} placeholder={`A ${DIVISION[division].one}, a feature or a place`} /></Field>
        <fieldset className="kinds"><legend>Kind</legend>{["", ...kinds].map(k => <label key={k}><input type="radio" name="kind" checked={filters.category === k} onChange={() => set("category")(k)} /><span>{k ? CATEGORIES[division][k] : "Any"}</span></label>)}</fieldset>
        {view !== "undisclosed" && <div className="pair"><Field label="Lowest price"><input inputMode="numeric" value={filters.min} onChange={e => set("min")(e.target.value.replace(/\D/g, "").slice(0, 10))} /></Field>
          <Field label="Highest price"><input inputMode="numeric" value={filters.max} onChange={e => set("max")(e.target.value.replace(/\D/g, "").slice(0, 10))} /></Field></div>}
        <Field label="Order"><select value={filters.sort} onChange={e => set("sort")(e.target.value)}><option value="featured">Featured first</option><option value="new">Newest</option><option value="low">Lowest price</option><option value="high">Highest price</option></select></Field>
        <details className="more"><summary>More details{Object.values(filters.facts).filter(Boolean).length > 0 && ` (${Object.values(filters.facts).filter(Boolean).length} chosen)`}</summary><FactInputs fields={fields} values={filters.facts} searching set={(k, v) => setFilters(f => ({ ...f, facts: { ...f.facts, [k]: v } }))} /></details>
      </form>
      <section className="stock" aria-busy={loading} aria-label="Listings">
        <p className="tally" role="status">{error ? "" : !data ? "Looking…" : `${data.total} ${data.total === 1 ? "listing" : "listings"}`}</p>
        {!untouched && data && (session.user ? watched === label ? <p role="status">Your buying agent is watching for this. <a href="#/office/agents">See your agents</a></p>
          : <div><button type="button" className="quiet" disabled={watch.busy} onClick={() => void watch.run(async () => { await session.call("market_save_search", { p: { name: label.padEnd(2, "."), division, level: view, words: asked.search, category: asked.category, low: asked.min ? Number(asked.min) : null, high: asked.max ? Number(asked.max) : null, wants: toWants(fields, asked.facts) } }); setWatched(label); refresh(); })}>Watch for this</button></div>
          : <p><a href="#/sign-in">Sign in and we'll watch for this</a></p>)}
        {watch.error && <Problem>{watch.error}</Problem>}
        {error && <Problem retry={retry}>{error}</Problem>}
        {chosen.length > 0 && <div className="chosen"><h2>Featured</h2><div className="chosen-row">{chosen.map(c => <Tile key={c.id} card={c} large />)}</div></div>}
        {rest.length > 0 && <div className="tiles">{chosen.length > 0 && <h2>{level === "signature" ? "The collection" : "More to look at"}</h2>}<div className="tile-grid">{rest.map(c => <Tile key={c.id} card={c} />)}</div></div>}
        {data && !data.total && <div className="none"><h2>{untouched ? "Nothing is listed here yet" : "Nothing matches that"}</h2><p>{untouched ? "New listings appear as soon as they've been checked." : "Try fewer words or a wider price range, or let sellers come to you."}</p>{!untouched && <a href="#/office/requests">Post a request</a>}{!untouched && <button type="button" onClick={() => setFilters(blank)}>Clear the search</button>}</div>}
        {pages > 1 && <nav className="pages" aria-label="Pages"><button type="button" className="quiet" disabled={asked.page <= 1} onClick={() => setAsked(a => ({ ...a, page: a.page - 1 }))}>Previous</button><span>Page {asked.page} of {pages}</span><button type="button" className="quiet" disabled={asked.page >= pages} onClick={() => setAsked(a => ({ ...a, page: a.page + 1 }))}>Next</button></nav>}
      </section>
    </div>
    <p className="floor-link"><a href={`#/wanted/${division}/${experience?.level ?? "all"}`}>See what buyers {experience ? `in ${experience.name} ` : ""}are looking for</a></p>
    {experience && <section className="guide"><h2>{copy.guide}</h2><ul>{copy.checks.map(c => <li key={c}>{c}</li>)}</ul>{copy.link && <a href={copy.link[1]} target="_blank" rel="noreferrer">{copy.link[0]}</a>}</section>}
  </div>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

const headline = (c: Card) => c.division === "drive" ? [c.facts.year, c.facts.mileage !== undefined && `${Number(c.facts.mileage).toLocaleString("en-GB")} miles`, c.facts.transmission] : c.division === "estates" ? [c.facts.bedrooms !== undefined && `${c.facts.bedrooms} bed`, c.facts.bathrooms !== undefined && `${c.facts.bathrooms} bath`, c.facts.floor !== undefined && `floor ${c.facts.floor}`] : [c.facts.industry, c.facts.starts && `starts ${String(c.facts.starts).toLowerCase()}`];

export function Tile({ card, large, note }: { card: Card; large?: boolean; note?: string }) {
  return <article className={`tile${large ? " tile-large" : ""}`}><div className="tile-art">{card.photos[0] ? <Photo id={card.photos[0]} small={!large} alt=""><CardScene category={card.category} id={card.id} /></Photo> : <CardScene category={card.category} id={card.id} />}</div>
    <div className="tile-words">{note && <p className="note">{note}</p>}<h3><a href={`#/listing/${card.id}`}>{card.title}</a></h3><p className="price">{priceOf(card)}{card.was && <small> was {pounds(card.was)}</small>}</p>{headline(card).some(Boolean) && <p className="keyfacts">{headline(card).filter(Boolean).join(", ")}</p>}<p className="where">{CATEGORIES[card.division][card.category]}, {card.area}</p>{card.checked && <p><span className="badge">{BADGE[card.checked]}</span></p>}{large && <p>{card.summary}</p>}</div></article>;
}

function Listing({ session, home, account, refresh, id }: Shared & { id: string }) {
  const load = useCallback(() => session.call<{ listing: Card; mine: boolean; similar: Card[] }>("market_listing", { p_id: id }), [session.call, id]);
  const { data, error } = useLoad(load);
  const save = useAction(), saved = account?.saved.includes(id) ?? false;
  const [copied, setCopied] = useState(false);
  const card = data?.listing, place = home.experiences.find(e => e.division === card?.division && e.level === card.level);
  useEffect(() => { if (place) document.documentElement.dataset.theme = place.theme; }, [place]);
  if (error) return <section className="plain"><h1>That listing isn't available</h1><p>It may have been sold, withdrawn or sent back for changes.</p><a className="button" href="#/">Back to the marketplace</a></section>;
  if (!card || !data) return <p className="waiting" role="status">Opening the listing…</p>;
  return <article className="listing">
    <a className="back" href={`#/${card.division}/${card.level ?? "undisclosed"}`}>Back to {place?.name ?? `${DIVISION[card.division].name}, price on request`}</a>
    {card.photos.length ? <Gallery card={card} /> : <Drawing card={card} />}
    <div className="listing-body"><div><h1>{card.title}</h1><p className="price">{priceOf(card)}{card.was && <small> was {pounds(card.was)}</small>}</p><p className="summary">{card.summary}</p>
      <dl><div><dt>Kind</dt><dd>{CATEGORIES[card.division][card.category]}</dd></div>{home.fields.filter(f => f.division === card.division && card.facts[f.key] !== undefined).map(f => { const v = card.facts[f.key]!; return <div key={f.key}><dt>{f.label}</dt><dd>{v === true ? "Yes" : v === false ? "No" : typeof v === "number" && f.key !== "year" ? v.toLocaleString("en-GB") : v}</dd></div>; })}<div><dt>Where</dt><dd>{card.area}</dd></div><div><dt>Seller</dt><dd>{card.seller}, {card.trade ? "a business" : "a private seller"}{card.checked && <><span className="badge">{BADGE[card.checked]}</span><small>{BADGE_MEANS[card.checked]}</small></>}</dd></div></dl>
      <button type="button" className="quiet" onClick={() => { void navigator.clipboard.writeText(location.href).then(() => setCopied(true), () => {}); }}>{copied ? "Link copied" : "Copy link to share"}</button>
      {!data.mine && session.user && <button type="button" className="quiet" disabled={save.busy} aria-pressed={saved} onClick={() => void save.run(async () => { await session.call("market_save", { p_id: id, p_saved: !saved }); refresh(); })}>{saved ? "Saved. Remove it" : "Save for later"}</button>}
      {save.error && <Problem>{save.error}</Problem>}</div>
      <aside>{data.mine ? <><h2>This is your listing</h2><a className="button" href="#/office">Manage it in your office</a></> : session.user ? <Ask session={session} id={id} name={account?.name ?? ""} />
        : <><h2>Interested?</h2><p>Sign in to ask the seller a question. It's free, and only they see your details.</p><a className="button" href="#/sign-in">Sign in to enquire</a></>}</aside></div>
    {data.similar.length > 0 && <section className="tiles"><h2>Also in {place?.name ?? "this section"}</h2><div className="tile-grid">{data.similar.map(s => <Tile key={s.id} card={s} />)}</div></section>}
  </article>;
}

function Drawing({ card }: { card: Card }) {
  return <div className="listing-art"><CardScene category={card.category} id={card.id} /><p>Illustration, not the actual {DIVISION[card.division].one}</p></div>;
}

function Gallery({ card }: { card: Card }) {
  const [at, setAt] = useState(0), n = card.photos.length, id = card.photos[at] ?? card.photos[0]!;
  return <section className="gallery" aria-label="Photos"><div className="gallery-main"><Photo id={id} alt={`${card.title}, photo ${at + 1} of ${n}`}><Drawing card={card} /></Photo></div>
    {n > 1 && <div className="gallery-row"><button type="button" className="quiet" onClick={() => setAt((at + n - 1) % n)}>Previous</button><span role="status">{at + 1} of {n}</span><button type="button" className="quiet" onClick={() => setAt((at + 1) % n)}>Next</button>
      <div className="gallery-small">{card.photos.map((p, i) => <button type="button" key={p} aria-label={`Show photo ${i + 1}`} aria-pressed={i === at} onClick={() => setAt(i)}><Photo id={p} small alt="" /></button>)}</div></div>}</section>;
}

function Ask({ session, id, name }: { session: Session; id: string; name: string }) {
  const send = useAction(), report = useAction();
  const [done, setDone] = useState(false), [reported, setReported] = useState(false);
  if (done) return <div role="status"><h2>Your enquiry has gone to the seller</h2><p>They'll reply here, or by the email or phone number you gave.</p><a href="#/office/sent">Message them or make an offer</a></div>;
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); const get = (k: string) => String(f.get(k) ?? "");
    void send.run(async () => { await session.call("market_enquire", { p_id: id, p_name: get("name"), p_email: get("email"), p_phone: get("phone"), p_message: get("message") }); setDone(true); }); };
  return <><h2>Ask the seller</h2><form className="stack" onSubmit={submit}>
    <Field label="Your name"><input name="name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={name} /></Field>
    <Field label="Email"><input name="email" type="email" required maxLength={254} autoComplete="email" /></Field>
    <Field label="Phone (optional)"><input name="phone" type="tel" maxLength={30} autoComplete="tel" /></Field>
    <Field label="Your question"><textarea name="message" required minLength={10} maxLength={2000} rows={4} /></Field>
    <small>{session.demo ? "Demonstration: nothing is sent to anyone." : "Only this seller sees your details. They're deleted after a year."}</small>
    {send.error && <Problem>{send.error}</Problem>}<button disabled={send.busy}>{send.busy ? "Sending…" : "Send enquiry"}</button></form>
    <details><summary>Report this listing</summary>{reported ? <p role="status">Thank you. We'll look at it.</p> : <form className="stack" onSubmit={e => { e.preventDefault(); const reason = String(new FormData(e.currentTarget).get("reason") ?? ""); void report.run(async () => { await session.call("market_report", { p_id: id, p_reason: reason }); setReported(true); }); }}>
      <Field label="What's wrong with it?"><textarea name="reason" required minLength={5} maxLength={500} rows={2} /></Field>{report.error && <Problem>{report.error}</Problem>}<button className="quiet" disabled={report.busy}>Send report</button></form>}</details></>;
}

function SignIn({ session }: { session: Session }) {
  const { busy, error, run } = useAction(), id = useId();
  const [email, setEmail] = useState(""), [sent, setSent] = useState(false);
  const enter = (user: string) => { session.signIn!(user); location.hash = "#/office"; };
  if (session.demo) return <section className="plain"><h1>Choose who to be</h1><p>Each person has a different membership, so you can compare them.</p>
    <div className="people">{MARKET_USERS.map(u => <button type="button" key={u.id} onClick={() => enter(u.id)}><strong>{u.name}</strong><span>{u.description}</span></button>)}</div>
    <button type="button" className="quiet" disabled={busy} onClick={() => { if (confirm("Put every demo listing and enquiry back to the start?")) void run(session.reset!); }}>Reset the demonstration</button>{error && <Problem>{error}</Problem>}</section>;
  return <section className="plain"><h1>{sent ? "Check your email" : "Sign in or create an account"}</h1>
    <p>{sent ? `We've sent a sign-in code to ${email}.` : "One free account for Drive, Estates and Partners. There's no password to remember."}</p>
    {sent ? <form className="stack" onSubmit={e => { e.preventDefault(); const code = String(new FormData(e.currentTarget).get("code")); void run(async () => { await session.verify!(email, code); location.hash = "#/office"; }); }}>
        <Field label="Code from the email"><input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={12} /></Field>{error && <Problem>{error}</Problem>}<button disabled={busy}>Sign in</button><button type="button" className="quiet" onClick={() => setSent(false)}>Use another address</button></form>
      : <form className="stack" onSubmit={e => { e.preventDefault(); void run(async () => { await session.sendLink!(email); setSent(true); }); }}>
        <Field label="Email"><input id={id} type="email" required maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>{error && <Problem>{error}</Problem>}<button disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button></form>}
  </section>;
}
