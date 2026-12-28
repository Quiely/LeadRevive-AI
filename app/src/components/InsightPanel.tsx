import { useCallback } from "react";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import { isOpen, nextStep, scoreLead, type Band } from "../../../src/shared/insight.ts";
import type { Lead } from "../data/types.ts";
import { chaseSince } from "./chase.ts";
import { ErrorBox, Loading, useLoad } from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";
import "./Insight.css";

export const BAND_LABELS: Record<Band, string> = {
  strong: "Strong buying signals", some: "Some buying signals", few: "Few buying signals", unknown: "No message to read",
};

export function InsightPanel({ repo, ws, id, revision, lead }: PanelProps & { lead: Lead }) {
  const enabled = ws.division === "drive" && hasFeature(getPlan(ws.division, ws.tier), "lead_prioritisation") && isOpen(lead);
  const load = useCallback(async () => {
    if (!enabled) return null;
    const [events, queue] = await Promise.all([repo.listContacts(ws.id, id), repo.attentionQueue(ws.id)]);
    return { events, reasons: queue.find(item => item.leadId === id)?.reasons ?? [] };
  }, [repo, ws.id, id, enabled]);
  const { data, error, retry } = useLoad(load, revision);
  if (!enabled) return null;
  const score = scoreLead(lead);
  const chase = data && chaseSince(data.events, lead);
  const step = data && chase && nextStep({ open: true, score, reasons: data.reasons, hasPhone: Boolean(lead.phone),
    attempts: chase.attempts, untried: chase.untried, followUpOn: lead.nextFollowUpOn });
  return (
    <section className="panel stack" aria-labelledby="insight-title">
      <h2 id="insight-title">Suggested next step</h2>
      {error ? <ErrorBox message={error} retry={retry} /> : !step ? <Loading label="Checking this enquiry…" /> :
        <div><strong className="insight-step">{step.action}</strong><p>{step.why}</p></div>}
      <details className="divider">
        <summary>{BAND_LABELS[score.band]}{score.band !== "unknown" && ` · ${score.points} points`}</summary>
        <div className="stack inset">
          {score.signals.length ? <ul className="insight-signals">{score.signals.map(s => <li className="row" key={s.key}>
            <span>{s.label}</span><strong>{s.points > 0 ? "+" : "−"}{Math.abs(s.points)}</strong></li>)}</ul> :
            <p>{score.band === "unknown" ? "Add the customer's message to see what it suggests." : "Their message doesn't mention anything we look for. That doesn't mean they won't buy."}</p>}
          <small>Read only from the customer's message, using fixed rules. It's a prompt, not a prediction: you decide.</small>
        </div>
      </details>
    </section>
  );
}
