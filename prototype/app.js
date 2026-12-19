"use strict";

const $ = id => document.getElementById(id);
const KEY = "leadrevive-v7-local";
const STATUSES = ["New", "Contacted", "Qualified", "Appointment", "Won", "Lost"];

const DIVISIONS = {
  Drive: {
    description: "Luxury and prestige car dealers",
    fields: [
      ["vehicle", "Vehicle of interest", "text", true],
      ["budget", "Budget (£)", "number"],
      ["exchange", "Part-exchange", ["Unspecified", "Yes", "No"]],
      ["finance", "Finance interest", ["Unspecified", "Yes", "No"]]
    ],
    pro: [
      ["specification", "Preferred specification", "text"],
      ["delivery", "Target delivery date", "date"]
    ],
    template: "Hi {name},\n\nThank you for your enquiry about {interest}. Would you like to discuss availability, specifications or arranging a viewing?\n\nKind regards,\n{team}"
  },
  Estates: {
    description: "Premium estate agents and developers",
    fields: [
      ["property", "Property or area", "text", true],
      ["intent", "Enquiry type", ["Buy", "Sell", "Let"], true],
      ["budget", "Budget (£)", "number"],
      ["valuation", "Valuation request", ["Unspecified", "Yes", "No"]]
    ],
    pro: [
      ["position", "Buying position", ["Unspecified", "Cash buyer", "Mortgage agreed", "Chain dependent", "Other"]],
      ["bedrooms", "Minimum bedrooms", "number"]
    ],
    template: "Hi {name},\n\nThank you for getting in touch about {interest}. Could you share your preferred timescale and any particular requirements so we can discuss the next step?\n\nKind regards,\n{team}"
  },
  Partners: {
    description: "Marketing agencies and lead-generation firms",
    fields: [
      ["client", "Client account", "text", true],
      ["campaign", "Campaign or source", "text", true]
    ],
    pro: [
      ["manager", "Account manager", "text"],
      ["routing", "Lead routing instructions", "text"]
    ],
    template: "Hi {name},\n\nThank you for your interest in {interest}. What would you like to explore, and when would be a convenient time to discuss it?\n\nKind regards,\n{team}"
  }
};

const TIERS = [
  {
    name: "Essential", price: 299, limit: 100, clients: 5,
    features: [
      "Enquiry dashboard", "Lead capture", "AI response drafts",
      "Lead status tracking", "Basic reports", "CSV export"
    ]
  },
  {
    name: "Growth", price: 599, limit: 300, clients: 15,
    features: [
      "Lead prioritisation", "Automated follow-ups (approval queue only)",
      "Appointment scheduling", "Advanced reports", "Custom templates"
    ]
  },
  {
    name: "Pro", price: 999, limit: 750, clients: 40,
    features: [
      "Advanced AI workflows", "Custom automation", "Premium integrations",
      "Advanced analytics", "Priority support", "Report branding"
    ]
  }
];

const SCHEDULE = [
  ["appointment", "Appointment date and time", "datetime-local"],
  ["followUp", "Follow-up date", "date"]
];

const fresh = () => ({
  division: "Drive", tier: 0, leads: [], templates: {}, brands: {}
});

function readState() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data && Object.hasOwn(DIVISIONS, data.division) &&
        [0, 1, 2].includes(data.tier) && Array.isArray(data.leads) &&
        data.leads.every(l => l && typeof l.name === "string" &&
          typeof l.email === "string" && typeof l.created === "string" &&
          Object.hasOwn(DIVISIONS, l.division) && STATUSES.includes(l.status))) {
      return {
        ...fresh(), ...data,
        templates: data.templates || {}, brands: data.brands || {}
      };
    }
  } catch {
    return fresh();
  }
  return fresh();
}

let state = readState();
let toastTimer;
let activeDraft = null;

