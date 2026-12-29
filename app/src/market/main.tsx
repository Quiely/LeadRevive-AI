import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Backend } from "../data/backend.ts";
import { SUPABASE } from "../config.ts";
import { ErrorBoundary } from "../components/ErrorBoundary.tsx";
import { errorText } from "../components/UI.tsx";
import type { MarketCall } from "./api.ts";
import { Market, type Session } from "./Market.tsx";
import "./market.css";

const demo = new URLSearchParams(location.search).has("demo");
const root = createRoot(document.getElementById("root")!);
const KEY = "leadrevive.market.user";

async function open(): Promise<Backend> {
  if (demo) return (await import("../data/localBackend.ts")).openLocalBackend();
  return (await import("../data/supabaseBackend.ts")).openSupabaseBackend(SUPABASE);
}

function DemoMarket({ backend }: { backend: Extract<Backend, { mode: "local" }> }) {
  const [user, setUser] = useState<string | null>(() => { try { return sessionStorage.getItem(KEY); } catch { return null; } });
  const [call, setCall] = useState<MarketCall>(() => backend.market(user));
  const photos = useMemo(() => backend.photos(user), [backend, user]);
  const change = (id: string | null) => {
    try { if (id) sessionStorage.setItem(KEY, id); else sessionStorage.removeItem(KEY); } catch { /* The demo still works without storage. */ }
    setUser(id);
    setCall(() => backend.market(id));
  };
  const session: Session = { demo: true, user, call, photos, signIn: change, signOut: () => change(null), reset: () => backend.resetDemo() };
  return <Market key={user ?? "visitor"} session={session} />;
}

function LiveMarket({ backend }: { backend: Extract<Backend, { mode: "supabase" }> }) {
  const [user, setUser] = useState<string | null>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const stop = backend.onAuthChange(repo => { if (active) setUser(repo?.userId ?? null); });
    backend.currentRepo().then(repo => { if (active) setUser(current => current ?? repo?.userId ?? null); }, err => { if (active) setError(errorText(err)); });
    return () => { active = false; stop(); };
  }, [backend]);
  const [call] = useState<MarketCall>(() => backend.market()), [photos] = useState(() => backend.photos());
  if (error) return <main className="market-boot" role="alert"><h1>We couldn't check your sign-in</h1><p>{error}</p></main>;
  if (user === undefined) return <main className="market-boot" role="status"><p>Opening the marketplace…</p></main>;
  const session: Session = { demo: false, user, call, photos, sendLink: backend.sendSignInLink, verify: backend.verifyCode, signOut: () => void backend.signOut() };
  return <Market key={user ?? "visitor"} session={session} />;
}

root.render(<main className="market-boot" role="status"><p>{demo ? "Setting out fictional listings. The first visit takes a few seconds." : "Opening the marketplace…"}</p></main>);
open().then(
  backend => root.render(<StrictMode><ErrorBoundary>{backend.mode === "local" ? <DemoMarket backend={backend} /> : <LiveMarket backend={backend} />}</ErrorBoundary></StrictMode>),
  () => root.render(<main className="market-boot" role="alert"><h1>The marketplace couldn't start</h1><p>Check your connection and try again.</p><button type="button" onClick={() => location.reload()}>Try again</button></main>),
);
