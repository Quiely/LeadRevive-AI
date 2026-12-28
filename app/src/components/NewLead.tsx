import { useState } from "react";
import type { FormEvent } from "react";
import { parseEnquiryEmail } from "../../../src/shared/inbound.ts";
import type { ParsedEnquiry } from "../../../src/shared/inbound.ts";
import { formatPounds, formatRegistration } from "../../../src/shared/vehicle.ts";
import { RepoError } from "../data/repo.ts";
import type { Repo } from "../data/repo.ts";
import type { WorkspaceSummary } from "../data/types.ts";
import { Back, ErrorBox, title, useAction } from "./UI.tsx";

const sources = [
  "website", "marketplace", "phone", "walk-in", "email", "portal", "other",
];
const choices = ["Unspecified", "Yes", "No"];

const interestFields = {
  drive: "vehicle",
  estates: "property",
  partners: "campaign",
} as const;

const ukFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function ukDateTime(iso: string | null): string {
  if (!iso) return "";

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const parts = ukFormatter.formatToParts(date);
  const part = (type: string) =>
    parts.find(item => item.type === type)?.value ?? "";

  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

// Validate both possible UK offsets against Europe/London. This also detects
// missing spring clock-change times and repeated autumn clock-change times.
function ukInstants(value: string): string[] {
  if (!value) return [];

  const timestamp = Date.parse(`${value}Z`);
  if (Number.isNaN(timestamp)) return [];

  return [timestamp - 3_600_000, timestamp]
    .map(time => new Date(time).toISOString())
    .filter(iso => ukDateTime(iso) === value);
}

function Choice({ name, label, options, defaultValue }: {
  name: string;
  label: string;
  options: string[];
  defaultValue?: string;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={defaultValue}>
        {options.map(option => (
          <option key={option} value={option}>{title(option)}</option>
        ))}
      </select>
    </label>
  );
}

function VehicleFields({ parsed }: { parsed: ParsedEnquiry | null }) {
  return (
    <>
      <label>
        Registration
        <input name="registration" autoComplete="off" placeholder="e.g. AB12 CDE"
          defaultValue={parsed?.registration ? formatRegistration(parsed.registration) : ""} />
      </label>
      <label>
        Stock reference
        <input name="stockRef" autoComplete="off" defaultValue={parsed?.stockRef ?? ""} />
      </label>
      <label>
        Asking price
        <input name="askingPrice" autoComplete="off" placeholder="e.g. £18,000"
          defaultValue={parsed?.askingPrice ? formatPounds(parsed.askingPrice) : ""} />
      </label>
      <label>
        Their budget
        <input name="budget" autoComplete="off" placeholder="e.g. £17,500" />
      </label>
      <Choice name="partExchange" label="Part exchange" options={choices}
        defaultValue={parsed?.partExchange ?? "Unspecified"} />
      <Choice name="finance" label="Finance" options={choices}
        defaultValue={parsed?.finance ?? "Unspecified"} />
    </>
  );
}

interface NewLeadProps {
  repo: Repo;
  ws: WorkspaceSummary;
  back: () => void;
  created: (id: string) => void;
}

interface ReviewProps extends NewLeadProps {
  parsed: ParsedEnquiry | null;
  editEmail: () => void;
  busy: boolean;
  submitLead: (event: FormEvent<HTMLFormElement>) => void;
  error: string;
  duplicate: boolean;
}

function EnquiryForm({
  ws, back, parsed, editEmail, busy, submitLead, error, duplicate,
}: ReviewProps) {
  const interestField = interestFields[ws.division];
  const [received, setReceived] = useState(() =>
    ukDateTime(parsed?.receivedAt ?? null)
  );
  const instants = parsed ? ukInstants(received) : [];
  const originalTime = parsed?.receivedAt ?? null;
  const unchanged = Boolean(originalTime && ukDateTime(originalTime) === received);

  return (
    <form className="panel stack" onSubmit={submitLead}>
      {parsed && (
        <>
          <div className="row">
            <h2>Review enquiry</h2>
            <button type="button" className="ghost" disabled={busy}
              onClick={editEmail}>
              Edit pasted email
            </button>
          </div>
          <p>Check the details below. You can edit every field.</p>
          <div className="notice">
            Nothing is saved until you press Create enquiry.
          </div>
          {parsed.warnings.length > 0 && (
            <div className="notice" role="status">
              <strong>Check these before saving:</strong>
              <ul>
                {parsed.warnings.map(warning => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <fieldset disabled={busy} style={{ minWidth: 0 }}>
        <legend>Contact information</legend>
        <div className="form-grid">
          <label>
            Name (required)
            <input name="name" required autoComplete="off"
              defaultValue={parsed?.name ?? ""} />
          </label>
          <Choice name="source" label="Source" options={sources}
            defaultValue={parsed?.source ?? "website"} />
          <label>
            Email
            <input name="email" type="email" autoComplete="off"
              defaultValue={parsed?.email ?? ""} />
          </label>
          <label>
            Phone
            <input name="phone" type="tel" autoComplete="off"
              defaultValue={parsed?.phone ?? ""}
              aria-describedby="phone-hint" placeholder="07700 900123" />
            <small id="phone-hint">
              UK numbers like 07700 900123 are fine. Other countries: start with +.
            </small>
          </label>
        </div>
      </fieldset>

      <fieldset className="divider" disabled={busy} style={{ minWidth: 0 }}>
        <legend>{title(ws.division)} details</legend>
        <div className="form-grid">
          {parsed ? (
            <>
              <label className="wide">
                {title(interestField)}
                <input name={interestField}
                  defaultValue={parsed.interest ?? ""} />
              </label>
              {ws.division === "drive" && <VehicleFields parsed={parsed} />}
              <label>
                External reference
                <input name="externalRef" autoComplete="off"
                  defaultValue={parsed.externalRef ?? ""}
                  aria-describedby="reference-hint" />
                <small id="reference-hint">
                  The enquiry reference from the original source.
                </small>
              </label>
              <label style={{ minWidth: 0 }}>
                Received date and time (UK time)
                <input type="datetime-local" name="receivedAt"
                  value={received}
                  onChange={event => setReceived(event.target.value)}
                  aria-describedby="received-hint"
                  style={{ minWidth: 0, maxWidth: "100%", width: "100%",
                    boxSizing: "border-box" }} />
                <small id="received-hint">
                  Leave blank to use the time you create the enquiry.
                </small>
              </label>
              {instants.length === 2 && (
                <label className="wide">
                  Which UK time?
                  <select name="clockOffset" required key={received}
                    defaultValue={unchanged && originalTime
                      ? String(instants.findIndex(instant =>
                          instant.slice(0, 16) === originalTime.slice(0, 16)
                        ))
                      : ""}>
                    <option value="">Choose a time</option>
                    <option value="0">First occurrence (BST)</option>
                    <option value="1">Second occurrence (GMT)</option>
                  </select>
                  <small>
                    The clocks go back on this date, so this time occurs twice.
                  </small>
                </label>
              )}
              <label className="wide" style={{ minWidth: 0 }}>
                Customer's message
                <textarea name="message" rows={7}
                  defaultValue={parsed.message ?? ""}
                  style={{ width: "100%", minWidth: 0, boxSizing: "border-box",
                    resize: "vertical" }} />
              </label>
            </>
          ) : (
            <>
              {ws.division === "drive" && <>
                <label>
                  Vehicle
                  <input name="vehicle" placeholder="Make and model" />
                </label>
                <VehicleFields parsed={null} />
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
            </>
          )}
        </div>
      </fieldset>

      {error && (
        <div className="stack">
          <ErrorBox message={error} />
          {duplicate && (
            <button type="button" className="ghost" onClick={back}
              disabled={busy}>
              Open existing leads
            </button>
          )}
        </div>
      )}

      <div className="actions divider" style={{ flexWrap: "wrap" }}>
        <button disabled={busy} type="submit">
          {busy ? "Creating…" : "Create enquiry"}
        </button>
        <button disabled={busy} type="button" className="ghost" onClick={back}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function NewLead({ repo, ws, back, created, setDirty }: NewLeadProps & { setDirty: (value: boolean) => void }) {
  const { busy, error, run, setError } = useAction();
  const [mode, setMode] = useState<"manual" | "paste">("manual");
  const [raw, setRaw] = useState("");
  const [parsed, setParsed] = useState<ParsedEnquiry | null>(null);
  const [reviewEdited, setReviewEdited] = useState(false);
  const [duplicate, setDuplicate] = useState(false);

  function clearError() {
    setError("");
    setDuplicate(false);
  }

  function chooseMode(next: "manual" | "paste") {
    if (next === mode || busy) return;
    clearError();
    setMode(next);
  }

  function readEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();

    if (!raw.trim()) {
      setError("Paste an enquiry email first.");
      return;
    }

    setParsed(parseEnquiryEmail(raw));
  }

  function editEmail() {
    if (reviewEdited && !window.confirm("Discard the edits on this review and return to the pasted email?")) return;
    setReviewEdited(false);
    clearError();
    setParsed(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();

    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    const name = read("name");
    const importing = mode === "paste" && parsed !== null;

    if (!name) {
      setError("Enter the person's name.");
      return;
    }

    const vehicleFields = ["vehicle", "registration", "askingPrice", "budget", "partExchange", "finance"];
    const fields = importing
      ? ws.division === "drive"
        ? [...vehicleFields, "message"]
        : [interestFields[ws.division], "message"]
      : ws.division === "drive"
        ? vehicleFields
        : ws.division === "estates"
          ? ["property", "intent", "budget", "valuation"]
          : ["campaign"];

    const details: Record<string, string> = {};
    for (const key of fields) {
      const value = read(key);
      if (value && value !== "Unspecified") details[key] = value;
    }

    let receivedAt: string | null = null;

    if (importing) {
      const received = read("receivedAt");

      if (received) {
        const instants = ukInstants(received);

        if (!instants.length) {
          setError(
            "Enter a valid UK date and time. This time may fall in the hour skipped when the clocks go forward."
          );
          return;
        }

        const offset = read("clockOffset");
        if (instants.length === 2 && offset !== "0" && offset !== "1") {
          setError("Choose whether the received time was in BST or GMT.");
          return;
        }

        const instant = instants[offset === "1" ? 1 : 0];
        if (!instant) {
          setError("Check the received date and time.");
          return;
        }

        // Keep the original seconds and milliseconds when the user has
        // left the parsed date, time and clock offset unchanged.
        const original = parsed.receivedAt;
        receivedAt = original && original.slice(0, 16) === instant.slice(0, 16)
          ? original
          : instant;
      }
    }

    void run(async () => {
      try {
        const lead = await repo.createLead(ws.id, {
          name,
          email: read("email") || null,
          phone: read("phone") || null,
          source: read("source"),
          details,
          stockRef: read("stockRef") || null,
          ...(importing
            ? {
                externalRef: read("externalRef") || null,
                receivedAt,
              }
            : {}),
        });
        created(lead.id);
      } catch (err) {
        if (err instanceof RepoError && err.kind === "duplicate") {
          setDuplicate(true);
        }
        throw err;
      }
    });
  }

  return (
    <div className="narrow stack" onChange={() => {
      setDirty(true);
      if (mode === "paste" && parsed) setReviewEdited(true);
    }}>
      <Back onClick={back} />
      <div>
        <h1>New enquiry</h1>
        <p>Capture the essentials now. You can add next steps afterwards.</p>
      </div>

      <div className="actions" role="group" aria-label="How to add an enquiry"
        style={{ flexWrap: "wrap" }}>
        <button type="button" disabled={busy}
          className={mode === "manual" ? "" : "ghost"}
          aria-pressed={mode === "manual"}
          onClick={() => chooseMode("manual")}>
          Type it in
        </button>
        <button type="button" disabled={busy}
          className={mode === "paste" ? "" : "ghost"}
          aria-pressed={mode === "paste"}
          onClick={() => chooseMode("paste")}>
          Paste an email
        </button>
      </div>

      <div hidden={mode !== "manual"}>
        <EnquiryForm repo={repo} ws={ws} back={back} created={created}
          parsed={null} editEmail={editEmail} busy={busy}
          submitLead={submit}
          error={mode === "manual" ? error : ""}
          duplicate={mode === "manual" && duplicate} />
      </div>

      <div hidden={mode !== "paste"}>
        {parsed ? (
          <EnquiryForm repo={repo} ws={ws} back={back} created={created}
            parsed={parsed} editEmail={editEmail} busy={busy}
            submitLead={submit}
            error={mode === "paste" ? error : ""}
            duplicate={mode === "paste" && duplicate} />
        ) : (
          <form className="panel stack" onSubmit={readEmail}>
            <label style={{ minWidth: 0 }}>
              Paste the enquiry email (forwarded emails are fine)
              <textarea rows={12} required value={raw}
                onChange={event => setRaw(event.target.value)}
                aria-describedby="paste-hint"
                autoComplete="off" spellCheck={false}
                placeholder="Paste the full email here, including the sender, subject and date if available."
                style={{ width: "100%", minWidth: 0, boxSizing: "border-box",
                  resize: "vertical" }} />
            </label>
            <small id="paste-hint">
              We'll pull out the contact details and message for you to review.
              Use fictional enquiries only in this demo.
            </small>
            <div className="notice">
              Nothing is saved until you press Create enquiry.
            </div>
            {mode === "paste" && error && <ErrorBox message={error} />}
            <div className="actions divider" style={{ flexWrap: "wrap" }}>
              <button type="submit" disabled={busy || !raw.trim()}>
                Read email
              </button>
              <button type="button" className="ghost" disabled={busy}
                onClick={back}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
