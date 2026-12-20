// Turns exported data into files people can open. Pure and dependency-free.

type Json = Record<string, unknown>;

/**
 * One CSV cell. Text starting with = + - @ (or a tab/return) gets a leading apostrophe, so a customer's
 * message can't run as a formula in Excel or Sheets.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows to CSV, with a byte-order mark so Excel reads accents and £ correctly. */
export function toCsv(columns: readonly string[], rows: readonly Json[]): string {
  return "\uFEFF" + [columns, ...rows.map((r) => columns.map((c) => r[c]))].map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const LEAD_COLUMNS = ["name", "email", "phone", "status", "received", "source", "stock_ref", "vehicle", "registration",
  "asking_price", "budget", "part_exchange", "finance", "message", "next_action", "lost_reason", "opted_out", "other_details", "id"] as const;
const KNOWN_DETAILS = new Set(["vehicle", "registration", "askingPrice", "budget", "partExchange", "finance", "message"]);

/** The enquiries in a business export as a spreadsheet. */
export function enquiriesCsv(data: Json): string {
  const leads = Array.isArray(data.enquiries) ? data.enquiries as Json[] : [];
  return toCsv(LEAD_COLUMNS, leads.map((l) => {
    const d = (l.details ?? {}) as Json;
    const other = Object.fromEntries(Object.entries(d).filter(([k]) => !KNOWN_DETAILS.has(k)));
    return { ...l, phone: l.phone_e164, received: l.received_at, vehicle: d.vehicle, registration: d.registration,
      asking_price: d.askingPrice, budget: d.budget, part_exchange: d.partExchange, finance: d.finance, message: d.message,
      opted_out: l.opted_out_at || l.on_opt_out_list === true ? "Yes" : "No", other_details: Object.keys(other).length ? other : null };
  }));
}

const label = (key: string): string => {
  const words = key.replace(/_e164$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
function show(value: unknown): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text) && !Number.isNaN(Date.parse(text))) {
    return new Date(text).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "long", timeStyle: "short" }) + " (UK time)";
  }
  return text.replace(/\r?\n/g, "\n    ");
}
function lines(record: Json, indent: string): string[] {
  return Object.entries(record).flatMap(([key, value]) => {
    if (value === null || value === undefined || value === "") return [];
    if (Array.isArray(value)) {
      return value.length ? [`${indent}${label(key)}:`, ...value.flatMap((item) => typeof item === "object" && item !== null
        ? lines(item as Json, indent + "  ") : [`${indent}  ${show(item)}`])] : [];
    }
    if (typeof value === "object") {
      const inner = lines(value as Json, indent + "  ");
      return inner.length ? [`${indent}${label(key)}:`, ...inner] : [];
    }
    return [`${indent}${label(key)}: ${show(value)}`];
  });
}

/** A customer's data as plain text they can read. Nothing is left out compared with the data file. */
export function customerText(data: Json): string {
  const enquiries = Array.isArray(data.enquiries) ? data.enquiries as Json[] : [];
  const out = [`Information held by ${String(data.business ?? "")}`, `Produced on ${show(data.exported_at)}`,
    `${enquiries.length} ${enquiries.length === 1 ? "enquiry" : "enquiries"}`];
  enquiries.forEach((e, i) => {
    out.push("", "=".repeat(60), `Enquiry ${i + 1}`, "=".repeat(60), ...lines((e.enquiry ?? {}) as Json, ""),
      `On the "do not contact" list: ${e.on_opt_out_list === true ? "Yes" : "No"}`);
    for (const [key, items] of Object.entries(e)) {
      if (!Array.isArray(items) || !items.length) continue;
      out.push("", label(key));
      items.forEach((item, n) => out.push(`  ${n + 1}.`, ...lines(item as Json, "    ")));
    }
  });
  return out.join("\r\n") + "\r\n";
}

/** A safe file name: "Jo O'Neil / test" -> "jo-o-neil-test". */
export function fileName(text: string, extension: string): string {
  const base = text.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\w\s-]/g, " ").trim().replace(/[\s_-]+/g, "-").toLowerCase().slice(0, 60);
  return `${base || "export"}.${extension}`;
}
