import { useCallback, useState } from "react";
import type { Repo } from "../data/repo.ts";
import type { OwnerDashboard as Dashboard } from "../data/types.ts";
import {
  Back, Empty, ErrorBox, Loading, formatDate, title, useAction, useLoad,
} from "./UI.tsx";
import "./OwnerDashboard.css";

type Business = Dashboard["businesses"][number];

const payments = {
  trialing: "Free trial",
  active: "Paying",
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
  return Date.parse(new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" }));
}

function activity(business: Business, producedAt: string) {
  // Whole UK calendar days, so yesterday evening is "Yesterday".
  const days = Math.max(0, (ukDay(producedAt) - ukDay(business.lastActive)) / 86400000);
  const quiet = days > 7;
  const near = business.enquiryLimit > 0 &&
    business.draftedThisMonth >= business.enquiryLimit * 0.8;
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
  const [pending, setPending] = useState<Business | null>(null);

  function change(business: Business) {
    void action.run(async () => {
      setPending(business);
      await repo.setTestBusiness(business.id, !business.isTest);
      setPending(null);
      retry();
    });
  }

  const busy = loading || action.busy;
  const header = (
    <>
      <Back onClick={back} />
      <div className="row page-heading">
        <div>
          <div className="eyebrow">Private to you</div>
          <h1>Your business</h1>
          {data && <p>Produced <time dateTime={data.producedAt}>
            {formatDate(data.producedAt, true)}
          </time></p>}
        </div>
        <button type="button" className="ghost" disabled={busy} onClick={retry}>
          {loading && data ? "Refreshing…" : "Refresh"}
        </button>
      </div>
    </>
  );

  if (error || !data) return (
    <div className="owner-dashboard stack">
      {header}
      {error ? <ErrorBox message={error} retry={retry} /> :
        <Loading label="Getting your business figures…" />}
    </div>
  );

  const t = data.totals;
  const needsCall = (b: Business) => activity(b, data.producedAt).call;
  const dealers = data.businesses.filter(b => !b.isTest)
    .sort((a, b) => Number(needsCall(b)) - Number(needsCall(a)));
  const tests = data.businesses.filter(b => b.isTest);
  const calls = dealers.filter(needsCall).length;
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
          <div className="panel owner-income">
            <dt>Paid subscriptions per month</dt><dd>{money(t.paying ? t.payingPence : 0)}</dd>
            <dd><small>{t.paying === 0 ? "No paying dealers yet" :
              `${t.paying} paying ${t.paying === 1 ? "dealer" : "dealers"}, at list price`}</small></dd>
          </div>
          <div className="panel">
            <dt>Active in the last 7 days</dt>
            <dd>{t.active7d} <span>of {t.dealers}</span></dd>
            <dd><small>Something changed in their account</small></dd>
          </div>
          <div className="panel owner-list-price">
            <dt>Worth if everyone paid list price</dt><dd>{money(t.listPence)}</dd>
            <dd><small>Not income</small></dd>
          </div>
        </dl>
        <small>All at list price, before VAT, discounts and payment fees. Real takings will show here once billing is connected.</small>
      </div>

      <section className="panel stack">
        <div className="row">
          <h2>Dealers</h2>
          {dealers.length > 0 && (calls > 0 ?
            <span className="badge due">{calls} to call · shown first</span> :
            <small>No calls flagged</small>)}
        </div>
        {action.error && <ErrorBox message={action.error}
          retry={pending ? () => change(pending) : undefined} />}
        {action.busy && <div role="status">Updating business…</div>}
        {dealers.length ? <DealerTable rows={dealers} {...tableProps} /> :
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
        <p className="notice attention">Automatic backups: none on the free plan. Needed before real customer data.</p>
      </section>
      <small>Business names and counts only. Customers' details never appear here.</small>
    </div>
  );
}
