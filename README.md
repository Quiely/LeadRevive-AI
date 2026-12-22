# LeadRevive AI

Software that helps UK businesses stop losing sales from missed or forgotten enquiries. Drive helps teams import enquiries, review template replies and schedule calls. AI drafting is in development.

Three proposed divisions, each with Essential (£299/mo), Growth (£599/mo) and Pro (£999/mo) memberships:
- **LeadRevive Drive**: luxury and prestige car dealers
- **LeadRevive Estates**: premium estate agents and developers
- **LeadRevive Partners**: marketing agencies and lead-generation firms (multi-client, white-label)

## Status (honest)
- **Prototype:** a browser demo in [`prototype/`](prototype/), rebuilt by ChatGPT from the V7 brief and audited by Claude. It stores data in the browser only. Run `npm run prototype` and open http://localhost:4330, or open `prototype/index.html` directly.
- **Website** at [leadrevive.uk](https://leadrevive.uk/). This branch previews changes locally via `npm run site` at http://localhost:4331/site/. The £10 Starter page tests interest only.
- **Dealer app** at [app.leadrevive.uk](https://app.leadrevive.uk/). Try the [fictional demo](https://app.leadrevive.uk/?demo) or run `npm run app` locally. Use fictional enquiries only.
- **Deployment** uses Cloudflare Pages and Supabase. Hosted email sign-in is built. AI replies, automatic sending and payment collection are not live features of this build.
- **Release gates** are documented in [owner verification](docs/owner-release.md). Keep the production data and outreach holds in place. [Drive demonstration and pricing test](docs/drive-launch.md).

## Run the tests
Use Node 24. Run `npm ci --ignore-scripts` first.
The full release and browser checks are documented in [the release checklist](docs/owner-release.md).
```
npm test
```

## Docs
[AGENTS](AGENTS.md) · [ROADMAP](ROADMAP.md) · [TASKS](TASKS.md) · [ARCHITECTURE](ARCHITECTURE.md) · [SECURITY](SECURITY.md) · [HANDOVER](HANDOVER.md) · [OPPORTUNITIES](OPPORTUNITIES.md) · [CHANGELOG](CHANGELOG.md)
