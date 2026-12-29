// Kept apart from the demo listings so live visitors never download those.
import type { DemoUser } from "../data/types.ts";

export const uid = (n: number) => `d3000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
export const MARKET_USERS: readonly (DemoUser & { tier: string; trade: boolean })[] = [
  { id: uid(1), name: "Robin", description: "Buyer on the Free membership", tier: "free", trade: false },
  { id: uid(2), name: "Example Motor House", description: "Car seller on Elite, with enquiries waiting", tier: "elite", trade: true },
  { id: uid(3), name: "Sample & Partners", description: "Estate agent on Professional", tier: "professional", trade: true },
];
