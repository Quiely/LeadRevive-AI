// Standalone local test page. The owner's marketplace screen over a real, fictional database that the check script holds.
import { createRoot } from "react-dom/client";
import MarketOwner from "../../../app/src/components/MarketOwner.tsx";
import "../../../app/src/styles.css";
import "../../../app/src/components/OwnerDashboard.css";

const repo = { market: async (fn, args = {}) => { const { value, error } = await window.ownerCall(fn, args); if (error) throw new Error(error); return value; },
  photos: { urls: async names => Object.fromEntries(names.map(n => [n, "/favicon.svg"])), remove: async () => {} } };
createRoot(document.getElementById("root")).render(<main className="wrap owner-dashboard"><h1>Marketplace</h1><MarketOwner repo={repo} /></main>);
