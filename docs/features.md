# What works today

The plan features below follow `src/shared/features.ts`. A test fails if this page, the app's Help page and the website's plan cards disagree.

"Working" means it has automatic tests with fictional data. **Nothing has been used by a paying customer yet.**

## Drive plan features

| Feature | Status | Limit | Evidence |
|---|---|---|---|
| Enquiry dashboard | Working | | `tests/attention.test.ts`, `tests/inbox-pages.test.ts`, browser check |
| Lead capture | Working, with a limit | Pasted or typed in. No automatic inbox | `tests/inbound.test.ts` |
| AI response drafts | Not built | Templates work instead. Needs an AI provider and spending approval (T10) | |
| Lead status tracking | Working | | `tests/data-controls.test.ts`, `tests/db.test.ts` |
| Basic reports | Working | | `tests/report.test.ts` |
| CSV export | Working, with a limit | Business owners only | `tests/exports.test.ts` |
| Lead prioritisation | Working | Accuracy unproven until real results exist | `tests/insight.test.ts` |
| Automated follow-ups | Not built | Follow-up dates and reminders in the app work. Nothing is sent | |
| Appointment scheduling | Working, with a limit | Not linked to an outside calendar | `tests/app-repo.test.ts` |
| Advanced reports | Working | | `tests/report.test.ts` |
| Custom templates | Working | | `tests/templates.test.ts` |
| Advanced AI workflows | Not built | | |
| Custom automation | Not built | | |
| Premium integrations | Not built | | |
| Advanced analytics | Not built | | |
| Priority support | Not built | | |
| Report branding | Not built | | |
| Multi-client management | Not built | Partners only | |
| Full white-label | Not built | Partners only | |

Estates and Partners are in development. The website shows every feature in them as "In development".

## Running the business

| Part | Status | What's missing |
|---|---|---|
| Sign-in by email link or code | Working | Pauses if the free database plan pauses |
| Add, change and remove staff | Working, with a limit | The person must sign in with the invited email; we don't email them. Agencies can only add admins. Tested in `tests/staff-invites.test.ts` |
| Database backup | Built | By hand, `npm run backup`. No live backup taken yet. Tested in `tests/backup.test.ts` |
| Export or delete a customer's data | Working | Tested in `tests/data-controls.test.ts` |
| Help and support requests | Built, not switched on | Authenticator set-up first, then apply `20261228000004`. Tested in `tests/support.test.ts` |
| App problem reports | Built, not switched on | Same database update. Tested in `tests/problems.test.ts` |
| Owner's dashboard: company and dealers | Working | The live database doesn't require the authenticator yet (T37) |
| Owner's dashboard: sales and support | Built, not switched on | Authenticator set-up, then `20261222000001`, `20261228000002` and `20261228000004` |
| Subscriptions and card payments | Not built | A payment provider account and the owner's approval |
| Marketplace | Built, not open | Database update, privacy notice and checkout. See [marketplace.md](marketplace.md) |
| Invoices | Not built | An address for invoices |
| Real customer information | Blocked | Paid database plan, tested restore, signed-off legal documents |
| Daily check that the service is up | Blocked | GitHub `workflow` permission (T41) |
