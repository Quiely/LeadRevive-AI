// Fictional listings for the demo. They're only ever added inside the visitor's own browser, never to the live database.
import type { PGlite } from "@electric-sql/pglite";
import { MARKET_USERS, uid } from "./demo-users.ts";

const FICTIONAL = { id: uid(9), name: "Demo Business Exchange", tier: "elite", trade: true };

type Row = [division: string, category: string, title: string, price: number | null, area: string, summary: string];
const ROWS: Row[] = [
  ["drive", "everyday", "Example Five-door 1.2", 8495, "Leeds", "One owner, 41,000 miles and a service stamp for every year. Cheap to insure and easy to park."],
  ["drive", "everyday", "Demo Estate 1.6 Diesel", 11750, "Derby", "A practical family estate with a tow bar, heated seats and a fresh MOT."],
  ["drive", "performance", "Example Hot Hatch 2.0T", 19995, "Bristol", "Manual gearbox, limited-slip differential and nothing modified. Two keys and all invoices."],
  ["drive", "premium", "Sample Compact Saloon 320", 23450, "Reading", "Leather, adaptive cruise control and 28,000 miles. Next service not due until autumn."],
  ["drive", "saloon", "Demo Executive L", 46900, "Harrogate", "Long-wheelbase saloon in graphite with rear comfort pack. Main dealer history throughout."],
  ["drive", "sports", "Example Coupé S", 65000, "Guildford", "Naturally aspirated, manual, and ordered with the lightweight seats. 14,200 miles."],
  ["drive", "performance", "Sample Touring RS", 82500, "Cheshire", "A very fast estate with ceramic brakes and room for the dog. Two owners."],
  ["drive", "premium", "Demo Electric GT", 58750, "Milton Keynes", "Long-range battery, air suspension and the balance of an eight-year battery warranty."],
  ["drive", "supercar", "Example V10 Spyder", 189500, "London", "Delivered new in the UK, 6,300 miles, front lift and full protective film."],
  ["drive", "supercar", "Demo V12 Berlinetta", 350000, "Cheshire", "Naturally aspirated twelve-cylinder flagship in pearl white with a carbon interior. 2,900 miles."],
  ["drive", "hypercar", "Sample Hybrid One of 80", 1450000, "By appointment", "Carbon tub, 1,000 horsepower and delivery mileage. Offered with its original factory specification."],
  ["drive", "collectible", "Example 1963 Grand Tourer", 675000, "Oxfordshire", "Matching numbers, restored over four years with a photographic record. Eligible for historic events."],
  ["drive", "collectible", "Demo Prototype, ex-works", null, "By appointment", "One of three built. The owner will discuss the price with serious collectors."],
  ["estates", "apartment", "One-bedroom flat near the station", 185000, "Sheffield", "Second floor with a lift and a balcony. 118 years left on the lease and a modest service charge."],
  ["estates", "house", "Three-bedroom terrace with garden", 289950, "Nottingham", "Bay window, loft room and a south-facing garden. No onward chain."],
  ["estates", "investment", "Two flats above a bakery", 340000, "Cardiff", "Both let until next summer on standard tenancies. Sold as one freehold."],
  ["estates", "house", "Four-bedroom family home", 465000, "Lincoln", "Corner plot, garage and a new boiler. Ten minutes' walk from two primary schools."],
  ["estates", "house", "Architect-designed courtyard house", 895000, "Bath", "Four bedrooms around a planted courtyard, with underfloor heating and a studio."],
  ["estates", "apartment", "Riverside apartment with terrace", 1250000, "Richmond", "Three bedrooms, a 40-foot terrace and two parking spaces in a small managed building."],
  ["estates", "development", "Mill conversion, final phase", 720000, "Stroud", "Duplex homes with double-height windows. Ready this spring, ten-year warranty."],
  ["estates", "penthouse", "Skyline penthouse", 3000000, "London", "The whole top floor, with a wraparound terrace, a private lift and round-the-clock concierge."],
  ["estates", "mansion", "Palladian house in parkland", 6750000, "Buckinghamshire", "Eleven bedrooms, a walled garden and a lake, set in 42 acres."],
  ["estates", "estate", "Highland sporting estate", 9400000, "Perthshire", "A principal lodge, four cottages and 3,800 acres of hill and woodland."],
  ["estates", "penthouse", "Private residence, off market", null, "Central London", "Shown quietly to a small number of buyers. Price on request."],
  ["partners", "freelance", "Six-month brand design contract", 7500, "Remote", "A food company needs packaging and a website. Two days a week, paid monthly."],
  ["partners", "small_business", "Coffee cart with three pitches", 9200, "Brighton", "Cart, grinder, stock and introductions to the three weekly markets."],
  ["partners", "startup", "Technical partner for a booking app", 4000, "Manchester", "A working prototype and 40 trial customers. Looking for a developer to build the next version."],
  ["partners", "contract", "Facilities contract, 14 sites", 68000, "Midlands", "A three-year cleaning and maintenance contract. Tender documents available on request."],
  ["partners", "acquisition", "Established joinery workshop", 85000, "Norwich", "Tools, lease and a full order book. The owner will stay for a six-month handover."],
  ["partners", "partnership", "Regional distributor wanted", 25000, "Scotland", "An outdoor clothing maker seeks a stockist and warehouse partner north of the border."],
  ["partners", "corporate", "Logistics group, controlling purchase", 4200000, "East Midlands", "62 vehicles and three depots. Figures released after a confidentiality agreement."],
  ["partners", "acquisition", "Independent brewery and taproom", 640000, "Yorkshire", "A ten-barrel brewhouse, a freehold site and listings with two national retailers."],
  ["partners", "partnership", "Joint venture, hotel conversion", 1800000, "Edinburgh", "An owner-operator seeks a construction partner. Planning permission is granted."],
];

