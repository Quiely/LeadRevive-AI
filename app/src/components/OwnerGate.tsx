import { useEffect, useState, type ReactNode } from "react";
import type { CloudBackend } from "../data/backend.ts";
import type { Setup } from "../data/ownerAccess.ts";
import { ErrorBox, Loading, useAction, useLoad } from "./UI.tsx";
import "./OwnerGate.css";

type Props = {
  access: CloudBackend["ownerAccess"]; close: () => void; children: ReactNode;
};

// Unmount private figures when the tab is left. Resuming mounts a new gate,
// so neither the old assurance result nor an in-flight read can show old data.
// Keep an unfinished enrolment intact while the user opens their authenticator.
export default function OwnerGate(props: Props) {
  const [paused, setPaused] = useState(false);
  if (paused) return <section className="owner-gate panel stack">
    <p className="eyebrow">Private dashboard</p>
    <h1>Figures hidden</h1>
    <p>Resume to check your session and load current figures.</p>
    <button onClick={() => setPaused(false)}>Resume dashboard</button>
    <button className="ghost" onClick={props.close}>Close</button>
  </section>;
  return <Verification {...props} pause={() => setPaused(true)} />;
}

function Verification({ access, close, children, pause }: Props & { pause: () => void }) {
  const { data, error, loading, retry } = useLoad(access.check);
  const action = useAction();
  const [setup, setSetup] = useState<Setup>();
  const [choice, setChoice] = useState("");
  const [code, setCode] = useState("");

  const verified = data?.state === "verified" && !error && !loading;
  useEffect(() => {
    if (!verified) return;
    const visibility = () => { if (document.hidden) pause(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pause);
    visibility();
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pause);
    };
  }, [verified, pause]);

  if (loading) return <Loading label="Checking your sign-in…" />;
  if (verified) return document.hidden ? null : children;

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
