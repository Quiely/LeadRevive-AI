import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Repo } from "../data/repo.ts";
import type { WorkspaceSummary } from "../data/types.ts";

export interface PanelProps {
  repo: Repo;
  ws: WorkspaceSummary;
  id: string;
  revision: number;
  refresh: (message: string) => void;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export function useLoad<T>(load: () => Promise<T>, revision = 0) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    void Promise.resolve().then(load).then(
      result => {
        if (active) setData(result);
      },
      (err: unknown) => {
        if (active) setError(errorText(err));
      }
    ).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [load, revision, attempt]);

  const retry = useCallback(() => setAttempt(value => value + 1), []);
  return { data, error, loading, retry };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { busy, error, run, setError };
}

export function Brand() {
  return (
    <div className="brand">
      <svg width="33" height="33" viewBox="0 0 36 36" fill="none"
        aria-hidden="true">
        <rect width="36" height="36" rx="11" fill="currentColor" />
        <path d="M8 22h6l4-12 4 16 3-9h4"
          stroke="#142009" strokeWidth="3" strokeLinecap="round"
          strokeLinejoin="round" />
      </svg>
      <span>LeadRevive <b>AI</b></span>
    </div>
  );
}

export function ErrorBox({ message, retry }: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="error-box">
      <span>{message}</span>
      {retry && <button type="button" className="ghost" onClick={retry}>
        Try again
      </button>}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="loading" role="status">{label}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function title(value: string): string {
  const words = value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function Badge({ value }: { value: string }) {
  return <span className={`badge ${value}`}>{title(value)}</span>;
}

export function formatDate(value: string, time = false): string {
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function today(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

export function Back({ onClick }: { onClick: () => void }) {
  return <button className="back" type="button" onClick={onClick}>
    <span aria-hidden="true">←</span> Leads inbox
  </button>;
}
