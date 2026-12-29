// Words for the nine experiences. Prices and names come from the database, so the owner can change them.
import type { Division } from "../data/types.ts";
import type { Badge, Level, Tier } from "./api.ts";

export const DIVISION: Record<Division, { name: string; line: string; one: string; reference: string }> = {
  drive: { name: "Drive", line: "Cars, from everyday hatchbacks to the rarest supercars.", one: "car", reference: "Registration" },
  estates: { name: "Estates", line: "Homes and land, from first flats to private estates.", one: "property", reference: "Address or title reference" },
  partners: { name: "Partners", line: "Contracts, collaborations and businesses for sale.", one: "opportunity", reference: "Company or contract reference" },
};

export const CATEGORIES: Record<Division, Record<string, string>> = {
  drive: { everyday: "Everyday", performance: "Affordable performance", premium: "Premium", saloon: "Luxury saloon", sports: "Sports car", supercar: "Supercar", hypercar: "Hypercar", collectible: "Rare and collectible" },
  estates: { apartment: "Apartment", house: "House", investment: "Rental property", penthouse: "Penthouse", mansion: "Mansion", estate: "Private estate", development: "New development" },
  partners: { small_business: "Small business", freelance: "Freelance work", startup: "Startup collaboration", partnership: "Partnership", contract: "Commercial contract", acquisition: "Business for sale", corporate: "Corporate" },
};

interface Copy { title: string; line: string; suits: string[]; guide: string; checks: string[]; link?: [string, string] }
const MOT: [string, string] = ["Check a car's MOT history", "https://www.gov.uk/check-mot-history"];
const LAND: [string, string] = ["Search the Land Registry", "https://www.gov.uk/search-property-information-land-registry"];
const COMPANY: [string, string] = ["Look up a company", "https://find-and-update.company-information.service.gov.uk/"];

export const COPY: Record<Division, Record<Level, Copy>> = {
  drive: {
    select: { title: "Good cars, sensibly priced", line: "Everyday runabouts, warm hatches and your first premium badge.", suits: ["everyday", "performance", "premium"],
      guide: "Before you drive it home", checks: ["Match the registration, the V5C and the car itself", "Start it from cold and listen", "Ask when the next service and tyres are due"], link: MOT },
    prestige: { title: "The drive you've been promising yourself", line: "Luxury saloons, sports cars and serious performance.", suits: ["saloon", "sports", "premium", "performance"],
      guide: "What separates a good one", checks: ["A full service history from people who know the model", "Paint depth and panel gaps checked in daylight", "The original specification, not just the trim name"], link: MOT },
    signature: { title: "Cars you remember the first sight of", line: "Supercars, hypercars and the genuinely rare.", suits: ["supercar", "hypercar", "collectible"],
      guide: "At this level, provenance is everything", checks: ["Chassis number confirmed by the maker or a recognised specialist", "Ownership and storage accounted for, year by year", "An independent inspection before any deposit"], link: MOT },
  },
  estates: {
    select: { title: "A front door of your own", line: "Apartments, family homes and first rental properties.", suits: ["apartment", "house", "investment"],
      guide: "Ask before you view", checks: ["Freehold or leasehold, and how many years are left", "Service charge and ground rent, in writing", "The council tax band and energy rating"], link: LAND },
    prestige: { title: "Room to live the way you want", line: "Premium apartments and distinguished homes.", suits: ["apartment", "house", "investment", "development"],
      guide: "Look past the finish", checks: ["Planning history for extensions and outbuildings", "Boundaries, access and rights of way on the plan", "A full building survey, not only a valuation"], link: LAND },
    signature: { title: "Addresses that need no number", line: "Penthouses, mansions and private estates.", suits: ["penthouse", "mansion", "estate", "development"],
      guide: "Discretion, then diligence", checks: ["Title, covenants and listed status reviewed by a solicitor", "Staff, land and running costs set out in full", "Viewings by appointment, with proof of funds"], link: LAND },
  },
  partners: {
    select: { title: "Small starts, real work", line: "Freelance projects, local businesses and early collaborations.", suits: ["small_business", "freelance", "startup"],
      guide: "Agree it properly", checks: ["Who does what, by when, in writing", "How and when each side is paid", "What happens if one of you wants to stop"], link: COMPANY },
    prestige: { title: "The next stage of the business", line: "Commercial contracts, partnerships and established firms.", suits: ["partnership", "contract", "acquisition"],
      guide: "Test the numbers", checks: ["Three years of accounts, compared with what's filed", "How much income depends on one customer", "Staff, leases and debts that come with it"], link: COMPANY },
    signature: { title: "Conversations at the top table", line: "Corporate acquisitions and strategic partnerships.", suits: ["corporate", "acquisition", "partnership"],
      guide: "Take advice early", checks: ["A confidentiality agreement before detailed figures", "Legal, tax and financial advisers of your own", "Any approval a regulator or lender must give"], link: COMPANY },
  },
};

/** Only what works today. Limits come from the database. AI tools and priority support aren't built, so they aren't listed. */
export const BENEFITS: Record<Tier, string[]> = {
  free: ["Browse all nine experiences", "Save up to 200 favourites", "Up to 10 buying agents that watch for you", "Post private buyer requests", "Message sellers and make offers"],
  essential: ["Your own digital office", "Enquiries and offers in one private inbox", "Answer buyers' requests", "A count of new enquiries in the menu"],
  professional: ["Everything in Essential", "Track each enquiry from new to won", "Set follow-up dates", "See opens, saves and matching buyer requests", "See how quickly you reply"],
  elite: ["Everything in Professional", "Compare your price with similar listings", "Choose your office's look"],
};
export const TIER_NAME: Record<Tier, string> = { free: "Free", essential: "Essential", professional: "Professional", elite: "Elite" };
export const STAGES: Record<string, string> = { new: "New", replied: "Replied", visit: "Visit booked", won: "Won", lost: "Lost" };
/** Shown only after the owner has recorded every check for that kind of seller. */
export const BADGE: Record<Badge, string> = { private: "Identity checked", dealer: "Checked dealer", agency: "Checked agency", business: "Checked business", partner: "Checked partner" };
export const BADGE_MEANS: Record<Badge, string> = { private: "We've checked this seller's identity and phone number.", dealer: "We've checked this dealer's company, premises and phone number.", agency: "We've checked this agency's company, redress scheme and phone number.", business: "We've checked this business's company and phone number.", partner: "We've checked this company, its phone number and the person's authority to act for it." };
export const TIMING: Record<string, string> = { soon: "as soon as possible", three_months: "within three months", no_rush: "no rush" };
export const PAYMENT: Record<string, string> = { to_discuss: "To discuss", bank_transfer: "Bank transfer", finance: "Finance", cheque: "Cheque", cash: "Cash" };
