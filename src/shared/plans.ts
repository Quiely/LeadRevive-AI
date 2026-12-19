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
  "report_branding",
  // Partners division only
  "multi_client",
  "white_label",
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
  /** Max client accounts an agency can manage; null for non-Partners plans. */
  clientLimit: number | null;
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
    "report_branding",
  ],
};

// Partners (agencies) get extra features by tier, on top of the shared ones above.
// Growth gets basic branding; only Pro gets full white-label (custom domain, no LeadRevive marks).
const PARTNER_EXTRAS: Record<Tier, readonly Feature[]> = {
  essential: ["multi_client"],
  growth: ["multi_client", "report_branding"],
  pro: ["multi_client", "report_branding", "white_label"],
};

// PROPOSED: how many client accounts an agency can manage per tier (Partners plans only).
const PARTNER_CLIENT_LIMITS: Record<Tier, number> = { essential: 5, growth: 15, pro: 40 };

/** Share of the allowance at which we warn the customer (ChatGPT review, 2026-12-19). */
export const ALLOWANCE_WARNING_RATIO = 0.8;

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
  if (division === "partners") for (const f of PARTNER_EXTRAS[tier]) set.add(f);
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
    clientLimit: division === "partners" ? PARTNER_CLIENT_LIMITS[tier] : null,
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
  /** May AI process these enquiries? (Enquiries are ALWAYS captured and stored, even when this is false.) */
  allowed: boolean;
  remaining: number;
  limit: number;
  /** True once usage after this request reaches the warning threshold, so the customer can be told. */
  warn: boolean;
}

/**
 * Can AI process `requested` more enquiries this billing period?
 * Enquiry CAPTURE is never blocked: losing a lead would hurt the customer. Over the limit, enquiries are
 * stored but AI processing pauses until the customer approves an overage or upgrades.
 * Fails closed on bad numbers. The real check must be atomic in Postgres (see ARCHITECTURE.md);
 * this function defines the rule and is used for the UI and tests.
 */
export function checkEnquiryAllowance(plan: Plan, usedThisPeriod: number, requested = 1): AllowanceCheck {
  const limit = plan.enquiriesPerMonth;
  const validUsage = Number.isInteger(usedThisPeriod) && usedThisPeriod >= 0;
  const validRequest = Number.isInteger(requested) && requested > 0;
  if (!validUsage || !validRequest) return { allowed: false, remaining: 0, limit, warn: true };
  const remaining = Math.max(0, limit - usedThisPeriod);
  const allowed = requested <= remaining;
  const usedAfter = allowed ? usedThisPeriod + requested : usedThisPeriod;
  return { allowed, remaining, limit, warn: usedAfter >= limit * ALLOWANCE_WARNING_RATIO };
}
