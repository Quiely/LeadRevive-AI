import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Backend } from "./data/backend.ts";
import { SUPABASE } from "./config.ts";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { Brand } from "./components/UI.tsx";
import { watchForProblems } from "./data/problems.ts";
import "./styles.css";

const demo = new URLSearchParams(location.search).has("demo");
watchForProblems(window);
const root = createRoot(document.getElementById("root")!);

// `?demo` opens the in-browser demo (fictional data, no sign-in). Its database engine is large,
// so it's only downloaded when the demo is actually used.
async function openBackend(): Promise<Backend> {
  if (demo) {
    const { openLocalBackend } = await import("./data/localBackend.ts");
    return openLocalBackend();
  }
  const { openSupabaseBackend } = await import("./data/supabaseBackend.ts");
  return openSupabaseBackend(SUPABASE);
}

root.render(
  <main className="boot" role="status">
    <Brand />
    <p>{demo ? "Preparing your fictional dealership. The first visit may take a moment." : "Opening your workspace…"}</p>
    <div className="boot-track" aria-hidden="true" />
  </main>
);

openBackend()
  .then((backend) => root.render(<StrictMode><ErrorBoundary><App backend={backend} /></ErrorBoundary></StrictMode>))
  .catch(() => {
    root.render(
      <main className="boot-error" role="alert">
        <h1>LeadRevive couldn't start</h1>
        <p>{demo ? "Close any other demo tabs, check your connection and try again." :
          "Check your connection and try again. Your sign-in details stay private."}</p>
        <div className="actions inset">
          <button onClick={() => location.reload()}>Try again</button>
          {demo && <a href="./">Back to sign-in</a>}
        </div>
      </main>,
    );
  });
