# Deployment

How LeadRevive AI is hosted, how changes go live, and how to rebuild everything from scratch. No secrets belong in this file or anywhere in this public repo.

## What runs where

| Address | What | Hosted by | Built from |
|---|---|---|---|
| https://leadrevive.uk (and www) | Marketing website (static HTML) | Cloudflare Pages project `leadrevive-site` | `site/` folder, no build step |
| https://app.leadrevive.uk | The app (React + Vite) | Cloudflare Pages project `leadrevive-app` | `npm run app:build` → `dist/app` |
| https://app.leadrevive.uk/?demo | Demo with fictional data, stored only in the visitor's browser (PGlite) | same | same |
| Supabase project `hogsgwkwatvseqyfzzrw` (Frankfurt) | Database, sign-in | Supabase (free plan) | `supabase/migrations/` |
| hello@leadrevive.uk (incoming) | Forwards to the owner's Gmail | Cloudflare Email Routing | – |
| hello@leadrevive.uk (outgoing) | Sign-in emails from Supabase | Resend (EU, eu-west-1) over SMTP | – |

The domain `leadrevive.uk` is registered at Cloudflare Registrar (renews yearly, about $5.30), with Cloudflare DNS.

## Making a change go live

1. Make the change and run the checks locally:
   ```
   npm test
   npm run typecheck
   npm run app:build
   ```
2. Open a review branch and PR. For the owner MFA change, follow [the staged rollout](owner-release.md) before release. Merge to `main` only after the release checks and authorisation.
3. Cloudflare Pages builds and deploys **both** projects automatically within a minute or two. Watch it in Cloudflare → Workers & Pages → the project → Deployments.
4. Check the live addresses: https://leadrevive.uk, https://app.leadrevive.uk and https://app.leadrevive.uk/?demo.

Rolling back: Cloudflare → the project → Deployments → pick an earlier deployment → "Rollback to this deployment".

Database changes are **not** automatic. Apply a new file from `supabase/migrations/` in Supabase → SQL Editor (inside `begin; … commit;`), after the tests pass against PGlite. See `docs/supabase.md`.

## Rebuilding from scratch

### Cloudflare Pages: the app
- Workers & Pages → Create → Pages → Connect to Git → `Quiely/LeadRevive-AI` (the GitHub app is installed for this repository only).
- Project name `leadrevive-app`, production branch `main`, framework preset None.
- Build command `npm run app:build`, output directory `dist/app`, root directory blank.
- Environment variable `NODE_VERSION` = `24`.
- Custom domains → `app.leadrevive.uk`.

### Cloudflare Pages: the website
- Same repository. Project name `leadrevive-site`, no build command, output directory `site`.
- Custom domains → `leadrevive.uk` and `www.leadrevive.uk`.

Cloudflare serves pages without .html (`/privacy.html` redirects to `/privacy`), so canonical URLs and the sitemap use the clean form. Cloudflare also hides email addresses from bots (Email Address Obfuscation); a browser decodes them back to `mailto:hello@leadrevive.uk`.

Security headers for both come from `site/_headers` and `app/public/_headers`. HTTP redirects to HTTPS automatically.

### Supabase
- Authentication → URL Configuration: Site URL `https://app.leadrevive.uk`; redirect URLs `https://app.leadrevive.uk/**` and `http://localhost:4332/**` (local development).
- Authentication → Emails → SMTP: host `smtp.resend.com`, port `465`, username `resend`, sender `hello@leadrevive.uk`, name `LeadRevive AI`. The password is a Resend API key with **sending access to leadrevive.uk only**. The owner pastes it; it is never stored in the repo.
- The app uses only the publishable key in `app/src/config.ts`, which is public by design. Row-level security protects the data. Never put a secret or service-role key in the app.

### Email DNS (Cloudflare → leadrevive.uk → DNS)
- Email Routing (incoming): MX `route1/2/3.mx.cloudflare.net`, SPF `v=spf1 include:_spf.mx.cloudflare.net ~all` and DKIM `cf2024-1._domainkey`, all added by Cloudflare. Rule: `hello@leadrevive.uk` → the owner's Gmail.
- Resend (outgoing), all **DNS only** (grey cloud): TXT `resend._domainkey` (DKIM key from Resend), CNAME `send` → `send.forge.rmta.net`, CNAME `rsend` → `rsend-euw1.forge.rmta.net`.
- DMARC: TXT `_dmarc` = `v=DMARC1; p=none;`. Tighten it to `p=quarantine` once sending has run cleanly for a few weeks.

## Launch checklist (checked 20 December 2026)

- [x] leadrevive.uk and www.leadrevive.uk resolve and serve the site.
- [x] HTTPS on every address; `http://` redirects to `https://`.
- [x] Works on mobile (375px, no sideways scrolling, plan tabs work) and desktop (1280px).
- [x] Every internal link and anchor resolves, and demo links go to https://app.leadrevive.uk/?demo (`tests/site.test.ts`).
- [x] Pricing shows the nine memberships and matches `src/shared/plans.ts` exactly (`tests/site.test.ts`).
- [x] Privacy notice names the real providers; contact is hello@leadrevive.uk, with no personal inbox.
- [x] Search and social metadata on every page (description, canonical, Open Graph, Twitter card, `og-image.png`), plus `robots.txt` and `sitemap.xml`. The app is set to `noindex`.
- [x] Unfinished features are labelled: the pricing note lists what works today and what is planned, drafts are labelled as templates, and the demo is labelled as fictional.
- [x] No secrets in the repo, its history or the live app bundle (`tests/site.test.ts` plus a history scan).
- [x] This guide saved in GitHub.
- [x] Sign-in email sent from the live app arrives in Gmail's Inbox (not spam) from `LeadRevive AI <hello@leadrevive.uk>` via Resend (20 December 2026).

Regenerate the sharing image with `powershell -ExecutionPolicy Bypass -File scripts/make-og-image.ps1`.
