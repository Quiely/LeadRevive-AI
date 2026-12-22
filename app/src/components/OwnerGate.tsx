import { useState, type ReactNode } from "react";
import type { CloudBackend } from "../data/backend.ts";
import type { Setup } from "../data/ownerAccess.ts";
import { ErrorBox, Loading, useAction, useLoad } from "./UI.tsx";
import "./OwnerGate.css";

export default function OwnerGate({ access, close, children }: {
  access: CloudBackend["ownerAccess"]; close: () => void; children: ReactNode;
}) {
  const { data, error, loading, retry } = useLoad(access.check);
  const action = useAction();
  const [setup, setSetup] = useState<Setup>();
  const [choice, setChoice] = useState("");
  const [code, setCode] = useState("");

  if (loading) return <Loading label="Checking your sign-in…" />;
  if (data?.state === "verified" && !error) return children;

  const factors = data?.state === "challenge" ? data.factors : [];
  const id = setup?.id ?? (factors.find(f => f.id === choice) ?? factors[0])?.id;

  return <section className="owner-gate panel stack" aria-labelledby="check-title">
    <div className="eyebrow">Private dashboard</div>
    <h1 id="check-title">Verify your sign-in</h1>
    {error ? <ErrorBox message={error} retry={retry} /> : <>
      {data?.state === "setup" && !setup && <>
        <p>Protect your figures with a code from an authenticator app. Keep a secure backup on a device you control.</p>
        <button disabled={action.busy} onClick={() => void action.run(async () => setSetup(await access.start()))}>
          {action.busy ? "Preparing…" : "Set up authenticator"}
        </button>
      </>}
      {setup && <>
        <p>Scan this code with your authenticator. Keep the code and key private. Verification links that app to your account.</p>
        <img width="212" height="212" alt="Authenticator setup code" src={setup.qr} />
        <details><summary>Enter key manually</summary><code>{setup.secret}</code></details>
      </>}
      {id && <form className="stack" onSubmit={event => {
        event.preventDefault();
        void action.run(async () => {
          setCode("");
          await access.verify(id, code);
          setSetup(undefined);
          retry();
        });
      }}>
        {factors.length > 1 && <label>Authenticator
          <select value={id} onChange={event => { setChoice(event.target.value); setCode(""); }} disabled={action.busy}>
            {factors.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>}
        <label>Six-digit authenticator code
          <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            pattern="[0-9]{6}" value={code} disabled={action.busy} onChange={event => setCode(event.target.value)} />
        </label>
        <button disabled={action.busy}>{action.busy ? "Checking…" : "Verify and continue"}</button>
      </form>}
      {action.error && <ErrorBox message={action.error} />}
    </>}
    <button className="ghost" disabled={action.busy} onClick={close}>Close</button>
  </section>;
}
