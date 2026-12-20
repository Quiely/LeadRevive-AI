import { useCallback, useState } from "react";
import { customerText, fileName } from "../../../src/shared/exports.ts";
import type { Lead } from "../data/types.ts";
import { download } from "./download.ts";
import { ErrorBox, formatDate, useAction, useLoad } from "./UI.tsx";
import type { PanelProps } from "./UI.tsx";

/** Answering "what do you hold about me?" and "please delete my details". Owners and admins only. */
export function CustomerData({ repo, ws, id, revision, refresh, lead, deleted }: PanelProps & { lead: Lead; deleted: () => void }) {
  const allowed = ws.role !== "agent";
  const load = useCallback(() => allowed ? repo.relatedEnquiries(ws.id, id) : Promise.resolve([]), [repo, ws.id, id, allowed]);
  const related = useLoad(load, revision);
  const { busy, error, run } = useAction();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [stop, setStop] = useState(false);
  const [typed, setTyped] = useState("");
  const others = related.data ?? [];
  const alsoIds = others.map((item) => item.id).filter((item) => picked.includes(item));
  const total = 1 + alsoIds.length;
  const ready = related.data !== undefined && !related.loading && !related.error;

  function save(readable: boolean) {
    void run(async () => {
      const data = await repo.customerData(ws.id, id, alsoIds);
      if (readable) download(fileName(`${lead.name} data`, "txt"), customerText(data), "text/plain");
      else download(fileName(`${lead.name} data`, "json"), JSON.stringify(data, null, 2), "application/json");
      refresh("Download started. Check the file opens, then send it to the customer securely.");
    });
  }

  function remove() {
    void run(async () => {
      await repo.deleteCustomer(ws.id, id, { alsoIds, stopContact: stop });
      deleted();
    });
  }

  return (
    <details className="panel">
      <summary>Customer's data: export or delete</summary>
      <div className="stack inset">
        {!allowed ? <p>Ask an owner or admin to export or delete this customer's data.</p> : <>
          <p>
            Use this when a customer asks what you hold about them, or asks you to delete it. You normally have
            one month to respond. Check they are who they say they are first.
          </p>
          {related.error && <ErrorBox message={related.error} retry={related.retry} />}
          {others.length > 0 && (
            <fieldset className="stack" disabled={busy}>
              <legend>Other enquiries with the same email or phone</legend>
              <small>Tick only the ones from the same person. Families and colleagues can share an address or number.</small>
              {others.map((item) => (
                <label className="check" key={item.id}>
                  <input type="checkbox" checked={picked.includes(item.id)}
                    onChange={(event) => setPicked((now) => event.target.checked ? [...now, item.id] : now.filter((x) => x !== item.id))} />
                  <span>
                    {item.name}
                    <small>{[item.interest, formatDate(item.receivedAt), item.email, item.phone].filter(Boolean).join(" · ")}</small>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <div className="actions">
            <button type="button" className="ghost" disabled={busy || !ready} onClick={() => save(true)}>Save a copy to read</button>
            <button type="button" className="ghost" disabled={busy || !ready} onClick={() => save(false)}>Save a data file</button>
          </div>
          <div className="divider stack">
            <h3>Delete permanently</h3>
            <p>
              Deletes {total === 1 ? "this enquiry" : `${total} enquiries`}, with all messages, notes, contact history,
              follow-ups and appointments. It can't be undone, so if you need a copy, check the file opens first. Copies in your own email or files aren't affected.
            </p>
            {lead.optedOut
              ? <small>Their opt-out is kept in a scrambled form, so nobody contacts them again by mistake.</small>
              : <label className="check">
                  <input type="checkbox" checked={stop} disabled={busy} onChange={(event) => setStop(event.target.checked)} />
                  <span>
                    They also asked not to be contacted again
                    <small>Keeps only a scrambled form of their email and phone, to block future messages.</small>
                  </span>
                </label>}
            <label>
              Type DELETE to confirm
              <input value={typed} autoComplete="off" disabled={busy} onChange={(event) => setTyped(event.target.value)} />
            </label>
            {error && <ErrorBox message={error} />}
            <div className="actions">
              <button type="button" className="ghost danger" disabled={busy || !ready || typed.trim() !== "DELETE"} onClick={remove}>
                {busy ? "Working…" : total === 1 ? "Delete this customer's data" : `Delete all ${total} enquiries`}
              </button>
            </div>
          </div>
        </>}
      </div>
    </details>
  );
}
