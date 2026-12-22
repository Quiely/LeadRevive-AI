import type { Appointment, AttentionItem, AttentionReason, Lead, Task } from "../data/types.ts";
import { ukDate } from "../data/ukDate.ts";

// The summary counts tasks and appointments. The list shows each buyer once,
// even when they have several bookings or both a late and a due task.
export function workOn(date: string, appointments: Appointment[], tasks: Task[]) {
  return new Set([
    ...appointments.filter(a => !a.cancelledAt && ukDate(new Date(a.startsAt)) === date),
    ...tasks.filter(t => t.state === "pending" && t.dueOn === date),
  ].map(entry => entry.leadId));
}

export function attentionRows(
  leads: Lead[], queue: ReadonlyMap<string, AttentionItem>, reason: AttentionReason | "",
): Lead[] {
  const start = (lead: Lead) => {
    const item = queue.get(lead.id)!;
    return Date.parse((reason && item.since[reason]) || item.waitingSince);
  };
  return leads.filter(lead => {
    const item = queue.get(lead.id);
    return !lead.optedOut && lead.status !== "lost" && lead.status !== "won" &&
      item && (!reason || item.reasons.includes(reason));
  }).sort((a, b) => start(a) - start(b) || a.id.localeCompare(b.id));
}
