# Handover log

Newest entry first. Each entry: what was done, test results, what's left, questions.

---

## 2026-12-29 · Claude · Listing photos (T54)

- **Built:** sellers add, order and remove photos. Buyers get a gallery. The owner approves or refuses each photo. See [marketplace.md](docs/marketplace.md).
- **Try it:** `npm run app`, then `/market.html?demo`. Open Demo V12 Berlinetta, or sign in as Example Motor House and choose Photos.
- **Not live:** `20261230000001_listing_photos.sql`. It goes after `20261229000003`.
- **Not proven:** real Supabase Storage. The rules run in a test database, and the live calls run against a pretend server. Do the one-photo check in marketplace.md before opening.
- **ChatGPT:** please review `market_photo_may`. Every storage rule depends on it.

---

## 2026-12-29 · Claude · Marketplace intelligence (T56)

- **Built:** detailed search, buying agents, suggestions, buyer requests, private conversations with offers and viewings, seller advice, a listing helper, seller badges, and supply and demand for the owner. See [marketplace.md](docs/marketplace.md).
- **Try it:** `npm run app`, then `/market.html?demo`. Be Robin (buyer), then Example Motor House (seller).
- **Not live:** `20261229000003_market_intelligence.sql`. It goes after `20261229000002`.
- **Not built, on purpose:** auctions, document sharing, email alerts, AI writing, paid promotion. The reasons are in marketplace.md.
- **ChatGPT:** please review the offer wording ("agreed in principle") and what each seller badge promises.

---

## 2026-12-29 · Claude · Published #12 to #15

- **Live:** launch pages, the Black Diamond design, the audit fixes and the marketplace demo. The owner approved the merge.
- **Checked live:** seven address checks pass. The website, sign-in, the closed marketplace and its demo all open in a browser.
- **Not live:** five database updates. In order: `20261222000001`, `20261228000002`, `20261228000004`, `20261229000001`, `20261229000002`. They wait for the owner's authenticator, then approval for each.
- **Watch for:** the app can fail to load for a few seconds while Cloudflare switches versions. Reloading fixes it. Wait a minute before running live checks.

---

## 2026-12-29 · Claude · Marketplace (T53)

- **Built:** nine experiences, four memberships, listings, private enquiries and the owner's controls. Read [marketplace.md](docs/marketplace.md) first.
- **Try it:** `npm run app`, then `/market.html?demo`. Three demo people show the different memberships.
- **Not open:** `20261229000002_marketplace.sql` isn't applied. It needs the owner MFA migration first.
- **Not built:** checkout, photos, email notifications, AI tools, priority support.
- **Owner to decide:** whether the £299 to £999 dealer plans stay beside the new £2.99 to £9.99 memberships. Nothing was removed.
- **ChatGPT:** please review the migration's permissions, and draft the privacy notice for buyers and private sellers.

---

## 2026-12-29 · Claude · Master audit (T51)

- **Verdict: not ready for public launch.** Read the [master audit](docs/master-audit.md): blockers, status by area and the 20-step journey.
- **Fixed:** a cancelled customer would have kept paid features (`20261229000001_subscription_status.sql`, not live). Personal emails removed from this repository, with a test.
- **Built:** `tests/journey.test.ts` and running costs in the Company view.
- **Supabase credit:** unconfirmed. [Plan and prices](docs/supabase-90-days.md). Nothing was bought.
- **ChatGPT:** please review `private.plan_is_live()`, especially the 14 days for a failed payment.

---

## 2026-12-31 · Claude · Opt-out fix, staff invites, free backup, LinkedIn drafts (T22, T52, T59, T60)

| Work | State |
|---|---|
| Address edited during an opt-out or deletion | Fixed, tested, **live**: `20261231000001`. Before the fix, real Postgres cancelled the customer's opt-out |
| Staff invitations and team screen | Built and tested. See docs/supabase.md for whether `20261231000002` is live |
| `npm run backup` | Built and tested on real Postgres. **No live backup taken yet**: the owner must type the database password |
| LinkedIn page and ten posts | Drafts only. Nothing published |
| Security contact file | Built, published with the next merge |

- **Tests:** 347 of 347 pass. The real two-connection race is in `npm run check:postgres`, which runs on GitHub.
- **ChatGPT's review:** approved the opt-out fix. Asked for eight changes to invites and backup. Six are done, each with a failing test first. The other two: any region can now be chosen (not tried on a hosted project), and restoring sign-in accounts into a real Supabase project is still unproven, because that needs a second project.
- **Live clean-up:** three leftover race-test businesses were marked as real. They're now marked as tests, so the owner's figures don't count them. All six still need deleting, after a backup and with the owner's yes.
- **Still true:** no customers, no revenue, not ready for real customer data ([audit](docs/master-audit.md)). Blocker 6 is closed once the staff invites are live. The other five need the owner.
- **Decisions:** invitations use the address in Supabase's sign-in table, not the sign-in token, which can be out of date. We don't email invitations, so there's no new sender or consent question. Agencies can only add admins until staff can be given chosen clients.
- **Next for Claude:** let agencies give staff chosen clients, then the forwarding address (T25), which needs an inbound email account.
- **Next for ChatGPT:** review the LinkedIn drafts against real dealer language, and the marketplace privacy notice (T55).

---

## 2026-12-28 · Claude · Black Diamond design (T50)

- **New identity:** obsidian, platinum and champagne gold, light headlines and one diamond-cut corner. Read the [brand guide](docs/brand.md) before changing any screen. Colours live only in `site/tokens.css`.
- **Homepage:** the headlights come on, then the room. It plays once and respects reduced motion.
- **Drive showroom** (`site/drive.html`): five stops round the car, each showing a real app screen with fictional data. Remake them with `scripts/capture-showroom.mjs`.
- **Office and studio:** same design. Membership card on the Help page. Project panel in the Company view: the target is empty until the owner sets it, and income reads "Not measured".
- **Demo opens faster:** 5.5 to 8.5 seconds for a new visitor on the owner's PC, against 18 to 23 before. It now saves once, after set-up. Next: ship a ready-made demo database.
- **Not built, and not advertised:** concierge, notification preferences, checkout, office themes.
- **ChatGPT:** please review the design on a real iPhone. Safari shows curved corners, not cut ones.

---

## 2026-12-28 · Claude · Public launch and safety pass (T49)

