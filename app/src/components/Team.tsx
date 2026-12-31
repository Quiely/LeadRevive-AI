import { useCallback, useState, type FormEvent } from "react";
import type { Repo } from "../data/repo.ts";
import type { Invitation, WorkspaceSummary } from "../data/types.ts";
import { Back, ErrorBox, Loading, formatDate, useAction, useLoad } from "./UI.tsx";

const ROLE = { owner: "Owner", admin: "Admin", agent: "Sales staff" } as const;
const APP = "https://app.leadrevive.uk";

/** Who works here. Owners and admins invite, change roles and remove; anyone but the owner can leave. */
export function Team({ repo, ws, back, left }: { repo: Repo; ws: WorkspaceSummary; back: () => void; left: () => void }) {
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => repo.team(ws.id), [repo, ws.id]);
  const { data, error: loadError, retry } = useLoad(load, revision);
  const { busy, error, run } = useAction();
  const agency = ws.division === "partners";
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"agent" | "admin">(agency ? "admin" : "agent");
  const [done, setDone] = useState("");

  const change = (work: () => Promise<void>, message: string) => void run(async () => {
    setDone("");
    await work();
    setDone(message);
    setRevision(value => value + 1);
  });

  function invite(event: FormEvent) {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    change(async () => { await repo.inviteStaff(ws.id, address, role); setEmail(""); },
      `Invitation ready for ${address}. We don't email them, so ask them to sign in at ${APP} with that address.`);
  }

  return (
    <div className="narrow stack">
      <Back onClick={back} />
      <div className="page-heading"><div><h1>Your team</h1><p>{ws.name}</p></div></div>
      {loadError ? <ErrorBox message={loadError} retry={retry} /> : !data ? <Loading label="Loading your team…" /> : <>
        {error && <ErrorBox message={error} />}
        <div role="status">{done && <div className="notice">{done}</div>}</div>
        <section className="panel stack">
          <h2>People</h2>
          <ul className="team-list">
            {data.people.map(person => {
              const name = person.email ?? ROLE[person.role];
              return (
                <li key={person.id} className="row">
                  <div><strong>{name}</strong>{person.you && " (you)"}<br /><small>{ROLE[person.role]} · joined {formatDate(person.joined)}</small></div>
                  <div className="actions">
                    {data.manage && person.role !== "owner" && !person.you && !agency && (
                      <button type="button" className="ghost" disabled={busy}
                        aria-label={`Make ${name} ${person.role === "agent" ? "an admin" : "sales staff"}`}
                        onClick={() => change(() => repo.setStaffRole(ws.id, person.id, person.role === "agent" ? "admin" : "agent"), "Role changed.")}>
                        {person.role === "agent" ? "Make admin" : "Make sales staff"}
                      </button>
                    )}
                    {data.manage && person.role !== "owner" && !person.you && (
                      <button type="button" className="ghost danger" disabled={busy} aria-label={`Remove ${name}`}
                        onClick={() => {
                          if (window.confirm(`Remove ${name}? They lose access straight away. Their enquiries stay with ${ws.name}.`)) {
                            change(() => repo.removeStaff(ws.id, person.id), `${name} no longer has access.`);
                          }
                        }}>Remove</button>
                    )}
                    {person.you && person.role !== "owner" && (
                      <button type="button" className="ghost danger" disabled={busy} onClick={() => {
                        if (window.confirm(`Leave ${ws.name}? You'll need a new invitation to come back.`)) {
                          void run(async () => { await repo.removeStaff(ws.id, person.id); left(); });
                        }
                      }}>Leave this business</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        {data.manage && <>
          <form className="panel stack" onSubmit={invite}>
            <h2>Invite someone</h2>
            <label>
              Their work email
              <input type="email" required maxLength={320} autoComplete="off" value={email} disabled={busy} onChange={event => setEmail(event.target.value)} />
            </label>
            <label>
              What they can do
              <select value={role} disabled={busy} onChange={event => setRole(event.target.value as "agent" | "admin")}>
                {!agency && <option value="agent">Sales staff</option>}
                <option value="admin">Admin</option>
              </select>
            </label>
            <p>{agency ? "An admin sees every client, manages the team and can export or delete a customer's data. Staff who only see chosen clients aren't available yet."
              : "Sales staff see and work every enquiry. An admin can also manage the team, and export or delete a customer's data."}</p>
            <div className="actions"><button className="primary" disabled={busy}>{busy ? "Working…" : "Create invitation"}</button></div>
            <small>Only someone who can open that email inbox can use it. It lasts 14 days.</small>
          </form>
          {data.invites.length > 0 && (
            <section className="panel stack">
              <h2>Waiting to join</h2>
              <ul className="team-list">
                {data.invites.map(item => (
                  <li key={item.id} className="row">
                    <div><strong>{item.email}</strong><br /><small>{ROLE[item.role]} · {item.expired ? "expired, invite them again" : `until ${formatDate(item.expires)}`}</small></div>
                    <button type="button" className="ghost" disabled={busy} aria-label={`Cancel the invitation for ${item.email}`}
                      onClick={() => change(() => repo.cancelInvite(ws.id, item.id), "Invitation cancelled.")}>Cancel</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>}
      </>}
    </div>
  );
}

/** Shown to someone who has been invited, wherever they land after signing in. */
export function Invitations({ items, repo, answered }: { items: Invitation[]; repo: Repo; answered: (workspaceId: string | null) => void }) {
  const { busy, error, run } = useAction();
  if (!items.length) return null;
  return (
    <section className="notice stack invitations" aria-label="Invitations">
      {error && <ErrorBox message={error} />}
      {items.map(item => (
        <div key={item.id} className="row">
          <p><strong>{item.business}</strong> has invited you to join as {item.role === "admin" ? "an admin" : "sales staff"}. Accept only if you work there.</p>
          <div className="actions">
            <button type="button" className="primary" disabled={busy} aria-label={`Join ${item.business}`}
              onClick={() => void run(async () => answered(await repo.answerInvitation(item.id, true)))}>Join</button>
            <button type="button" className="ghost" disabled={busy} aria-label={`Decline ${item.business}`}
              onClick={() => void run(async () => answered(await repo.answerInvitation(item.id, false)))}>Decline</button>
          </div>
        </div>
      ))}
    </section>
  );
}
