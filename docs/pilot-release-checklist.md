# Dealer pilot release checklist

Status: proposed, not evidence of passing. No outreach until owner lifts hold. No real customer data until all data gates pass. No paid services without owner approval.

| Gate | Evidence required | Responsible |
|---|---|---|
| Tenant isolation | Real Postgres two simultaneous authenticated tenants; cross-tenant reads/writes/RPC/export denied | Claude |
| Concurrency T22 | Independent connections race final allowance and client slot; exactly one succeeds; retries idempotent | Claude |
| Owner admin | MFA AAL2 and immutable owner authorization enforced server-side; ordinary tenant and expired session denied | Claude |
| Data protection T35 | DPA accepted, subprocessors recorded, secure support channel, tested restore and deletion procedure | Owner + Claude |
| Billing T21 | Verified webhook, duplicate/out-of-order events, failed/cancelled status gates, capture remains available | Claude |
| AI T10 | Approved provider, capped spend, no unnecessary PII, injection tests; otherwise label drafts as templates | Owner + Claude |
| Website | Mobile 360/390px, keyboard, links, claims match current feature availability, legal identity verified | ChatGPT |
| Deployment | Record commit and migration version; staging smoke test; rollback rehearsal; no secrets in logs | Both |
| Pilot onboarding | Signed scope/DPA, authorized staff, fictional walkthrough, suppression test, support and exit instructions | Both |

## Smoke test after approved deployment
1. Load public homepage and demo on desktop/mobile. Check HTTPS and navigation.
2. Sign in with authorized fictional test account; verify another workspace is inaccessible.
3. Create fictional enquiry, draft, approve, record contact; verify exact recipient and audit event.
4. Opt out; verify draft approval/sending blocked and attention state correct.
5. Export/delete fictional data and verify scope. Test owner-only dashboard access denial for ordinary user.
6. Record results, commit SHA, migration ID, tester and date. Never mark a gate passed without evidence.

## Rollback
Stop rollout if auth, isolation, approval integrity or data loss fails. Disable affected functionality, restore previous compatible app deployment; do not blindly reverse database migrations. Preserve restricted audit evidence and assess breach obligations. Rehearse restore using fictional data first.

## Commercial gate
January outreach remains on hold. First month free then £299/month is proposed pilot offer per existing approval; no billing until subscription enforcement and owner-approved terms. Starter and Intelligence are separate unapproved commercial releases. No customer enquiry data may be sold.
