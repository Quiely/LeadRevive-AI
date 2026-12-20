import { useState } from "react";
import { enquiriesCsv, fileName } from "../../../src/shared/exports.ts";
import type { Repo } from "../data/repo.ts";
import type { WorkspaceSummary } from "../data/types.ts";
import { download } from "./download.ts";
import { Back, ErrorBox, useAction } from "./UI.tsx";

/** Take a copy of everything, or leave. Owner only. */
export function BusinessData({ repo, ws, back, deleted }: {
  repo: Repo; ws: WorkspaceSummary; back: () => void; deleted: () => void;
}) {
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState("");
  const [typed, setTyped] = useState("");
  const [sure, setSure] = useState(false);

  function save(kind: "csv" | "json") {
    void run(async () => {
      setSaved("");
      const data = await repo.businessData(ws.id);
      if (kind === "csv") download(fileName(`${ws.name} enquiries`, "csv"), enquiriesCsv(data), "text/csv");
      else download(fileName(`${ws.name} everything`, "json"), JSON.stringify(data, null, 2), "application/json");
      setSaved("Download started. Check the file opens. It contains customers' details, so store it safely and delete it when you're done.");
    });
  }

  return (
    <div className="narrow stack">
      <Back onClick={back} />
      <div className="page-heading"><div><h1>Your business data</h1><p>{ws.name}</p></div></div>
      {ws.role !== "owner" ? <p>Only the owner can export or delete the whole business.</p> : <>
        <section className="panel stack">
          <h2>Take a copy</h2>
          <p>The spreadsheet lists every enquiry. The full file also has messages, notes, history, templates and the activity log.</p>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => save("csv")}>Enquiries spreadsheet (CSV)</button>
            <button type="button" className="ghost" disabled={busy} onClick={() => save("json")}>Everything (data file)</button>
          </div>
          <div role="status">{saved && <div className="notice">{saved}</div>}</div>
        </section>
        <section className="panel stack">
          <h2>Delete this business</h2>
          <p>
            Permanently deletes every enquiry, message, template, opt-out record and log for {ws.name}, for everyone on
            the team. It can't be undone and we can't recover it. Your sign-in stays, so you can start again; email
            us if you'd like that removed too.
          </p>
          <p>If you keep using these customers' details elsewhere, keep your own record of who opted out first.</p>
          <label className="check">
            <input type="checkbox" checked={sure} disabled={busy} onChange={(event) => setSure(event.target.checked)} />
            <span>I've opened any copy I need and checked it, and I understand this is permanent</span>
          </label>
          <label>
            Type the business name to confirm: {ws.name}
            <input value={typed} autoComplete="off" disabled={busy} onChange={(event) => setTyped(event.target.value)} />
          </label>
          {error && <ErrorBox message={error} />}
          <div className="actions">
            <button type="button" className="ghost danger" disabled={busy || !sure || typed.trim() !== ws.name.trim()}
              onClick={() => void run(async () => { await repo.deleteBusiness(ws.id, typed); deleted(); })}>
              {busy ? "Working…" : "Delete business permanently"}
            </button>
          </div>
        </section>
      </>}
    </div>
  );
}
