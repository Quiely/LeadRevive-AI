# Changelog

## 2026-12-31 (Claude)
- Owners and admins can invite staff, change their role and remove them. Only the person with the invited email address can accept.
- An address edited while a customer opts out can no longer cancel the opt-out.
- `npm run backup`: a free, encrypted copy of the database that is restored and checked every time.
- A security contact file on the website, and LinkedIn drafts.

## 2026-12-29 (Claude)
- Listing photos: up to 15 each, hidden location removed, checked by the owner before buyers see them.
- Marketplace: search by make, mileage, bedrooms and more, and buying agents that watch for new listings and price cuts.
- Buyer requests, where the buyer stays private until they choose a seller.
- Private conversations with offers, counteroffers and viewing times.
- Seller advice, a listing helper, seller badges, and supply and demand figures for the owner.
- Marketplace demo: three divisions, nine experiences and four memberships on one account.
- The price decides where a listing appears, and the database enforces it.
- Marketplace tab in the owner dashboard, with a history of every change.
- Paid features stop when a subscription ends. Customers can always read, export and delete their data.
- Running costs in the Company view. A customer journey test with two dealers.
- Personal email addresses removed from the documentation.

## 2026-12-28 (Claude)
- New look across the website, app and private dashboard. One shared colour file and a brand guide.
- Interactive Drive showroom using real app screens.
- Membership card in Help, and a project panel in the Company view.
- The demo opens in less than half the time.
- A crash now shows a message and a Reload button instead of a blank screen. Problems reach the owner without customer details.
- Help page: common questions, support requests, and what each plan really includes today.
- Support tab in the owner dashboard. Waiting customers and serious problems lead "What to do next".
- Terms, Contact and error pages. The error page returns a real "not found".
- Releases stop if the app contains a secret or grows past its size limit.
- `npm run reply-check` makes the enquiry check report and, with enough permissions, an unnamed comparison between dealers.
- Database access is worked out once per query instead of once per row. Added `npm run check:scale` and an investor review.
- Lead insight for Drive Growth and Pro: explainable buying signals, keen buyers waiting, possible duplicates, a suggested next step, and an accuracy check on the dealer's own results.
- Company view in the owner dashboard.
- Proposed £149 enquiry check page, and a private sales pipeline that enforces the outreach rules.
- Fixed an unreadable button on the Starter page.
- Size and daily limits stop one account from filling the shared database. Opt-outs are never limited.
- The contact log shows how many times a buyer has been chased and which of phone or email is untried.
- Owner authenticator setup can be restarted after an unfinished attempt.
- Added `npm run check:live` for the website, app and sign-in service. Restored live sign-in after the free database plan paused.

## 2026-12-22 · Drive pilot and dealer workspace

- Try three fictional enquiries on the homepage. Compare Essential with Growth and preview the application email before copying it to webmail. The sign-in and sample workspace now share the website's design.
- See a buyer on the first phone screen, filter the queue by reason, refresh and jump to the relevant part of the enquiry. Leaving a partly entered enquiry, contact note or edited reply triggers a warning.
- Load the remaining server pages for the inbox, tasks, appointments, attention queue and vehicle groups. Show a retry if a page fails or the counts disagree. Include a task due today even when another task is already late.
- Search the private dashboard and filter by activity, payment or allowance. Confirm changes to test accounts. Hide the figures on leaving the tab and recheck access on resume.

## 2026-12-22 · Drive applications
- Lead with dealer early access, pricing and a configurable email request. Retain the optional example on Drive.

## 2026-12-22 (ChatGPT, review branch)
- Enabled release checks in GitHub Actions on this branch and paired named website previews with their matching demo app.
- Added a guided walkthrough for fictional Drive accounts, removed stale rows during filter changes and automated the browser checks.
- Added the dealer walkthrough, calculator, division pages, trust and ideas pages and a £10 Starter preview.
- Added owner authenticator verification and a matching database gate, static response policies and a local PostgreSQL race and restore check.
- Added a price comparison, pilot script and deployment checks.

