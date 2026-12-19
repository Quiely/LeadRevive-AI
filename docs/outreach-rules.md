# Outreach rules (UK): read before contacting any prospect

Drafted by Claude, 2026-12-19. A practical checklist based on PECR and UK GDPR as Claude understands them. **Not legal advice.** If in doubt, check ICO guidance (ico.org.uk → "direct marketing") or ask a solicitor.

**Nobody is contacted until Quiely approves the list, the wording, the contact method, the price and the pilot terms (TASKS T13).**

## Who we may email cold
| Business type | Cold marketing email allowed? | Why |
|---|---|---|
| Limited company (Ltd), PLC, LLP | ✅ Yes, with sender ID + opt-out | PECR treats them as "corporate subscribers" |
| Sole trader | ❌ Not without prior consent | Treated like an individual under PECR |
| Partnership (England, Wales, NI) | ❌ Not without prior consent | Treated like individuals |

→ **Before contacting anyone, check the dealer on Companies House** (find-and-update.company-information.service.gov.uk): it must be an *active* Ltd/PLC/LLP. Skip it if it's dissolved, in liquidation, or can't be confirmed.

## Every message must
1. Say clearly who it's from: Quiely's real name, "LeadRevive AI", and a real contact address.
2. Include an easy opt-out ("reply 'no thanks' and we won't contact you again"), and honour it straight away.
3. Be honest: an early-stage product, demo with fictional data, no customers or results yet. No fake urgency.
4. Go to a generic business address (info@, sales@ or a contact form) where possible.

## Personal data (UK GDPR)
- A named person's work email (e.g. firstname@dealer.co.uk) is personal data. Use it only if it's published for business enquiries, and only on the basis of legitimate interests.
- At first contact, say where we got their details ("from your website").
- Keep the prospect list **out of the public GitHub repo**. It lives in `data/` (gitignored) on the owner's PC.
- Keep a **suppression list** (anyone who says no). Never contact them again, from any channel.
- Delete prospects who don't reply after one follow-up within 3 months.

## Channels
- **Email or contact form:** OK for Ltd/PLC/LLP, following the rules above.
- **Cold phone calls:** ❌ not for now. B2B numbers must first be screened against the Corporate TPS, which we can't reliably do for £0.
- **LinkedIn:** OK for a short, personal, honest message. Follow LinkedIn's own rules; no automation tools.
- **Volume:** send by hand, a few a day, no bulk tools. Maximum one follow-up after 5–7 working days, then stop.

## Record keeping
For each prospect, log: the date contacted, the channel, the message version, the reply, and opt-out if any. Use `data/outreach-log.csv` (gitignored).
