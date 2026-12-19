// Template reply drafts. Clearly a template, not AI: real AI drafting comes with an approved model provider.
import type { Division } from "./types.ts";

const TEMPLATES: Record<Division, string> = {
  drive:
    "Hi {name},\n\nThank you for your enquiry about {interest}. Would you like to discuss availability, the specification or arranging a viewing or test drive?\n\nKind regards,\n{team}",
  estates:
    "Hi {name},\n\nThank you for getting in touch about {interest}. Could you share your preferred timescale and any particular requirements so we can discuss the next step?\n\nKind regards,\n{team}",
  partners:
    "Hi {name},\n\nThank you for your interest in {interest}. What would you like to explore, and when would be a convenient time to discuss it?\n\nKind regards,\n{team}",
};

export const OPT_OUT_LINE = "If you'd prefer not to hear from us again, just reply STOP.";

export function interestOf(details: Record<string, string>): string {
  return details.vehicle || details.property || details.campaign || "your enquiry";
}

export function templateDraft(division: Division, leadName: string, details: Record<string, string>, team: string): string {
  const firstName = leadName.trim().split(/\s+/)[0] || "there";
  const values: Record<string, string> = { name: firstName, interest: interestOf(details), team };
  return TEMPLATES[division].replace(/\{(name|interest|team)\}/g, (_, key: string) => values[key]) + "\n\n" + OPT_OUT_LINE;
}
