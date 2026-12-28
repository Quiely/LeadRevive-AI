import { useCallback } from "react";
import { MIN_BAND, MIN_EACH, accuracy, isOpen, possibleDuplicates, scoreLead, type Accuracy } from "../../../src/shared/insight.ts";
import type { Repo } from "../data/repo.ts";
import type { WorkspaceSummary } from "../data/types.ts";
import { REASON_LABELS, attentionByLead, waited } from "./attention.ts";
import { BAND_LABELS } from "./InsightPanel.tsx";
import { Back, Empty, ErrorBox, Loading, formatDate, title, useLoad } from "./UI.tsx";
import "./Insight.css";

const percent = (n: number) => Math.round(n * 100) + "%";
const VERDICTS: Record<Accuracy["verdict"], (a: Accuracy) => string> = {
  too_few: a => `Not enough results yet. It needs at least ${MIN_EACH} sales and ${MIN_EACH} lost enquiries with a message. You have ${a.won} and ${a.lost}.`,
  unproven: a => `Not proven on your results. A sale scored higher than a lost enquiry ${percent(a.separation!)} of the time; 50% would be chance. Don't rely on the order.`,
  works: a => `It's helping. A sale scored higher than a lost enquiry ${percent(a.separation!)} of the time; 50% would be chance.`,
  backwards: a => `It's pointing the wrong way for you. A sale scored higher only ${percent(a.separation!)} of the time. Ignore the score and tell us.`,
};

export function Insight({ repo, ws, revision, back, open }: {
  repo: Repo; ws: WorkspaceSummary; revision: number; back: () => void; open: (id: string) => void;
}) {
  const load = useCallback(async () => {
    const [leads, queue] = await Promise.all([repo.listLeads(ws.id), repo.attentionQueue(ws.id)]);
    const needs = attentionByLead(queue);
    const waiting = leads.filter(isOpen).flatMap(lead => {
      const item = needs.get(lead.id), score = scoreLead(lead);
      return item && (score.band === "strong" || score.band === "some") ? [{ lead, item, score }] : [];
    }).sort((a, b) => b.score.points - a.score.points || Date.parse(a.item.waitingSince) - Date.parse(b.item.waitingSince));
    return { waiting, duplicates: possibleDuplicates(leads), result: accuracy(leads) };
  }, [repo, ws.id]);
  const { data, error, retry } = useLoad(load, revision);
  const interest = (details: Record<string, string>) => details.vehicle || "Vehicle not named";
  return <section className="stack">
    <Back onClick={back} />
    <div className="page-heading"><h1>Lead insight</h1><p>Where buyers may be slipping away, and whether our scoring works for you.</p></div>
    {error ? <ErrorBox message={error} retry={retry} /> : !data ? <Loading label="Reading your enquiries…" /> : <>
      <section className="panel stack">
        <div className="row"><h2>Keen buyers waiting</h2><small>{data.waiting.length} to act on</small></div>
        {data.waiting.length ? <ul className="insight-list">{data.waiting.slice(0, 25).map(({ lead, item, score }) => <li key={lead.id}>
          <button type="button" className="ghost" onClick={() => open(lead.id)}>
            <strong>{lead.name}</strong><span>{interest(lead.details)}</span>
            <span className="badge attention">{REASON_LABELS[item.reasons[0]!]} · {waited(item.waitingSince)}</span>
            <small>{score.signals.filter(s => s.points > 0).map(s => s.label).join(" · ")}</small>
          </button></li>)}</ul> : <Empty>No enquiries with buying signals are waiting.</Empty>}
        {data.waiting.length > 25 && <small>Showing the first 25.</small>}
        <small>Only enquiries with a message can appear here. Check Needs attention for everyone else.</small>
      </section>
      <section className="panel stack">
        <div className="row"><h2>Possible duplicates</h2><small>{data.duplicates.length} found</small></div>
        {data.duplicates.length ? <ul className="insight-list">{data.duplicates.slice(0, 25).map(group => <li key={group[0]!.id} className="insight-group">
          {group.map(lead => <button type="button" className="ghost" key={lead.id} onClick={() => open(lead.id)}>
            <strong>{lead.name}</strong><span>{interest(lead.details)}</span><small>{formatDate(lead.receivedAt)} · {title(lead.source)}</small></button>)}
        </li>)}</ul> : <p>No open enquiries share an email or phone number.</p>}
        <small>They share an email or phone number within 30 days. Families share details too, so check before treating them as one person.</small>
      </section>
      <section className="panel stack">
        <h2>Does the score work for you?</h2>
        <p className={data.result.verdict === "works" ? "notice" : "notice attention"}>{VERDICTS[data.result.verdict](data.result)}</p>
        <ul className="insight-signals">{data.result.bands.map(b => <li className="row" key={b.band}>
          <span>{BAND_LABELS[b.band]}</span>
          <span>{b.rate ? `${b.won} of ${b.closed} sold · likely between ${percent(b.rate.low)} and ${percent(b.rate.high)}` : `${b.won} of ${b.closed} sold · needs ${MIN_BAND} finished`}</span></li>)}</ul>
        <h3>Sales forecast</h3>
        {data.result.forecast ? <p>If your {data.result.forecast.open} open scored enquiries finish like your past ones, expect roughly {Math.floor(data.result.forecast.low)} to {Math.ceil(data.result.forecast.high)} sales.</p> :
          <p>No forecast yet. It appears once you have enough finished enquiries to base it on.</p>}
        <small>Uses only your own results, and only enquiries with a message. Mark enquiries as won or lost to build it up.</small>
      </section>
    </>}
  </section>;
}
