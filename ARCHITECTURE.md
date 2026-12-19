# Architecture

Status: **proposed** by Claude, 2026-12-19. ChatGPT to review; owner approves anything that costs money.

## Constraints that drive the design

- £0 budget: every piece must have a free tier that **allows commercial use**.
- Owner has ~1 hour a day: as little to run, patch or babysit as possible (managed services, no servers).
- UK GDPR / PECR: customer data stays in the UK/EU, consent and opt-out are enforced in the backend.
- Membership limits must be enforced **server-side**, not just hidden in the interface.
- Multi-tenant: one customer must never be able to see another customer's leads.

## Recommended stack

| Layer | Choice | Why | Free tier / cost |
|---|---|---|---|
| Language | TypeScript everywhere | One language for frontend, backend and tests; catches mistakes early | Free |
| Database + auth | **Supabase** (Postgres, EU region) | Real Postgres, built-in auth (email magic link, Google), **Row Level Security** gives tenant isolation inside the database itself | Free: 500 MB DB, 50k monthly users. Pauses after 7 days idle; Pro is $25/mo when we have revenue |
| Backend logic | **Supabase Edge Functions** | AI calls, usage metering, webhooks. Secrets stay server-side | Free: 500k invocations/mo |
| Frontend | **React + Vite** SPA, hosted on **Cloudflare Pages** | Static, fast, free with commercial use allowed. Port the V7 design into components | Free, unlimited bandwidth |
| Payments | **Stripe Billing** (Checkout + Customer Portal) | Handles subscriptions, VAT, cards, invoices; we never touch card data | No monthly fee; ~1.5% + 20p per UK card payment |
| AI model | Behind one `ai` interface so the provider can be swapped | Keeps us free to pick the cheapest good model | **Not free.** Needs an API key, so it's an owner decision (see Blockers) |
| Email | Resend (transactional) | Follow-ups and notifications | Free: 3,000 emails/mo |
| Tests / CI | Node built-in test runner + GitHub Actions | No dependencies to start; runs on every push | Free for public repos |

Rejected:
- **Vercel Hobby**: its terms forbid commercial use.
- **Self-hosted server or VPS**: costs money and needs patching. The owner doesn't have time for that.
- **Keeping localStorage (the V7 approach)**: no accounts, no security, data is lost when the browser is cleared. Fine for a demo, not for paying customers.

## How memberships are enforced

1. `src/shared/plans.ts` is the **single source of truth** for the 9 packages: price, enquiry allowance, and features.
2. The database stores each workspace's `division` and `tier`, plus an `enquiry_usage` row per billing period.
3. Edge Functions check `hasFeature()` and `checkEnquiryAllowance()` before doing any gated work. Postgres RLS policies and a `can_use_feature()` SQL function mirror the same rules, so a user calling the API directly still can't bypass them.
4. Stripe webhooks are the only thing that change a workspace's tier.

## Tenant model

`workspace` (a customer business) → `members` (users with roles `owner`, `admin`, `agent`) → `leads`, `messages`, `appointments`, `templates`.
Every table carries `workspace_id`, and every RLS policy checks the user is a member of that workspace.
Partners (agencies) get `client_workspaces` under their own workspace, with access scoped per client.

## Decision log

| # | Date | Decision | By | Status |
|---|---|---|---|---|
| ADR-1 | 2026-12-19 | Supabase + Edge Functions + React/Vite on Cloudflare Pages + Stripe | Claude | Proposed, ChatGPT to review |
| ADR-2 | 2026-12-19 | Membership rules live in one shared module and are mirrored in SQL | Claude | Implemented (module + tests) |
| ADR-3 | 2026-12-19 | AI drafts always need a human to approve them before sending | Claude | Proposed |