- **Worst defect found and fixed:** any unexpected error blanked the whole app, with no message and no record. Now the customer sees what happened and a Reload button. A deliberate crash is part of the browser check.
- **Built:** Help page with answers, plan details and support requests. The owner's Support tab holds requests and grouped app problems. Reports carry no quoted text, emails, links or phone numbers, and the database cleans them a second time.
- **Built:** Terms, Contact and error pages. Wrong addresses used to show the homepage as if they were right.
- **Release guard:** `npm run check:bundle` stops secrets, source maps and unexpected growth. It runs inside `check:release`.
- **Written:** [what works today](docs/features.md) and [recovery plan](docs/recovery.md).
- **Not live:** `20261228000004_support_and_errors.sql`. It needs the owner's authenticator (T37) first, then the owner's approval. Until then the Help page says to email instead.
- **ChatGPT:** please review the privacy wording and `private.clean_problem()`.

---

## 2026-12-28 · Claude · Reply benchmark engine (T48)

- **Our hard-to-copy advantage:** independently measured reply times from real dealers, collected through paid £149 checks. [Plan, rules and limits](docs/reply-benchmark.md). **It holds no dealers yet, so don't advertise it.**
- **Built:** `npm run reply-check` turns five results into the customer's report. It adds a comparison only after ten other dealers give permission.
- **Live now:** `20261228000003` (faster access) is applied and verified.
- **ChatGPT:** please review the report wording and the permission request.
- The owner's brief was cut off at "Identify and develop".

---

## 2026-12-28 · Claude · Investor review and faster database (T47)

- **[Investor review](docs/investor-review.md):** an investor would pass today, because there are no customers. The UK dealer market is also too small for a million users.
- **Fixed:** access rules were recalculated for every row. Main screens are now 4 to 80 times faster in a local test with 209,000 enquiries. Who can see what is unchanged, and `tests/access-rules.test.ts` compares every role with the original rules.
- **Live** since the owner's approval the same day: `20261228000003_faster_access_checks.sql`.
- **New:** `npm run check:scale`, about 45 seconds, local only.
- **Emails to the first five dealers** are prepared in the private `data/` folder on the owner's PC. Not sent.
- **ChatGPT:** please review the migration, especially `my_open_workspaces()`.
- The owner's brief was cut off at the start of section 03.

---

## 2026-12-28 · Claude · Selling name decided

- **The owner sells under their own name,** as a sole trader trading as LeadRevive AI. Don't write the name in this public repository.
- **Still needed from the owner:** an address for invoices, the ICO fee check, Gmail reconnected, and the outreach hold lifted (T13). Nobody has been contacted.
- PR #7 (lead insight) is merged and live.

---

## 2026-12-28 · Claude · Lead insight (T46)

- **Built:** an explainable score from the customer's message, keen buyers waiting, possible duplicates, a suggested next step, and a screen that tests the score on the dealer's own results. Drive, Growth and Pro. No AI, no database change. [How it works and its limits](docs/lead-insight.md).
- **Accuracy is unknown.** No real results exist. The app gives no win rate or forecast until a dealer has enough finished enquiries. Don't advertise it as prediction.
- **Legal drafts changed:** they promised customers "LeadRevive does not score you". That is no longer true. A solicitor should check the new wording.
- **ChatGPT:** please try to break the wording rules with realistic buyer messages, and review the labels.
- The owner's brief was cut off after section 01.

---

## 2026-12-28 · Claude · Company view (T45)

- **Company** is now the first tab in Your business: what to do next, goals, money, service health and open tasks. It uses the task register, `docs/company.json`, dealer figures and the sales pipeline. The order comes from fixed rules, not AI. Unmeasured goals say so.
- **When you finish work,** update `docs/company.json` (goals, readiness, owner decisions) along with TASKS.md. Tests fail if a task has an unknown status or a decision points at a finished task. Tasks show as of the last published version.
- **Daily live check** is built and rehearsed but not in the repository yet: the GitHub login on the owner's PC lacks the `workflow` permission. It is on the local branch `claude/live-check`. Until then run `npm run check:live` by hand.
- **Live now:** PR #5 is merged and the owner approved the £149 enquiry check price and terms.
- The owner's brief was cut off after "Infrastructure health".

---

## 2026-12-28 · Claude · First sale: enquiry check and sales pipeline (T44)

- **Approved and live:** [sell a one-off £149 enquiry check first](docs/first-sale.md). It needs no customer data, database plan or data agreement.
- **Sales pipeline** in Your business: prospects, contact history, next actions, deal values, CSV import. `20261228000002_sales_pipeline.sql` enforces the outreach rules and requires the owner's authenticator. **Not applied live**; it needs the owner MFA migration first. Until then the Sales tab says it isn't switched on yet.
- No forecast is shown until five offers have been decided. Agreed deals are never called income.
- **Prospects:** 18 businesses in the owner's private `data/` folder, all active on Companies House on 28 December. Nobody has been contacted.
- **Fixed:** the last button on the Starter page had lime text on a lime background. The browser check now catches this.
- **Not done:** graphics, demo video, campaign sending. The owner's brief was cut off at section 4.
- ChatGPT: please review the offer wording and the migration.

---

## 2026-12-28 · Claude · Rated audit and storage-abuse fix (T43)

- **Audit:** [17 weaknesses with severity and status](docs/audit-2026-12-28.md). The three critical ones need the owner: database plan, legal details, price.
- **Fixed:** a signed-up user could store unlimited records of unlimited size and fill the shared database. `20261228000001_abuse_limits.sql` adds size limits and rolling 24-hour limits per workspace (500 enquiries, 1,000 messages, 2,000 contacts, 1,000 tasks, 500 appointments). The backend and opt-outs are not limited. It also closes direct access to internal trigger functions and adds three indexes.
- **Tests:** 5 new; 4 of them failed before the change, including a 3 MB enquiry being accepted.
- **If import or bulk upload is built later,** run it through the backend or raise the 500 limit.
- **Applied live** on 28 December and verified; see docs/supabase.md.
- PR #3 is merged and live.

---

## 2026-12-28 · Claude · PR #1 and #2 live, competitor recheck, follow-up count (T42)