const division = () => DIVISIONS[state.division];
const plan = () => TIERS[state.tier];
const growth = () => state.tier >= 1;
const pro = () => state.tier === 2;
const partners = () => state.division === "Partners";
const branded = () => pro() || (partners() && growth());
const leads = () => state.leads.filter(l => l.division === state.division);
const interest = l => l.vehicle || l.property || l.campaign || "your enquiry";
const normalise = value => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
const accounts = () => new Map(leads().map(l => [normalise(l.client), l.client]));
const openLead = l => !["Won", "Lost"].includes(l.status);
const pad = n => String(n).padStart(2, "0");

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const monthCount = () => leads().filter(l =>
  l.created.slice(0, 7) === localDate().slice(0, 7)).length;
const paused = () => monthCount() > plan().limit;

function tell(message) {
  clearTimeout(toastTimer);
  $("message").textContent = message;
  toastTimer = setTimeout(() => { $("message").textContent = ""; }, 5500);
}

function save(message = "") {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    if (message) tell(message);
  } catch {
    tell("Storage unavailable or full. Changes are in memory only. Export before closing.");
  }
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(label, handler, className = "ghost") {
  const b = node("button", label, className);
  b.type = "button";
  b.addEventListener("click", handler);
  return b;
}

function option(value, label = value) {
  const item = node("option", label);
  item.value = value;
  return item;
}

function fields() {
  return [
    ...division().fields,
    ...(growth() ? SCHEDULE : []),
    ...(pro() ? division().pro : [])
  ];
}

function buildMemberships() {
  $("divisions").replaceChildren();
  $("tiers").replaceChildren();

  for (const [name, config] of Object.entries(DIVISIONS)) {
    const label = node("label", undefined, "choice");
    const input = node("input");
    input.type = "radio";
    input.name = "division";
    input.value = name;
    input.checked = state.division === name;
    input.addEventListener("change", () => {
      state.division = name;
      switchWorkspace();
      document.querySelector('input[name="division"]:checked').focus();
    });
    label.append(input, node("strong", `LeadRevive ${name}`), node("small", config.description));
    $("divisions").append(label);
  }

  TIERS.forEach((tier, index) => {
    const label = node("label", undefined, "choice");
    const input = node("input");
    input.type = "radio";
    input.name = "tier";
    input.value = index;
    input.checked = state.tier === index;
    input.addEventListener("change", () => {
      state.tier = index;
      switchWorkspace();
      document.querySelector('input[name="tier"]:checked').focus();
    });
    const price = node("span", `£${tier.price}`, "price");
    price.append(node("small", " / month"));
    label.append(input, node("strong", tier.name), price,
      node("small", `${tier.limit} enquiries per month`));
    if (partners()) label.append(node("small", `Up to ${tier.clients} client accounts`));
    $("tiers").append(label);
  });

  const features = TIERS.slice(0, state.tier + 1).flatMap(t => t.features);
  if (partners()) {
    features.push(`Multi-client workspace (${plan().clients} clients)`);
    if (state.tier === 1) features.push("Report branding");
    if (pro()) features.push("Full white-label");
  }
  $("benefit-title").textContent = `LeadRevive ${state.division} · ${plan().name} includes`;
  $("features").replaceChildren(...features.map(f => node("li", f)));
}

function buildForm() {
  const container = $("special-fields");
  container.replaceChildren();
  for (const [key, title, type, required] of fields()) {
    const label = node("label", title + (required ? " *" : ""));
    const input = node(Array.isArray(type) ? "select" : "input");
    input.name = key;
    input.required = Boolean(required);
    if (Array.isArray(type)) {
      type.forEach(value => input.append(option(value)));
    } else {
      input.type = type;
      if (type === "text") input.maxLength = 150;
      if (type === "number") {
        input.min = 0;
        input.step = key === "budget" ? "0.01" : "1";
      }
    }
    if (key === "client") {
      const list = node("datalist");
      list.id = "clients";
      input.setAttribute("list", list.id);
      label.append(list);
    }
    label.append(input);
    container.append(label);
  }
  syncOptOut();
}

