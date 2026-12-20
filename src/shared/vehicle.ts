// Vehicle facts typed by people or read from emails, tidied into one form. Pure and dependency-free.

/** "ab12 cde" -> "AB12CDE". null if it can't be a UK registration (2-8 characters with a letter and a number, so "UNKNOWN" isn't one). */
export function normaliseRegistration(value: string | null | undefined): string | null {
  const reg = (value ?? "").toUpperCase().replace(/[\s-]/g, "");
  return /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{2,8}$/.test(reg) ? reg : null;
}

/** "AB12CDE" -> "AB12 CDE" for current-style plates; anything else as stored. */
export function formatRegistration(reg: string): string {
  return reg.replace(/^([A-Z]{2}\d{2})([A-Z]{3})$/, "$1 $2");
}

/** "£14,995", "14995.00" -> 14995. null unless the whole value is one sensible amount ("offers", "15k" -> null). */
export function parsePounds(value: string | null | undefined): number | null {
  const raw = (value ?? "").trim();
  if (!/^£?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) return null;
  const amount = Number(raw.replace(/[£,\s]/g, ""));
  return amount > 0 && amount < 10_000_000 ? amount : null;
}

/** How much the price has fallen since the enquiry, or null if it hasn't (or we can't tell). */
export function priceDrop(atEnquiry: string | null | undefined, now: string | null | undefined): number | null {
  const before = parsePounds(atEnquiry);
  const after = parsePounds(now);
  return before !== null && after !== null && after < before
    ? (Math.round(before * 100) - Math.round(after * 100)) / 100 : null; // whole pennies
}

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 0, maximumFractionDigits: 2 });
/** "14995" -> "£14,995"; free text ("around 15k") is shown as typed. */
export function formatPounds(value: string): string {
  const amount = parsePounds(value);
  return amount === null ? value : pounds.format(amount).replace(/\.(\d)$/, ".$10"); // £0.10, not £0.1
}
