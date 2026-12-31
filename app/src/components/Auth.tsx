import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { CloudBackend } from "../data/backend.ts";
import type { Repo } from "../data/repo.ts";
import type { Division, WorkspaceSummary } from "../data/types.ts";
import { Brand, Entrance, ErrorBox, useAction } from "./UI.tsx";
import "./Auth.css";

const RESEND_DELAY = 60_000;

const DIVISIONS = [
  {
    value: "drive",
    label: "Drive",
    description: "Prestige car dealers",
  },
  {
    value: "estates",
    label: "Estates",
    description: "Premium estate agents",
  },
  {
    value: "partners",
    label: "Partners",
    description: "Agencies managing client leads",
  },
] as const satisfies readonly {
  value: Division;
  label: string;
  description: string;
}[];

function useCountdown(deadline: number) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!deadline) return;

    function tick() {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) window.clearInterval(timer);
    }

    const timer = window.setInterval(tick, 1000);
    tick();

    // Recalculate after the browser has throttled a background tab.
    document.addEventListener("visibilitychange", tick);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);

  return Math.max(0, Math.min(60, Math.ceil((deadline - now) / 1000)));
}

export function CloudSignIn({ backend }: { backend: CloudBackend }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [deadline, setDeadline] = useState(0);
  const [status, setStatus] = useState("");
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const { busy, error, run, setError } = useAction();
  const seconds = useCountdown(deadline);

  useEffect(() => {
    if (busy) return;

    if (sentTo) {
      codeInput.current?.focus();
    } else {
      emailInput.current?.focus();
    }
  }, [sentTo, busy]);

  function send(address: string, resend: boolean) {
    if (busy || (resend && Date.now() < deadline)) return;

    setStatus("");
    setVerifying(false);

    void run(async () => {
      await backend.sendSignInLink(address);
      setDeadline(Date.now() + RESEND_DELAY);
      setCode("");
      setSentTo(address);
      setStatus(resend
        ? "A new sign-in link and code have been sent."
        : "Sign-in link and code sent.");
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const address = email.trim();

    if (!address) {
      setError("Enter your email address.");
      emailInput.current?.focus();
      return;
    }

    send(address, false);
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy || !sentTo) return;

    setStatus("");

    // Supabase's code length is a project setting (this project sends 8 digits), so accept 6-10.
    if (!/^[0-9]{6,10}$/.test(code.replace(/\s+/g, ""))) {
      setError("Enter the code from the email (numbers only).");
      codeInput.current?.focus();
      return;
    }

    setVerifying(true);

    void run(async () => {
      await backend.verifyCode(sentTo, code);
    });
  }

  function changeEmail() {
    setError("");
    setStatus("");
    setSentTo("");
    setEmail("");
    setCode("");
    setVerifying(false);
    setDeadline(0);
  }

  return (
    <Entrance>
      <section className="panel stack auth-panel"
        aria-labelledby="auth-heading">
        {sentTo ? (
          <>
            <div className="auth-intro">
              <div className="auth-mail" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" strokeWidth="1.7"
                  strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="3" />
                  <path d="m4 7 8 6 8-6" />
                </svg>
              </div>
              <h1 id="auth-heading">
                Check your inbox
              </h1>
              <p>We've emailed a one-time sign-in link and code to</p>
              <strong className="auth-address">{sentTo}</strong>
              <p id="auth-code-hint">
                Click the link on this computer, or type the code from the email (handy if you read it on your phone).
              </p>
            </div>
            <div className="notice auth-hint">
              Can't find the email? Check your spam or junk folder.
            </div>
          </>
        ) : (
          <div className="auth-intro">
            <p className="eyebrow">Your workspace</p>
            <h1 id="auth-heading">
              Sign in
            </h1>
            <p>Use your work email to receive a one-time link and a code.</p>
          </div>
        )}

        {error && (
          <div id="auth-error">
            <ErrorBox message={error} />
          </div>
        )}

        <div className="auth-status" role="status"
          aria-live="polite" aria-atomic="true">
          {busy
            ? verifying
              ? "Checking your code…"
              : "Sending your sign-in link and code…"
            : status}
        </div>

        {sentTo ? (
          <>
            <form className="auth-form" onSubmit={submitCode}
              aria-busy={busy} noValidate>
              <div className="auth-field">
                <label htmlFor="auth-code">
                  Or enter the code from the email
                </label>
                <input id="auth-code" ref={codeInput}
                  name="code" type="text"
                  inputMode="numeric" autoComplete="one-time-code"
                  pattern="[0-9 ]{6,12}" maxLength={12}
                  required spellCheck={false}
                  value={code} disabled={busy}
                  aria-describedby={error
                    ? "auth-code-hint auth-error"
                    : "auth-code-hint"}
                  onChange={event => {
                    setCode(event.target.value);
                    if (error) setError("");
                  }} />
              </div>
              <button className="primary auth-submit" type="submit"
                disabled={busy}>
                {busy && verifying ? "Checking…" : "Sign in with code"}
              </button>
            </form>

            <div className="auth-actions">
              <button className="ghost auth-submit" type="button"
                disabled={busy || seconds > 0}
                onClick={() => send(sentTo, true)}>
                {busy && !verifying ? "Sending…" : seconds > 0
                  ? `Resend in ${seconds}s`
                  : "Resend"}
              </button>
              <span className="sr-only" aria-live="polite">
                {!busy && seconds === 0
                  ? "You can now resend the sign-in link and code."
                  : ""}
              </span>
              <button className="ghost auth-submit" type="button"
                disabled={busy} onClick={changeEmail}>
                Use a different email
              </button>
            </div>
          </>
        ) : (
          <form className="auth-form" onSubmit={submit}
            aria-busy={busy}>
            <div className="auth-field">
              <label htmlFor="auth-email">Email address</label>
              <input id="auth-email" ref={emailInput}
                name="email" type="email" autoComplete="email"
                autoCapitalize="none" spellCheck={false}
                inputMode="email" required
                placeholder="you@yourbusiness.co.uk"
                aria-describedby="auth-password-note"
                value={email} disabled={busy}
                onChange={event => {
                  setEmail(event.target.value);
                  if (error) setError("");
                }} />
            </div>
            <button className="primary auth-submit" type="submit"
              disabled={busy}>
              {busy ? "Sending…" : "Email me a sign-in link"}
            </button>
            <small id="auth-password-note" className="auth-note">
              Early access uses fictional enquiries only.
            </small>
          </form>
        )}

        <div className="divider auth-footer">
          <a href="?demo" className="auth-demo-link"
            onClick={event => {
              if (event.ctrlKey || event.metaKey ||
                event.shiftKey || event.altKey) return;
              event.preventDefault();
              window.location.search = "?demo";
            }}>
            Explore the fictional dealership →
          </a>
        </div>
      </section>
    </Entrance>
  );
}

interface BusinessSetupProps {
  repo: Repo;
  email: string | null;
  /** Shown first, so someone joining a colleague doesn't create a second business by mistake. */
  invitations?: ReactNode;
  onCreated: (workspace: WorkspaceSummary) => void;
  onSignOut: () => void;
  signingOut: boolean;
  signOutError: string;
}

export function BusinessSetup({
  repo, email, invitations, onCreated, onSignOut, signingOut, signOutError,
}: BusinessSetupProps) {
  const [name, setName] = useState("");
  const [division, setDivision] = useState<Division | "">("");
  const [nameError, setNameError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const { busy, error, run, setError } = useAction();
  const disabled = busy || signingOut;

  useEffect(() => {
    heading.current?.focus();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (disabled) return;

    const businessName = name.trim();
    const chosenDivision = division;

    if (!businessName || businessName.length > 200) {
      setNameError(!businessName
        ? "Enter your business name."
        : "Your business name must be 200 characters or fewer.");
      nameInput.current?.focus();
      return;
    }

    if (!chosenDivision) {
      setError("Choose a division for your business.");
      document.getElementById("division-drive")?.focus();
      return;
    }

    void run(async () => {
      const workspace = await repo.createWorkspace(
        businessName, chosenDivision
      );
      onCreated(workspace);
    });
  }

  return (
    <main className="signin auth-page auth-setup">
      <Brand />
      <section className="panel stack auth-panel"
        aria-labelledby="setup-heading">
        <div className="auth-intro">
          <p className="eyebrow">First-time setup</p>
          <h1 id="setup-heading" ref={heading} tabIndex={-1}>
            Set up your business
          </h1>
          <p>Tell us about your business to personalise your workspace.</p>
        </div>

        {invitations}
        {error && <ErrorBox message={error} />}

        <form className="auth-form" onSubmit={submit}
          aria-busy={busy}>
          <div className="auth-field">
            <label htmlFor="business-name">Business name</label>
            <input id="business-name" ref={nameInput}
              name="businessName" type="text"
              autoComplete="organization"
              required maxLength={200} disabled={disabled}
              value={name} placeholder="Your business name"
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "business-name-error" : undefined}
              onChange={event => {
                setName(event.target.value);
                if (nameError) setNameError("");
                if (error) setError("");
              }} />
            {nameError && (
              <div id="business-name-error">
                <ErrorBox message={nameError} />
              </div>
            )}
          </div>

          <fieldset className="auth-divisions" disabled={disabled}>
            <legend>Choose your division</legend>
            <div className="auth-card-list">
              {DIVISIONS.map(option => (
                <label key={option.value}
                  className={`auth-card${
                    division === option.value ? " is-selected" : ""
                  }`}>
                  <input id={`division-${option.value}`}
                    type="radio" name="division"
                    value={option.value} required
                    checked={division === option.value}
                    onChange={() => {
                      setDivision(option.value);
                      if (error) setError("");
                    }} />
                  <span className="auth-card-copy">
                    <strong>{option.label}</strong>
                    <small>{option.description}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="notice auth-hint" role="note">
            You'll start on the Essential plan. Nothing is charged during the pilot.
          </div>

          <button type="submit" className="primary auth-submit"
            disabled={disabled}>
            {busy ? "Creating your workspace…" : "Create workspace"}
          </button>

          <div className="sr-only" role="status" aria-live="polite">
            {busy ? "Creating your workspace…" : ""}
          </div>
        </form>

        {signOutError && <ErrorBox message={signOutError} />}

        <div className="divider auth-setup-account">
          {email && (
            <small className="auth-account">
              Signed in as {email}
            </small>
          )}
          <button type="button" className="ghost"
            disabled={disabled} onClick={onSignOut}>
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </section>
    </main>
  );
}
