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
const blankProspect = { companyNumber: null, checkedOn: null, town: null, website: null, contact: null, stage: "research",
  offer: "enquiry_check", valuePence: 0, nextAction: null, nextOn: null, lostReason: null, demoOn: null, offerOn: null,
  closedOn: null, optedOutOn: null, contacts: [] };
const prospects = [{ ...blankProspect, id: "p1", business: "Fictional Prestige", companyNumber: "01234567", checkedOn: "2026-12-20",
  town: "Exampleton", contact: "sales@example.invalid", stage: "offer", valuePence: 14900, offerOn: "2026-12-20",
  nextAction: "Ask about the offer", nextOn: "2026-12-22" }];
const session = window.ownerFixture = { verified: false, enrolled: false, reads: 0, writes: 0, refused: false,
  supportOff: false, breakSupport: false, reports: [] };
const support = {
  requests: [{ id: "r1", topic: "using", message: "How do I add a colleague?", status: "open", reply: null, createdAt: now,
    repliedAt: null, email: "buyer@example.invalid", business: "Example Motors" }],
  problems: [{ id: "p1", kind: "crash", screen: "inbox", detail: "TypeError: x is undefined", version: "abc1234", times: 3,
    firstSeen: now, lastSeen: now, fixedAt: null, fixNote: null, cameBack: 0 }],
};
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
  myInvitations: async () => [],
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
  salesPipeline: async () => {
    if (!session.verified || session.refused) throw new Error("Access refused for this fixture");
    return structuredClone({ today: "2026-12-22", prospects });
  },
  saveProspect: async (id, input) => {
    const clean = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, v === "" ? null : v]));
    if (id) Object.assign(prospects.find(p => p.id === id), clean);
    else prospects.push({ ...blankProspect, ...clean, id: "added-" + prospects.length });
  },
  logProspectContact: async (id, contact) => {
    const p = prospects.find(x => x.id === id);
    if (contact.channel === "phone" && contact.direction === "outbound") throw new Error("Please don't cold call: wait for a reply first");
    p.contacts.unshift(contact); p.stage = "contacted";
  },
  optOutProspect: async id => { Object.assign(prospects.find(p => p.id === id), { stage: "lost", optedOutOn: "2026-12-22" }); },
  deleteProspect: async id => { prospects.splice(prospects.findIndex(p => p.id === id), 1); },
  supportInbox: async () => {
    if (!session.verified || session.refused) throw new Error("Access refused for this fixture");
    if (session.supportOff) throw new Error("This part isn't switched on yet.");
    if (session.breakSupport) return { requests: null, problems: [] };
    return structuredClone(support);
  },
  deleteSupport: async id => { support.requests.splice(support.requests.findIndex(r => r.id === id), 1); },
  answerSupport: async (id, reply) => { Object.assign(support.requests.find(r => r.id === id), { status: reply ? "answered" : "closed", reply: reply || null }); },
  markProblemFixed: async (id, note) => { Object.assign(support.problems.find(p => p.id === id), { fixedAt: now, fixNote: note }); },
  reportProblem: async (...report) => { session.reports.push(report); },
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
