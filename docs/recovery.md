# When something goes wrong

Start with `npm run check:live`. It checks the website, app and sign-in in a few seconds and changes nothing.

| What happened | How you'd notice | What to do | Tested? |
|---|---|---|---|
| A bad release | A page or the app is broken after a merge | Cloudflare → Workers & Pages → the project → Deployments → an earlier one → **Rollback to this deployment**. Then fix it in a new PR | Never tried on the live site |
| Sign-in or the app can't connect | `check:live` fails on sign-in | Supabase dashboard → the project. If it's paused, choose **Restore**. Allow several minutes | Yes, 28 December 2026 |
| A screen crashes for a customer | Your business → Support → App problems | The customer sees a message and a Reload button. Fix it, then mark it fixed with the PR number | Yes, in the browser check |
| A customer has an old version open | They see "LeadRevive has been updated" | Nothing: Reload fixes it | Recognition tested. Not tried live |
| A database change fails | Supabase shows an error | Every migration runs inside `begin; … commit;`, so nothing is kept. Don't re-run parts by hand | Not tried live |
| Data is deleted or damaged | A customer or a report tells you | Restore the newest backup below. There is no automatic backup on the free plan, so anything since the last `npm run backup` is lost | Restore rehearsed with fictional data only. Never into a hosted project |
| Sign-in emails stop arriving | Customers say so; `check:live` can't see this | Resend dashboard → Emails, then the domain's status. Supabase → Authentication → Logs | Not tried |
| The owner loses their phone | The authenticator code can't be entered | See [owner release](owner-release.md). Set up a second way in before relying on it | Not tried |
| A secret or password is exposed | GitHub warning, or you notice | Replace the key at the provider first, then remove it. Deleting it from GitHub isn't enough | Not tried |
| Someone may have seen personal data they shouldn't | A report, or unusual activity | Write down what happened and when. Some breaches must be reported to the [ICO](https://ico.org.uk/for-organisations/report-a-breach/) within 72 hours | Not tried |

## Taking a backup

Run `npm run backup` in a terminal. It asks for the database password (Supabase → Project Settings → Database; resetting it there is safe because nothing else uses it) and a passphrase of your choice. Both stay hidden and are never saved.

- It reads every table at one moment without changing anything, plus who can sign in. Active sign-ins and authenticators aren't included, so people sign in again after a restore.
- The file goes in `data/backups/`, encrypted, and never to GitHub. Keep the passphrase somewhere other than this computer. **Without it nobody can open the backup.**
- Every backup is restored into a practice database on your computer and compared row by row before it says PASS.
- Uploaded photos aren't included. It warns you if there are any.
- **Privacy:** old backups still hold customers who have since been deleted. Once there are real customers, keep each one no longer than 30 days, and repeat any deletion after a restore.

To restore: create a new Supabase project in Frankfurt, apply every file in `supabase/migrations`, then `npm run backup -- restore <file> <project ref>` (add the region if it isn't Frankfurt). It refuses a database that already has anything in it, and checks every link between records. **This last step has not been tried on a hosted project.**

## Biggest gaps

1. Backups are by hand. Until the first one is taken, the live database has none (T59). Daily ones need the paid plan (T35, T41).
2. Nobody is told when the service stops, because the daily check isn't switched on (T41).
3. Only the owner can restore anything. A second trusted person would need access.
