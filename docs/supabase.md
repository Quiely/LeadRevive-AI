# Supabase project

| | |
|---|---|
| Project ref | `hogsgwkwatvseqyfzzrw` |
| API URL | `https://hogsgwkwatvseqyfzzrw.supabase.co` |
| Region | Central EU (Frankfurt), `eu-central-1` (UK GDPR: the EU is adequate for UK transfers) |
| Plan | Free (£0). Pauses after 7 days without activity; restore it from the dashboard |
| Postgres | 17.12 |
| Owner | Quiely (the owner's own Supabase account, organisation "leadrevive") |
| Publishable key | `sb_publishable_3bzdDkGEeKbORyFNlcpgkg_8hXzMDay` (**public by design**: it ships to every browser and only has the rights RLS allows) |
| Secret key | Never in this repo, chat or app. The owner's dashboard only |

## How the schema was applied (2026-12-19)
Windows **Smart App Control** blocks the Supabase CLI binary on the owner's PC ("An Application Control policy has blocked this file"). We did **not** turn that protection off. Instead:
1. Pre-check in the SQL Editor: Postgres 17.12, 0 public tables, `auth.uid()` present.
2. Applied `20261219000001_schema.sql` + `20261219000002_plans_data.sql` **from commit `f134fd2`** (fetched from GitHub, so exactly the tested files) in **one transaction** in the SQL Editor. Result: "Success".
3. Verified that the live database matches the tested local copy **exactly**: 17 tables, 0 without RLS, 31 policies, 25 triggers, 9 plans, 107 plan features, 0 anon grants, 0 TRUNCATE/TRIGGER/REFERENCES grants to `authenticated`, users can't call `consume_enquiry_allowance`.
4. Attacked it from outside with the publishable key (anonymous): all 12 attempts were refused with HTTP 401 / 42501 (reading leads, workspaces, members, plans, messages, suppressions, audit_log and usage_periods; creating a workspace or lead; calling `consume_enquiry_allowance` or `is_member`).

Note: because the CLI wasn't used, `supabase_migrations.schema_migrations` is empty. **Future migrations:** apply each new file the same way (SQL Editor, one transaction, from a tested commit), then record it in the table below.

| Migration | Applied | How |
|---|---|---|
| 20261219000001_schema.sql | 2026-12-19 | SQL Editor, commit f134fd2 |
| 20261219000002_plans_data.sql | 2026-12-19 | SQL Editor, commit f134fd2 |
| 20261219000003_app_functions.sql | 2026-12-19 | SQL Editor, commit 01e4664. Verified: anon can't execute any new function and authenticated can; `lead_overview` is `security_invoker=true` with no write grants |
| 20261220000001_attention.sql | 2026-12-20 | SQL Editor, commit e393497 (SHA-256 checked first). Verified: 18 tables all with RLS, 33 policies, 33 triggers, no anon grants or executable functions, and all 31 functions identical to the tested copy (`rls_auto_enable` is Supabase's own). Anonymous reads, writes and queue calls refused |
| 20261220000002_performance_report.sql | 2026-12-20 | SQL Editor, commit 3186771 (SHA-256 checked first). Verified: all 34 functions identical to the tested copy, none executable by anon, every existing lead has a reply deadline |
| 20261220000003_vehicle_interest.sql | 2026-12-20 | SQL Editor, commit 5421657 (SHA-256 checked first). Verified: all 36 functions identical to the tested copy, none executable by anon, the three per-person duplicate indexes in place |
| 20261220000004_reply_templates.sql | 2026-12-20 | SQL Editor, commit aa628d3 (SHA-256 checked first). Verified: all 38 functions and the four template policies identical to the tested copy, none executable by anon |
| 20261220000005_data_controls.sql | 2026-12-20 | SQL Editor, commit 91b337a (SHA-256 checked first). Verified: all 45 functions identical to the tested copy, none executable by anon, the two internal ones not executable by users |
| 20261220000006_owner_dashboard.sql | 2026-12-20 | SQL Editor, commit 3ecde86 (SHA-256 checked first). Verified: all 48 functions identical to the tested copy, none executable by anon, `private` schema closed to users. Then the owner was added to `private.platform_owners` by hand (1 row) and the test dealership marked as a test |
| 20261221000001_opt_out_race.sql | 2026-12-21 | Supabase connector (apply_migration), commit dae30d4, after checking the 4 functions it replaces matched the tested copy. Verified: the 8 affected functions identical to the tested copy, the new lock functions not executable by anon or authenticated |
| 20261221000002_lock_order.sql | 2026-12-21 | Supabase connector, commit 670eec1. Verified: all 9 affected functions identical to the tested copy. Fixes the deadlock the live race test found |
| 20261228000001_abuse_limits.sql | 2026-12-28 | Supabase connector, commit ead1f48, after hosted checks passed. Verified in a rolled-back test as a signed-in user: a normal enquiry saves, a 100 KB one and a batch of 501 are refused. Function identical to the tested copy, 5 triggers, 2 checks, 8 indexes, no trigger function callable by users |
| 20261231000001_opt_out_address_edit.sql | 2026-12-31 | Supabase connector, commit b00ec6d (PR #19), after checking the function it replaces matched the tested copy. Verified: identical to the tested copy, rights unchanged |
| 20261231000002_staff_invites.sql | 2026-12-31 | Supabase connector, from PR #20 after its checks passed. Verified: all 8 functions identical to the tested copy, none callable by visitors, the 2 internal ones not callable by users. Rehearsed live in a transaction that was undone: invited person saw 0 enquiries before joining, only that business's after, 0 once removed |
| 20261222000001_owner_mfa.sql | **Not applied** | Waiting for the owner to enrol an authenticator |
| 20261228000002_sales_pipeline.sql | **Not applied** | Apply after the owner MFA migration |

**Dashboard sign-in:** use **Continue with ChatGPT** (the owner's ChatGPT account). "Continue with GitHub" opens a different, empty account.

## Live race test: opt-out against approvals (2026-12-21)
Six real connections at once per case (temporary pg_cron jobs, fictional leads in the "ZZ Race Essential" test business), each opt-out case in both orders.
Before the fix (2026-12-20): one opt-out alongside approvals left the approved replies standing.
After 20261221000001 one case deadlocked: a backend send against an opt-out (Postgres cancelled the send, but could have cancelled the opt-out). Fixed by 20261221000002.
Final run, all passed, no deadlocks, every opt-out committed:
- approvals first, then opt-out (email, SMS, whole-business list entry, customer deletion with the same email on another enquiry): all approved replies cancelled
- opt-out first, then approvals: refused with "try again"; then backend sends: refused (already cancelled)
- backend sends first (3 runs): sent before the opt-out, correctly left as sent
The pg_cron jobs were removed afterwards. The test data and the `race_test` schema are still there until the clean-up (after a backup).

## Faster access checks (2026-12-28)
`20261228000003_faster_access_checks.sql` applied live after the owner's approval. Before: all nine rules matched the repository. After: for every live account and a stranger, all six tables showed exactly what the original rules allow (24 comparisons, 0 differences, stranger saw nothing). Signed-out visitors can't call the new function. Still waiting: `20261222000001` (owner MFA), then `20261228000002` (sales pipeline).

## Auth settings (2026-12-19)
- Since 2026-12-20: Site URL `https://app.leadrevive.uk`; redirect URLs `https://app.leadrevive.uk/**` and `http://localhost:4332/**`. Email goes through Resend as hello@leadrevive.uk ([deployment.md](deployment.md)); the Gmail notes below are history.
- Sign-in method: email magic link (passwordless, implicit flow: the link works in any browser on the same device). The link redirects to localhost, so it must be opened on the PC running the app until the app is published. The built-in sender only delivers to the project team's addresses and is rate-limited to **2 emails per hour (locked)**, so real dealers need custom SMTP first (T27).

## Email sending (2026-12-19)
- **Custom SMTP: the owner's Gmail.** Host `smtp.gmail.com`, port 465, user and sender `the owner's Google account`, sender name "LeadRevive AI". The password is a **Google app password** ("Supabase LeadRevive"), which needs 2-Step Verification on. The owner created and pasted it; it's not stored anywhere else.
- With custom SMTP the auth email limit is **30/hour** (editable).
- Templates with the 6-digit code: [email-templates.md](email-templates.md).
- **Before dealer pilots:** move to a proper sender on our own domain (Resend; Gmail is meant for personal mail, and Supabase warns that deliverability may suffer). The Resend account exists (the owner's Google account), and both LeadRevive keys in it were deleted (one was screenshotted). Resend's own "Onboarding" key remains.
- To revoke Gmail sending: myaccount.google.com/apppasswords → remove "Supabase LeadRevive".

## Domain (2026-12-20)
- **leadrevive.uk**, registered by the owner at **Cloudflare Registrar** ($5.30/yr at cost; auto-renews at $5.30). Registrant type: UK Individual (no company yet; transfer it to a Ltd later if one is formed). Expires 2027-12-20. Cloudflare nameservers; transfer lock on. Verified with the Nominet RDAP and the Cloudflare dashboard.
- Name check: leadrevive.com and leadrevive.co.uk are owned by others, and a US business "Lead Revive" (useleadrevive.com) serves estate-agent brokerages. No UK trademark for "LeadRevive" was found in a web search. **Before spending on branding, search the UK IPO register and consider filing.**
- Next: a `hello@leadrevive.uk` sender (Resend domain verification through Cloudflare DNS), then publish the site and app on Cloudflare Pages (e.g. `leadrevive.uk` and `app.leadrevive.uk`), then point Supabase's Site URL and redirect URLs at the app.

## Still to do
- **Sign-in (T23):** magic-link email sign-in, plus a safe "create my workspace" function (users can't insert workspaces directly).
- **Email:** Supabase's built-in email sender only delivers to the team's own addresses and is rate-limited. That's fine for testing; real dealers need custom SMTP (e.g. Resend, free tier, the owner's account).
- **Keep-alive:** before pilots, either upgrade (owner decision, costs money) or make sure the project is used weekly so it doesn't pause. It paused in December 2026 and was restored on 2026-12-28; `npm run check:live` shows whether sign-in is reachable.
