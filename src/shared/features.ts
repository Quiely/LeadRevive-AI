// What each plan feature really does today. The Help page, the website check and docs/features.md all follow this list.
import type { Feature } from "./plans.ts";

/** working: usable now. limited: usable, with a limit the customer should know. planned: not built, never sold as available. */
export type FeatureStatus = "working" | "limited" | "planned";

/** Estates and Partners accounts can be tried, but nothing in them has been tested with their own workflows. */
export const READY_DIVISIONS = ["drive"] as const;

export const FEATURE_STATUS: Record<Feature, { label: string; status: FeatureStatus; note?: string }> = {
  enquiry_dashboard: { label: "Enquiry dashboard", status: "working" },
  lead_capture: { label: "Lead capture", status: "limited", note: "Paste an email or type it in. Enquiries don't arrive automatically yet." },
  ai_response_drafts: { label: "AI response drafts", status: "planned", note: "Reply templates work now." },
  lead_status_tracking: { label: "Lead status tracking", status: "working" },
  basic_reports: { label: "Basic reports", status: "working" },
  csv_export: { label: "CSV export", status: "limited", note: "Business owners only." },
  lead_prioritisation: { label: "Lead prioritisation", status: "working" },
  automated_followups: { label: "Automated follow-ups", status: "planned", note: "You can set follow-up dates now. Nothing is sent for you." },
  appointment_scheduling: { label: "Appointment scheduling", status: "limited", note: "Recorded here, not added to your calendar." },
  advanced_reports: { label: "Advanced reports", status: "working" },
  custom_templates: { label: "Custom templates", status: "working" },
  advanced_ai_workflows: { label: "Advanced AI workflows", status: "planned" },
  custom_automation: { label: "Custom automation", status: "planned" },
  premium_integrations: { label: "Premium integrations", status: "planned" },
  advanced_analytics: { label: "Advanced analytics", status: "planned" },
  priority_support: { label: "Priority support", status: "planned" },
  report_branding: { label: "Report branding", status: "planned" },
  multi_client: { label: "Multi-client management", status: "planned" },
  white_label: { label: "Full white-label", status: "planned" },
};
