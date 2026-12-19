# LeadRevive AI

Software that helps UK businesses stop losing sales from missed or forgotten enquiries. It captures every enquiry, drafts replies with AI, prioritises the hottest leads and chases follow-ups.

Three divisions, each with Essential (£299/mo), Growth (£599/mo) and Pro (£999/mo) memberships:
- **LeadRevive Drive**: luxury and prestige car dealers
- **LeadRevive Estates**: premium estate agents and developers
- **LeadRevive Partners**: marketing agencies and lead-generation firms (multi-client, white-label)

## Status (honest)
- **Prototype:** a browser demo in [`prototype/`](prototype/), rebuilt by ChatGPT from the V7 brief and audited by Claude. It stores data in the browser only. Run `npm run prototype` and open http://localhost:4330, or open `prototype/index.html` directly.
- **Website:** [`site/`](site/), ready for review before a January launch (`npm run site`, http://localhost:4331/site/). Not published yet.
- **Dealer app:** [`app/`](app/), working locally on the real database rules with a demo dealership (`npm run app`, http://localhost:4332).
- **Production platform:** the database schema with security rules is built and tested ([`supabase/migrations/`](supabase/migrations/)). Not yet built: hosted sign-in, real AI drafting, sending and payments.
- **Customers and revenue:** none yet.

## Run the tests
Needs Node 23.6 or newer.
```
npm test
```

## Docs
[AGENTS](AGENTS.md) · [ROADMAP](ROADMAP.md) · [TASKS](TASKS.md) · [ARCHITECTURE](ARCHITECTURE.md) · [SECURITY](SECURITY.md) · [HANDOVER](HANDOVER.md) · [OPPORTUNITIES](OPPORTUNITIES.md) · [CHANGELOG](CHANGELOG.md)