## 2026-12-20 (ChatGPT + Claude)
- Website and app live at leadrevive.uk and app.leadrevive.uk; sign-in email from hello@leadrevive.uk.
- Private dashboard for the platform owner: dealers, plans, usage and service health. No customer details.
- Export or permanently delete a customer's data, or a whole business. Enquiries download as a spreadsheet.
- Privacy notice corrected: Resend keeps its records in the US, Gmail's role is explained, and there's a complaints process. Draft data agreement, app notice, dealer guide and procedures in docs/legal.
- Reply templates: ready-made replies for common enquiries on every plan; Growth and Pro can write their own. Copy button on approved replies.
- Vehicle details on each enquiry, read from pasted emails and editable later; "Interested buyers" lists everyone after the same car and flags price drops and cars already sold.
- Fixed: a second buyer quoting the same listing or stock reference was refused as a duplicate.
- Dealer performance report: replies within two business hours, appointments, sales, activity, sources and lost reasons; printable on one A4 page.
- "Needs attention" queue, contact log, "I've sent it" and appointment outcomes (ChatGPT's spec, Claude's build). 122 tests pass.

## 2026-12-19 overnight (ChatGPT + Claude)
- Paste a forwarded enquiry email to create a lead: Claude's parser (`src/shared/inbound.ts`) and ChatGPT's review-and-create screen.
- Leads keep the source reference and original received time; duplicate imports are refused with a clear message. 94 tests pass.

## 2026-12-19 late night (ChatGPT + Claude)
- Dealer app in `app/`: Claude's data layer on the real schema (PGlite) and ChatGPT's screens.
- ChatGPT reviewed the app; all 14 points fixed (Today summary, richer inbox, approval preview, draft reuse, atomic drafting, phone search, wording, unsaved-changes warning and more).
- Fixed a `.gitignore` rule that hid `app/src/data/`. 77 tests pass; a fresh clone builds and tests clean.

## 2026-12-19 night (ChatGPT + Claude)
- Launch website in `site/` (ChatGPT), audited and fixed by Claude; `npm run site`.
- Production database schema in `supabase/migrations/` with RLS, plan gates, agency scoping, approval integrity, opt-out enforcement, audit log and atomic usage metering.
- Plan rows generated from `plans.ts` (`npm run gen:plans-sql`), with a drift test.
- Two ChatGPT security reviews; every finding fixed. 60 tests run on real Postgres (PGlite).

## 2026-12-19 (Claude + ChatGPT)
- Added the dealer demo: `prototype/dealer-demo.js` (8 fictional Drive enquiries, **Reset dealer demo**, `?demo=drive`).
- Added `docs/dealer-demo-walkthrough.md`, ChatGPT's 5-minute presenter script.

## 2026-12-19 (ChatGPT → Claude)
- ChatGPT answered T16 (schema gaps, pilot approach, inbound channel) and drafted the Drive pilot plan; saved in `docs/`.
- Claude accepted the schema fixes (T18) and the rule that AI pauses only for new enquiries at the limit.

## 2026-12-19 (ChatGPT + Claude)
- ChatGPT rebuilt the V7 prototype in `prototype/` (the original zip was lost); Claude audited and browser-tested it.
- Added `npm run prototype`, a local-only static server on port 4330.
- Recorded the audit, production gaps, first schema and order of work in HANDOVER.md.

## 2026-12-19 (Claude, after ChatGPT review)
- Fixed: white-label was granted to every Pro plan; it's now Partners Pro only.
- Added `report_branding` (Pro + Partners Growth), agency client limits (5/15/40, proposed) and an 80% usage warning.
- Allowance now pauses AI processing only; enquiry capture is never blocked.
- Recorded ChatGPT's review and the new decisions (ADR-4 to ADR-6). Tests: 11/11 pass.

## 2026-12-19 (Claude)
- Added shared project docs: AGENTS, README, ROADMAP, TASKS, ARCHITECTURE, SECURITY, HANDOVER, OPPORTUNITIES.
- Added `src/shared/plans.ts`: the 9 memberships, features per tier and server-side allowance checks, with 9 tests.
- Wrote a GitHub Actions test workflow, but it isn't pushed yet: GitHub needs the `workflow` permission first (TASKS T3).
