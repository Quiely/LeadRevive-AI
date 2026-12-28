# Facts the legal drafts must match

Checked by Claude against the code and official pages on 20 December 2026. If a fact here changes, the drafts must change too. **Not legal advice.**

## Who does what
- Dealer = **controller** of its customers' data. LeadRevive AI = **processor** for it.
- LeadRevive AI = **controller** for dealer users' accounts, its own emails and website visits.
- Legal name of the operator: **the owner's own name, as a sole trader trading as LeadRevive AI** (decided 28 December 2026; the name itself stays out of this public repository). Contact hello@leadrevive.uk. No postal address published yet.

## What the app holds about a dealer's customers
Name, email, phone, where the enquiry came from, what they asked (message text), vehicle, budget, part-exchange and finance interest (yes/no), status, notes, contact log, follow-up and appointment dates, draft and approved replies, opt-out state. Opt-out list entries hold a SHA-256 hash of the email or phone, not the address itself. Dealers are told not to enter sensitive details; free-text boxes can't prevent it.
No automated decisions. "Priority" order uses dates and status and, on Growth and Pro for Drive, a score from fixed rules that read the enquiry message (added 28 December 2026, docs/lead-insight.md). The score is worked out in the browser and not stored. **No AI processes this data today**: drafts come from templates.

## Dealer users
Work email, role, sign-in times, and a log of who approved messages, recorded opt-outs, changed the team or an enquiry's status, and logged contact. Other edits (e.g. to notes or vehicle details) aren't logged. Sign-in by emailed code; no passwords. The app keeps the sign-in session in the browser's local storage (strictly necessary). No cookies set by us, analytics or ad trackers.

Help requests hold the user's email, message and our reply, and go after two years or sooner if the owner deletes them. App problem reports hold a short technical description with quoted text, emails, links and numbers removed, and a per-account daily count kept about a week (built 28 December 2026, live once `20261228000004` is applied).

## Providers
| Provider | Does | Where | Terms |
|---|---|---|---|
| Supabase | Database and sign-in | Project in Frankfurt (EU). US-linked company, support access and some sub-processors outside the EU/UK | DPA with UK Addendum. **Owner must accept it in the dashboard; not confirmed done** |
| Cloudflare | Hosting, DNS, security, email forwarding | Global network | Standard DPA |
| Resend | Sends sign-in emails only (dealer users' addresses) | Sends from Ireland, **stores data in the US** | DPA with UK Addendum |
| Google (Gmail) | Inbox behind hello@leadrevive.uk | Global | A personal Gmail account: Google doesn't act as our processor. **Dealers' customer data must not be sent there** |
Dealers' customer data is held by Supabase and passes through Cloudflare only for the app's files; the browser talks to Supabase directly.

## Security in place
Encrypted connections; provider encryption at rest; each business's data separated by database rules that are automatically tested (158 tests); role-based access; server-enforced approval and opt-out rules; audit log of approvals and opt-outs; no secret keys in the app or public code. One person (the owner) has administrator access, plus AI coding assistants working under their direction that use fictional data only.

## What the operator can see
A private page, locked to one person in the database, shows each dealer's business name, plan, team size, number of enquiries and drafts, and last activity. No customer details. As database administrator the owner can technically reach all data; they shouldn't without a dealer's request or an incident.

## Export and deletion (since 20 December 2026)
Owners and admins can save a readable copy or data file of a customer's records, and delete them permanently. Other enquiries with the same email or phone are listed, never included automatically. An opt-out survives as a hash. The owner can export everything (CSV and JSON) or delete the whole business. Exports and customer deletions are logged with the enquiry's random id only. A deleted user's sign-in account must still be removed by us on request. Correcting a record: name, email and phone can be edited; a logged contact note can't, only deleted with the enquiry.

## What we can't promise yet
- **No automatic backups** (free Supabase plan). Paid plans have daily backups kept 7 days.
- **No automatic deletion** after a set period.
- No ISO 27001 or SOC 2 of our own, no penetration test, no 24-hour support, no uptime promise.
- Concurrency testing (T22) not done.
- No message sending: dealers send from their own email or phone.

## Law checked (official sources)
- Processor contracts, Article 28: ico.org.uk, "What needs to be included in the contract?"
- Data protection complaints: since **19 June 2026** controllers must make complaining easy, acknowledge within **30 days**, and respond without undue delay (Data (Use and Access) Act 2025, section 103).
- ICO data protection fee, tier 1 (up to 10 staff or £632,000 turnover): **£52** a year, £5 less by direct debit; penalties up to £4,000 for not paying.
- PECR: sole traders and ordinary partnerships are treated as individuals. The soft opt-in needs all four: details obtained in a sale or negotiations for one; similar products only; a chance to opt out when collecting the details; an opt-out in every message.
