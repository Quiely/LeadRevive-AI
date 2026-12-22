// Standalone local test entry point. Never imported by the shipped app.
// All reads and edits are in memory. No provider, keys or sign-in tokens.
import { createRoot } from "react-dom/client";
import App from "../../../app/src/App.tsx";
import { ownerAccess } from "../../../app/src/data/ownerAccess.ts";
import "../../../app/src/styles.css";

const now = "2026-12-22T08:00:00Z";
const sample = {
  division: "drive", tier: "essential", enquiryLimit: 100, enquiries30d: 16,
  listPence: 29900, team: 2, enquiries: 21, isTest: false,
  createdAt: "2026-10-01T09:00:00Z", lastActive: now, draftedThisMonth: 12,
};
const businesses = [
  { ...sample, id: "sample-a", name: "Example Motors", subscription: "active", draftedThisMonth: 82 },
  { ...sample, id: "sample-b", name: "Fictional Garage", subscription: "trialing" },
  { ...sample, id: "sample-c", name: "Excluded Test", subscription: null, isTest: true },
];
const session = window.ownerFixture = { verified: false, enrolled: false, reads: 0, writes: 0, refused: false };
const access = ownerAccess({
  getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: session.verified ? "aal2" : "aal1" } }),
  listFactors: async () => {
    const totp = session.enrolled ? [{ id: "fiction", status: "verified" }] : [];
    return { data: { all: totp, totp } };
  },
  enroll: async () => ({ data: { id: "fiction", totp: {
    qr_code: "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'),
    secret: "fictional setup text",
  } } }),
  challengeAndVerify: async ({ code }) => {
    if (code !== "012345") return { error: { message: "internal test detail" } };
    session.verified = session.enrolled = true;
    return { error: null };
  },
});

const repo = {
  userId: "fictional-owner",
  mode: "supabase",
  isPlatformOwner: async () => !location.search.includes("nonowner"),
  listWorkspaces: async () => [],
  ownerDashboard: async () => {
    session.reads++;
    if (session.refused || !session.verified) throw new Error("Access refused for this fixture");
    const current = businesses.filter(b => !b.isTest);
    const active = current.filter(b => b.subscription === "active").length;
    return {
      producedAt: now, databaseBytes: 37000000, businesses: structuredClone(businesses),
      totals: {
        dealers: current.length, active7d: current.length, paying: active, payingPence: active * 29900,
        trialing: current.filter(b => b.subscription === "trialing").length,
        newThisMonth: 0, pastDue: 0, enquiries30d: current.length * 16, listPence: current.length * 29900,
      },
      byPlan: [{ division: "drive", tier: "essential", dealers: current.length }],
      months: ["07", "08", "09", "10", "11", "12"].map(m => ({
        month: "2026-" + m, joined: m === "10" ? current.length : 0,
      })),
    };
  },
  setTestBusiness: async (id, value) => {
    if (!session.verified || session.refused) throw new Error("Access refused for this fixture");
    session.writes++;
    businesses.find(b => b.id === id).isTest = value;
  },
};
createRoot(document.getElementById("root")).render(<App backend={{
  mode: "supabase", ownerAccess: access, currentRepo: async () => repo,
  currentEmail: async () => "owner@example.invalid", onAuthChange: () => () => {}, signOut: async () => {},
}} />);
