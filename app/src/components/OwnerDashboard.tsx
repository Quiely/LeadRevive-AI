import { Suspense, lazy, useCallback, useState } from "react";
import { ukDate } from "../data/ukDate.ts";
import { ALLOWANCE_WARNING_RATIO } from "../../../src/shared/plans.ts";
import type { Repo } from "../data/repo.ts";
import type { OwnerDashboard as Dashboard } from "../data/types.ts";
import {
  Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad,
} from "./UI.tsx";
import CompanyView from "./CompanyView.tsx";
import SupportInbox from "./SupportInbox.tsx";
import SalesPipeline from "./SalesPipeline.tsx";
import "./OwnerDashboard.css";

const MarketOwner = lazy(() => import("./MarketOwner.tsx"));

type Business = Dashboard["businesses"][number];

const payments = {
  trialing: "Free trial",
  active: "Active",
  past_due: "Payment overdue",
  cancelled: "Cancelled",
  incomplete: "Payment incomplete",
};

function money(pence: number) {
  return (pence / 100).toLocaleString("en-GB", {
    style: "currency", currency: "GBP",
    minimumFractionDigits: pence % 100 === 0 ? 0 : 2,
  });
}

function monthName(value: string) {
  const date = new Date(`${value.slice(0, 7)}-01T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value :
    date.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
}

function plan(item: Pick<Business, "division" | "tier">) {
  return `${title(item.division)} · ${title(item.tier)}`;
}

function ukDay(iso: string) {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? Date.parse(ukDate(date)) : NaN;
}

function activity(business: Business, producedAt: string) {
  // Whole UK calendar days, so yesterday evening is "Yesterday".
  const days = Math.max(0, (ukDay(producedAt) - ukDay(business.lastActive)) / 86400000);
  const quiet = days > 7;
  const near = business.enquiryLimit > 0 &&
    business.draftedThisMonth >= business.enquiryLimit * ALLOWANCE_WARNING_RATIO;
  const last = !Number.isFinite(days) ? "Date unavailable" :
    days === 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
  const left = business.subscription === "cancelled";
  return { days, quiet: quiet && !left, near: near && !left, last,
    call: !left && (quiet || near || business.subscription === "past_due") };
}

function Signups({ months }: { months: Dashboard["months"] }) {
  const peak = Math.max(1, ...months.map(item => item.joined));
  return (
    <section className="panel stack">
      <div className="row">
        <h2>Sign-ups</h2>
        <small>Last six months</small>
      </div>
      <ol className="owner-chart" aria-label="Dealers joining each month">
        {months.map(({ month, joined }) => (
          <li key={month}>
            <span>{monthName(month)}</span>
            <div className="owner-track" aria-hidden="true">
              <div style={{ width: `${joined / peak * 100}%` }} />
            </div>
            <strong>{joined}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

function DealerTable({ rows, producedAt, busy, change, tests = false }: {
  rows: Business[];
  producedAt: string;
  busy: boolean;
  change: (business: Business) => void;
  tests?: boolean;
}) {
  return (
    <table className="owner-table" role="table">
      <caption className="sr-only">{tests ? "Test businesses" : "Dealers"}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col">Business</th>
          <th scope="col">Plan</th>
          <th scope="col">Payment</th>
          <th scope="col">Enquiries<br />Last 30 days</th>
          <th scope="col">Drafts used<br />This month</th>
          <th scope="col">Last activity</th>
          <th scope="col"><span className="sr-only">Change business status</span></th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map(b => {
          const { days, quiet, near, last } = activity(b, producedAt);
          const action = tests ? "Count this one" : "Mark as test";
          const colour = b.subscription === "active" ? "approved" :
            b.subscription === "past_due" ? "failed" :
            b.subscription === "trialing" ? "appointment" : "";
          return (
            <tr key={b.id} role="row">
              <th scope="row">
                {b.name}
                {!tests && <div className="tags">
                  {quiet && <span className="badge due">Quiet for {days} days</span>}
                  {near && <span className="badge due">Near their limit</span>}
                </div>}
              </th>
              <td data-label="Plan">{plan(b)}</td>
              <td data-label="Payment">
                <span className={`badge ${colour}`}>
                  {b.subscription === null ? "No billing yet" : payments[b.subscription]}
                </span>
              </td>
              <td data-label="Enquiries · last 30 days">{b.enquiries30d}</td>
              <td data-label="Drafts this month">
                {b.draftedThisMonth} of {b.enquiryLimit}
              </td>
              <td data-label="Last activity">{last}</td>
              <td className="owner-action">
                <button type="button" className="ghost" disabled={busy}
                  aria-label={`${action} — ${b.name}`} onClick={() => change(b)}>
                  {action}
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function OwnerDashboard({ repo, back }: { repo: Repo; back: () => void }) {
  const load = useCallback(() => repo.ownerDashboard(), [repo]);
  const { data, loading, error, retry } = useLoad<Dashboard>(load);
  const action = useAction();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [pending, setPending] = useState<Business | null>(null);

  function change(business: Business) {
    const prompt = business.isTest ? "Include this business in the figures again?" : "Exclude this business from every total as a test account?";
    if (!window.confirm(business.name + "\n" + prompt + "\nThis does not change billing or access.")) return;
    void action.run(async () => {
      setPending(business);
      await repo.setTestBusiness(business.id, !business.isTest);
      setPending(null);
      retry();
    });
  }

  const [view, setView] = useState<"company" | "dealers" | "marketplace" | "sales" | "support">("company");
  const busy = loading || action.busy;
  const header = (
    <>
      <button type="button" className="back" onClick={back}>← Close dashboard</button>
      <div className="row page-heading">
        <div>
          <div className="eyebrow">Private to you</div>
          <h1>Business overview</h1>
          {data && <p>Produced <time dateTime={data.producedAt}>
            {formatDate(data.producedAt, true)}
          </time></p>}
        </div>
        <button type="button" className="ghost" disabled={busy} onClick={retry}>
          {loading && data ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <div className="actions" role="group" aria-label="Dashboard section">
        {(["company", "dealers", "marketplace", "sales", "support"] as const).map(name => <button key={name} type="button"
          className={view === name ? "" : "ghost"} aria-pressed={view === name} onClick={() => setView(name)}>{title(name)}</button>)}
      </div>
    </>
  );

  if (view === "sales") return <div className="owner-dashboard stack">{header}<SalesPipeline repo={repo} /></div>;
  if (view === "marketplace") return <div className="owner-dashboard stack">{header}<Suspense fallback={<Loading label="Counting listings…" />}><MarketOwner repo={repo} /></Suspense></div>;
  if (view === "support") return <div className="owner-dashboard stack">{header}<SupportInbox repo={repo} /></div>;
  if (loading || error || !data) return (
    <div className="owner-dashboard stack">
      {header}
      {error ? <ErrorBox message={error} retry={retry} /> :
        <Loading label="Getting your business figures…" />}
    </div>
  );

  if (view === "company") return <div className="owner-dashboard stack">{header}
    <CompanyView repo={repo} dashboard={data} open={setView} /></div>;

  const t = data.totals;
  const dealers = data.businesses.filter(b => !b.isTest)
    .map(b => ({ business: b, flags: activity(b, data.producedAt) }))
    .sort((a, b) => Number(b.flags.call) - Number(a.flags.call));
  const tests = data.businesses.filter(b => b.isTest);
  const flagged = dealers.filter(row => row.flags.call).length;
  const term = search.trim().toLowerCase();
  const matching = dealers.filter(({ business, flags }) => {
    if (!business.name.toLowerCase().includes(term)) return false;
    switch (filter) {
      case "attention": return flags.call;
      case "quiet": return flags.quiet;
      case "usage": return flags.near;
      case "past_due": return business.subscription === "past_due";
      case "trialing": return business.subscription === "trialing";
      default: return true;
    }
  }).map(row => row.business);
  const plans = data.byPlan.filter(p => p.dealers > 0);
  const mb = data.databaseBytes / 1_000_000;
  const warning = mb >= 400;
  const tableProps = { producedAt: data.producedAt, busy, change };

  return (
    <div className="owner-dashboard stack">
      {header}
      {t.pastDue > 0 && <div className="notice danger" role="status">
        <strong>Payment overdue for {t.pastDue} {t.pastDue === 1 ? "dealer" : "dealers"}.</strong>
        {" "}Check their payment status below.
      </div>}
      <div className="owner-overview">
        <dl className="owner-figures">
          <div className="panel">
            <dt>Dealers</dt><dd>{t.dealers}</dd>
            <dd><small>{t.newThisMonth} new this month</small></dd>
          </div>
          <div className="panel owner-volume">
            <dt>Enquiries added</dt><dd>{t.enquiries30d.toLocaleString("en-GB")}</dd>
            <dd><small>Last 30 days</small></dd>
          </div>
          <div className="panel">
            <dt>Active in the last 7 days</dt>
            <dd>{t.active7d} <span>of {t.dealers}</span></dd>
            <dd><small>Had enquiries and recent activity</small></dd>
          </div>
          <div className="panel owner-list-price">
            <dt>Active plans at list price</dt><dd>{money(t.payingPence)}</dd>
            <dd><small>{t.paying} active · {t.trialing} on trial</small></dd>
          </div>
        </dl>
        <small>Billing is unconnected. The monthly list value excludes trials, VAT, discounts and fees. Receipts are unverified.</small>
      </div>

      <section className="panel stack">
        <div className="row">
          <h2>Dealers</h2>
          <small role="status">{matching.length} of {dealers.length} shown · {flagged} flagged overall</small>
        </div>
        {dealers.length > 0 && <div className="owner-filters">
          <label>Search dealers
            <input type="search" autoComplete="off" spellCheck={false} placeholder="Business name"
              value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label>Show accounts
            <select value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="all">All dealers</option>
              <option value="attention">Flagged for review</option>
              <option value="quiet">Quiet over 7 days</option>
              <option value="usage">At least 80% used</option>
              <option value="past_due">Payment overdue</option>
              <option value="trialing">On trial</option>
            </select>
          </label>
          {(filter !== "all" || search) && <button type="button" className="ghost"
            onClick={() => { setFilter("all"); setSearch(""); }}>Clear filters</button>}
        </div>}
        {action.error && <ErrorBox message={action.error}
          retry={pending ? () => change(pending) : undefined} />}
        {action.busy && <div role="status">Updating business…</div>}
        {matching.length ? <DealerTable rows={matching} {...tableProps} /> : dealers.length ?
          <Empty>No dealers match these filters.</Empty> :
          <Empty>
            <strong>No dealers yet</strong>
            <p>Your first dealer will appear here, along with their plan and activity.</p>
          </Empty>}
        <details className="divider">
          <summary>Test businesses ({tests.length}) · excluded from figures</summary>
          <div className="inset">
            {tests.length ? <DealerTable rows={tests} tests {...tableProps} /> :
              <p>No test businesses.</p>}
          </div>
        </details>
      </section>

      <div className="owner-breakdown">
        <Signups months={data.months} />
        <section className="panel stack">
          <h2>Dealers by plan</h2>
          {plans.length ? <ul className="owner-plans">
            {plans.map(p => <li className="row" key={`${p.division}-${p.tier}`}>
              <span>{plan(p)}</span><strong>{p.dealers}</strong>
            </li>)}
          </ul> : <p>No plans in use yet.</p>}
        </section>
      </div>

      <section className="panel stack">
        <h2>Service health</h2>
        <div className={warning ? "warning" : ""}>
          <div className="row">
            <strong>Database · free plan</strong>
            <span>{mb.toLocaleString("en-GB", { maximumFractionDigits: 2 })} of 500 MB</span>
          </div>
          <progress aria-label="Database space used in MB" value={mb} max={500} />
          {warning && <p className="owner-warning">Database space is running low. Review storage now.</p>}
        </div>
        <p className="notice attention">A hosted restore still needs verification before real customer records can be used.</p>
      </section>
      <small>Business names and counts only. Test businesses are excluded from totals.</small>
    </div>
  );
}
