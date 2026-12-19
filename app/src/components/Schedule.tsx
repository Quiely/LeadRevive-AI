import { useCallback, useState } from "react";
import type { FormEvent } from "react";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import type { Appointment } from "../data/types.ts";
import {
  Badge, Empty, ErrorBox, Loading, formatDate, title, today, useAction, useLoad,
} from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

const kinds: Appointment["kind"][] = [
  "test_drive", "viewing", "valuation", "call", "meeting",
];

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
  const [startsAt, setStartsAt] = useState("");
  const [kind, setKind] = useState<Appointment["kind"]>(
    ws.division === "drive" ? "test_drive" :
      ws.division === "estates" ? "viewing" : "call"
  );
  const load = useCallback(
    () => repo.listAppointments(ws.id, id), [repo, ws.id, id]
  );
  const { data, error, loading, retry } = useLoad(load, revision);
  const action = useAction();

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      const date = new Date(startsAt);
      if (Number.isNaN(date.getTime())) {
        action.setError("Choose a valid appointment date and time.");
        return;
      }
      await repo.addAppointment(ws.id, id, date.toISOString(), kind);
      setStartsAt("");
      refresh("Appointment added");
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
              disabled={action.busy}
              onChange={event => setStartsAt(event.target.value)} />
            <small>Shown in your local time.</small>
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
            {action.busy ? "Adding…" : "Add appointment"}
          </button>
        </div>
      </form>
      {action.error && <ErrorBox message={action.error} />}
      {error ? <ErrorBox message={error} retry={retry} />
        : !data ? <Loading />
        : !data.length ? <Empty>No appointments booked.</Empty>
        : <ul className="schedule-list">
          {[...data].sort((a, b) =>
            Date.parse(a.startsAt) - Date.parse(b.startsAt))
            .map(item => (
              <li key={item.id} className="row">
                <div>
                  <strong>{title(item.kind)}</strong>
                  <small className="block">{formatDate(item.startsAt, true)}</small>
                </div>
                <Badge value={item.cancelledAt ? "cancelled" : "booked"} />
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