function syncOptOut() {
  const form = $("capture-form").elements;
  if (form.followUp) {
    form.followUp.disabled = form.optedOut.checked;
    if (form.optedOut.checked) form.followUp.value = "";
  }
}

function switchWorkspace() {
  $("capture-form").reset();
  $("search").value = "";
  $("filter").value = "";
  $("account-filter").replaceChildren();
  save();
  buildMemberships();
  buildForm();
  $("template").value = state.templates[state.division] ?? division().template;
  $("report-brand").value = state.brands[state.division] || "";
  render();
}

function renderUsage() {
  const count = monthCount();
  const limit = plan().limit;
  const warning = count >= limit * .8;
  $("usage-value").textContent = `${count} / ${limit}`;
  $("meter").max = limit;
  $("meter").value = Math.min(count, limit);
  $("meter").setAttribute("aria-valuetext", `${count} of ${limit} enquiries`);
  const card = $("meter").closest("article");
  card.classList.toggle("warning", warning);
  card.classList.toggle("paused", paused());
  $("usage-note").className = paused() ? "error" : warning ? "warn" : "";
  $("usage-note").textContent = paused()
    ? "AI processing paused. Enquiries are still captured."
    : count === limit
      ? "Allowance reached. The next enquiry pauses AI processing."
      : warning
        ? `Usage warning · ${limit - count} enquiries remaining.`
        : `${limit - count} remaining this month.`;
  $("capture-note").textContent = paused()
    ? "AI processing paused. You can still save enquiries."
    : "Only enter fictional information.";

  const all = leads();
  $("new-count").textContent = all.filter(l => l.status === "New").length;
  $("open-count").textContent = all.filter(openLead).length;
  if (partners()) {
    $("extra-label").textContent = "Client accounts";
    $("extra-value").textContent = `${accounts().size} / ${plan().clients}`;
    $("extra-note").textContent = accounts().size >= plan().clients
      ? "Existing accounts only" : "Across this workspace";
  } else {
    $("extra-label").textContent = growth() ? "Appointments" : "Qualified";
    $("extra-value").textContent = all.filter(l => growth()
      ? l.appointment && openLead(l) : l.status === "Qualified").length;
    $("extra-note").textContent = growth() ? "Scheduled on open leads" : "Current status";
  }
}

function reportRows() {
  const all = leads();
  const rows = STATUSES.map(status => [status, all.filter(l => l.status === status).length]);
  if (growth()) {
    rows.push(["Opted out", all.filter(l => l.optedOut).length],
      ["Due for review", all.filter(due).length],
      ["Scheduled appointments", all.filter(l => l.appointment && openLead(l)).length]);
  }
  if (pro()) {
    const closed = all.filter(l => !openLead(l)).length;
    const won = all.filter(l => l.status === "Won").length;
    rows.push(["Closed opportunities", closed],
      ["Won share of closed", closed ? `${(100 * won / closed).toFixed(1)}%` : "—"]);
  }
  return rows;
}

