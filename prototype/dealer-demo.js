"use strict";
// Dealer pilot demo (TASKS T17): a scripted, fictional LeadRevive Drive pipeline for the
// 5-minute walkthrough in docs/2026-12-19-chatgpt-t16-pilot-plan.md, plus a one-click reset.
// Every person, vehicle and stock number is invented. Emails use the reserved .invalid domain.
// Open index.html?demo=drive to start every call from the same state.

function dealerDemoLeads() {
  const day = offset => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return localDate(d);
  };
  const base = { division: "Drive", phone: "", demo: true, approved: false, optedOut: false, appointment: "", followUp: "" };
  const lead = (n, fields) => ({
    ...base,
    id: `dealer-demo-${n}`,
    email: `dealer-demo-${n}@example.invalid`,
    ...fields,
  });
  return [
    // Demo step 1: the evening enquiry nobody has answered yet.
    lead(1, {
      name: "Jordan Example", status: "New", created: day(-1),
      vehicle: "Demo GT Coupé · stock DEMO-101", budget: "89500", exchange: "Yes", finance: "Yes",
      notes: "Arrived yesterday at 21:47 as a forwarded enquiry email from a car marketplace listing (fictional), after the showroom closed. No reply yet.",
    }),
    // Demo step 3: the neglected enquiry, follow-up due today, waiting in the approval queue.
    lead(2, {
      name: "Casey Sample", status: "Contacted", created: day(-9),
      vehicle: "Example Grand Tourer · stock DEMO-214", budget: "112000", exchange: "No", finance: "Unspecified",
      followUp: day(0),
      notes: "Brochure sent 9 days ago. No reply since. Follow-up due today.",
    }),
    // Where step 3 leads: a booked test drive.
    lead(3, {
      name: "Morgan Fiction", status: "Appointment", created: day(-4),
      vehicle: "Fictional Roadster · stock DEMO-087", budget: "74000", exchange: "Yes", finance: "No",
      appointment: `${day(1)}T11:00`, followUp: day(2),
      notes: "Test drive booked for tomorrow at 11:00. Part-exchange valuation to bring.",
    }),
    lead(4, {
      name: "Riley Demo", status: "Qualified", created: day(-2),
      vehicle: "Example Touring SUV · stock DEMO-330", budget: "68000", exchange: "Unspecified", finance: "Yes",
      followUp: day(1),
      notes: "Finance pre-check requested. Prefers contact after 6pm.",
    }),
    lead(5, {
      name: "Quinn Fiction", status: "New", created: day(-1),
      vehicle: "Demo GT Coupé · stock DEMO-102", budget: "", exchange: "Unspecified", finance: "Unspecified",
      notes: "Came in through a car marketplace listing (fictional). Asked if the car is still available.",
    }),
    // Demo step 4: opt-out blocking.
    lead(6, {
      name: "Taylor Placeholder", status: "Contacted", created: day(-6), optedOut: true,
      vehicle: "Example Grand Tourer · stock DEMO-215", budget: "95000", exchange: "No", finance: "No",
      notes: "Asked not to be contacted again. Opt-out recorded, so no drafts or follow-ups.",
    }),
    // Pipeline figures for demo step 5.
    lead(7, {
      name: "Drew Example", status: "Won", created: day(-12),
      vehicle: "Fictional Roadster · stock DEMO-081", budget: "71500", exchange: "Yes", finance: "Yes",
      notes: "Replied within 10 minutes; test drive the next day; sold.",
    }),
    lead(8, {
      name: "Avery Sample", status: "Lost", created: day(-15),
      vehicle: "Example Touring SUV · stock DEMO-322", budget: "64000", exchange: "No", finance: "Yes",
      notes: "Bought elsewhere. Our first reply took 2 days.",
    }),
  ];
}

function resetDealerDemo({ ask = true } = {}) {
  const hasOwnData = state.leads.some(l => !l.demo);
  if (ask && hasOwnData &&
      !confirm("Reset the dealer demo? This replaces all prototype data in this browser with the fictional Drive demo.")) {
    return false;
  }
  state = { ...fresh(), division: "Drive", tier: 1, leads: dealerDemoLeads() };
  switchWorkspace();
  save("Dealer demo ready: LeadRevive Drive · Growth, 8 fictional enquiries.");
  window.scrollTo({ top: 0 });
  return true;
}

(function setUpDealerDemo() {
  const reset = document.createElement("button");
  reset.type = "button";
  reset.id = "dealer-demo";
  reset.textContent = "Reset dealer demo";
  reset.title = "Load the fictional LeadRevive Drive walkthrough (Growth plan)";
  reset.addEventListener("click", () => resetDealerDemo());
  document.getElementById("load").before(reset);

  if (new URLSearchParams(location.search).get("demo") === "drive") resetDealerDemo({ ask: false });
})();
