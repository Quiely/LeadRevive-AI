import type { FormEvent } from "react";
import type { Repo } from "../data/repo.ts";
import type { WorkspaceSummary } from "../data/types.ts";
import { Back, ErrorBox, title, useAction } from "./UI.tsx";

const sources = ["website", "marketplace", "phone", "walk-in", "email", "other"];
const choices = ["Unspecified", "Yes", "No"];

function Choice({ name, label, options }: {
  name: string;
  label: string;
  options: string[];
}) {
  return (
    <label>
      {label}
      <select name={name}>
        {options.map(option => (
          <option key={option} value={option}>{title(option)}</option>
        ))}
      </select>
    </label>
  );
}

export function NewLead({ repo, ws, back, created }: {
  repo: Repo;
  ws: WorkspaceSummary;
  back: () => void;
  created: (id: string) => void;
}) {
  const { busy, error, run, setError } = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    const name = read("name");

    if (!name) {
      setError("Enter the person's name.");
      return;
    }

    const fields = ws.division === "drive"
      ? ["vehicle", "budget", "partExchange", "finance"]
      : ws.division === "estates"
        ? ["property", "intent", "budget", "valuation"]
        : ["campaign"];

    const details: Record<string, string> = {};
    for (const key of fields) {
      const value = read(key);
      if (value) details[key] = value;
    }

    void run(async () => {
      const lead = await repo.createLead(ws.id, {
        name,
        email: read("email") || null,
        phone: read("phone") || null,
        source: read("source"),
        stockRef: read("stockRef") || null,
        details,
      });
      created(lead.id);
    });
  }

  return (
    <div className="narrow stack">
      <Back onClick={back} />
      <div>
        <h1>New enquiry</h1>
        <p>Capture the essentials now. You can add next steps afterwards.</p>
      </div>
      <form className="panel stack" onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>Contact information</legend>
          <div className="form-grid">
            <label>
              Name (required)
              <input name="name" required autoComplete="off" />
            </label>
            <Choice name="source" label="Source" options={sources} />
            <label>
              Email
              <input name="email" type="email" autoComplete="off" />
            </label>
            <label>
              Phone
              <input name="phone" type="tel" autoComplete="off"
                aria-describedby="phone-hint" placeholder="07700 900123" />
              <small id="phone-hint">UK numbers like 07700 900123 are fine. Other countries: start with +.</small>
            </label>
          </div>
        </fieldset>

        <fieldset className="divider" disabled={busy}>
          <legend>{title(ws.division)} details</legend>
          <div className="form-grid">
            {ws.division === "drive" && <>
              <label>Vehicle<input name="vehicle" placeholder="Make and model" /></label>
              <label>Stock reference<input name="stockRef" /></label>
              <label>Budget<input name="budget" placeholder="e.g. £18,000" /></label>
              <Choice name="partExchange" label="Part exchange" options={choices} />
              <Choice name="finance" label="Finance" options={choices} />
            </>}
            {ws.division === "estates" && <>
              <label>Property<input name="property" /></label>
              <Choice name="intent" label="Intent" options={["Buy", "Sell", "Let"]} />
              <label>Budget<input name="budget" placeholder="e.g. £350,000" /></label>
              <Choice name="valuation" label="Valuation requested" options={["No", "Yes"]} />
            </>}
            {ws.division === "partners" && (
              <label className="wide">Campaign<input name="campaign" /></label>
            )}
          </div>
        </fieldset>

        {error && <ErrorBox message={error} />}
        <div className="actions divider">
          <button disabled={busy} type="submit">
            {busy ? "Creating…" : "Create enquiry"}
          </button>
          <button disabled={busy} type="button" className="ghost" onClick={back}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
