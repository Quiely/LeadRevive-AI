# When something goes wrong

Start with `npm run check:live`. It checks the website, app and sign-in in a few seconds and changes nothing.

| What happened | How you'd notice | What to do | Tested? |
|---|---|---|---|
| A bad release | A page or the app is broken after a merge | Cloudflare → Workers & Pages → the project → Deployments → an earlier one → **Rollback to this deployment**. Then fix it in a new PR | Never tried on the live site |
| Sign-in or the app can't connect | `check:live` fails on sign-in | Supabase dashboard → the project. If it's paused, choose **Restore**. Allow several minutes | Yes, 28 December 2026 |
| A screen crashes for a customer | Your business → Support → App problems | The customer sees a message and a Reload button. Fix it, then mark it fixed with the PR number | Yes, in the browser check |
| A customer has an old version open | They see "LeadRevive has been updated" | Nothing: Reload fixes it | Recognition tested. Not tried live |
| A database change fails | Supabase shows an error | Every migration runs inside `begin; … commit;`, so nothing is kept. Don't re-run parts by hand | Not tried live |
| Data is deleted or damaged | A customer or a report tells you | **There is no automatic backup on the free plan, so it can't be recovered.** This is why real customer data is blocked | Restore rehearsed with fictional data only |
| Sign-in emails stop arriving | Customers say so; `check:live` can't see this | Resend dashboard → Emails, then the domain's status. Supabase → Authentication → Logs | Not tried |
| The owner loses their phone | The authenticator code can't be entered | See [owner release](owner-release.md). Set up a second way in before relying on it | Not tried |
| A secret or password is exposed | GitHub warning, or you notice | Replace the key at the provider first, then remove it. Deleting it from GitHub isn't enough | Not tried |
| Someone may have seen personal data they shouldn't | A report, or unusual activity | Write down what happened and when. Some breaches must be reported to the [ICO](https://ico.org.uk/for-organisations/report-a-breach/) within 72 hours | Not tried |

## Biggest gaps

1. No backup of the live database until there is a paid plan (T35, T41).
2. Nobody is told when the service stops, because the daily check isn't switched on (T41).
3. Only the owner can restore anything. A second trusted person would need access.
