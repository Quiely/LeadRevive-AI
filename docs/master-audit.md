# Master audit, 29 December 2026

By Claude, from the code, the tests, the live database (read only) and GitHub. Covers every earlier directive in one place.

## Launch decision: NOT READY FOR PUBLIC LAUNCH
The website and the fictional demo can stay public. **Real customers and real buyer details can't come in yet.** What blocks it:

| # | Blocker | Who | Priority |
|---|---|---|---|
| 1 | The live private studio doesn't require a second factor: 0 authenticators enrolled, migration not applied | Owner, then Claude | P0 |
| 2 | No automatic database backup, and no tested restore of the live database | Owner approves Pro | P0 |
| 3 | The free database pauses when unused, which stops sign-in. It happened in December | Owner approves Pro | P1 |
| 4 | Privacy notice and dealer agreement not approved, Supabase agreement not accepted | Owner, with legal advice | P1 |
| 5 | No checkout, so nobody can pay online | Owner opens a payment account | P1 |
| 6 | ~~Dealers can't invite staff themselves~~ Live since 31 December 2026. Agencies can only add admins | Claude | Done |

Of the six launch requirements in `docs/company.json`, **0 are done**. No single completion percentage is given because the areas aren't comparable.

## Status by area
Evidence is a test file unless stated. "Live" was checked today.

| Area | Status | Evidence | Main gap | Next step | Priority |
|---|---|---|---|---|---|
| Public website | Complete with limitations | Live check: 6 of 7 pass; browser check at 8 widths | Wrong addresses still show the homepage live | Merge #12 | P1 |
| Graphics and branding | Complete with limitations | PR #13, viewed on desktop and phone | Not tried on a real iPhone | Merge #13 | P3 |
| Authentication | Complete with limitations | Email code used live by the owner; `db.test.ts` | No passwords, by design. Only one real account exists | Test with a second real person | P1 |
| Roles and staff | Partially implemented | `db.test.ts`, `access-rules.test.ts` | Roles are enforced, but there's no invite screen | Build invites | P1 |
| Account separation | Verified complete | `journey.test.ts`, `access-rules.test.ts`. Live: 18 of 18 tables protected, signed-out visitors have no access | | Keep testing each release | P0 |
| Memberships | Partially implemented | `plans.test.ts`, `journey.test.ts` | Features now stop when a subscription ends. No plan choice, upgrade or cancel button | Checkout | P1 |
| Payments | Blocked | None | No provider account | Owner opens one | P1 |
| Customer offices | Complete with limitations | Browser check | No notifications by email | After first customer | P2 |
| Lead management | Complete with limitations | `attention`, `inbound`, `vehicle`, `data-controls` tests | Enquiries are pasted or typed. No public form or inbox | Forwarding address (T25) | P2 |
| Revenue Radar | Partially implemented | `insight.test.ts`, `reply-check.test.ts` | Finds late, unanswered and quiet enquiries. It doesn't estimate recovered money, because no real results exist | Real dealer data | P2 |
| LeadRevive Brain | Partially implemented | `insight.test.ts`, `company.test.ts` | Fixed rules, not AI | Keep as is until there's data | P4 |
| Concierge | Not implemented | Not advertised anywhere | Needs an AI provider and spending approval | Defer | P4 |
| Private studio | Complete with limitations | `owner-dashboard`, `sales-pipeline`, `support` tests | Sales and support aren't switched on live. No profit, cash or tax figures, because there's no income | Authenticator | P0 |
| Backend and database | Complete with limitations | 16 tested migrations; `check:postgres` in CI | Three migrations wait for the authenticator | Apply in order | P1 |
| Cybersecurity | Complete with limitations | 0 known vulnerable packages; no secret keys found in history | Blocker 1. Session limits need Pro | See below | P0 |
| Privacy and compliance | Partially implemented | Export and deletion tested | Drafts need a qualified review | Owner | P1 |
| Automation | Partially implemented | GitHub checks run on every PR | No scheduled jobs, queue or notifications | After Pro | P2 |
| Infrastructure | Complete with limitations | `docs/deployment.md` | No monitoring; rollback never rehearsed | T41 | P1 |
| Support | Built, not live | `support.test.ts` | Waits for blocker 1 | Apply migration | P1 |
| Marketing | Partially implemented | Site, showroom, share image | No content published | After the first sale | P2 |
| Sales | Partially implemented | `sales-pipeline.test.ts` | Five emails prepared, none sent | Owner sends them | P2 |
| Finance | Partially implemented | Costs in the Company view | £0 income, so nothing to report | First sale | P2 |
| Research | Complete with limitations | `OPPORTUNITIES.md` | Unproven with customers | Talk to dealers | P4 |
| Quality assurance | Complete with limitations | Full suite and six browser checks | No test with many people at once | Separate project on Pro | P2 |

## The 20-step customer journey
**12 work, 2 partly work, 6 don't exist yet.** Tested with fictional data unless marked live.

| Steps | Result |
|---|---|
| 1 to 4: discover, understand, demo, compare plans | Work |
| 5 and 6: create and verify an account | Work. Live with the owner's account only |
| 7 to 9: choose a plan, pay, activate | **Don't exist** |
| 10 and 11: enter the office, manage a lead | Work |
| 12 and 13: a buyer enquires, the owner receives it | Partly. The dealer pastes the enquiry in |
| 14 to 16: privacy, follow-up, reports | Work |
| 17: support | Works in tests. Not switched on live |
| 18 and 19: cancel, billing records | **Don't exist** |
| 20: private studio shows real activity | Partly built: accounts and use, but not payments, so counted as **not there** |

## Found and fixed today
1. **A cancelled customer would have kept every paid feature.** The database checked the plan but not the subscription. Now features stop, a failed payment gets 14 days, and people can always read, export and delete their data. `20261229000001`, not applied live.
2. **Two personal email addresses were in this public repository.** Removed, and a test stops it happening again. **They remain in the Git history**, which only making the repository private would hide.
3. The studio now shows running costs and refuses to count an unconfirmed credit.
4. The demo took 18 to 23 seconds to open; now 5.5 to 8.5.

## What nobody had raised
- **Signing up is free, with no end date.** Anyone who registers gets Essential for nothing. That's right for a pilot and wrong once billing starts.
- **One person can restore, reply and approve.** If the owner is away, the company stops.
- **`race_test` leftovers** are still in the live database: test functions and 6 fictional businesses. Deleting them needs the owner's yes.
- **Two unmerged ChatGPT branches** hold work: `control-centre-prototype` is replaced by the real studio; `pilot-readiness` has a useful onboarding runbook and an unrelated interiors demo.
- Supabase warns about 19 functions signed-in users can call. Eighteen are ours and check access themselves; `rls_auto_enable` is Supabase's own. Leaked-password checks don't apply because there are no passwords.

## Departments
None of these is a running agent. Claude and ChatGPT work only when the owner starts them.

| Runs by itself | Runs when asked | Doesn't exist |
|---|---|---|
| Release tests, publishing after a merge, plan limits, opt-out and access rules | Engineering, design, research, security review, sales drafts | Paid advertising, automatic sales or support replies, bookkeeping |