export async function seedMarket(db: PGlite): Promise<void> {
  if ((await db.query("select 1 from private.market_accounts limit 1")).rows.length) return;
  await db.transaction(async tx => {
    for (const u of [...MARKET_USERS, FICTIONAL]) {
      await tx.query("insert into private.market_accounts (user_id, name, tier, trade) values ($1, $2, $3, $4)", [u.id, u.name, u.tier, u.trade]);
    }
    const seller = { drive: uid(2), estates: uid(3), partners: uid(9) } as Record<string, string>;
    for (const [i, [division, category, title, price, area, summary]] of ROWS.entries()) {
      // One car belongs to someone else, so the seller's price has listings to be compared with and a buyer.
      const { rows: [row] } = await tx.query<{ id: string }>(
        `insert into private.market_listings (seller, division, category, title, price, area, summary, status, featured, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, 'live', $8, now() - make_interval(days => $9)) returning id`,
        [division === "drive" && i % 3 === 0 ? uid(9) : seller[division], division, category, title, price, area, summary, ["Example Hot Hatch 2.0T", "Example Coupé S", "Demo V12 Berlinetta", "Three-bedroom terrace with garden", "Architect-designed courtyard house", "Skyline penthouse", "Coffee cart with three pitches", "Established joinery workshop", "Independent brewery and taproom"].includes(title), i % 27]);
      await tx.query("insert into private.market_opens values ($1, current_date, $2)", [row!.id, 4 + (i * 13) % 60]);
      if (title === "Demo V12 Berlinetta" || title === "Example Hot Hatch 2.0T") await tx.query(
        `insert into private.market_enquiries (listing_id, buyer, name, email, phone, message, created_at) values ($1, $2, 'Robin Fiction', 'robin@example.invalid', '07700 900123', $3, now() - interval '3 hours')`,
        [row!.id, uid(1), title === "Demo V12 Berlinetta" ? "Could I see the car this Saturday, and is the service history with it?" : "Is this still available? I could come over tomorrow evening."]);
    }
  });
}
