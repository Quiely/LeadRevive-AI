import { useCallback, useMemo, useState, type FormEvent } from "react";
import type { Repo } from "../data/repo.ts";
import type { Division } from "../data/types.ts";
import { monthly, pounds, priceOf, range, type Badge, type BuyerRequest, type Level, type Theme, type Tier } from "../market/api.ts";
import { Photo, PhotoSource } from "../market/Photo.tsx";
import { photoUrls } from "../market/photo.ts";
import { BADGE, CATEGORIES, DIVISION, TIER_NAME } from "../market/content.ts";
import { ErrorBox, Loading, formatDate, useAction, useLoad } from "./UI.tsx";

interface Row { division: Division; level: Level; name: string; from: number; theme: Theme; banner: string; available: boolean; total: number; live: number; average: number | null; new30: number; opens30: number; enquiries30: number }
interface Waiting { id: string; division: Division; category: string; title: string; summary: string; area: string; price: number | null; reference: string | null; seller: string; trade: boolean; updated_at: string }
interface Studio {
  experiences: Row[]; memberships: { tier: Tier; pence: number; listings: number; members: number; paying: number }[];
  accounts: { id: string; name: string; tier: Tier; paid_until: string | null; created_at: string }[]; account_total: number; accounts30: number; undisclosed: number;
  waiting: Waiting[]; live: { id: string; division: Division; title: string; price: number | null; featured: boolean }[];
  reports: { listing_id: string; title: string; reason: string; created_at: string }[]; changes: { at: string; action: string; detail: Record<string, unknown> }[];
}
interface PhotoQueue { waiting: { id: string; listing: string; title: string; seller: string }[]; leftover: string[]; bytes: number; full: number }
interface Insight {
  demand: { name: string; live: number; agents: number; requests: number; quiet: number }[]; wanted_most: { division: Division; term: string; people: number }[];
  returning: { old: number; back: number }; offers: { made: number; agreed: number }; requests: (BuyerRequest & { status: "pending" | "live" })[];
  checked: Record<string, { kind: Badge; expires_at: string }>; watch: { name: string; reporters: number }[];
}
/** What you must have done before each badge. The database refuses a badge with any of these missing. */
const CHECKS: Record<Badge, [string, string][]> = {
  private: [["identity", "Seen photo ID on a video call (don't keep a copy)"], ["phone", "Rang them on their number"]],
  dealer: [["company", "Found the business on Companies House or the VAT register"], ["premises", "Confirmed the premises"], ["phone", "Rang the number on their official website"]],
  agency: [["company", "Found the business on Companies House"], ["redress", "Confirmed their property redress scheme membership"], ["phone", "Rang the number on their official website"]],
  business: [["company", "Found the business on Companies House or the VAT register"], ["phone", "Rang the number on their official website"]],
  partner: [["company", "Found the company on Companies House"], ["authority", "Confirmed this person can act for it"], ["phone", "Rang the number on their official website"]],
};
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export default function MarketOwner({ repo }: { repo: Repo }) {
  const load = useCallback(() => repo.market<Studio>("market_owner"), [repo]);
  const { data, error, retry } = useLoad(load);
  const loadPhotos = useCallback(() => repo.market<PhotoQueue>("market_owner_photos"), [repo]);
  const { data: photos, error: photosError, retry: photosAgain } = useLoad(loadPhotos);
  const urls = useMemo(() => photoUrls(repo.photos), [repo]);
  const loadInsight = useCallback(() => repo.market<Insight>("market_owner_insight"), [repo]);
  const { data: insight, error: insightError, retry: again } = useLoad(loadInsight);
  const [kind, setKind] = useState<Record<string, Badge>>({});
  const act = useAction();
  const [said, setSaid] = useState("");
  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading label="Counting listings…" />;
  const change = (fn: string, args: Record<string, unknown>, message: string) => void act.run(async () => {
    const moved = await repo.market<number | null>(fn, args);
    setSaid(message + (typeof moved === "number" ? `. ${moved} ${moved === 1 ? "listing" : "listings"} changed experience` : ""));
    retry(); again(); photosAgain();
  });
  const form = (go: (f: FormData) => void) => (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); go(new FormData(e.currentTarget)); };
  const best = [...data.experiences].sort((a, b) => b.opens30 - a.opens30)[0];
  const below = (r: Row) => data.experiences.filter(o => o.division === r.division && o.from > r.from).sort((a, b) => a.from - b.from)[0]?.from ?? null;
  return <div className="stack">
    {act.error && <ErrorBox message={act.error} />}<p role="status">{said}</p>
    <section className="panel stack"><h2>Nine experiences</h2>
      <p>{best && best.opens30 > 0 ? `${best.name} was opened most in the last 30 days.` : "No listings have been opened yet."} {data.undisclosed} listed without a price.</p>
      <div className="market-table" tabIndex={0} role="region" aria-label="Experience figures"><table><thead><tr><th scope="col">Experience</th><th scope="col">Live</th><th scope="col">All</th><th scope="col">Average price</th><th scope="col">New</th><th scope="col">Opens</th><th scope="col">Enquiries</th><th scope="col">Enquiries per 100 opens</th></tr></thead>
        <tbody>{data.experiences.map(r => <tr key={r.division + r.level}><th scope="row">{r.name}{!r.available && " (closed)"}</th><td>{r.live}</td><td>{r.total}</td><td>{r.average === null ? "—" : pounds(r.average)}</td><td>{r.new30}</td><td>{r.opens30}</td><td>{r.enquiries30}</td><td>{r.opens30 >= 20 ? (r.enquiries30 / r.opens30 * 100).toFixed(1) : "Too few"}</td></tr>)}</tbody></table></div>
      <small>New, opens and enquiries cover the last 30 days. Opens count page openings, not people.</small></section>
    {insightError && <ErrorBox message={insightError} retry={again} />}
    {insight && <section className="panel stack"><h2>Supply and demand</h2>
      <div className="market-table" tabIndex={0} role="region" aria-label="Supply and demand"><table><thead><tr><th scope="col">Experience</th><th scope="col">Live listings</th><th scope="col">People watching</th><th scope="col">Open requests</th><th scope="col">No enquiry in 30 days</th></tr></thead>
        <tbody>{insight.demand.map(d => <tr key={d.name}><th scope="row">{d.name}</th><td>{d.live}</td><td>{d.agents}</td><td>{d.requests}</td><td>{d.quiet}</td></tr>)}</tbody></table></div>
      <h3>Most wanted</h3>{insight.wanted_most.length ? <ul>{insight.wanted_most.map(w => <li key={w.division + w.term}>{CATEGORIES[w.division][w.term] ?? w.term} in {DIVISION[w.division].name}, {w.people} people</li>)}</ul> : <p>Nothing yet. A search appears once at least three people want the same thing, so nobody can be singled out.</p>}
      <p>{insight.returning.old ? `${insight.returning.back} of ${insight.returning.old} accounts older than 30 days came back in the last 30 days.` : "No account is older than 30 days yet, so there's no returning figure."} Offers in the last 30 days: {insight.offers.made}, of which {insight.offers.agreed} are agreed in principle. That isn't sales or income.</p>
      {insight.watch.length > 0 && <><h3>Reported by more than one person</h3><ul>{insight.watch.map(w => <li key={w.name}>{w.name}, {w.reporters} people</li>)}</ul></>}</section>}
    {insight && <section className="panel stack"><h2>Buyer requests ({insight.requests.filter(r => r.status === "pending").length} to check)</h2>{!insight.requests.length && <p>No requests are open.</p>}
      {insight.requests.map(r => <form key={r.id} className="stack divider" onSubmit={form(f => change("market_owner_request", { p_id: r.id, p_approve: false, p_note: text(f, "note") }, `Took down "${r.title}"`))}><strong>{r.title}</strong><p>{r.detail}</p><p>Up to {pounds(r.budget)}, {r.area}. {r.status === "live" ? "Live." : "Waiting."}</p>
        <div className="actions">{r.status === "pending" && <button type="button" disabled={act.busy} aria-label={`Approve ${r.title}`} onClick={() => change("market_owner_request", { p_id: r.id, p_approve: true, p_note: null }, `"${r.title}" is live`)}>Approve</button>}<input name="note" aria-label={`What should change in ${r.title}`} placeholder="What should change?" required minLength={5} maxLength={300} /><button className="ghost" disabled={act.busy}>{r.status === "live" ? "Take down" : "Send back"}</button></div></form>)}</section>}
    <section className="panel stack"><h2>Listings to check ({data.waiting.length})</h2>
      {!data.waiting.length && <p>Nothing is waiting.</p>}
      {data.waiting.map(l => <form key={l.id} className="stack divider" onSubmit={form(f => change("market_owner_review", { p_id: l.id, p_approve: false, p_note: text(f, "note") }, `Sent back "${l.title}"`))}>
        <strong>{l.title}</strong><p>{priceOf(l)}, {CATEGORIES[l.division][l.category]}, {l.area}. From {l.seller} ({l.trade ? "business" : "private"}).{l.reference && ` ${DIVISION[l.division].reference}: ${l.reference}.`}</p><p>{l.summary}</p>
        <div className="actions"><button type="button" disabled={act.busy} onClick={() => change("market_owner_review", { p_id: l.id, p_approve: true, p_note: null }, `"${l.title}" is live`)}>Approve</button>
          <input name="note" aria-label={`What should change in ${l.title}`} placeholder="What should change?" required minLength={5} maxLength={300} /><button className="ghost" disabled={act.busy}>Send back</button></div></form>)}
    </section>
    {data.reports.length > 0 && <section className="panel stack"><h2>Reported listings</h2>{data.reports.map(r => <div className="row divider" key={r.listing_id + r.created_at}><div><strong>{r.title}</strong><p>{r.reason}</p></div>
      <button type="button" className="ghost" disabled={act.busy} onClick={() => change("market_owner_review", { p_id: r.listing_id, p_approve: false, p_note: "Taken down after a report. Email hello@leadrevive.uk to discuss it." }, `Took down "${r.title}"`)}>Take down</button></div>)}</section>}
    {photosError && <ErrorBox message={photosError} retry={photosAgain} />}
    {photos && <PhotoSource.Provider value={urls}><section className="panel stack"><h2>Photos to check ({photos.waiting.length})</h2><p>Look for the wrong item, copied pictures, contact details, people and paperwork. Buyers see nothing until you approve it.</p>
      {!photos.waiting.length && <p>Nothing is waiting.</p>}
      {[...new Set(photos.waiting.map(p => p.listing))].map(l => { const set = photos.waiting.filter(p => p.listing === l), { title, seller } = set[0]!; return <div className="stack divider" key={l}><strong>{title}</strong><p>From {seller}</p>
        <ul className="market-photos">{set.map((p, i) => <li key={p.id}><Photo id={p.id} alt={`${title}, photo ${i + 1}`} /><button type="button" className="ghost" disabled={act.busy} aria-label={`Refuse photo ${i + 1} of ${title}`} onClick={() => change("market_owner_photo_check", { p_ids: [p.id], p_approve: false }, `Refused a photo of "${title}"`)}>Refuse</button></li>)}</ul>
        <div><button type="button" disabled={act.busy} aria-label={`Approve ${set.length} photos of ${title}`} onClick={() => change("market_owner_photo_check", { p_ids: set.map(p => p.id), p_approve: true }, `Approved ${set.length} ${set.length === 1 ? "photo" : "photos"} of "${title}"`)}>Approve {set.length === 1 ? "photo" : `all ${set.length}`}</button></div></div>; })}
      <p>Photo storage: {Math.round(photos.bytes / 1e6)} MB of {photos.full / 1e6} MB used.{photos.bytes > photos.full * .8 && " Nearly full: uploads stop at the limit."}</p>
      {photos.leftover.length > 0 && <div><p>{photos.leftover.length} files belong to deleted listings. Nobody else can see them.</p><button type="button" className="ghost" disabled={act.busy} onClick={() => void act.run(async () => { await repo.photos.remove(photos.leftover); photosAgain(); })}>Delete them</button></div>}</section></PhotoSource.Provider>}
    <section className="panel stack"><h2>Experience settings</h2><p>Each experience runs from its starting price up to the next one, so there's never a gap. Changing a price moves listings straight away.</p>
      {data.experiences.map(r => <details key={`${r.division}${r.level}${r.from}${r.name}${r.available}`} className="divider"><summary>{r.name}, {range({ from: r.from, below: below(r) })}</summary>
        <form className="stack inset" onSubmit={form(f => { const from = Number(text(f, "from").replace(/\D/g, "")); if (from !== r.from && !confirm(`Start ${r.name} at ${pounds(from)}? Listings will move immediately.`)) return;
          change("market_owner_experience", { p_division: r.division, p_level: r.level, p_name: text(f, "name"), p_from: from, p_theme: text(f, "theme"), p_banner: text(f, "banner"), p_available: f.get("open") === "on" }, `Saved ${text(f, "name")}`); })}>
          <label>Name<input name="name" defaultValue={r.name} required minLength={3} maxLength={40} /></label>
          <label>Starts at (£)<input name="from" inputMode="numeric" defaultValue={r.from} readOnly={r.level === "select"} required /></label>
          <label>Look<select name="theme" defaultValue={r.theme}><option value="pearl">Pearl</option><option value="midnight">Midnight</option><option value="obsidian">Obsidian</option></select></label>
          <label>Banner (optional)<input name="banner" defaultValue={r.banner} maxLength={160} /></label>
          <label className="market-check"><input type="checkbox" name="open" defaultChecked={r.available} />Open to visitors</label><button disabled={act.busy}>Save</button></form></details>)}</section>
    <section className="panel stack"><h2>Memberships</h2><p>Confirmed income: not measured, because payments aren't connected. A new price applies to new members only.</p>
      {data.memberships.map(m => <form className="row divider market-tier" key={m.tier + m.pence + m.listings} onSubmit={form(f => change("market_owner_membership", { p_tier: m.tier, p_pence: Math.round(Number(text(f, "price")) * 100), p_listings: Number(text(f, "listings")) }, `Saved ${TIER_NAME[m.tier]}`))}>
        <div><strong>{TIER_NAME[m.tier]}, {monthly(m.pence)}</strong><p>{m.members} members, {m.paying} paying</p></div>
        <label>Price a month (£)<input name="price" type="number" step="0.01" min="0" max="1000" defaultValue={(m.pence / 100).toFixed(2)} readOnly={m.tier === "free"} /></label><label>Listings<input name="listings" type="number" min="0" max="1000" defaultValue={m.listings} /></label><button className="ghost" disabled={act.busy}>Save</button></form>)}</section>
    <section className="panel stack"><h2>Featured listings</h2>{!data.live.length && <p>No listings are live.</p>}
      {data.live.map(l => <div className="row divider" key={l.id}><span>{l.title}, {priceOf(l)}</span><button type="button" className="ghost" aria-pressed={l.featured} aria-label={`${l.featured ? "Stop featuring" : "Feature"} ${l.title}`} disabled={act.busy} onClick={() => change("market_owner_feature", { p_id: l.id, p_featured: !l.featured }, l.featured ? "No longer featured" : "Featured")}>{l.featured ? "Stop featuring" : "Feature"}</button></div>)}</section>
    <section className="panel stack"><h2>Accounts</h2><p>{data.account_total} accounts, {data.accounts30} new in the last 30 days. The latest 100 are shown.</p>
      {data.accounts.map(a => <form className="row divider market-tier" key={a.id + a.tier + a.paid_until} onSubmit={form(f => change("market_owner_grant", { p_user: a.id, p_tier: text(f, "tier"), p_days: Number(text(f, "days")) }, `Gave ${a.name || "that account"} a free membership`))}>
        <div><strong>{a.name || "No name yet"}</strong><p>{TIER_NAME[a.tier]}{a.paid_until && ` until ${formatDate(a.paid_until)}`}. Joined {formatDate(a.created_at)}.</p></div>
        <label>Free membership<select name="tier" defaultValue="essential"><option value="essential">Essential</option><option value="professional">Professional</option><option value="elite">Elite</option></select></label><label>Days<input name="days" type="number" min="1" max="365" defaultValue="30" /></label><button className="ghost" disabled={act.busy}>Give</button></form>)}
      <h3>Seller badges</h3><p>Only give a badge after you've done every check yourself. It lasts a year and disappears if the seller changes their name.</p>
      {insight && data.accounts.filter(a => a.name).map(a => { const has = insight.checked[a.id], k = kind[a.id] ?? "dealer"; return <details key={"b" + a.id} className="divider"><summary>{a.name}: {has ? `${BADGE[has.kind]} until ${formatDate(has.expires_at)}` : "no badge"}</summary>
        {has ? <button type="button" className="ghost" disabled={act.busy} onClick={() => change("market_owner_check", { p_user: a.id, p_kind: null, p_checks: null }, `Removed ${a.name}'s badge`)}>Remove badge</button>
          : <form className="stack inset" onSubmit={form(f => change("market_owner_check", { p_user: a.id, p_kind: k, p_checks: f.getAll("check").map(String) }, `${a.name} now has a badge`))}><label>Kind of seller<select value={k} onChange={e => setKind(x => ({ ...x, [a.id]: e.target.value as Badge }))}><option value="private">Private seller</option><option value="dealer">Independent dealer</option><option value="agency">Property agency</option><option value="business">Established business</option><option value="partner">Commercial partner</option></select></label>
              {CHECKS[k].map(([key, label]) => <label key={k + key} className="market-check"><input type="checkbox" name="check" value={key} required />{label}</label>)}<button disabled={act.busy}>Give badge</button></form>}</details>; })}
      <small>Free memberships are for early sellers. They end by themselves and are never counted as income.</small></section>
    <section className="panel stack"><h2>Change history</h2>{!data.changes.length && <p>No changes yet.</p>}<ul className="owner-plans">{data.changes.map((c, i) => <li key={i}><strong>{c.action[0]!.toUpperCase() + c.action.slice(1)}</strong><p>{formatDate(c.at, true)}. <code>{JSON.stringify(c.detail)}</code></p></li>)}</ul></section>
  </div>;
}
