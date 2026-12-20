import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import type { Appointment, AppointmentOutcome, Division } from "../data/types.ts";
import {
  Badge, Empty, ErrorBox, Loading, formatDate, title, today, useAction, useLoad,
} from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

type AppointmentKind = Appointment["kind"];

const kindsByDivision: Record<
  Division,
  readonly [AppointmentKind, ...AppointmentKind[]]
> = {
  drive: ["test_drive", "call", "meeting"],
  estates: ["viewing", "valuation", "call", "meeting"],
  partners: ["call", "meeting"],
};

function localMinute(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function minimumTime(): string {
  return localMinute(new Date());
}

function Locked({ heading }: { heading: string }) {
  return (
    <section className="panel locked">
      <div className="row">
        <h2>{heading}</h2>
        <span className="badge">Available on Growth</span>
      </div>
    </section>
  );
}

function FollowUps({ repo, ws, id, revision, refresh }: PanelProps) {
  const [dueOn, setDueOn] = useState("");
  const load = useCallback(() => repo.listTasks(ws.id, id), [repo, ws.id, id]);
  const { data, error, loading, retry } = useLoad(load, revision);
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await repo.addFollowUp(ws.id, id, dueOn);
      setDueOn("");
      refresh("Follow-up added");
    });
  }

  function complete(taskId: string) {
    void action.run(async () => {
      await repo.completeTask(ws.id, taskId);
      refresh("Follow-up completed");
    });
  }

  return (
    <section className="panel stack" aria-busy={loading || action.busy}>
      <h2>Follow-ups</h2>
      <form className="inline-form" onSubmit={add}>
        <label>
          Follow-up date
          <input required type="date" value={dueOn} disabled={action.busy}
            onChange={event => setDueOn(event.target.value)} />
        </label>
        <button disabled={action.busy || loading} type="submit">Add follow-up</button>
      </form>
      {action.error && <ErrorBox message={action.error} />}
      {error ? <ErrorBox message={error} retry={retry} />
        : !data ? <Loading />
        : !data.length ? <Empty>No follow-ups scheduled.</Empty>
        : <ul className="schedule-list">
          {[...data].sort((a, b) => a.dueOn.localeCompare(b.dueOn))
            .map(task => (
              <li className="row" key={task.id}>
                <div>
                  <strong>{formatDate(task.dueOn)}</strong>
                  <div className="tags">
                    <Badge value={task.state} />
                    {task.state === "pending" && task.dueOn <= today() &&
                      <Badge value={task.dueOn < today() ? "overdue" : "due today"} />}
                  </div>
                </div>
                {(task.state === "pending" || task.state === "approved") &&
                  <button className="ghost" disabled={action.busy || loading}
                    onClick={() => complete(task.id)}>Mark done</button>}
              </li>
            ))}
        </ul>}
    </section>
  );
}

function Appointments({ repo, ws, id, revision, refresh }: PanelProps) {
  const kinds = kindsByDivision[ws.division];
  const [startsAt, setStartsAt] = useState("");
  const [kind, setKind] = useState<AppointmentKind>(kinds[0]);
  const [minimum, setMinimum] = useState(minimumTime);

  const load = useCallback(
    () => repo.listAppointments(ws.id, id), [repo, ws.id, id]
  );
  const { data, error, loading, retry } = useLoad(load, revision);
  const action = useAction();

  useEffect(() => {
    const updateMinimum = () => setMinimum(minimumTime());
    const timer = window.setInterval(updateMinimum, 15_000);
    window.addEventListener("focus", updateMinimum);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", updateMinimum);
    };
  }, []);

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    void action.run(async () => {
      const date = new Date(startsAt);

      if (Number.isNaN(date.getTime()) || localMinute(date) !== startsAt) {
        action.setError("Choose a valid appointment date and time.");
        return;
      }

      if (date.getTime() <= Date.now()) {
        setMinimum(minimumTime());
        action.setError("Choose an appointment time in the future.");
        return;
      }

      await repo.addAppointment(ws.id, id, date.toISOString(), kind);
      setStartsAt("");
      setMinimum(minimumTime());
      refresh("Appointment scheduled");
    });
  }

  function outcome(appointmentId: string, value: AppointmentOutcome) {
    if (!window.confirm(`Record this appointment as ${value === "attended" ? "attended" : "a no-show"}? This can't be changed afterwards.`)) {
      return;
    }
    void action.run(async () => {
      await repo.recordOutcome(ws.id, appointmentId, value);
      refresh(value === "attended" ? "Marked as attended" : "Marked as a no-show");
    });
  }

  return (
    <section className="panel stack" aria-busy={loading || action.busy}>
      <h2>Appointments</h2>
      <form className="stack" onSubmit={add}>
        <div className="form-grid">
          <label>
            Date and time
            <input type="datetime-local" required value={startsAt}
              min={minimum}
              disabled={action.busy}
              aria-describedby="appointment-time-hint"
              onFocus={() => setMinimum(minimumTime())}
              onChange={event => setStartsAt(event.target.value)} />
            <small id="appointment-time-hint">
              Choose a future time in your local time zone.
            </small>
          </label>
          <label>
            Appointment type
            <select value={kind} disabled={action.busy}
              onChange={event => {
                const value = kinds.find(item => item === event.target.value);
                if (value) setKind(value);
              }}>
              {kinds.map(item => (
                <option key={item} value={item}>{title(item)}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="actions">
          <button type="submit" disabled={action.busy || loading}>
            {action.busy ? "Scheduling…" : "Schedule appointment"}
          </button>
        </div>
      </form>
      {action.error && <ErrorBox message={action.error} />}
      {error ? <ErrorBox message={error} retry={retry} />
        : !data ? <Loading />
        : !data.length ? <Empty>No appointments scheduled.</Empty>
        : <ul className="schedule-list">
          {[...data].sort((a, b) =>
            Date.parse(a.startsAt) - Date.parse(b.startsAt))
            .map(item => (
              <li key={item.id} className="row">
                <div>
                  <strong>{title(item.kind)}</strong>
                  <small className="block">{formatDate(item.startsAt, true)}</small>
                </div>
                {item.cancelledAt ? <Badge value="cancelled" />
                  : item.outcome ? <Badge value={item.outcome === "attended" ? "attended" : "no-show"} />
                  : Date.parse(item.startsAt) <= Date.now()
                    ? <div className="actions">
                      <small>How did it go?</small>
                      <button className="ghost" disabled={action.busy || loading}
                        onClick={() => outcome(item.id, "attended")}>Attended</button>
                      <button className="ghost" disabled={action.busy || loading}
                        onClick={() => outcome(item.id, "no_show")}>No-show</button>
                    </div>
                    : <Badge value="scheduled" />}
              </li>
            ))}
        </ul>}
    </section>
  );
}

export function Schedule(props: PanelProps) {
  const plan = getPlan(props.ws.division, props.ws.tier);
  const followUps = hasFeature(plan, "automated_followups");
  const appointments = hasFeature(plan, "appointment_scheduling");

  if (!followUps && !appointments) {
    return <Locked heading="Follow-ups & appointments" />;
  }

  return (
    <>
      {followUps ? <FollowUps {...props} /> : <Locked heading="Follow-ups" />}
      {appointments ? <Appointments {...props} /> : <Locked heading="Appointments" />}
    </>
  );
}
