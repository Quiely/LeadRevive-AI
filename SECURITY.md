# Security requirements

## Secrets
- No secrets in git, ever. The repo is public. Use `.env.local` (gitignored) and Supabase/Cloudflare secret stores.
- The browser only ever gets the Supabase **anon** key. The service-role key lives only in Edge Functions.
- If a secret is committed by mistake, rotate it immediately. Deleting the commit isn't enough.

## Tenant isolation
- Every table has `workspace_id` and Row Level Security turned on, with no exceptions.
- Automated tests must prove user A can't read, change or count workspace B's data.

## Membership enforcement
- Feature and usage checks run server-side (`src/shared/plans.ts` in Edge Functions, mirrored in SQL). The UI hiding a button is not a control.
- Checks fail closed: unknown plan, bad usage number or missing subscription means **no access**.

## AI safety
- AI only drafts. A person approves before anything is sent to a customer's lead.
- Lead content is treated as untrusted input: it can't change system instructions or trigger actions on its own.
- Log AI cost and usage per workspace. Hard caps stop a runaway bill.

## Personal data (UK GDPR / PECR)
- Data stored in the EU/UK region. We act as **processor** for our customers' leads; customers are the controllers, so we need a DPA.
- Every outbound message has an opt-out, and the opt-out list is checked server-side before sending.
- Keep only what's needed. Owners and admins can export and permanently delete a customer's data; the owner can do the same for the whole business. Both are role-checked and logged in the database.
- We never sell or reuse dealers' customer data, including in anonymised form.

## Reporting a problem
Open a private security advisory on GitHub, not a public issue.

## Owner dashboard release branch
Both owner operations require the private user allowlist and a second factor on the signed-in session. The app's button is only for navigation. The database must enforce access even if the app is bypassed. Enrolment, separate recovery access and migration checks are covered in the [release procedure](docs/owner-release.md). Verify them before rollout. Never put a setup code, token, screenshot of a QR code, backup, personal inbox address or support record in a public issue or commit.