function reportName() {
  const brand = branded() && (state.brands[state.division] || "").trim();
  const slug = (brand || `LeadRevive-${state.division}`)
    .replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${slug || "Workspace"}-report-${localDate()}.csv`;
}

function renderReports() {
  $("report-title").textContent = growth() ? "Advanced reports" : "Basic reports";
  $("report-body").replaceChildren();
  $("analytics").hidden = !pro();
  $("analytics").replaceChildren();
  const advanced = node("div", undefined, "report-grid");
  if (pro()) $("analytics").append(node("h3", "Advanced analytics"), advanced);
  reportRows().forEach(([title, count], index) => {
    const item = node("div");
    item.append(node("small", title), node("strong", String(count)));
    (index >= 9 ? advanced : $("report-body")).append(item);
  });
  $("branding").hidden = !branded();
  $("filename").textContent = reportName();
}

function due(l) {
  return growth() && openLead(l) && !l.optedOut && l.followUp &&
    l.followUp <= localDate() && !l.approved;
}

function priority(l) {
  if (l.optedOut || !openLead(l)) return "";
  if (due(l)) return "Follow-up due";
  if (l.status === "Qualified" || l.appointment) return "High priority";
  return "Standard priority";
}

function renderQueue() {
  $("queue").hidden = !growth();
  $("queue-items").replaceChildren();
  if (!growth()) return;
  if (paused()) {
    $("queue-items").append(node("p", "AI processing paused. Drafts are unavailable.", "warn"));
    return;
  }
  const pending = leads().filter(due).sort((a, b) => a.followUp.localeCompare(b.followUp));
  if (!pending.length) {
    $("queue-items").append(node("p", "No follow-ups awaiting approval."));
    return;
  }
  for (const lead of pending) {
    const row = node("div", undefined, "row queue-row");
    const info = node("div");
    info.append(node("strong", lead.name),
      node("p", `${lead.followUp} · ${interest(lead)}`),
      node("small", "Template draft, no real AI yet"));
    const preview = node("details");
    preview.append(node("summary", "Preview draft"), node("p", draftText(lead, true)));
    info.append(preview);
    row.append(info, button("Review draft", () => openDraft(lead, true)));
    $("queue-items").append(row);
  }
}

function renderAccounts() {
  $("account-filter-wrap").hidden = !partners();
  if (!partners()) return;
  const filter = $("account-filter");
  const previous = filter.value;
  filter.replaceChildren(option("", "All clients"));
  $("clients").replaceChildren();
  for (const [key, name] of accounts()) {
    filter.append(option(key, name));
    $("clients").append(option(name));
  }
  if (accounts().has(previous)) filter.value = previous;
}

function renderLeads() {
  const query = normalise($("search").value);
  const status = $("filter").value;
  const client = $("account-filter").value;
  const visible = leads().filter(l =>
    (!query || normalise([l.name, l.email, interest(l), l.client].join(" ")).includes(query)) &&
    (!status || l.status === status) &&
    (!partners() || !client || normalise(l.client) === client)
  );
  if (growth()) {
    const rank = l => due(l) ? 0 : priority(l) === "High priority" ? 1 : 2;
    visible.sort((a, b) => rank(a) - rank(b));
  }
  $("list-count").textContent = `(${visible.length})`;
  $("leads").replaceChildren();
  if (!visible.length) {
    $("leads").append(node("p", leads().length
      ? "No enquiries match these filters."
      : "Your pipeline is empty. Add an enquiry or load fictional demo data.", "empty"));
    return;
  }

  for (const lead of visible) {
    const card = node("article", undefined, "lead");
    const row = node("div", undefined, "row");
    const identity = node("div", undefined, "identity");
    identity.append(node("h3", lead.name), node("p", interest(lead)),
      node("small", `${lead.email} · ${lead.created}`));
    const tags = node("div");
    if (lead.demo) tags.append(node("span", "Fictional demo", "tag"));
    if (partners()) tags.append(node("span", lead.client, "tag"));
    if (lead.optedOut) tags.append(node("span", "Opted out", "tag opted"));
    if (growth() && priority(lead)) tags.append(node("span", priority(lead), "tag"));
    if (growth() && lead.approved && !lead.optedOut) {
      tags.append(node("span", "Follow-up approved locally", "tag"));
    }
    identity.append(tags);

    const statusLabel = node("label", "Status");
    const select = node("select");
    select.setAttribute("aria-label", `Status for ${lead.name}`);
    STATUSES.forEach(s => select.append(option(s)));
    select.value = lead.status;
    select.addEventListener("change", () => {
      lead.status = select.value;
      save("Status updated.");
      render();
      const replacement = Array.from($("leads").querySelectorAll("select"))
        .find(s => s.dataset.lead === lead.id);
      (replacement || $("filter")).focus();
    });
    select.dataset.lead = lead.id;
    statusLabel.append(select);

    const actions = node("div", undefined, "actions");
    const draftButton = button("Draft response", () => openDraft(lead, false), "");
    draftButton.disabled = lead.optedOut || paused();
    if (draftButton.disabled) {
      draftButton.textContent = lead.optedOut ? "Contact blocked" : "AI processing paused";
    }
    actions.append(draftButton);
    if (!lead.optedOut) {
      actions.append(button("Mark opted out", () => {
        if (!confirm(`Block drafts and follow-ups for ${lead.name}?`)) return;
        for (const item of state.leads) {
          if (normalise(item.email) === normalise(lead.email)) {
            item.optedOut = true;
            item.followUp = "";
            item.approved = false;
            delete item.approvedText;
          }
        }
        save("Contact blocked for this email across all divisions.");
        render();
      }, "ghost danger"));
    }
    row.append(identity, statusLabel, actions);
    card.append(row);

    const details = node("details");
    details.append(node("summary", "Enquiry details"));
    const dl = node("dl");
    const info = [["phone", "Phone"], ...fields(), ["notes", "Notes"]];
    for (const [key, title] of info) {
      if (lead[key]) dl.append(node("dt", title), node("dd", lead[key]));
    }
    if (growth() && lead.approvedText && !lead.optedOut) {
      dl.append(node("dt", "Approved template draft"), node("dd", lead.approvedText));
    }
    details.append(dl);
    if (growth()) {
      const schedule = node("div", undefined, "form-grid");
      for (const [key, title, type] of SCHEDULE) {
        const label = node("label", title);
        const input = node("input");
        input.type = type;
        input.value = lead[key] || "";
        input.disabled = key === "followUp" && lead.optedOut;
        input.addEventListener("change", () => {
          lead[key] = input.value;
          if (key === "followUp") {
            lead.approved = false;
            delete lead.approvedText;
          }
          save("Schedule updated.");
          renderUsage();
          renderQueue();
          renderReports();
        });
        label.append(input);
        schedule.append(label);
      }
      details.append(schedule);
      details.addEventListener("toggle", () => {
        if (!details.open && card.isConnected) renderLeads();
      });
    }
    card.append(details);
    $("leads").append(card);
  }
}

function render() {
  $("workspace").textContent = `LeadRevive ${state.division} · ${plan().name}`;
  $("templates").hidden = !growth();
  renderUsage();
  renderAccounts();
  renderReports();
  renderQueue();
  renderLeads();
}

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function suppressed(email) {
  return state.leads.some(l => l.optedOut && normalise(l.email) === normalise(email));
}

$("capture-form").addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(data)) data[key] = data[key].trim();
  for (const input of form.querySelectorAll("[required]")) {
    if (!input.value.trim()) {
      input.focus();
      tell("Please complete the required fields.");
      return;
    }
  }

  if (partners()) {
    const existing = accounts();
    const key = normalise(data.client);
    if (!existing.has(key) && existing.size >= plan().clients) {
      tell(`Client limit reached. Choose an existing account or a higher membership.`);
      form.elements.client.focus();
      return;
    }
    data.client = existing.get(key) || data.client;
  }

  const optedOut = form.elements.optedOut.checked || suppressed(data.email);
  if (optedOut) {
    data.followUp = "";
    for (const lead of state.leads) {
      if (normalise(lead.email) === normalise(data.email)) {
        lead.optedOut = true;
        lead.followUp = "";
        lead.approved = false;
        delete lead.approvedText;
      }
    }
  }
  state.leads.unshift({
    ...data, id: createId(), division: state.division, created: localDate(),
    status: "New", optedOut, approved: false
  });
  form.reset();
  syncOptOut();
  $("filter").value = "";
  $("search").value = "";
  $("account-filter").value = "";
  save(optedOut ? "Enquiry saved. Contact blocked." :
    paused() ? "Enquiry saved. AI processing paused." : "Enquiry saved.");
  render();
});

$("capture-form").elements.optedOut.addEventListener("change", syncOptOut);

function draftText(lead, followUp) {
  const config = DIVISIONS[lead.division];
  const template = followUp
    ? "Hi {name},\n\nI wanted to follow up on your enquiry about {interest}. Would you still like to discuss this? Please let me know what would suit you.\n\nKind regards,\n{team}"
    : (growth() && state.templates[lead.division]?.trim()) || config.template;
  const values = {
    name: lead.name,
    interest: interest(lead),
    team: lead.client || (branded() && state.brands[lead.division]?.trim()) ||
      `LeadRevive ${lead.division}`
  };
  return template.replace(/\{(name|interest|team)\}/g, (_, key) => values[key]) +
    "\n\nIf you would prefer not to hear from us again, please reply STOP.";
}

function canDraft(lead) {
  return lead && state.leads.includes(lead) && !lead.optedOut &&
    !suppressed(lead.email) && !paused() && lead.division === state.division;
}

function openDraft(lead, followUp) {
  if (!canDraft(lead) || (followUp && !due(lead))) return;
  activeDraft = { lead, followUp };
  $("draft-title").textContent = followUp ? "Review follow-up" : "Response draft";
  $("recipient").textContent = `${lead.name} · ${lead.email}`;
  $("draft").value = draftText(lead, followUp);
  $("draft-message").textContent = "";
  $("approve").hidden = !followUp;
  $("draft-dialog").showModal();
}

$("close").addEventListener("click", () => $("draft-dialog").close());
$("draft-dialog").addEventListener("close", () => {
  activeDraft = null;
  $("draft").value = "";
});

$("copy").addEventListener("click", async () => {
  if (!canDraft(activeDraft?.lead)) return;
  const text = $("draft").value;
  try {
    await navigator.clipboard.writeText(text);
    $("draft-message").textContent = "Draft copied. Nothing sent.";
  } catch {
    $("draft").focus();
    $("draft").select();
    let copied = false;
    try { copied = document.execCommand("copy"); } catch { /* Manual copy below. */ }
    $("draft-message").textContent = copied
      ? "Draft copied. Nothing sent."
      : "Text selected. Press Ctrl+C or Command+C to copy.";
  }
});

$("approve").addEventListener("click", () => {
  if (!activeDraft?.followUp || !canDraft(activeDraft.lead) ||
      !due(activeDraft.lead)) return;
  if (!$("draft").value.trim()) {
    $("draft-message").textContent = "Enter a draft before approving.";
    return;
  }
  activeDraft.lead.approved = true;
  activeDraft.lead.approvedText = $("draft").value;
  $("draft-dialog").close();
  save("Follow-up approved locally. Nothing sent.");
  render();
});

$("template").addEventListener("input", () => {
  state.templates[state.division] = $("template").value;
  save();
});

$("reset-template").addEventListener("click", () => {
  delete state.templates[state.division];
  $("template").value = division().template;
  save("Default template restored.");
});

$("report-brand").addEventListener("input", () => {
  state.brands[state.division] = $("report-brand").value;
  $("filename").textContent = reportName();
  save();
});

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) {
    text = "'" + text;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCSV(filename, rows) {
  const csv = rows.map(row => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = node("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("export").addEventListener("click", () => {
  const columns = [
    ["created", "Created"], ["division", "Division"], ["name", "Name"],
    ["email", "Email"], ["phone", "Phone"], ["status", "Status"],
    ...fields(), ["notes", "Notes"], ["optedOut", "Opted out"],
    ...(growth() ? [["approved", "Follow-up approved locally"]] : []),
    ["demo", "Fictional demo"]
  ];
  const rows = leads().map(lead => columns.map(([key]) =>
    ["optedOut", "approved", "demo"].includes(key)
      ? lead[key] ? "Yes" : "No" : lead[key] ?? ""
  ));
  downloadCSV(`LeadRevive-${state.division}-leads-${localDate()}.csv`,
    [columns.map(([, title]) => title), ...rows]);
});

$("report-export").addEventListener("click", () => {
  const brand = branded() && state.brands[state.division]?.trim();
  const rows = [
    ["Report", brand || `LeadRevive ${state.division}`],
    ["Generated", localDate()],
    ["Scope", "All locally saved enquiries in this division"],
    ["Metric", "Count or percentage"],
    ...reportRows()
  ];
  if (partners()) {
    rows.push([], ["Client account", "Enquiries"]);
    for (const [key, name] of accounts()) {
      rows.push([name, leads().filter(l => normalise(l.client) === key).length]);
    }
  }
  downloadCSV(reportName(), rows);
});

$("load").addEventListener("click", () => {
  const today = localDate();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const next = localDate(tomorrow);
  const samples = {
    Drive: [
      { vehicle: "Demo GT Coupé", budget: "85000", exchange: "Yes", finance: "Yes" },
      { vehicle: "Example Touring SUV", budget: "62000", exchange: "No", finance: "No" },
      { vehicle: "Fictional Roadster", budget: "74000", exchange: "Unspecified", finance: "Yes" }
    ],
    Estates: [
      { property: "Example Gardens, Plot 01", intent: "Buy", budget: "650000", valuation: "No" },
      { property: "Demo Crescent", intent: "Sell", budget: "480000", valuation: "Yes" },
      { property: "Fictional Quay", intent: "Let", budget: "2200", valuation: "No" }
    ],
    Partners: [
      { client: "Demo Client A", campaign: "Example search campaign" },
      { client: "Demo Client B", campaign: "Fictional landing page" },
      { client: "Demo Client A", campaign: "Sample referral campaign" }
    ]
  };
  let added = 0;
  for (const [index, sample] of samples[state.division].entries()) {
    const id = `demo-${state.division}-${index}`;
    if (state.leads.some(l => l.id === id)) continue;
    if (partners() && !accounts().has(normalise(sample.client)) &&
        accounts().size >= plan().clients) continue;
    const email = `demo-${state.division.toLowerCase()}-${index + 1}@example.invalid`;
    const optedOut = index === 2 || suppressed(email);
    state.leads.unshift({
      ...sample, id, division: state.division, demo: true,
      name: ["Alex Example", "Robin Sample", "Sam Fiction"][index],
      email, phone: "", created: today,
      notes: "Fictional prototype enquiry. Do not contact.",
      status: ["New", "Qualified", "Contacted"][index],
      optedOut, approved: false,
      appointment: index === 1 ? `${next}T14:30` : "",
      followUp: optedOut ? "" : index === 0 ? today : next
    });
    added++;
  }
  $("search").value = "";
  $("filter").value = "";
  $("account-filter").value = "";
  save(added ? `${added} fictional enquiries added to ${state.division}.`
    : "No samples added. Demo entries already exist or the client limit is reached.");
  render();
});

$("clear").addEventListener("click", () => {
  if (!confirm("Clear all prototype enquiries, opt-outs, templates and settings across all three divisions?")) return;
  state = fresh();
  switchWorkspace();
  try {
    localStorage.removeItem(KEY);
    tell("All LeadRevive prototype data cleared.");
  } catch {
    tell("Memory cleared. Browser storage could not be cleared.");
  }
});

STATUSES.forEach(status => $("filter").append(option(status)));
$("search").addEventListener("input", renderLeads);
$("filter").addEventListener("change", renderLeads);
$("account-filter").addEventListener("change", renderLeads);

let lastDay = localDate();
function refreshDay() {
  if (localDate() !== lastDay) {
    lastDay = localDate();
    render();
  }
}
setInterval(refreshDay, 30000);
document.addEventListener("visibilitychange", refreshDay);

buildMemberships();
buildForm();
$("template").value = state.templates[state.division] ?? division().template;
$("report-brand").value = state.brands[state.division] || "";
render();
