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

1. `src/shared/plans.ts` is the **single source of truth** for the 9 packages: price, enquiry allowance, client limits and features.
2. The SQL rules (a `plans` table + `can_use_feature()`) are **generated from `plans.ts` by a script**, never hand-edited, and a test fails if they drift. (ChatGPT review: hand-mirrored rules would diverge.)
3. Usage is counted with **one atomic Postgres function** (`consume_enquiry_allowance(workspace, n)`: lock, check, increment, all in one transaction). Two enquiries arriving at once can't both slip past the limit.
4. Enquiries are **always captured**. Over the allowance, AI processing pauses. The customer is warned at 80% and 100% and can approve an overage or upgrade. No surprise bills.
5. Stripe webhooks are the only thing that change a workspace's tier.

## Automation and human approval

"Automated follow-ups" means the system **schedules and drafts** follow-ups into an approval queue. A person approves them, or approves a reusable template once, and only then are they sent. No AI-written message goes out unseen.

## Tenant model

`workspace` (a customer business) → `members` (users with roles `owner`, `admin`, `agent`) → `leads`, `messages`, `appointments`, `templates`.
Every table carries `workspace_id`, and every RLS policy checks the user is a member of that workspace.
Partners (agencies) get `client_workspaces` under their own workspace, with access scoped **per client per user**: an agency user only sees the clients they're assigned to. Tests must cover agency-user ↔ client permissions, not just workspace membership.

## Decision log

| # | Date | Decision | By | Status |
|---|---|---|---|---|
| ADR-1 | 2026-12-19 | Supabase + Edge Functions + React/Vite on Cloudflare Pages + Stripe | Claude | **Accepted** by ChatGPT, with the conditions in ADR-4 to ADR-6 |
| ADR-2 | 2026-12-19 | Membership rules live in one module; SQL is generated from it | Claude, amended by ChatGPT | Module done; SQL generator todo |
| ADR-3 | 2026-12-19 | AI drafts always need a human to approve them before sending; follow-ups go to an approval queue | Claude + ChatGPT | Accepted |
| ADR-4 | 2026-12-19 | Usage counted atomically in Postgres | ChatGPT | Accepted, todo |
| ADR-5 | 2026-12-19 | Never block enquiry capture; pause AI at the limit, warn at 80%/100% | ChatGPT | Done in `plans.ts` |
| ADR-6 | 2026-12-19 | Full white-label is Partners Pro only; Partners Growth gets branding; agencies get client limits 5/15/40 | ChatGPT | Done in `plans.ts`; limits are proposed |
| ADR-7 | 2026-12-22 | Owner discovery uses the private allowlist. Protected reads and writes require both the allowlist and a server-asserted AAL2 token, enforced by the database | ChatGPT | Review in staging |
| ADR-8 | 2026-12-22 | Keep the website static and run the calculator locally. Starter tests demand without granting a paid entitlement | ChatGPT | Review |
| ADR-9 | 2026-12-22 | Use the UK business date for daily totals, waits and filtered work. Read each ordered, filtered list to the server's exact count with a unique key per row. Display 50 leads at a time. | ChatGPT | Review |
| ADR-10 | 2026-12-22 | Remove private figures from the page when it goes into the background. On explicit resume, check assurance and fetch current aggregates again. Database authorisation remains mandatory on every protected operation. | ChatGPT | Review |

## Inbox consistency

A server may cap a response below the requested range. Advance by the number actually returned. Missing counts, duplicate keys, unexpected empty pages and changing totals produce a retry. Separate reads do not provide a single snapshot. Changes preserving the count can still move rows. For larger deployments, measure latency, memory and read consistency with realistic volumes before moving the join and filtering into a paged database query.

## Drive applications (2026-12-22)

The public homepage offers two fixed choices to compose an editable email. The same draft can be copied to webmail. If the clipboard is unavailable the text is selected for manual copying. The site stores no application and sends no message. Direct email works without JavaScript. Only the separate Drive example links to the fictional workspace from this journey.
