// How often we've tried since we last heard from the customer, and a channel we haven't tried yet.
// Only counts logged contact, like the "Needs attention" queue. It suggests; it never sends anything.
import type { ContactChannel, ContactEvent, Lead } from "../data/types.ts";

export interface Chase {
  attempts: number;
  /** Whether we have ever heard from or met them since the original enquiry. */
  spoken: boolean;
  /** A way to reach them that hasn't been used since they last got in touch, if we have the details. */
  untried: ContactChannel | null;
}

export function chaseSince(events: readonly ContactEvent[], lead: Pick<Lead, "email" | "phone">): Chase {
  // Meeting someone in person is a conversation, not an unanswered attempt.
  const conversations = events.filter((e) => e.direction === "inbound" || e.channel === "in_person")
    .map((e) => Date.parse(e.occurredAt));
  const lastHeard = Math.max(-Infinity, ...conversations);
  const tries = events.filter((e) =>
    e.direction === "outbound" && e.channel !== "in_person" && Date.parse(e.occurredAt) > lastHeard);
  const used = new Set(tries.map((e) => e.channel));
  const untried = !tries.length ? null
    : lead.phone && !used.has("phone") ? "phone"
    : lead.email && !used.has("email") ? "email"
    : null;
  return { attempts: tries.length, spoken: conversations.length > 0, untried };
}

export function chaseText({ attempts, spoken, untried }: Chase): string {
  if (!attempts) return "";
  const count = attempts === 1 ? "Contacted once" : `Contacted ${attempts} times`;
  const next = untried === "phone" ? " You haven't logged a phone call yet."
    : untried === "email" ? " You haven't logged an email yet." : "";
  return `${count} ${spoken ? "since you last spoke" : "with no reply logged"}.${next}`;
}
