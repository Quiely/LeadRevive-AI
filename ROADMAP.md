# Roadmap

Ordered by what earns the first pound soonest. Dates are targets, not promises.

## Reality check on the goal
The goal is £500k of savings by December 2027. After UK corporation tax (25%) and dividend tax, that needs roughly **£750k–£850k of pre-tax profit**. Profit is revenue minus AI, hosting, payment fees, sales costs and the owner's time. Even at an optimistic ~£500 profit per customer per month (from ~£600 average revenue), that's **1,500+ paying customer-months**: for example ~20 customers by month 3 growing to ~180 by month 12, with very low churn. That's possible for a strong B2B SaaS, but it's the top end of outcomes. Real costs are still unknown.

**First milestone:** 3 paid pilot customers (Drive, £299/month). That proves or disproves everything else, so it comes before building billing. (ChatGPT's recommendation, agreed.)

## Phase 1: Foundations (now → Jan 2027)
- [x] Repo, shared docs, task register, coding rules
- [x] Membership rules module with tests (`src/shared/plans.ts`)
- [ ] CI runs tests on every push
- [ ] Import V7 prototype into `prototype/` (**needs the owner to upload V7**)
- [ ] ChatGPT reviews and agrees ARCHITECTURE.md

## Phase 2: Production core (Jan → Feb 2027)
- [ ] Supabase project (EU region): schema for workspaces, members, leads, messages, usage
- [ ] Row Level Security on every table, with tests proving one workspace can't read another's
- [ ] Sign-in (email magic link)
- [ ] Port the V7 design to React (`src/web/`), wired to the real database
- [ ] Usage metering and server-side enforcement of all 9 memberships

## Phase 3: AI that does the work (Feb → Mar 2027)
- [ ] `ai` service behind one interface (provider chosen on cost, **owner approves**)
- [ ] Draft replies, qualify and score leads, suggest follow-ups, per division
- [ ] Human approves every outgoing message. Log AI cost per workspace

## Phase 4: Get paid (Mar → Apr 2027)
- [ ] Stripe Checkout + Customer Portal; webhooks set the tier
- [ ] Onboarding flow, 14-day trial, demo workspace with fake data
- [ ] Email follow-ups (Resend) with opt-out and consent records
- [ ] Calendar booking (Google/Outlook)

## Phase 5: Launch and grow (Apr 2027 →)
- [ ] Security review and end-to-end tests
- [ ] First 10 customers (**every outreach needs owner approval**; PECR rules for B2B email)
- [ ] Partners white-label and reseller programme
- [ ] CRM integrations by demand (e.g. dealer DMS, estate agency CRMs)