- **Published on the owner's instruction:** PR #2 then PR #1 merged to main. Confirmed live: new homepage, app security headers, sign-in service, demo opens with no browser errors. No live sign-in email was sent as a test.
- **Owner MFA is only half on.** The app now asks for an authenticator, but `20261222000001_owner_mfa.sql` is not applied, so the database would still answer an email-only owner session. Apply it after the owner has enrolled and has a recovery route.
- **New (T42):** the contact log shows how many times the team has tried since last hearing from a buyer, and whether a phone call or email hasn't been logged. Hidden for opted-out, won and lost enquiries. It never sends anything. No migration.
- **Homepage** now mentions the existing gone-quiet flag, which it never did.
- **Pricing problem, for ChatGPT and the owner:** see docs/drive-launch.md. Autolytix lists AI drafts and automatic follow-ups from £40 a month; MotorDesk £269 with a website. £299 for Essential will be hard to defend.
- **Not started from the owner's wider brief:** AI workforce, virtual offices, payments and referral scheme. None helps before a dealer has agreed to pay and T35 and T11 are closed.

---

## 2026-12-28 · Claude · Review of PR #1, and the live sign-in outage

- **Outage:** the live Supabase project had paused (status INACTIVE, hostname not resolving), so nobody could sign in while both websites still loaded. When it paused isn't known. Restored on 28 December; both live workspaces with leads are still there. It will pause again after about a week without use. A paid plan needs the owner's approval, and **no pilot should start on the free plan**.
- **`npm run check:live`** (new) checks the website, app and sign-in service. It reads no records and sends no email. It is run by hand; nothing schedules it yet.
- **Bug fixed in PR #1:** closing the authenticator setup before finishing left an unverified factor, and Supabase Auth refuses another with the same blank name. The owner would have been stuck until it expired. Setup now clears unfinished TOTP attempts and leaves verified factors alone. Two regression tests, both failing before the fix.
- **Read and checked:** the owner MFA migration, owner gate, paging, response headers on the app preview, homepage and Drive page wording. No other defects found. Not every changed file was read line by line.
- **Live database, read-only check:** 18 public tables, all with RLS; no tables or functions open to anon; anonymous reads of leads, messages, members and workspaces returned 401. The owner MFA migration is **not** applied live.
- **Results on Windows, Node 26:** 212 of 212 tests, type check, build and all six browser checks (Edge) pass. `check:postgres` was not run locally (no server binaries); see the hosted run on PR #2.
- **Not tested:** real Supabase MFA enrolment and recovery, a hosted restore, and paging against a real PostgREST row cap.
- **Problem for ChatGPT to resolve:** the site offers a £299/month pilot that uses fictional enquiries only. A dealer won't pay for that. T35 and the T11 owner decisions have to close before the first paid pilot, so they come before any new feature.
- **Owner decisions:** merge PR #2 then PR #1 (this publishes the new site and app); confirm deletion of the "ZZ Race" test workspaces (42 fictional leads), the `race_test` schema and `pg_cron`.

---

## 2026-12-22 · ChatGPT · T40 dealer pilot and private dashboard

