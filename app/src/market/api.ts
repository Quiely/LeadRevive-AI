// Every marketplace action is one database function. The database decides; these are only its answers.
import type { Division } from "../data/types.ts";
import { friendly } from "../data/shared.ts";
import { RepoError } from "../data/repo.ts";

export type Level = "select" | "prestige" | "signature";
export type View = Level | "undisclosed" | "all";
export type Theme = "pearl" | "midnight" | "obsidian";
export type Tier = "free" | "essential" | "professional" | "elite";
export type MarketCall = <T>(fn: string, args?: Record<string, unknown>) => Promise<T>;

export type Facts = Record<string, string | number | boolean>;
export type Wants = Record<string, string | boolean | { min?: number; max?: number }>;
export type Badge = "private" | "dealer" | "agency" | "business" | "partner";
export interface FactField { division: Division; key: string; label: string; kind: "text" | "number" | "choice" | "yesno"; options: string[] }
export interface MyPhoto { id: string; listing: string; state: "waiting" | "shown" | "refused" }
export interface Agent { id: string; name: string; division: Division; level: View; words: string; category: string; low: number | null; high: number | null; wants: Wants; total: number; items: (Card & { news: "new" | "reduced" | null })[] }
export interface BuyerRequest { id: string; division: Division; level: Level; title: string; detail: string; area: string; budget: number; wants: Wants; timing: string; expires_at: string; posted_at: string; mine: boolean; answered: boolean }
export interface MyRequest extends BuyerRequest { status: "pending" | "live" | "refused" | "closed" | "expired"; review_note: string | null; answers: { id: string; seller: string; trade: boolean; checked: Badge | null; message: string; at: string; new: boolean; shared: boolean; listing: Card | null }[] }
export interface Answer { id: string; title: string; budget: number; message: string; at: string; name: string | null; email: string | null; phone: string | null }
export interface Offer { id: string; mine: boolean; amount: number; payment: string; note: string; at: string; settled_at: string | null; state: "open" | "replaced" | "declined" | "withdrawn" | "accepted" | "cancelled" | "expired" }
export interface Conversation { id: string; listing_id: string; title: string; price: number | null; open: boolean; selling: boolean; with: string; opening: string; started_at: string; messages: { id: number; mine: boolean; body: string; at: string }[]; offers: Offer[]; visit: { at: string; mine: boolean; agreed: boolean } | null; done_mine: boolean; done_theirs: boolean }

export interface Experience { division: Division; level: Level; name: string; from: number; below: number | null; theme: Theme; banner: string; available: boolean; listings: number }
export interface Membership { tier: Tier; pence: number; listings: number }
export interface Home { experiences: Experience[]; undisclosed: Partial<Record<Division, number>>; memberships: Membership[]; fields: FactField[] }
export interface Card { id: string; division: Division; level: Level | null; category: string; title: string; summary: string; area: string; price: number | null; featured: boolean; listed_at: string; seller: string; trade: boolean; facts: Facts; was: number | null; checked: Badge | null; photos: string[] }
export interface Results { total: number; page: number; size: number; items: Card[] }
export interface Account { name: string; trade: boolean; tier: Tier; paid_until: string | null; agreed_pence: number | null; preferred: Partial<Record<Division, Level>>; theme: Theme | null; allowance: number; used: number; unread: number; replies: number; answers: number; finds: number; suggestions: boolean; checked: Badge | null; saved: string[] }
export interface MyListing extends Omit<Card, "seller" | "trade" | "was" | "checked" | "photos"> { reference: string | null; status: "pending" | "live" | "sold" | "withdrawn" | "refused"; review_note: string | null; enquiries: number; figures: { opens: number; saves: number; wanted: number; reply_hours: number | null } | null; market: { compared: number; middle: number; same: boolean } | null }
export interface Enquiry { id: string; title: string; name: string; email: string; phone: string | null; message: string; stage: string; follow_up: string | null; new: boolean; news: boolean; offer: number | null; sent_at: string }
export interface Sent { id: string; title: string; message: string; sent_at: string; read: boolean; news: boolean }

/** The database's own sentences are written for customers. Anything else is translated. */
export function marketError(error: unknown): RepoError {
  const e = (error ?? {}) as { message?: unknown; code?: unknown };
  const message = String(e.message ?? "").replace(/^error:\s*/i, "");
  if (/market_no_reference_repeat/.test(message)) return new RepoError("duplicate", "That registration or reference is already advertised.");
  if (/market_no_repeat/.test(message)) return new RepoError("duplicate", "You're already advertising this. Edit the listing you have.");
  if (/market_enquiries_listing_id_buyer_key/.test(message)) return new RepoError("duplicate", "You've already asked about this one. The seller has your message.");
  if (/market_enquiries_email_check/.test(message)) return new RepoError("invalid", "That email address doesn't look right.");
  if (/market_answers_wanted_id_seller_key/.test(message)) return new RepoError("duplicate", "You've already answered this request.");
  if (/market_answers_email_check/.test(message)) return new RepoError("invalid", "That email address doesn't look right.");
  if (["42501", "23514", "54000", "P0002"].includes(String(e.code)) && !/violates|permission denied/i.test(message)) return new RepoError("invalid", message + ".");
  return friendly(error);
}

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
export const pounds = (n: number) => money.format(n);
export const priceOf = (l: { price: number | null }) => l.price === null ? "Price on request" : pounds(l.price);
export const monthly = (pence: number) => "£" + (pence / 100).toFixed(pence ? 2 : 0);
export function range({ from, below }: { from: number; below: number | null }): string {
  if (!from) return below === null ? "Any price" : `Under ${pounds(below)}`;
  return below === null ? `${pounds(from)} and above` : `${pounds(from)} to under ${pounds(below)}`;
}
/** The same answer the database gives, for showing a seller where a price will land before they save. */
export const levelFor = (experiences: Experience[], division: Division, price: number | null): Experience | undefined =>
  price === null ? undefined : experiences.filter(e => e.division === division && e.from <= price).sort((a, b) => b.from - a.from)[0];
