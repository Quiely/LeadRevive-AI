// Every marketplace action is one database function. The database decides; these are only its answers.
import type { Division } from "../data/types.ts";
import { friendly } from "../data/shared.ts";
import { RepoError } from "../data/repo.ts";

export type Level = "select" | "prestige" | "signature";
export type View = Level | "undisclosed" | "all";
export type Theme = "pearl" | "midnight" | "obsidian";
export type Tier = "free" | "essential" | "professional" | "elite";
export type MarketCall = <T>(fn: string, args?: Record<string, unknown>) => Promise<T>;

export interface Experience { division: Division; level: Level; name: string; from: number; below: number | null; theme: Theme; banner: string; available: boolean; listings: number }
export interface Membership { tier: Tier; pence: number; listings: number }
export interface Home { experiences: Experience[]; undisclosed: Partial<Record<Division, number>>; memberships: Membership[] }
export interface Card { id: string; division: Division; level: Level | null; category: string; title: string; summary: string; area: string; price: number | null; featured: boolean; listed_at: string; seller: string; trade: boolean }
export interface Results { total: number; page: number; size: number; items: Card[] }
export interface Account { name: string; trade: boolean; tier: Tier; paid_until: string | null; agreed_pence: number | null; preferred: Partial<Record<Division, Level>>; theme: Theme | null; allowance: number; used: number; unread: number; saved: string[] }
export interface MyListing extends Omit<Card, "seller" | "trade"> { reference: string | null; status: "pending" | "live" | "sold" | "withdrawn" | "refused"; review_note: string | null; enquiries: number; figures: { opens: number; saves: number } | null; market: { compared: number; middle: number } | null }
export interface Enquiry { id: string; title: string; name: string; email: string; phone: string | null; message: string; stage: string; follow_up: string | null; new: boolean; sent_at: string }
export interface Sent { id: string; title: string; message: string; sent_at: string; read: boolean }

/** The database's own sentences are written for customers. Anything else is translated. */
export function marketError(error: unknown): RepoError {
  const e = (error ?? {}) as { message?: unknown; code?: unknown };
  const message = String(e.message ?? "").replace(/^error:\s*/i, "");
  if (/market_no_reference_repeat/.test(message)) return new RepoError("duplicate", "That registration or reference is already advertised.");
  if (/market_no_repeat/.test(message)) return new RepoError("duplicate", "You're already advertising this. Edit the listing you have.");
  if (/market_enquiries_listing_id_buyer_key/.test(message)) return new RepoError("duplicate", "You've already asked about this one. The seller has your message.");
  if (/market_enquiries_email_check/.test(message)) return new RepoError("invalid", "That email address doesn't look right.");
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