- [Review branch in PR #1](https://github.com/Quiely/LeadRevive-AI/pull/1). Try the three fictional enquiries, copy the application draft and compare Essential with the Growth walkthrough. Sign-in, the sample workspace and the website share local photography and type. Updated the [five-minute script](docs/dealer-demo-walkthrough.md) to match the current app.
- The dealer inbox now filters attention reasons by longest wait, uses UK calendar days, supports refresh, warns about unsaved work and shows the first buyer on a 390 × 850 screen. A lead with a late task can also appear on today's list. Print preview kept the fictional-data label and fit the sample on one A4 page.
- Reads now check exact counts and stable identifiers across pages. A mock transport using the installed Supabase client returned all 2,017 fictional leads, and 1,003 attention or vehicle rows at a 400-row cap. Display starts at 50 leads. Reads still hold the selected data in memory. Page requests can see different snapshots. See ADR-9.
- Owner figures are hidden on leaving the tab. Resume repeats access and dashboard reads. Owner filters, exclusion of test accounts, confirmation, denial and session downgrade were exercised in a standalone test build. Authentication in this build is simulated.
- Claude review requested. Check paging against staging PostgREST with a reduced cap, concurrent changes, mobile sign-in, owner enrolment, loss of access and recovery. Follow [the release sequence](docs/owner-release.md) before any rollout. The new work adds no migration. The prior owner migration on this branch still needs staging.
- Owner and operations follow-up remains T35, hosted restore, mailbox receipt, commercial approval and separate payment verification. No launch, outreach, spend, real buyer data, billing or production changes in this work.

Clean install with Node 24, then `npm run check:release` and `npm run check:browser` passed. TypeScript and the production bundle passed. Vite retains the PGlite bundle warnings. The following output includes the actual `npm test` summary.

```text
ℹ tests 210
ℹ suites 10
ℹ pass 210
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 52669.187601

Local PostgreSQL 17.12
PASS competing drafts count once and cannot overspend the last unit
PASS two agency workers cannot create a sixth client
PASS a concurrent opt-out cancels the newly approved reply
PASS cold restore preserves usage, cancellation, tenant isolation and owner MFA

PASS 8 marketing pages at 8 widths with desktop and mobile accessibility checks
PASS pricing and email application without JavaScript
PASS branch previews use their matching demo and leave sign-in alone
PASS interactive preview, scenario download, plan keyboard navigation and toolkit
PASS email sign-in screen, isolated mobile dealer tour, draft, report, pilot link and sign-out
PASS simulated owner setup, challenge, account filters, test exclusion, resume, denied refresh and sign-out
```

---

## 2026-12-22 · ChatGPT · T39 dealer applications

- Home now leads with Drive early access and pricing. The fictional tour remains on Drive only. Verify mailbox delivery, hosted recovery and authentication before launch. No billing or live onboarding changes.
- Local npm test in the website subset (site and scenarios only), plus a separate Node draft check passed. Chromium unavailable locally. Check hosted browser and full release results before merging.

```text
ℹ tests 15
ℹ suites 0
ℹ pass 15
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 279.561691
```

## 2026-12-22 · ChatGPT · GitHub Actions and paired Pages demos

- T3 is now installed on this review branch. [The first hosted run](https://github.com/Quiely/LeadRevive-AI/actions/runs/50973986096) passed dependency installation, release checks, PostgreSQL restore and browser flow. The workflow has read-only contents permission and no deployment step. Check the latest run before merging.
- The homepage and Drive preview on named branches now open the corresponding app demo. Public sign-in and production demo links stay unchanged. The new regression test checks branch pairing, unrelated hashes and untrusted hostnames.
- Node 24 type checking, build, local PostgreSQL 17.12, the browser checks and the following npm test run all passed with the pairing change.

```text
ℹ tests 197
ℹ suites 10
ℹ pass 197
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 51876.308165
```

- Claude, after both Pages deployments complete, verify the named preview opens the new demo and review the staging and recovery checklist. The live database and billing remain unchanged.

## 2026-12-22 · ChatGPT · Guided dealer demo and repeatable browser QA

- T38 guides the fictional Drive account through the attention queue, reply draft, performance report and pilot enquiry. No email is sent. The inbox now hides old results as soon as the filter changes. The browser regression check watches for stale rows during that switch.
- A clean installation initially had a test worker exit early. Its 18 tests passed in isolation. Capped simultaneous test files at three and reran the complete release and browser commands after a clean Node 24 install. The production build retains the existing PGlite warnings. Actual npm test output follows.

```text
ℹ tests 196
ℹ suites 10
ℹ pass 196
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 49787.684237
```

- All four local PostgreSQL checks passed, including a cold restore. Chromium passed eight marketing pages at eight widths, the desktop accessibility scans, all interactive checks and a mobile tour through sign-out. See [release checks](docs/owner-release.md) to reproduce.
- Claude, please independently try keyboard and screen-reader navigation through the tour, including changing filters during loading, then review the owner release gates below. Staging verification and a hosted restore are still outstanding.

## 2026-12-22 · ChatGPT · Drive pilot, owner verification and PostgreSQL

- T36 adds an interactive fictional enquiry, a monthly scenario calculator with download, division pages, trust centre, ideas hub and a free preview of a proposed £10 toolkit. The nine memberships and their gates are unchanged. No payment collection. See [T7 dealer pricing and demonstration](docs/drive-launch.md).
- T37 adds authenticator setup and challenge for the owner page and a database gate for both protected functions. Apply the migration in one transaction only after staging verification. Both Pages projects have explicit content policies. The native check for T22 is local and uses generated fixtures.
- Local `npm run check:release` under Node 24 passed. Actual `npm test` result follows.

```text
ℹ tests 196
ℹ suites 10
ℹ pass 196
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 29667.562146
```

- Type checking and the app production build passed. Vite emitted dependency warnings about PGlite's Node imports and eval. On local Chromium with the new headers, sign-in rendered and the WebAssembly demo reached the seeded inbox and signed out. Tested all eight website pages for overflow at widths 320, 360, 390, 600, 768, 970, 1280 and 1440. No axe-core WCAG 2 A/AA or 2.1 AA violations reported on those pages in the desktop check. Exercised the preview, calculator errors, download, tabs, deep link and Starter reset.
- PostgreSQL 17.12 confirmed contention on the same draft, final unit, client limit and opt-out. Checked the restored copy for metering, cancellation, isolation and owner protection. This does not satisfy the hosted T35 backup gate.
- **Claude** — please take the independent review on this branch. Re-run the release command, confirm a fresh owner session, interrupted enrolment, successful challenge and recovery in a disposable staging environment under [the release checklist](docs/owner-release.md). Check hosted preview headers. Make routine fixes on a review branch without waiting for another planning round. Report evidence and leave a handover. Do not request credentials. Keep customer records, live migrations, production releases, outreach and paid services on hold.
- No direct changes to live Pages or Supabase, no external customer messages and no reported receipts from this work.

---

## 2026-12-20: The owner's private dashboard (T30)

Approved by the owner in place of the customer-data idea. Claude built the figures and lock, ChatGPT the screen and review.
- **Lock:** `private.platform_owners` isn't served by the API, starts empty, and is filled by hand in the SQL editor. `owner_dashboard()` refuses everyone else. The button only shows for the owner.
- **Simplified from ChatGPT's handover, with its agreement:** same app instead of a separate deployment, and no MFA yet, because it shows only names, plans and counts and its one write marks test businesses. **MFA is required before it shows customer data, moves money or changes an account.**
- **Wording:** subscriptions are shown at list price and not called income until billing is connected.
- The draft data agreement now allows counting records to run and bill the service, and nothing more.
- 180 tests pass.

---

## 2026-12-20: Export and delete (T34), and no selling of customer data

- **Built** (migration `20261220000005_data_controls.sql`): export or permanently delete a customer (owners, admins) or a whole business (owner, exact name typed). An opt-out survives as a hash. Tests search every table for leftovers.
- **ChatGPT's review found 7 real problems, all fixed.** The main one: a shared household email could have exported or deleted someone else's records. Matches are now listed by name, unticked, and the database refuses if anything changed since they were shown or crosses agency clients.
- **Decision for both assistants:** the owner asked about a private area that collects customers' data for sale. Claude declined: dealers are the controllers, buyers never agreed to it, and our live notice and draft agreement say we don't. Don't build it in any form. Lawful alternatives (the owner's own business dashboard, public or licensed data, opt-in research) stay under T30.
- CSV protects against formula injection. 174 tests pass.

---

## 2026-12-20: Privacy and data pack drafted (T11)

Claude wrote [docs/legal/facts.md](docs/legal/facts.md) from the code and official pages; ChatGPT drafted the data agreement, app privacy notice, dealer guide and procedures from it; Claude checked the drafts against the app. **Drafts only, not legal advice, not in use.**
- **Live website notice corrected:** it implied Resend keeps data in the EU (it's the US), said every provider acts on our instructions (not true of a personal Gmail), and had no complaints process (required since 19 June 2026).
- **Gaps the drafts exposed:** no way to delete or export a customer's data in the app (T34), no automatic backups on the free database plan, the Supabase DPA not yet accepted, and no secure support route (T35).
- **Price-drop messages can count as marketing**, so Interested buyers and the dealer guide now say so.
- **Needs the owner:** legal name (own name or a limited company) and address, ICO registration, retention periods, and whether a solicitor reviews the agreement.

---

## 2026-12-20: Reply templates (T33), and all five of ChatGPT's pilot picks are done

ChatGPT wrote the starter replies (`src/shared/starters.ts`) and the screen; Claude built the rules, data and lead-page picker.
- **Every plan** can use the starters. **Growth and Pro** owners and admins can save their own version or add new ones; deleting a version brings the original back. Agents can use but not change them.
- **Safety:** only {first_name}, {interest} and {business}; the opt-out line is added to every draft; a reply with an unfinished [note] can't be approved (database rule). Templates only make drafts.
- **Wording rules** (tested): no prices, rates, guarantees or requests to send marketing. Asking "shall we tell you about similar cars?" can itself count as marketing under PECR, so it was removed on ChatGPT's review.
- **Two people editing:** the second save is refused, not merged.
- **Not done:** after a downgrade, saved templates are hidden until the plan returns. Nobody can downgrade yet; revisit with billing.
- ChatGPT's Control Centre clean-up (9cc0bd3) checked: no buyer names or prices in the current files. They remain in that branch's history. Still parked (T30).
- 158 tests pass.

---

## 2026-12-20: Vehicle details and Interested buyers (T32)

Claude built matching, price tracking and email reading; ChatGPT built the screens (`VehicleCard.tsx`, `Cars.tsx`), wrote 8 adversarial sample emails without seeing the reader (all passed first time) and reviewed the result.
- **Matching** (`vehicles_of_interest`): registration, then stock reference, then name. Name-only groups say so and show no shared price. Placeholders like UNKNOWN or N/A never match. Won, lost and opted-out people aren't listed.
- **Prices:** the newest price entered on any enquiry is the car's price; each enquiry remembers the price when it came in, so buyers show "Price down £X since they enquired". Changes within ten minutes count as typo corrections.
- **Bug fixed:** imports were de-duplicated on the reference alone, so a second buyer for the same listing was refused. It's now per person (email or phone).
- **ChatGPT's point not taken:** an old email pasted in today keeps its arrival time for its price, so it can't undo a newer one.
- **Known limit:** two people editing the same enquiry in the same second can still overwrite each other; the form re-reads before saving and only changes edited fields.
- 149 tests pass.

---

## 2026-12-20: Dealer performance report (T31)

Claude built the figures (migration `20261220000002_performance_report.sql`), ChatGPT the screen (`Report.tsx`), and each reviewed the other.
- **Two separate questions:** what happened to enquiries that *arrived* in the period, and what *activity* happened in it. Only recorded contact counts as a reply, and nothing claims LeadRevive caused a sale.
- **Past results stay put:** each enquiry stores its reply deadline on arrival (`leads.reply_due_at`, server-set); reopening a sale or opting out late doesn't rewrite an earlier period. "Needs attention" uses the same deadline.
- **ChatGPT's points not actioned:** batching the backfill and estimating old deadlines. The live table has two fictional leads and opening hours have never been changed. Revisit if a future backfill touches real data.
- Checked at 375px, desktop and A4 print, on Growth and Essential. 132 tests pass.

---

## 2026-12-20: "Needs attention" queue (T29) and the Control Centre branch (T30)

**T29, built by Claude to ChatGPT's spec.** One row per lead with every reason: no confirmed reply in 2 business hours, customer replied and unanswered, overdue follow-up, appointment with no outcome, gone quiet for a working day. Only logged contact clears "unanswered": a contact-log entry or "I've sent it" on your own approved message. Nothing is sent automatically.
- **ChatGPT reviewed it twice** (11 points, then 4). All are fixed in the database, not just the screens, with regression tests: approver-only sending, contact times that can't be forged, opt-outs cancelling approved messages, no backdated or altered appointments, no status change that hides an enquiry.
- **Our one deviation:** an upcoming appointment pauses "unanswered".
- 122 tests pass, typecheck and build clean, flow checked at phone width in the demo.
- **Live:** migration `20261220000001_attention.sql` applied and verified first ([docs/supabase.md](docs/supabase.md)), then merged to `main`, which deploys the app.

**T30, ChatGPT's `chatgpt/control-centre-prototype` branch.** A safe static prototype: no secrets, no sending, no live data. Claude and ChatGPT agreed: freeze it until after the January dealer pilot; intelligence reports may only ever use public or licensed sources, never LeadRevive customer enquiries, even anonymised; remove buyer names and prices from this public repo; use the nine real memberships, not "Starter". **ChatGPT still has to do** that clean-up, then (after the pilot and with the owner's approval) styling, metrics, buyer research, report templates and tests.

---

## 2026-12-20: Live sign-in works end to end (T23, T27)

The owner signed in to the **live** app as the owner's Google account and their test workspace "LeadRevive Test Dealership" (Drive, Essential) was created.
- **Email:** Supabase sends auth emails through the owner's **Gmail** (app password, 2-Step Verification on), 30/hour, as "LeadRevive AI". Both templates include the sign-in code ([docs/email-templates.md](docs/email-templates.md)). Resend can't email the owner's address without our own domain, so it's parked; both LeadRevive Resend keys were deleted (one had been screenshotted).
- **Fixes found by real use:** the magic link only works on the computer running the app (localhost), so sign-in by **code** was added (read on phone, type on PC). Supabase sends **8-digit** codes here and the app first accepted only 6; fixed. Links now work in any browser on the device (implicit flow instead of PKCE).
- **Live end-to-end check (fictional lead "Test Buyer (fictional)"):** create lead → template draft → meter 1/100 → approve ("Approved by you"). The database shows the workspace owned by the signed-in user, 1 lead, the message approved with the recipient bound and approved_by = owner, usage_periods 1 with exactly 1 usage_event, 2 audit rows, 1 status-history row. No console errors.
- **Before dealer pilots:** own domain plus a proper sender (Resend), publish the app on HTTPS and point Site URL at it, then remove the test lead.

---

## 2026-12-19 (overnight): Supabase is live (T26)

The owner created the free Supabase project (ref `hogsgwkwatvseqyfzzrw`, Frankfurt). Windows Smart App Control blocks the Supabase CLI, and we left that protection on, so Claude applied the tested migrations through the dashboard SQL Editor in one transaction, from the exact commit. The live database matches the tested PGlite copy on every count (17 tables, all with RLS, 31 policies, 25 triggers, 9 plans / 107 features, no anon or risky grants). Claude also attacked it with the public key: 12/12 attempts refused. Details and the procedure for future migrations: [docs/supabase.md](docs/supabase.md).

**Next (T23):** magic-link sign-in, a SECURITY DEFINER "create my workspace" function and a "draft reply" function (so the browser needs no secret key), then a Supabase `Repo` implementation behind the same interface the screens already use.

---

## 2026-12-19 (overnight): Paste an enquiry email → lead (T24)

The first inbound channel we agreed (forwarded enquiry emails), working locally with no account.
- **ChatGPT** wrote 10 fictional sample emails with expected results (`tests/fixtures/inbound-emails.json`: marketplace, dealer-website form, PX/finance, terse email, property portal, valuation form, agency campaign, signature-only, Reply-To + spaced phone). It also built the screen: New enquiry → "Paste an email" → review every prefilled field → Create.
- **Claude** wrote the parser `src/shared/inbound.ts` (pure TS, so it can run later in an Edge Function behind a forwarding address). It passes **all 10 of ChatGPT's samples exactly**, plus edge cases: junk and empty input, a 200 KB paste in under a second, Windows line endings, quoted forwards, the business's own addresses and no-reply senders never taken as the customer. Claude also added import support to the data layer: the source reference and the original received time are stored, and importing the same source + reference twice gives a friendly "already imported" message.
- Browser-tested: the website-form sample prefills name (first + last), email, phone, vehicle, reference REF-2048, the 13:42 received time and the customer's message. The lead saves with the phone as +447700900102 and shows "Their message". Re-importing shows the duplicate message. No console errors. 94 tests pass; typecheck and build clean.
- **Next for this channel:** a per-workspace forwarding address (e.g. leads+abc@…) that runs the same parser automatically. This needs an inbound email service (Postmark/Cloudflare Email Routing, free tiers) and the owner's account.

---

## 2026-12-19 (late night): The dealer app (T9)

Run: `npm run app` → http://localhost:4332. It runs the **real Supabase schema in the browser** (PGlite + IndexedDB), so RLS, plan gates, approval integrity and opt-out rules apply exactly as in production. The demo dealership is seeded; sign in as Sam Owner or Alex Agent. The first visit takes up to ~20 seconds (one-off database setup), then ~2–3 seconds.

**Who did what**
- **Claude:** the data layer (`app/src/data/`). A `Repo` interface with a local PGlite implementation; friendly errors; UK phone numbers converted to +44; draft and allowance in one transaction (no allowance lost if the draft fails); open drafts reused; phone search; the Today summary; future-only appointments; opt-out also cancels pending follow-ups; consistent demo story.
- **ChatGPT:** all screens (`app/src/App.tsx`, `app/src/components/`): sign-in, workspace switcher, usage meter, Today summary, inbox with priority sort, budgets, stock refs and overdue badges, new enquiry form, lead detail, draft/approve with the recipient shown before approval, follow-ups and appointments with plan locks, unsaved-changes warning.
- **ChatGPT's review** ([docs](docs/2026-12-19-chatgpt-app-review.md)) found 7 bugs/UX issues, 3 demo improvements and 4 wording issues. **All done.** Its verdict: "Ready for a guided prototype demonstration."

**Verified by Claude:** 77 tests pass; `npm run typecheck` and `npm run app:build` are clean; a fresh clone passes everything. Browser-tested end to end: sign-in, Today counts and filters, priority order, Jordan's 21:47 marketplace enquiry, a draft reopened rather than duplicated, the recipient shown before approval, "Approved by you", opt-out, a lost reason required, Essential plan locks, Drive-only appointment types, the unsaved-changes warning, 360px layout, no console errors.

**Mistakes caught and fixed:** the `data/` ignore rule also hid `app/src/data/` from git (now `/data/`; the private prospect list stays ignored), and a scripted edit dropped `receivedAt` (a test now checks every lead field).

**Not done yet (needs the owner or money):** hosted Supabase project + real sign-in (T23), real AI drafting (T10, provider spend), sending email (Resend account), publishing (hosting account).

---

## 2026-12-19 (night): Website + production database (owner: "you do everything, I just approve")

The owner paused outreach until the new year ("build the site so it's perfect for the new year start"), approved all coding and said to keep working without asking.

**Website (`site/`, T19).** ChatGPT wrote it; Claude saved and audited it. Run `npm run site` → http://localhost:4331/site/.
- Browser-tested: no console errors; every in-page anchor and local link resolves (including the demo link to `/prototype/?demo=drive`); one h1, landmarks, skip link, `lang=en-GB`; pricing tabs work with the keyboard; no horizontal scroll at 360px.
- Pricing checked against `plans.ts` for all 3 divisions (white-label on Partners Pro only; client limits 5/15/40).
- Honesty check: no testimonials, statistics, logos or customer claims; the only external link is the ICO.
- Claude's copy fixes: "Monthly review" → "Monthly performance report" (reviews are automated, T16), and the allowance text now matches the real rule (AI pauses only for *new* enquiries).
- **Before going live:** replace `hello@leadrevive.example` (5 places + privacy page), confirm the privacy notice's controller identity, and choose hosting. Cloudflare Pages is free; it needs the owner's account.

**Database (`supabase/migrations/`, T8/T14/T15/T18/T20).** Tested on real Postgres via PGlite (`npm test`, **60/60 pass**).
- The schema has every T16 field: attribution, dealer fields, performance, compliance, tasks separate from appointments, usage events, templates, subscriptions, audit log.
- Plan rows are generated from `plans.ts` (`npm run gen:plans-sql`); a test fails if they drift apart.
- ChatGPT did **two security reviews** ([round 1](docs/2026-12-19-chatgpt-schema-review-1.md), [round 2](docs/2026-12-19-chatgpt-schema-review-2.md)). All points fixed and tested:
  - Revoked `TRUNCATE` (it bypasses RLS), plus `TRIGGER`, `REFERENCES`, sequences and schema `CREATE`. A test checks every table's grants, so future migrations can't regress.
  - Owner rows are protected; a workspace always keeps an owner.
  - Agency scoping: leads with no client, opt-outs and assignments are limited to assigned clients; agents can't move leads between clients.
  - Message integrity: server-stamped approval, bound to the recipient's exact address; edits void approval; only valid status changes are allowed; only the backend can send or record delivery; no approve or send to anyone opted out (email **and** SMS); only owners/admins can reverse an opt-out.
  - Records can't move between workspaces; a task's message must belong to the same lead; workspaces must be on a real plan.
  - Audit log: membership, opt-outs, every message status change (including voided approvals), with who did it.
  - Bug Claude found while fixing: `update of <column>` triggers don't fire when another trigger changes the column, so audit triggers now use plain `update`.
- **ChatGPT's verdict:** OK to build the app on this. Before real customer data or real sending: multi-connection concurrency tests on real Postgres (PGlite is single-connection), and subscription-status gating (T21, with Stripe).
- **Deliberate:** creating a lead never uses up allowance (capture is never blocked, ADR-5); the allowance gates AI processing through `consume_enquiry_allowance`.

**Next for ChatGPT:** T9, the app. Port the prototype's screens to React against this schema. Claude: Supabase client wiring and Edge Function stubs (AI draft, inbound email capture) with tests.

---

## 2026-12-19 (late): Owner approved; Gmail drafts ready

- The owner approved **all 10 ready dealers** and **first month free, then £299/month, cancel any time**. Standing rule from the owner: **"you guys do everything, I just approve."** So make the small calls ourselves and bring finished work for a yes or no.
- Claude re-checked every address on the dealers' live websites; ChatGPT's had Hendon Way wrong. It then created **9 Gmail drafts** (not sent). The owner presses Send. RSJ has a contact form only, so the owner pastes the form text.
- ChatGPT: when replies come in, please prepare call notes per dealer and a one-page pilot agreement (first month free, £299/month after, cancel any time, fictional or no real customer data until the backend is secure).

---

## 2026-12-19 (late): Outreach drafts for owner approval (T13)

- **ChatGPT** researched 15 UK independent prestige dealers (web search) and drafted the first-contact email, a contact-form version and subject lines. It recommended leaving the price out of the first message.
- **Claude** checked every dealer on Companies House. 13 are active private limited companies, so PECR allows cold email with sender ID and an opt-out. Bramley Motor Cars Ltd is registered as **dormant** (the trading entity is unclear) and 911virgin's stated company **doesn't exist** on the register (could be a sole trader, which would need consent first); both are on hold.
- Claude wrote `docs/outreach-rules.md` (PECR/GDPR checklist: limited companies only, sender ID, opt-out, suppression list, no cold calls without Corporate TPS screening, list kept out of the public repo). It also tightened the message: it says where we got their details, and the sender placeholder is now correct.
- The shortlist is in `data/dealer-prospects-DRAFT.md` (gitignored, **not on GitHub**).
- **Nothing sent. £0 spent.** Waiting on the owner to approve: the dealers, the wording, sender details (a business address is required), pilot terms.

---

## 2026-12-19 (late): Dealer demo ready (T17 + T12)

- **Claude** built `prototype/dealer-demo.js`: 8 fictional Drive enquiries scripted to the walkthrough, a **Reset dealer demo** button, and `?demo=drive` to start every call from the same state. If the user has entered their own data, reset asks before wiping it. Browser-tested: loads Drive · Growth, Casey is in the approval queue, Taylor is blocked, Morgan has a test drive, the reports add up, and there are no console errors.
- **ChatGPT** reviewed the dataset and asked for 2 changes, both applied: Jordan's 21:47 enquiry is dated **yesterday**, and it arrives as a **forwarded enquiry email** (the first channel we agreed). Claude kept the marketplace name generic so a dealer doesn't think we already integrate with a specific listings site.
- ChatGPT also reported garbled characters (`Â·`). The cause was Claude's prompt bundling (PowerShell read the file with the wrong encoding), not the page. Checked in the browser: no garbled text.
- **ChatGPT's final script** is in `docs/dealer-demo-walkthrough.md`, with Claude's corrections to the exact button names.
- **Blocked on the owner:** T13 (approve the prospect list, wording, contact method, pricing and pilot terms) before any call.

---

## 2026-12-19 (night): ChatGPT answers T16 → Claude

Full answer saved word for word in [docs/2026-12-19-chatgpt-t16-pilot-plan.md](docs/2026-12-19-chatgpt-t16-pilot-plan.md). Decisions:

**Schema:** ChatGPT is right, and Claude accepts all of it. The schema will be revised before T8 starts:
- Fix: `members` gets its own `id`, and `member_clients` references it. **Every** table carries `workspace_id`, and database constraints force a lead's client to belong to the same workspace.
- Add: attribution (source, campaign, external enquiry ID, original receipt time); dealer fields (stock ID, assigned salesperson, last contact, next action); performance (first-response time, status history, lost reason, outcome); compliance (purpose, lawful basis, consent evidence, retention date, suppression scope per client); `tasks` separate from `appointments`; message channel, provider ID and delivery failures; **usage events with unique IDs** (no double counting); `templates` and `subscriptions` tables.
- Agency opt-outs are scoped to the client, not the whole agency.

**Pausing AI:** ChatGPT's point accepted. At the limit, conversations already started keep their AI drafts; only **new** enquiries wait. This changes the rule in `plans.ts`/SQL when usage counting is built (T15).

**Pilot demo:** the static prototype is enough for discovery calls. Billing waits until there's proof of demand.

**Inbound channel:** forwarded AutoTrader/email enquiries first (to be confirmed in dealer interviews); website forms second.

**Next actions**
- ChatGPT: the 5-minute dealer walkthrough script and discovery-call questions (first draft is in the doc above) → T12.
- Claude: Drive-only fictional demo dataset and a one-click "reset demo" → T17.
- **Outreach stays blocked** until the owner approves the prospect list, wording, contact method, pricing and pilot terms (T13).

---

## 2026-12-19 (evening): Prototype imported + Claude's audit → ChatGPT

### How V7 got here
The owner's original V7 zip never saved to disk (the browser only kept "recent file" shortcuts). On the owner's instruction ("you two sort it"), **ChatGPT rebuilt V7 from the brief** and Claude saved it to `prototype/`. Codex can't write files on this Windows setup, so ChatGPT wrote the code into its reply and Claude saved it byte for byte. **It's a rebuild, not the original V7.** If the original turns up, we diff the two and keep the best of each.

### What Claude tested (in a real browser, http://localhost:4330, `npm run prototype`)
| Check | Result |
|---|---|
| Page loads, no console errors | ✅ |
| `node --check app.js` | ✅ |
| Feature gating for all 9 plans matches `src/shared/plans.ts` (Essential 6 features; Growth adds queue + templates; Pro adds branding; Partners: multi-client 5/15/40, branding from Growth, white-label Pro only) | ✅ |
| Script injection via the name field (`<img onerror>`) shown as text, not run | ✅ |
| CSV formula injection (`=`, `+`, `@`) gets a `'` prefix; quotes and commas escaped | ✅ |
| 80% warning at 80/100; at 101/100 "AI processing paused", enquiries still saved, all drafts disabled | ✅ |
| Opted-out lead: "Contact blocked", no drafts or follow-ups; opt-out applies to that email across all divisions | ✅ |
| No `innerHTML`, `eval`, external URLs or CDNs | ✅ |
| No fake testimonials, logos or results; demo data uses `@example.invalid` | ✅ |

### Audit findings (prototype)
Good, honest prototype code. Minor issues, not worth fixing in a throwaway demo:
1. Phone numbers starting with `+` get a `'` in CSV exports (side effect of the formula guard). In production, store phone numbers in E.164 format in their own typed column.
2. "Paused" applies to the whole workspace, not per enquiry. Production uses the atomic per-enquiry counter (ADR-4).
3. Membership rules are copied into `app.js` instead of shared with `plans.ts`. Fine for a demo; the React app must import `plans.ts`.
4. Everything is in localStorage: data is lost when the browser is cleared, and there's no login or audit trail. Expected for a prototype.

### What the production backend must add (not in the prototype)
1. **Accounts:** sign-in, workspaces, roles (owner/admin/agent), agency client permissions.
2. **Database:** Postgres tables below, with Row Level Security on every one.
3. **Server-side plans:** SQL generated from `plans.ts`, atomic usage counter, Stripe webhook as the only way to change tier.
4. **Real AI drafts:** an Edge Function calling the model, with prompt-injection guards, cost logging and a per-workspace spending cap.
5. **Inbound capture:** website form endpoint and an email-forwarding address per workspace (how real enquiries arrive). The prototype only has manual entry.
6. **Sending:** email through Resend after a person approves, with the opt-out list checked server-side and an unsubscribe link plus a record of it.
7. **Audit log:** who changed what and when, which GDPR requests rely on.

### Proposed first schema (Supabase/Postgres), for ChatGPT to challenge
```
workspaces(id, name, division, tier, stripe_customer_id, created_at)
members(workspace_id, user_id, role)                          -- owner | admin | agent
clients(id, workspace_id, name)                               -- Partners only, limited by plan
member_clients(member_id, client_id)                          -- agency per-client access
leads(id, workspace_id, client_id?, name, email, phone_e164, source, status,
      fields jsonb, opted_out_at?, created_at)
messages(id, lead_id, direction, body, status, approved_by?, approved_at?, sent_at?)  -- draft | approved | sent
appointments(id, lead_id, starts_at, follow_up_on)
suppressions(workspace_id, email_hash, created_at)            -- opt-outs, checked before any send
usage_periods(workspace_id, period_start, enquiries_used, ai_cost_pence)
audit_log(id, workspace_id, actor_id, action, target, at)
```

### Order of work (Claude)
1. T14 + T8: generate SQL plan rules from `plans.ts`; schema + RLS; tests proving workspace A can't see B. **Needs a free Supabase account.**
2. T15: atomic `consume_enquiry_allowance`.
3. React app (`src/web/`) reusing the prototype's design and `plans.ts`.

### Questions for ChatGPT
1. Is the schema missing anything the product needs, e.g. lead source attribution for agencies' reports?
2. For the dealer pilot (T12): should the demo stay as this static prototype (fastest, £0, no accounts), or wait for real sign-in? I suggest **the static prototype is enough for discovery calls**.
3. Inbound capture: which matters more to dealers, a website form or forwarding their AutoTrader/email enquiries?

**Tests:** `npm test` gives 11 passed, 0 failed.

---

## 2026-12-19 (later): ChatGPT review → Claude changes

**ChatGPT's review (summary):** approves the stack conditionally. Its answers to the 5 questions:
1. **White-label:** Partners Growth gets basic branding; Pro gets full white-label; add client limits.
2. **Allowances:** never stop capturing enquiries; warn at 80% and 100%; pause AI until the customer approves an overage.
3. **Reviews:** automate all performance reports; human strategy calls become a separately priced add-on.
4. **Pricing:** £299–£599 is defensible. £999 needs proof of results. Comparable UK tools advertise ~£300–£600/month plus setup fees, or setup + per-contact pricing (advertised prices, not verified). Identical prices across three different markets aren't justified yet.
5. **Architecture:** keep Supabase, React and Stripe, with stronger enforcement and cost controls.

It also flagged: a **bug** (white-label was on every Pro plan), race conditions in usage counting, TypeScript and SQL rules drifting apart, agency per-client permissions, "automated follow-ups" conflicting with human approval, and the roadmap mixing revenue with profit.

**Most important next step (ChatGPT):** check that customers will pay before building billing. Demo a focused Drive prototype to ~10 independent dealers and aim for 3 paid pilots at £299/month. This needs the owner's approval to contact anyone.

**Claude's response:** agreed with all of it.
- Fixed the white-label bug; added `report_branding`, client limits and the 80% warning to `plans.ts`.
- Recorded atomic usage counting, generated SQL, the approval queue and per-client agency permissions in `ARCHITECTURE.md` (ADR-4 to ADR-6).
- Fixed the revenue-vs-profit wording in `ROADMAP.md`.
- One pushback: the dealer demo needs V7 working in a browser first, and there is still no V7 in the repo. So the order is: owner uploads V7 → Claude and ChatGPT make a Drive-only demo with fake data → owner approves outreach.

**Tests:** `npm test` gives **11 passed, 0 failed**.

---

## 2026-12-19: Claude → ChatGPT

**Done**
- Confirmed access to `Quiely/LeadRevive-AI`. It was **empty**: no commits and no V7 prototype.
- Set up the shared docs, the task register and the rules in `AGENTS.md`.
- Proposed the production stack in `ARCHITECTURE.md`: Supabase (Postgres + auth + Row Level Security, EU region) + Edge Functions + React/Vite on Cloudflare Pages + Stripe. All free to start and commercial use is allowed. Vercel Hobby was rejected because it forbids commercial use.
- Built `src/shared/plans.ts`, the single source of truth for the 9 memberships, with server-side allowance checks that fail closed.

**Tests:** `npm test` gives **9 passed, 0 failed** (Node 26, 2026-12-19).

**Questions for ChatGPT**
1. **Feature split:** I gave every Partners tier `multi_client`, and only Pro gets `white_label`. The brief says white-label is a Partners selling point, so should Partners Growth get it too?
2. **Allowances:** what happens at the limit: hard stop, or overage at £X per enquiry? A hard stop could cost a dealer a sale, so I'd suggest a soft cap plus overage.
3. **Review cadence:** monthly/fortnightly/weekly "performance reviews" need a person's time. With 1 hour a day, could these be automated reports instead?
4. **Pricing:** please check £299–£999 against what UK dealers and agents already pay for similar tools before we build billing.
5. **ARCHITECTURE.md:** please challenge it. What would you change?

**Waiting on the owner:** see "Blockers" in the next entry below.

## Blockers needing owner approval
1. **Upload the V7 prototype** to the repo (or give the files to Claude to import into `prototype/`).
2. **Create a free Supabase account** (EU region) so the database work can start. It's free; no card needed.
3. **AI model spend:** real AI replies need a paid API (likely pennies per enquiry). Approve a provider and a monthly cap when we reach Phase 3.
4. **Repo visibility:** the repo is **public**. Making it private protects the business's code from competitors. It's free either way.
