import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { openLocalBackend } from "./data/localBackend.ts";
import App from "./App.tsx";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);

openLocalBackend()
  .then((backend) => root.render(<StrictMode><App backend={backend} /></StrictMode>))
  .catch((error: unknown) => {
    console.error(error);
    root.render(
      <main className="boot-error" role="alert">
        <h1>LeadRevive couldn't start</h1>
        <p>The local demo database failed to open. Try reloading, or clear this site's data in your browser settings.</p>
      </main>,
    );
  });
