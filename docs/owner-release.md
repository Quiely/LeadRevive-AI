# Owner verification and release rehearsal

This branch changes both the app and its database. The marketing folder can be reviewed independently. The database migration has no live effect until applied. Production and real customer records remain out of scope for these checks.

## Reproduce

Use Node 24 and npm with the lockfile. For the native checks install PostgreSQL 15+ server binaries on Linux, macOS or WSL as an ordinary user. Put initdb and pg_ctl on PATH or set LR_POSTGRES_BIN to their absolute directory. No project keys or database URL are needed.

```sh
npm ci --ignore-scripts
npm run check:release
```

The release command runs type checking, the browser bundle, all Node tests and the local PostgreSQL check. The last step creates its own temporary cluster with random SCRAM credentials and a loopback-only port. It applies all migrations against the local Supabase test functions. Two independent client connections contend for the final allowance, the same enquiry, the fifth agency account and approval during an opt-out. A third connection checks who is actually waiting for a lock. The script stops the database, copies its files to a separate directory and starts the restored copy. It checks data, cancellation, access isolation and MFA again before cleaning up.

This is a disposable same-version cold restore with synthetic records. It does not back up a hosted project, exercise Supabase Auth recovery, or test a production recovery point. Do not point test tools at a live project.

## Release sequence for Claude

1. Confirm the account recovery route, the identity of the owner, the existing private allowlist and availability of authenticator app verification in a disposable staging project. Keep private outside the exposed schemas. Keep live project configuration out of staging. Replace the auth origin in both the build config and the app header for that environment.
2. Use the staged build with a designated test owner. Test first enrolment, closing and reopening setup, a fresh sign-in, incorrect and expired codes, multi-factor selection, sign-out and a non-owner. A designated owner should enrol immediately in a controlled session. If an unexpected factor is present, stop and recover the account. Do not accept a code, QR image, setup key, email link or session token in chat, email or GitHub.
3. Apply 20261222000001_owner_mfa.sql once in one transaction to staging. Verify a fresh email-only session can see the owner entry point but both protected calls refuse access. Verify the enrolled user with a second factor can open the aggregate view. A verified non-owner must be refused. Verify ordinary dealer access is unchanged. TOTP here gates the owner operations only.
4. Confirm actual response headers on both Pages deployments. Try the calculator offline after page load, sign-in code form, local demo, workspace selection, report print and sign-out. The app allows its configured Supabase HTTPS origin and WebAssembly. The marketing site permits no network requests from scripts. Check the browser console. Re-test if the hosting layer injects scripts or serves Functions.
5. Before live rollout, establish a restorable provider backup and a recovery administrator independent of the owner session. Apply the transaction before exposing the new UI. Old owner clients will be denied until updated. Confirm the two gated operations are in place, then deploy the matching app. Auth enrolment in the app alone cannot enforce these controls.
6. On a failed transaction, roll back the transaction. After commit keep the gate intact. Roll back the web build if necessary, leave the owner view unavailable and forward-fix it. For a lost authenticator, suspend the affected owner grant, verify the owner through the established recovery route, revoke sessions, recover the factor through provider administration and re-test before restoring access. Allow for existing token lifetimes. No fallback to an email-only dashboard.

## Separate production recovery work

Record the production backup scope, encryption and retention, access and restoration owner, approved restore point and outage budget. Include private owner grants, auth, data, deployment settings and any external files in the inventory. Restore first into a separate restricted project with all outbound services disabled. Compare record counts and repeat access, opt-out, report, usage and owner checks using authorised test users. Record elapsed time and the last restored transaction without identifiers. Remove the recovery copy under the agreed retention procedure. Until this succeeds, leave T35 open.

References for review include [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa), [TOTP enrolment](https://supabase.com/docs/guides/auth/auth-mfa/totp), [Supabase backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), [Cloudflare Pages headers](https://developers.cloudflare.com/pages/configuration/headers/) and [script source restrictions](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src).


## Browser regression gate

Run `npm run check:browser` after the app build. It uses installed Google Chrome, or set LR_CHROMIUM to an installed Chromium executable. The test serves the static release folders on loopback with their catch-all headers. It blocks external browser requests. It checks all eight public pages across eight widths, runs automated accessibility checks at phone and desktop sizes and checks the application with scripts disabled. It also exercises both clipboard paths, the calculator download, Starter, pricing, dealer filters, unsaved work, a template draft and the print view. No email client opens.

An isolated temporary build under the test runner uses fictional accounts for authenticator and dashboard scenarios. It checks denied access, test-account exclusion and resume after hiding a tab. This build stays outside the deployment folders. Repeat these journeys with actual staging authentication, a keyboard and assistive technology before release. Check the attention queue and vehicle groups across several pages at a reduced API row limit, including exact counts, consistent order and a retry on failure.

The native test command limits concurrent test files to three. Each database suite can load its own WebAssembly PostgreSQL runtime. This limit does not change the database contention checks, which use separate connections to the disposable native server.

A clean local release run uses the following order.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check:release
npm run check:browser
```

## Automated release checks

[The release workflow](../.github/workflows/leadrevive-release.yml) runs these commands on pull requests and on pushes to main once merged. It uses the hosted runner's PostgreSQL and Chrome, Node 24 and pinned setup actions. It requests read access to the repository contents, disables saved checkout credentials and needs no hosted database configuration. A green run covers the disposable test environment only. It neither deploys the migration nor proves a hosted restore.

Review the two Pages deployments under the same branch alias once both builds succeed. The homepage offers three local examples. Follow the Drive page link to reach the corresponding app branch for the full walkthrough. The sign-in link always goes to the normal application. Immutable previews have unrelated hashes and keep the public demo destination. Open the matching app deployment separately for an immutable check.
