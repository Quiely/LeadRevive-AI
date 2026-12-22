// Wording for the "Needs attention" queue, shared by the inbox and the lead page.
import { ukDate } from "../data/ukDate.ts";
import type { AttentionItem, AttentionReason, ContactChannel } from "../data/types.ts";

export const REASON_LABELS: Record<AttentionReason, string> = {
  unanswered: "No reply yet",
  customer_replied: "Customer replied",
  overdue_follow_up: "Follow-up overdue",
  appointment_outcome: "Record appointment outcome",
  gone_quiet: "Gone quiet",
};

export const REASON_HELP: Record<AttentionReason, string> = {
  unanswered: "Nobody has confirmed contacting this customer within two business hours. Copying or approving a draft doesn't count: log the contact or mark the message as sent.",
  customer_replied: "The customer got back to you and nobody has replied within two business hours.",
  overdue_follow_up: "A follow-up date has passed.",
  appointment_outcome: "An appointment has happened. Record whether they attended so nothing slips.",
  gone_quiet: "No contact either way for a full working day, and no follow-up or appointment is booked.",
};

export const CHANNEL_LABELS: Record<ContactChannel, string> = {
  phone: "Phone call",
  email: "Email",
  sms: "Text message",
  whatsapp: "WhatsApp",
  in_person: "In person",
  other: "Other",
};

/** "45 min", "3 hrs", "2 days": clock time since something happened (not business hours). */
export function waited(sinceIso: string, now = Date.now()): string {
  const since = Date.parse(sinceIso);
  if (!Number.isFinite(since)) return "an unknown time";
  const minutes = Math.max(0, Math.floor((now - since) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
  // From two days on, count calendar days like the rest of the inbox ("Received 4 days ago").
  const day = (ms: number) => Date.parse(ukDate(new Date(ms)));
  return `${Math.round((day(now) - day(since)) / 86_400_000)} days`;
}

/** " · enquired 3 hrs ago" / " · 3 hrs ago" for the reasons where the clock matters. */
export function sinceText(item: AttentionItem, reason: AttentionReason): string {
  const since = item.since[reason];
  if (!since) return "";
  if (reason === "unanswered") return ` · enquired ${waited(since)} ago`;
  if (reason === "customer_replied") return ` · ${waited(since)} ago`;
  return "";
}

export const attentionByLead = (items: readonly AttentionItem[]): Map<string, AttentionItem> =>
  new Map(items.map((item) => [item.leadId, item]));
