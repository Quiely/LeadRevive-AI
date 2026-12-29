import { useCallback, useState, type FormEvent } from "react";
import type { Repo } from "../data/repo.ts";
import type { Division } from "../data/types.ts";
import { monthly, pounds, priceOf, range, type Level, type Theme, type Tier } from "../market/api.ts";
import { CATEGORIES, DIVISION, TIER_NAME } from "../market/content.ts";
import { ErrorBox, Loading, formatDate, useAction, useLoad } from "./UI.tsx";

interface Row { division: Division; level: Level; name: string; from: number; theme: Theme; banner: string; available: boolean; total: number; live: number; average: number | null; new30: number; opens30: number; enquiries30: number }
interface Waiting { id: string; division: Division; category: string; title: string; summary: string; area: string; price: number | null; reference: string | null; seller: string; trade: boolean; updated_at: string }
interface Studio {
  experiences: Row[]; memberships: { tier: Tier; pence: number; listings: number; members: number; paying: number }[];
  accounts: { id: string; name: string; tier: Tier; paid_until: string | null; created_at: string }[]; account_total: number; accounts30: number; undisclosed: number;
  waiting: Waiting[]; live: { id: string; division: Division; title: string; price: number | null; featured: boolean }[];
  reports: { listing_id: string; title: string; reason: string; created_at: string }[]; changes: { at: string; action: string; detail: Record<string, unknown> }[];
}
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export default function MarketOwner({ repo }: { repo: Repo }) {
  const load = useCallback(() => repo.market<Studio>("market_owner"), [repo]);
  const { data, error, retry } = useLoad(load);
  const act = useAction();
  const [said, setSaid] = useState("");
  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading label="Counting listings…" />;
  const change = (fn: string, args: Record<string, unknown>, message: string) => void act.run(async () => {
    const moved = await repo.market<number | null>(fn, args);
    setSaid(message + (typeof moved === "number" ? `. ${moved} ${moved === 1 ? "listing" : "listings"} changed experience` : ""));
    retry();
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
    <section className="panel stack"><h2>Listings to check ({data.waiting.length})</h2>
      {!data.waiting.length && <p>Nothing is waiting.</p>}
      {data.waiting.map(l => <form key={l.id} className="stack divider" onSubmit={form(f => change("market_owner_review", { p_id: l.id, p_approve: false, p_note: text(f, "note") }, `Sent back "${l.title}"`))}>
        <strong>{l.title}</strong><p>{priceOf(l)}, {CATEGORIES[l.division][l.category]}, {l.area}. From {l.seller} ({l.trade ? "business" : "private"}).{l.reference && ` ${DIVISION[l.division].reference}: ${l.reference}.`}</p><p>{l.summary}</p>
        <div className="actions"><button type="button" disabled={act.busy} onClick={() => change("market_owner_review", { p_id: l.id, p_approve: true, p_note: null }, `"${l.title}" is live`)}>Approve</button>
          <input name="note" aria-label={`What should change in ${l.title}`} placeholder="What should change?" required minLength={5} maxLength={300} /><button className="ghost" disabled={act.busy}>Send back</button></div></form>)}
    </section>
    {data.reports.length > 0 && <section className="panel stack"><h2>Reported listings</h2>{data.reports.map(r => <div className="row divider" key={r.listing_id + r.created_at}><div><strong>{r.title}</strong><p>{r.reason}</p></div>
      <button type="button" className="ghost" disabled={act.busy} onClick={() => change("market_owner_review", { p_id: r.listing_id, p_approve: false, p_note: "Taken down after a report. Email hello@leadrevive.uk to discuss it." }, `Took down "${r.title}"`)}>Take down</button></div>)}</section>}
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
      <small>Free memberships are for early sellers. They end by themselves and are never counted as income.</small></section>
    <section className="panel stack"><h2>Change history</h2>{!data.changes.length && <p>No changes yet.</p>}<ul className="owner-plans">{data.changes.map((c, i) => <li key={i}><strong>{c.action[0]!.toUpperCase() + c.action.slice(1)}</strong><p>{formatDate(c.at, true)}. <code>{JSON.stringify(c.detail)}</code></p></li>)}</ul></section>
  </div>;
}
