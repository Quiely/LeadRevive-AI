// Single source of truth for the 9 LeadRevive memberships.
// Backend code and SQL policies must enforce these rules; the UI only reflects them.
// Prices and allowances are PROPOSED and still need commercial validation (see ROADMAP.md).

export const DIVISIONS = ["drive", "estates", "partners"] as const;
export type Division = (typeof DIVISIONS)[number];

export const TIERS = ["essential", "growth", "pro"] as const;
export type Tier = (typeof TIERS)[number];

export const FEATURES = [
  // Essential
  "enquiry_dashboard",
  "lead_capture",
  "ai_response_drafts",
  "lead_status_tracking",
  "basic_reports",
  "csv_export",
  // Growth
  "lead_prioritisation",
  "automated_followups",
  "appointment_scheduling",
  "advanced_reports",
  "custom_templates",
  // Pro
  "advanced_ai_workflows",
  "custom_automation",
  "premium_integrations",
  "advanced_analytics",
  "priority_support",
  "white_label",
  // Partners division only
  "multi_client",
] as const;
export type Feature = (typeof FEATURES)[number];

export type ReviewCadence = "monthly" | "fortnightly" | "weekly";

export interface Plan {
  division: Division;
  tier: Tier;
  name: string;
  pricePencePerMonth: number;
  enquiriesPerMonth: number;
  reviewCadence: ReviewCadence;
  features: ReadonlySet<Feature>;
}

const TIER_FEATURES: Record<Tier, readonly Feature[]> = {
  essential: [
    "enquiry_dashboard",
    "lead_capture",
    "ai_response_drafts",
    "lead_status_tracking",
    "basic_reports",
    "csv_export",
  ],
  growth: [
    "lead_prioritisation",
    "automated_followups",
    "appointment_scheduling",
    "advanced_reports",
    "custom_templates",
  ],
  pro: [
    "advanced_ai_workflows",
    "custom_automation",
    "premium_integrations",
    "advanced_analytics",
    "priority_support",
    "white_label",
  ],
};

const TIER_TERMS: Record<Tier, { price: number; enquiries: number; review: ReviewCadence }> = {
  essential: { price: 299_00, enquiries: 100, review: "monthly" },
  growth: { price: 599_00, enquiries: 300, review: "fortnightly" },
  pro: { price: 999_00, enquiries: 750, review: "weekly" },
};

const DIVISION_NAMES: Record<Division, string> = {
  drive: "LeadRevive Drive",
  estates: "LeadRevive Estates",
  partners: "LeadRevive Partners",
};

const TIER_NAMES: Record<Tier, string> = { essential: "Essential", growth: "Growth", pro: "Pro" };

function featuresFor(division: Division, tier: Tier): Set<Feature> {
  const upTo = TIERS.slice(0, TIERS.indexOf(tier) + 1);
  const set = new Set<Feature>(upTo.flatMap((t) => TIER_FEATURES[t]));
  if (division === "partners") set.add("multi_client");
  return set;
}

export const PLANS: readonly Plan[] = DIVISIONS.flatMap((division) =>
  TIERS.map((tier) => ({
    division,
    tier,
    name: `${DIVISION_NAMES[division]} ${TIER_NAMES[tier]}`,
    pricePencePerMonth: TIER_TERMS[tier].price,
    enquiriesPerMonth: TIER_TERMS[tier].enquiries,
    reviewCadence: TIER_TERMS[tier].review,
    features: featuresFor(division, tier),
  })),
);

export function isDivision(value: unknown): value is Division {
  return typeof value === "string" && (DIVISIONS as readonly string[]).includes(value);
}

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && (TIERS as readonly string[]).includes(value);
}

/** Looks up a plan. Throws on unknown input so bad data can never fall through to a default plan. */
export function getPlan(division: unknown, tier: unknown): Plan {
  if (!isDivision(division)) throw new Error(`Unknown division: ${String(division)}`);
  if (!isTier(tier)) throw new Error(`Unknown tier: ${String(tier)}`);
  const plan = PLANS.find((p) => p.division === division && p.tier === tier);
  if (!plan) throw new Error(`No plan for ${division}/${tier}`);
  return plan;
}

export function hasFeature(plan: Plan, feature: Feature): boolean {
  return plan.features.has(feature);
}

export interface AllowanceCheck {
  allowed: boolean;
  remaining: number;
  limit: number;
}

/** Can the workspace take `requested` more enquiries this billing period? Fails closed on bad numbers. */
export function checkEnquiryAllowance(plan: Plan, usedThisPeriod: number, requested = 1): AllowanceCheck {
  const limit = plan.enquiriesPerMonth;
  const validUsage = Number.isInteger(usedThisPeriod) && usedThisPeriod >= 0;
  const validRequest = Number.isInteger(requested) && requested > 0;
  if (!validUsage || !validRequest) return { allowed: false, remaining: 0, limit };
  const remaining = Math.max(0, limit - usedThisPeriod);
  return { allowed: requested <= remaining, remaining, limit };
}
