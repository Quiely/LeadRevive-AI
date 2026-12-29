import { useCallback } from "react";
import tasksText from "../../../TASKS.md?raw";
import companyData from "../../../docs/company.json";
import type { Repo } from "../data/repo.ts";
import type { OwnerDashboard } from "../data/types.ts";
import { formatDate, useLoad } from "./UI.tsx";
import { goalProgress, monthsLeft, nextMoves, parseTasks, runningCosts } from "./company.ts";
import type { Company } from "./company.ts";
import { summary } from "./sales.ts";
import { severity } from "./SupportInbox.tsx";

const tasks = parseTasks(tasksText);
const REPO = "https://github.com/Quiely/LeadRevive-AI";
const groups = [["In progress or review", ["doing", "review", "drafted"]], ["To do", ["todo"]], ["Waiting", ["on hold", "blocked"]]] as const;
const dollars = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const pounds = (pence: number) => (pence / 100).toLocaleString("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });

export default function CompanyView({ repo, dashboard, open }: {
  repo: Repo; dashboard: OwnerDashboard; open: (view: "dealers" | "sales" | "support") => void;
}) {
  const load = useCallback(() => repo.salesPipeline(), [repo]);
  const pipeline = useLoad(load);
  const sales = pipeline.data && !pipeline.error ? summary(pipeline.data.prospects, pipeline.data.today) : null;
  const loadSupport = useCallback(() => repo.supportInbox(), [repo]);
  const inbox = useLoad(loadSupport);
  const support = inbox.data && !inbox.error ? { waiting: inbox.data.requests.filter(r => r.status === "open").length,
    problems: inbox.data.problems.filter(p => !p.fixedAt && severity(p) === "High").length } : null;
  const unknown = inbox.loading ? "Checking…" : "Not switched on";
  const mb = dashboard.databaseBytes / 1_000_000;
  const moves = nextMoves(companyData, dashboard.totals, mb, sales, support);
  const done = tasks.filter(t => t.status === "done").length;
  const costs = companyData.costs as Company["costs"];
  const running = runningCosts(costs);
  const project = companyData.project as { title: string; by: string; targetPounds: number | null };
  return <div className="stack" aria-busy={pipeline.loading}>
    <section className="panel project">
      <div><h2>{project.title}</h2><p>December 2027</p></div>
      <dl>
        <div><dt>Months left</dt><dd>{monthsLeft(project.by, dashboard.producedAt)}</dd></div>
        <div><dt>Target</dt><dd>{project.targetPounds === null ? "Not set" : pounds(project.targetPounds * 100)}</dd></div>
        <div><dt>Confirmed income</dt><dd>Not measured</dd></div>
      </dl>
      <small>Income appears here once payments are connected. List prices and offers don't count.</small>
    </section>
    <section className="panel stack">
      <h2>What to do next</h2>
      <ol className="company-moves">{moves.map(move => <li key={move.title}>
        <div><strong>{move.title}</strong><p>{move.why}</p></div>
        {move.go && <button type="button" className="ghost" onClick={() => open(move.go!)}>Open {move.go}</button>}
      </li>)}</ol>
      <small>Ordered by fixed rules: customer problems, service risks, sales, then your decisions.</small>
    </section>
    <section className="panel stack">
      <h2>Goals</h2>
      <ul className="company-goals">{goalProgress(companyData, sales).map(goal => <li key={goal.title}>
        <div className="row"><strong>{goal.title}</strong>
          <span>{goal.value === null ? pipeline.loading ? "Checking…" : "Not measured yet" : `${goal.value} of ${goal.target}`}</span></div>
        {goal.value !== null && <progress aria-label={goal.title} max={goal.target} value={Math.min(goal.value, goal.target)} />}
      </li>)}</ul>
      {pipeline.error && <p className="notice attention">Sales figures: {pipeline.error}</p>}
      <details className="divider"><summary>What Drive still needs before real customers</summary>
        <ul className="owner-plans inset">{companyData.ready.map(item => <li className="row" key={item.title}>
          <span>{item.title}</span><span>{item.done ? "Done" : "Not done"}</span></li>)}</ul></details>
    </section>
    <div className="owner-breakdown">
      <section className="panel stack">
        <h2>Money</h2>
        <ul className="owner-plans">
          <li className="row"><span>Active plans at list price, a month</span><strong>{pounds(dashboard.totals.payingPence)}</strong></li>
          <li className="row"><span>Sales offers waiting</span><strong>{sales ? pounds(sales.offersPence) : "—"}</strong></li>
          <li className="row"><span>Agreed sales</span><strong>{sales ? pounds(sales.wonPence) : "—"}</strong></li>
        </ul>
        <small>Payments aren't connected, so none of this is confirmed income.</small>
      </section>
      <section className="panel stack">
        <h2>Service health</h2>
        <ul className="owner-plans">
          <li className="row"><span>Database</span><strong>Answering now</strong></li>
          <li className="row"><span>Space used</span><strong>{mb.toFixed(0)} of 500 MB</strong></li>
          <li className="row"><span>Customers waiting for a reply</span><strong>{support ? support.waiting : unknown}</strong></li>
          <li className="row"><span>Serious app problems</span><strong>{support ? support.problems : unknown}</strong></li>
          <li className="row"><span>Website, app and sign-in</span><span>No daily check yet</span></li>
        </ul>
      </section>
    </div>
    <section className="panel stack">
      <h2>Running costs</h2>
      <ul className="owner-plans">
        {costs.now.map(item => <li className="row" key={item.title}><span>{item.title}</span><strong>{dollars(item.dollarsAMonth)}</strong></li>)}
        <li className="row"><span>Total a month now</span><strong>{dollars(running.monthly)}</strong></li>
        <li className="row"><span>{costs.proposed.title}, if you approve it</span><strong>{dollars(costs.proposed.dollarsAMonth)} a month</strong></li>
        <li className="row"><span>Supabase credit left</span><strong>{costs.credit.leftDollars === null
          ? `Not confirmed (${dollars(costs.credit.offeredDollars)} offered)` : `${dollars(costs.credit.leftDollars)}, about ${running.creditMonths} months`}</strong></li>
        <li className="row"><span>Credit expires</span><strong>{costs.credit.expires ? formatDate(costs.credit.expires) : "Not known"}</strong></li>
      </ul>
      <small>Published prices before tax, checked {formatDate(costs.checked)}. Not a bill.</small>
    </section>
    <section className="panel stack">
      <div className="row"><h2>Development tasks</h2><small>{done} of {tasks.length} done</small></div>
      {groups.map(([label, statuses]) => {
        const rows = tasks.filter(t => (statuses as readonly string[]).includes(t.status));
        return rows.length > 0 && <details key={label} className="divider"><summary>{label} ({rows.length})</summary>
          <ul className="owner-plans inset">{rows.map(t => <li key={t.id}><span>{t.id} · {t.title}</span><p>{t.owner} · {t.status}</p></li>)}</ul></details>;
      })}
      <small>From the project's <a href={REPO + "/blob/main/TASKS.md"} target="_blank" rel="noreferrer">task register</a> when this version was published. Goals updated {formatDate(companyData.updated)}.</small>
    </section>
  </div>;
}
