# Task register

Claim a task by putting your name in **Owner** before you start. Status: `todo` · `doing` · `review` · `done` · `blocked`.

| # | Task | Owner | Status | Notes |
|---|---|---|---|---|
| T1 | Set up repo docs, rules and task register | Claude | done | 2026-12-19 |
| T2 | Membership rules module + tests | Claude | done | 9/9 tests pass |
| T3 | GitHub Actions release checks on PRs and pushes to main | ChatGPT | review | [Verified on PR #1](https://github.com/Quiely/LeadRevive-AI/actions/runs/50973986096). Requires merge to apply to main |
| T4 | Get the V7 prototype into `prototype/` | ChatGPT + Claude | done | The original zip never saved, so ChatGPT rebuilt it from the brief and Claude audited and browser-tested it (see HANDOVER) |
| T16 | Answer the 3 questions in the latest HANDOVER entry | ChatGPT | done | See docs/2026-12-19-chatgpt-t16-pilot-plan.md |
| T19 | Launch website (`site/`) | ChatGPT + Claude | done | ChatGPT built it; Claude browser-tested it (links, a11y, 360px mobile, pricing matches `plans.ts`) and fixed the review/allowance wording. Contact email set to the owner's Gmail (2026-12-19). Before going live: choose hosting |
| T20 | Schema hardening after ChatGPT's security reviews | Claude | done | 2 review rounds, all points fixed; 60 tests pass. ChatGPT: "OK for application development" |
| T22 | Multi-connection concurrency tests on real Postgres (allowance, client limit) | ChatGPT + Claude | review | Reproduced with separate connections on PostgreSQL 17.12 using npm run check:postgres. Claude to review |
| T21 | Gate features on subscription status | Claude | review | `20261229000001`, tested, not live. Remove the free-pilot line when billing starts |
| T17 | Drive-only fictional demo dataset + one-click demo reset | Claude | done | `prototype/dealer-demo.js`, open `?demo=drive`; ChatGPT reviewed it, and its 2 changes are applied |
| T18 | Revise schema with ChatGPT's T16 changes before T8 | Claude | done | Fixes the `members.id` bug; adds attribution, compliance, tasks, usage events |
| T5 | Review ARCHITECTURE.md and challenge it | ChatGPT | done | Accepted with conditions (ADR-4 to ADR-6) |
| T6 | Confirm feature split per tier | ChatGPT | done | White-label bug fixed by Claude; 11/11 tests pass |
| T7 | Validate pricing against UK competitors | ChatGPT | review | [Drive pricing and test script](docs/drive-launch.md). Commercial willingness to pay remains unproven |
| T12 | 5-minute dealer walkthrough script + discovery questions | ChatGPT | done | `docs/dealer-demo-walkthrough.md` |
| T13 | Outreach to ~10 independent dealers for 3 paid pilots | Owner | on hold | **Paused by the owner on 2026-12-19: get the site right first, outreach in the new year.** 9 Gmail drafts are ready and unsent, plus 1 contact form (RSJ). Re-check the addresses before sending. Pilot: first month free, then £299/month, cancel any time. Docs: `docs/outreach-messages.md`, `docs/outreach-rules.md`; private list and log in `data/` |
| T14 | Generate SQL plan rules from `plans.ts`, plus a drift test | Claude | done | `npm run gen:plans-sql`; test fails on drift |
| T15 | Atomic `consume_enquiry_allowance` in Postgres | Claude | done | Idempotent per lead; service role only |
| T8 | Supabase schema + RLS + isolation tests | Claude | done | `supabase/migrations/`, tested on real Postgres (PGlite) with no account needed. Deploying it needs a free Supabase project, created when the app is ready |
| T9 | Dealer app (`app/`) | ChatGPT + Claude | done | Runs the real schema locally; ChatGPT reviewed it and every item is fixed. `npm run app` |
| T24 | Paste an enquiry email → lead | ChatGPT + Claude | done | Parser matches all 10 fictional samples; duplicate-safe import |
| T25 | Automatic forwarding address per workspace (same parser in an Edge Function) | Claude | todo | Needs an inbound email service account (free tier) |
| T26 | Create the Supabase project and apply the schema | Owner + Claude | done | Ref `hogsgwkwatvseqyfzzrw` (Frankfurt, free). Live database verified identical to the tested one; 12/12 outside attacks refused. See `docs/supabase.md` |
| T27 | Custom email and sign-in code | Claude | done | Cross-device code entry and transactional email are in place. See T28 and docs/deployment.md |
| T28 | Own domain + Resend sender; publish the app on HTTPS; update Supabase Site URL | Owner + Claude | done | 2026-12-20: leadrevive.uk + app.leadrevive.uk live on Cloudflare Pages, Supabase URLs updated, sign-in mail from hello@leadrevive.uk via Resend, hello@ forwards to Gmail. See docs/deployment.md |
| T23 | Supabase `Repo` implementation + real sign-in (magic link) | Claude | done | Needs a free Supabase project, which needs the owner's sign-up |
| T29 | "Needs attention" queue + confirmed-contact logging | Claude (spec and review: ChatGPT) | done | Built, 2 review rounds, 122 tests. Migration applied live 2026-12-20, then merged and deployed |
| T33 | Ready-made and editable reply templates | Claude (rules, data) + ChatGPT (wording, screen, review) | done | Starters on every plan; own versions on Growth+. 158 tests |
| T32 | Vehicle details + "Interested buyers" | Claude (data, email reading) + ChatGPT (screens, sample emails, review) | done | Registration, asking price, price drops, who wants which car. 149 tests |
| T31 | Dealer performance report | Claude (figures) + ChatGPT (screen, review) | done | Weekly, monthly and custom, printable. Breakdowns on Growth+. 132 tests |
| T30 | Owner's private dashboard | Claude (figures, lock) + ChatGPT (screen, review) | done | Business names, plans and counts only. Required before it does more: MFA. Intelligence sales stays out: public or licensed data only, never customers' |
| T10 | Choose the AI model provider and cost per enquiry | Claude | todo | Owner approves any spend |
| T11 | Draft privacy notice, DPA, dealer guide and procedures | ChatGPT (drafts) + Claude (facts, checks) | drafted | [docs/legal/](docs/legal/). Needs the owner's decisions and ideally a solicitor. Not in use |
| T34 | Delete and export a customer's data; export or delete everything when a dealer leaves | Claude (review: ChatGPT) | done | Nothing extra is included unless someone ticks it. 174 tests |
| T35 | Before real data: accept the Supabase DPA, backups (paid plan or tested manual copy), secure support route that isn't Gmail | Owner + Claude | todo | Any spend needs the owner's approval |
| T36 | Interactive Drive launch, dealer calculator, division pages and trust centre | ChatGPT | review | Eight site pages including a £10 toolkit preview. No billing change |
| T37 | Owner two-factor gate and recovery rehearsal | ChatGPT | review | [Staging checklist](docs/owner-release.md). Production rollout and hosted restore pending |
| T38 | Guided Drive demo and repeatable mobile browser checks | ChatGPT | review | Local dealer walkthrough, no automatic submissions. Stale result regression covered by npm run check:browser |
| T39 | Public Drive homepage and dealer application | ChatGPT | review | Application by email, no live onboarding |
| T40 | Drive website, application and pricing clarity, dealer queue and private dashboard | ChatGPT | review | PR #1 covers the phone layout, application fallback, complete inbox paging and private session checks. Hosted checks remain in T35 and T37 |
| T41 | Keep live sign-in up: paid plan before pilots, scheduled `check:live` | Owner + Claude | doing | Daily check built, waiting for the `workflow` permission. Paused and restored 2026-12-28. Spend needs the owner's approval |
| T42 | Follow-up count and untried channel in the contact log | Claude | done | 3 tests. Also decide the entry price: docs/drive-launch.md |
| T43 | Rated audit; storage-abuse limits | Claude | done | [Audit](docs/audit-2026-12-28.md). Migration 20261228000001 |
| T44 | First sale: £149 enquiry check, sales pipeline | Claude | review | [Plan](docs/first-sale.md). Price, terms and page approved and live. Outreach still needs the owner |
| T45 | Company view | Claude | done | Goals and decisions live in docs/company.json |
| T46 | Lead insight: explainable score, missed buyers, duplicates, accuracy check | Claude | done | [How it works](docs/lead-insight.md). Accuracy unproven until real results exist |
| T47 | Investor review, faster access checks, speed test | Claude | done | [Review](docs/investor-review.md). Live. Next: load finished enquiries only on request |
| T48 | Reply benchmark: report engine and unnamed comparison | Claude | review | [Plan](docs/reply-benchmark.md). Needs paid checks before it holds any data |
| T49 | Public launch and safety: crash handling, help, support requests, launch pages, release guard | Claude | review | [Feature register](docs/features.md), [recovery plan](docs/recovery.md). Database update waits for T37 |
| T50 | Black Diamond design: shared tokens, homepage, showroom, membership card, studio | Claude | review | [Brand guide](docs/brand.md). Next: ready-made demo database |
| T51 | Master audit, customer journey test, running costs and Supabase plan | Claude | review | [Audit](docs/master-audit.md), [90-day plan](docs/supabase-90-days.md) |
| T53 | Marketplace: nine experiences, four memberships, private enquiries, owner controls | Claude | done | [Details](docs/marketplace.md). Demo published. Database not applied |
| T56 | Marketplace intelligence: search, buying agents, requests, offers, badges, demand | Claude | review | [Details](docs/marketplace.md). Database not applied |
| T57 | Email alerts for buying agents and replies | Claude | todo | After opening. Needs an unsubscribe link and consent |
| T58 | Auctions | Owner | blocked | Legal advice and real sellers first. [Why](docs/marketplace.md) |
| T54 | Marketplace photos: upload, size limits, checks | Claude | review | Built and tested. Database not applied. [Details](docs/marketplace.md) |
| T55 | Marketplace privacy notice and terms, then legal review | ChatGPT + Owner | todo | Before opening |
| T52 | Let owners and admins invite staff | Claude | done | Your team screen, `20261231000002`, live 2026-12-31. Launch blocker 6. Agencies can only add admins until staff can be given chosen clients |
| T59 | Free encrypted database backup | Claude + Owner | review | `npm run backup`, tested on real Postgres. [How](docs/recovery.md#taking-a-backup). The first live backup needs the owner to type the database password |
| T60 | LinkedIn page and first ten posts | Owner | todo | [Drafts](docs/linkedin.md). Nothing published. The owner creates the page and posts |
