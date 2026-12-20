import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import type { Repo } from "../data/repo.ts";
import type { PerformanceReport, WorkspaceSummary } from "../data/types.ts";
import { Back, Empty, ErrorBox, Loading, title, useLoad } from "./UI.tsx";
import "./Report.css";

const PERIODS = [
  "This week", "Last week", "This month", "Last month", "Custom",
] as const;
type Period = typeof PERIODS[number];
type Range = { from: string; to: string };

const london = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
});
const display = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
});
const numbers = new Intl.NumberFormat("en-GB");
const DAY = 86_400_000;

function ukToday(): string {
  const parts = london.formatToParts(new Date());
  const part = (key: string) => parts.find(item => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// UTC is used only for arithmetic on calendar dates, never for choosing today.
function calendar(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function dateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function shift(value: string, days: number): string {
  return dateKey(new Date(calendar(value).getTime() + days * DAY));
}

function dayCount({ from, to }: Range): number {
  return (calendar(to).getTime() - calendar(from).getTime()) / DAY + 1;
}

function preset(period: Exclude<Period, "Custom">, today: string): Range {
  const monday = shift(today, -((calendar(today).getUTCDay() + 6) % 7));
  const first = `${today.slice(0, 7)}-01`;
  const last = shift(first, -1);
  switch (period) {
    case "This week": return { from: monday, to: today };
    case "Last week": return { from: shift(monday, -7), to: shift(monday, -1) };
    case "This month": return { from: first, to: today };
    case "Last month": return { from: `${last.slice(0, 7)}-01`, to: last };
  }
}

function dates({ from, to }: Range): string {
  const start = display.format(calendar(from));
  return from === to ? start : `${start} – ${display.format(calendar(to))}`;
}

function change(value: number, previous: number, days: number): string {
  const difference = value - previous;
  const before = days === 1 ? "the day before" : `the ${days} days before`;
  if (!difference) return `Same as ${before}`;
  return `${numbers.format(Math.abs(difference))} ${difference > 0 ? "more" : "fewer"} than ${before}`;
}

function Metric({ label, value, previous, days }: {
  label: string; value: number; previous: number; days: number;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <strong>{numbers.format(value)}</strong>
        <small className="block">{change(value, previous, days)}</small>
      </dd>
    </div>
  );
}

function Breakdowns({ data, won }: { data: PerformanceReport; won: string }) {
  const { bySource, lostReasons } = data;
  return (
    <section className="panel stack report-breakdowns">
      <h2>Where enquiries came from and why they were lost</h2>
      {(bySource === null || lostReasons === null) && <small>Available on Growth</small>}
      <div className="report-tables">
        {bySource !== null && (
          <div>
            <table>
              <caption>Enquiries by source · Top 20</caption>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Enquiries</th>
                  <th scope="col">Replied</th>
                  <th scope="col">{won}</th>
                </tr>
              </thead>
              <tbody>
                {bySource.map(row => (
                  <tr key={row.source}>
                    <th scope="row">{row.source ? title(row.source) : "Unspecified"}</th>
                    <td>{numbers.format(row.enquiries)}</td>
                    <td>{numbers.format(row.replied)}</td>
                    <td>{numbers.format(row.won)}</td>
                  </tr>
                ))}
                {!bySource.length && <tr><td colSpan={4}>No enquiries in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {lostReasons !== null && (
          <div>
            <table>
              <caption>Recorded reasons for losing enquiries · Top 10</caption>
              <thead>
                <tr><th scope="col">Reason</th><th scope="col">Enquiries</th></tr>
              </thead>
              <tbody>
                {lostReasons.map(row => (
                  <tr key={row.reason}>
                    <th scope="row">{row.reason || "Unspecified"}</th>
                    <td>{numbers.format(row.count)}</td>
                  </tr>
                ))}
                {!lostReasons.length && <tr><td colSpan={2}>No reasons recorded.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function Figures({ data, ws }: { data: PerformanceReport; ws: WorkspaceSummary }) {
  const { received: r, activity: a, previous } = data;
  const p = previous.received;
  const before = previous.activity;
  const days = dayCount(data);
  const won = ws.division === "drive" ? "Vehicles sold" : "Won";
  const rate = new Intl.NumberFormat("en-GB", {
    style: "percent", maximumFractionDigits: 1,
  });

  return (
    <>
      <section className="panel stack report-received">
        <div>
          <h2>Enquiries received in this period</h2>
          <p>What’s happened to them so far.</p>
        </div>
        <div className="report-response">
          <h3>Replied within two business hours</h3>
          {r.replyDue > 0 ? (
            <div className="report-rate">
              <strong>{rate.format(r.repliedInTime / r.replyDue)}</strong>
              <span>{numbers.format(r.repliedInTime)} of {numbers.format(r.replyDue)} due</span>
            </div>
          ) : <strong className="report-nothing">Nothing due yet</strong>}
          <small className="block">
            Previously, {p.replyDue > 0
              ? `${numbers.format(p.repliedInTime)} of ${numbers.format(p.replyDue)} due were answered in time.`
              : "nothing was due."}
          </small>
          <small className="block">
            Only recorded replies count. Leaves out unanswered enquiries still within their two hours,
            and people who opted out before a reply was due.
          </small>
        </div>

        {!r.enquiries && (
          <Empty>
            <strong>No new enquiries in this period.</strong>
            <p>Try a longer period, or check activity on earlier enquiries below.</p>
          </Empty>
        )}

        <dl className="report-metrics">
          <Metric label="Enquiries" value={r.enquiries} previous={p.enquiries} days={days} />
          <Metric label="Replied" value={r.replied} previous={p.replied} days={days} />
          <Metric label="With appointments" value={r.appointments} previous={p.appointments} days={days} />
          <Metric label={won} value={r.won} previous={p.won} days={days} />
        </dl>

        {r.awaitingReply > 0 && (
          <div className="notice attention report-waiting">
            <strong>{numbers.format(r.awaitingReply)}</strong>
            <div>Still waiting for a reply
              <small className="block">Includes open enquiries still within their two hours.</small>
            </div>
          </div>
        )}
        <small>
          Each enquiry counts once per measure. Cancelled appointments are excluded.
          Earlier enquiries have had longer to reach an outcome.
        </small>
      </section>

      <section className="panel stack report-activity">
        <div>
          <h2>Activity in this period</h2>
          <p>
            {ws.division === "drive" ? "Sales" : "Wins"} can differ because this section
            includes enquiries received earlier and excludes outcomes reached later.
          </p>
        </div>
        <dl className="report-metrics">
          <Metric label="Outbound contacts" value={a.contactsMade} previous={before.contactsMade} days={days} />
          <Metric label="Appointments attended" value={a.attended} previous={before.attended} days={days} />
          <Metric label="No-shows" value={a.noShow} previous={before.noShow} days={days} />
          <Metric label={won} value={a.won} previous={before.won} days={days} />
          <Metric label="Lost" value={a.lost} previous={before.lost} days={days} />
        </dl>
        <small>
          Contacts count each outbound event. Appointments use their scheduled date.
          Outcomes use each lead’s last status change in the period.
        </small>
      </section>

      <Breakdowns data={data} won={won} />
      <small>Compared with {dates(previous)}. All dates use UK time.</small>
    </>
  );
}

export function Report({ repo, ws, back, revision }: {
  repo: Repo; ws: WorkspaceSummary; back: () => void; revision: number;
}) {
  const today = ukToday();
  const [period, setPeriod] = useState<Period>("This month");
  const [range, setRange] = useState<Range>(() => preset("This month", today));
  const [draft, setDraft] = useState<Range>(range);
  const [validation, setValidation] = useState("");
  const { from, to } = range;

  const load = useCallback(async () => ({
    workspaceId: ws.id,
    report: await repo.report(ws.id, from, to),
  }), [repo, ws.id, from, to]);
  const { data: result, loading, error, retry } = useLoad(load, revision);
  const data = result?.workspaceId === ws.id ? result.report : undefined;
  const current = data && data.from === from && data.to === to ? data : undefined;

  function choose(value: string) {
    const next = PERIODS.find(item => item === value);
    if (!next) return;
    setPeriod(next);
    setValidation("");
    if (next === "Custom") {
      setDraft(range);
    } else {
      setRange(preset(next, ukToday()));
    }
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const days = dayCount(draft);
    if (!Number.isFinite(days) || days < 1) {
      setValidation("Choose a start date on or before the end date.");
    } else if (days > 366) {
      setValidation("Choose up to a year (366 days including both dates).");
    } else {
      setValidation("");
      setRange(draft);
    }
  }

  return (
    <div className="report stack">
      <div className="row report-controls">
        <Back onClick={back} />
        <button type="button" className="ghost" onClick={() => window.print()}
          disabled={loading || !!error || !current}>Print report</button>
      </div>

      <header>
        <p className="eyebrow">{ws.name}</p>
        <h1>Performance report</h1>
        <p aria-live="polite" aria-atomic="true">{dates(range)}</p>
        <small className="report-produced">Produced on {display.format(calendar(today))}</small>
      </header>

      <form className="inline-form report-picker" onSubmit={apply}>
        <label>Period
          <select value={period} onChange={event => choose(event.target.value)}>
            {PERIODS.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        {period === "Custom" && (
          <>
            <label>From
              <input type="date" required value={draft.from}
                onChange={event => setDraft({ ...draft, from: event.target.value })} />
            </label>
            <label>To
              <input type="date" required value={draft.to}
                onChange={event => setDraft({ ...draft, to: event.target.value })} />
            </label>
            <button type="submit">Apply</button>
            <small className="report-hint">Up to 366 days, including both dates.</small>
          </>
        )}
        {validation && <ErrorBox message={validation} />}
      </form>

      {error ? <ErrorBox message={error} retry={retry} />
        : loading || !data ? <Loading label="Loading performance report…" />
        : !current ? <ErrorBox message="The report dates didn’t match. Please try again." retry={retry} />
        : <Figures data={current} ws={ws} />}
    </div>
  );
}
