// Fills a reply template for a lead. Clearly a template, not AI: AI drafting comes with an approved provider.
import { fillTemplate, mergeTemplates, type ReplyTemplate, type SavedTemplate } from "../../../src/shared/templates.ts";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import { RepoError } from "./repo.ts";
import type { Lead, WorkspaceSummary } from "./types.ts";

export { OPT_OUT_LINE } from "../../../src/shared/templates.ts";

export function interestOf(details: Record<string, string>): string {
  return details.vehicle || details.property || details.campaign || "your enquiry";
}

/** How the interest reads mid-sentence: "the Demo GT", "12 Example Lane", "your enquiry". */
export function interestPhrase(details: Record<string, string>): string {
  const car = details.vehicle?.trim();
  return car ? (/^(?:the|a|an|your|my|any)\s/i.test(car) ? car : "the " + car) : interestOf(details);
}

/** The templates this workspace can use. Saved ones count only while the plan includes them. */
export function templatesFor(ws: WorkspaceSummary, saved: readonly SavedTemplate[]): ReplyTemplate[] {
  return mergeTemplates(ws.division, hasFeature(getPlan(ws.division, ws.tier), "custom_templates") ? saved : []);
}

/** The finished draft for a lead. No key = the first (general) reply. */
export function draftText(ws: WorkspaceSummary, lead: Lead, templates: readonly ReplyTemplate[], key?: string): string {
  const template = key ? templates.find((t) => t.key === key) : templates[0];
  if (!template) throw new RepoError("not_found", "That template couldn't be found. It may have been removed.");
  return fillTemplate(template.body, { name: lead.name, interest: interestPhrase(lead.details), business: ws.name });
}
