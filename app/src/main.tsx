import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Backend } from "./data/backend.ts";
import { SUPABASE } from "./config.ts";
import App from "./App.tsx";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);

// `?demo` opens the in-browser demo (fictional data, no sign-in). Its database engine is large,
// so it's only downloaded when the demo is actually used.
async function openBackend(): Promise<Backend> {
  if (new URLSearchParams(location.search).has("demo")) {
    const { openLocalBackend } = await import("./data/localBackend.ts");
    return openLocalBackend();
  }
  const { openSupabaseBackend } = await import("./data/supabaseBackend.ts");
  return openSupabaseBackend(SUPABASE);
}

openBackend()
  .then((backend) => root.render(<StrictMode><App backend={backend} /></StrictMode>))
  .catch((error: unknown) => {
    console.error(error);
    root.render(
      <main className="boot-error" role="alert">
        <h1>LeadRevive couldn't start</h1>
        <p>Try reloading the page. If you're using the demo, clearing this site's data in your browser settings can help.</p>
      </main>,
    );
  });
