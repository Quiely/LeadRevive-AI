import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  formatPounds, formatRegistration, normaliseRegistration, priceDrop,
} from "../../../src/shared/vehicle.ts";
import type { Lead } from "../data/types.ts";
import { ErrorBox, useAction, useLoad } from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";
import "./Cars.css";

interface VehicleProps extends PanelProps {
  lead: Lead;
  openCar: (key: string) => void;
  setDirty: (dirty: boolean) => void;
}

const fields = [
  ["vehicle", "Vehicle"],
  ["registration", "Registration"],
  ["stockRef", "Stock ref"],
  ["askingPrice", "Asking price"],
  ["budget", "Budget"],
  ["partExchange", "Part exchange"],
  ["finance", "Finance"],
] as const;

type Field = typeof fields[number][0];
type Values = Record<Field, string>;

function vehicleValues(lead: Lead): Values {
  const d = lead.details;
  const stated = (value: string | undefined) => !value || value === "Unspecified" ? "" : value;
  return {
    vehicle: d.vehicle ?? "",
    registration: d.registration ?? "",
    stockRef: lead.stockRef ?? "",
    askingPrice: d.askingPrice ?? "",
    budget: d.budget ?? "",
    partExchange: stated(d.partExchange),
    finance: stated(d.finance),
  };
}

function displayValue(key: Field, value: string) {
  if (key === "registration") return formatRegistration(value);
  if (key === "askingPrice" || key === "budget") return formatPounds(value);
  return value;
}

function VehicleForm({ lead, repo, ws, refresh, setDirty, close }: VehicleProps & {
  close: () => void;
}) {
  const [saved] = useState(() => vehicleValues(lead));
  const [values, setValues] = useState(saved);
  const { busy, error, run, setError } = useAction();
  const dirty = fields.some(([key]) => values[key] !== saved[key]);

  useEffect(() => {
    setDirty(dirty);
  }, [dirty, setDirty]);

  useEffect(() => () => setDirty(false), [setDirty]);

  function change(key: Field, value: string) {
    setValues(current => ({ ...current, [key]: value }));
    setError("");
  }

  function discard() {
    setDirty(false);
    close();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const registration = normaliseRegistration(values.registration);
    if (values.registration.trim() && !registration) {
      setError("Enter a valid registration, such as AB12 CDE, or leave it blank.");
      return;
    }

    void run(async () => {
      // Start from the latest saved details and change only what was edited here, so a colleague's
      // newer price or budget isn't put back to the old one.
      const latest = await repo.getLead(ws.id, lead.id);
      if (!latest) {
        setError("This enquiry is no longer available.");
        return;
      }
      const details = { ...latest.details };
      for (const [key] of fields) {
        if (key === "stockRef" || values[key] === saved[key]) continue;
        const value = key === "registration" ? registration : values[key].trim();
        if (value) details[key] = value;
        else delete details[key];
      }
      await repo.updateLead(ws.id, lead.id, {
        details,
        ...(values.stockRef !== saved.stockRef ? { stockRef: values.stockRef.trim() || null } : {}),
      });
      discard();
      refresh("Vehicle details saved");
    });
  }

  return (
    <form className="stack" onSubmit={submit}>
      {dirty && <small role="status">Unsaved changes</small>}
      <fieldset className="form-grid vehicle-fields" disabled={busy}>
        {fields.map(([key, label]) => (
          <label key={key} className={key === "vehicle" ? "wide" : undefined}>
            {label}
            {key === "partExchange" || key === "finance"
              ? <select value={values[key]}
                  onChange={event => change(key, event.target.value)}>
                  <option value="">Unspecified</option>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              : <input type="text" value={values[key]}
                  autoCapitalize={key === "registration" ? "characters" : undefined}
                  onChange={event => change(key, event.target.value)} />}
            {key === "registration" && <small>e.g. AB12 CDE</small>}
          </label>
        ))}
      </fieldset>
      {error && <ErrorBox message={error} />}
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="ghost" disabled={busy} onClick={discard}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DriveVehicle(props: VehicleProps) {
  const { repo, ws, lead, revision, openCar } = props;
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => repo.vehicles(ws.id), [repo, ws.id]);
  const { data, error, loading, retry } = useLoad(load, revision);
  const values = vehicleValues(lead);
  const visible = fields.filter(([key]) => values[key].trim());
  const isOpen = !lead.optedOut && lead.status !== "won" && lead.status !== "lost";
  const car = isOpen && !loading && !error
    ? data?.find(item => item.leadIds.includes(lead.id))
    : undefined;
  const drop = priceDrop(car?.enquiryPrices[lead.id], car?.askingPrice);
  const others = car ? car.leadIds.length - 1 : 0;

  return (
    <section className="panel stack vehicle-panel">
      <div className="row">
        <h2>Vehicle details</h2>
        {!editing && (
          <button type="button" className="ghost" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </div>
      {editing
        ? <VehicleForm {...props} close={() => setEditing(false)} />
        : visible.length
          ? <dl className="facts">
              {visible.map(([key, label]) => (
                <div className="contents" key={key}>
                  <dt>{label}</dt>
                  <dd>{displayValue(key, values[key])}</dd>
                </div>
              ))}
            </dl>
          : <p>Add the car and buyer details from this enquiry.</p>}
      {isOpen && error && <ErrorBox message={error} retry={retry} />}
      {car?.askingPrice && drop !== null && (
        <div className="notice">
          Price down {formatPounds(String(drop))} since they enquired. Now {formatPounds(car.askingPrice)}.
        </div>
      )}
      {car?.sold && (
        <div className="notice attention">
          Another enquiry for this car is marked won. Check it's still available before you reply.
        </div>
      )}
      {car && others > 0 && (
        <div className="divider stack vehicle-interest">
          <strong>
            {others === 1
              ? "1 other person is interested in this car"
              : `${others} other people are interested in this car`}
          </strong>
          {car.matchedBy === "name" && (
            <small>Matches by name only. These could be different cars.</small>
          )}
          <button type="button" className="ghost" onClick={() => openCar(car.key)}>
            View interested buyers
          </button>
        </div>
      )}
    </section>
  );
}

export function VehicleCard(props: PanelProps & {
  lead: Lead;
  openCar: (key: string) => void;
  setDirty: (dirty: boolean) => void;
}) {
  if (props.ws.division !== "drive") return null;
  return <DriveVehicle {...props} key={`${props.ws.id}-${props.lead.id}`} />;
}
