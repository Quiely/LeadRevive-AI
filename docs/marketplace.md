# Marketplace

Built 29 December 2026. **Not open.** `/market?demo` works with fictional listings. The live address says it isn't open until the database update is applied.

## The rules
| | Select | Prestige | Signature |
|---|---|---|---|
| Drive | Under £25,000 | £25,000 to under £100,000 | £100,000 and above |
| Estates | Under £500,000 | £500,000 to under £2,000,000 | £2,000,000 and above |
| Partners | Under £10,000 | £10,000 to under £100,000 | £100,000 and above |

- The database works out the experience from the price, every time a listing is saved. It ignores anything a browser sends.
- Only the starting price is stored, so ranges can't overlap or leave a gap.
- Listings without a price have their own section. "Browse every price" is there for people who ask for it.
- New or reworded listings wait for the owner's check. A price change on its own moves a live listing at once.
- Membership never affects browsing.

## Memberships
| | A month | Listings | Also works today |
|---|---|---|---|
| Free | £0 | 0 | Browse, save, enquire |
| Essential | £2.99 | 3 | Office, private enquiry inbox, new-enquiry count |
| Professional | £5.99 | 15 | Enquiry stages, follow-up dates, opens and saves |
| Elite | £9.99 | 50 | Price comparison, office look |

Not built, so not shown to customers: AI tools, priority support, email notifications.

**Can these prices work?** Assume a card fee of 1.5% plus 20p. Check the provider's real quote, and VAT if it applies.

| | Fee | Left | Members to cover £23 a month of hosting |
|---|---|---|---|
| £2.99 | 24p (8%) | £2.75 | 9 |
| £5.99 | 29p (5%) | £5.70 | 5 |
| £9.99 | 35p (4%) | £9.64 | 3 |

Hosting isn't the problem. **Time is:** one support email from a £2.99 member costs more than they pay. £1,000 a month needs about 364 Essential members, against 4 dealers at £299.

## Where things are
| Part | File |
|---|---|
| Rules, privacy and permissions | `supabase/migrations/20261229000002_marketplace.sql` |
| Screens | `app/src/market/` |
| Owner's controls | `app/src/components/MarketOwner.tsx`, in Your business → Marketplace |
| Tests | `tests/marketplace.test.ts`, `npm run check:market` |

## Before it opens
1. Owner's authenticator, then migrations in order: `20261222000001`, `20261228000002`, `20261228000004`, `20261229000001`, `20261229000002`. Each needs approval.
2. **Privacy notice and terms** covering buyers, private sellers and enquiries kept for a year. The current ones only cover dealers.
3. **Legal advice** on the Online Safety Act (people post listings here), estate agency rules, consumer law for trade sellers, and what counts as an investment. The word filter catches obvious investment adverts only. The owner's check is the real safeguard.
4. **Photos.** Listings use drawings, marked as illustrations. Real sellers will expect photos, which need storage, size limits and checks.
5. Checkout, tested in a provider's sandbox. Until then the owner can give early sellers a free membership with an end date.
6. Real listings. An empty marketplace won't bring anyone back: start with Drive and a handful of dealers.

## Known limits
- A lower membership doesn't remove listings above its allowance. It stops new ones.
- Opens count page openings, not people.
- The nine experiences aren't on search engines. They sit in the app, which asks not to be indexed.
