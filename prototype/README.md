# LeadRevive AI — V7 prototype

An offline, interactive product demonstration for exploring LeadRevive AI's
three divisions, nine memberships and enquiry management experience.

Rebuilt from the owner's V7 description.

## Open the prototype

Keep these files together in the `prototype` directory.

```text
prototype/
├── index.html
├── styles.css
├── app.js
└── README.md
```

Open `index.html` directly in a modern browser with JavaScript enabled.

No installation, server, build process, external fonts, network requests or
API keys are required.

Use fictional information only.

## Suggested walkthrough

1. Choose LeadRevive Drive and Essential.
2. Select **Load demo data**.
3. Add an enquiry and change its status.
4. Open a response draft, edit it and try copying it.
5. Switch to Growth to explore prioritisation, scheduling, custom templates
   and the follow-up approval queue.
6. Switch to Pro to explore specialist fields, analytics and report branding.
7. Explore Estates and Partners, loading demo data separately in each.
8. Mark a fictional lead as opted out and verify that drafting is blocked.
9. Export the leads and report CSV files.
10. Select **Clear all data** to reset the prototype.

Switching memberships resets the unfinished capture form. Saved enquiries
remain in their respective divisions.

## Divisions

| Division | Intended users |
|---|---|
| LeadRevive Drive | Luxury and prestige car dealers |
| LeadRevive Estates | Premium estate agents and developers |
| LeadRevive Partners | Marketing agencies and lead-generation firms |

## Memberships

Each division offers all three tiers.

| Tier | Monthly price | Monthly enquiries | Partners clients |
|---|---:|---:|---:|
| Essential | £299 | 100 | 5 |
| Growth | £599 | 300 | 15 |
| Pro | £999 | 750 | 40 |

### Essential

- Enquiry dashboard
- Lead capture
- AI response drafts, simulated using templates
- Lead status tracking
- Basic reports
- CSV export

### Growth

Includes Essential and adds the following features.

- Lead prioritisation
- Automated follow-ups drafted into an approval queue
- Appointment scheduling
- Advanced reports
- Custom templates

### Pro

Includes Growth and adds the following features.

- Advanced AI workflows
- Custom automation
- Premium integrations
- Advanced analytics
- Priority support
- Report branding

### Partners-specific rules

- Multi-client workspaces on every membership.
- Client limits of 5, 15 and 40 respectively.
- Report branding from Growth.
- Full white-label entitlement exclusively on Partners Pro.

## Prototype behaviour

### Enquiry allowances

Usage counts enquiries created in the current local calendar month within
the selected division.

The dashboard warns at 80% of the allowance. At the exact allowance it
displays a limit-reached message.

Once usage exceeds the allowance, enquiry capture continues and the
dashboard displays **AI processing paused**. Response drafting and
follow-up drafting are blocked until usage falls within the selected
allowance or a new calendar month begins.

Changing membership recalculates availability immediately.

### Client accounts

Partners client accounts are identified by trimmed, case-insensitive names.
Repeated enquiries for an existing account do not consume additional
client slots.

At the client limit, existing clients can still receive enquiries.
Downgrading preserves existing accounts and prevents adding new ones
while at or above the lower limit.

### Follow-up approval

Growth and Pro enquiries can have an appointment and a follow-up date.

Due follow-ups appear in the approval queue while the prototype is open.
The queue excludes opted-out leads, closed opportunities and previously
approved follow-ups.

Approval saves the reviewed draft locally. Changing the follow-up date
resets approval. No delivery occurs.

Lead prioritisation uses simple rules based on due dates, qualification
and appointment information.

### Opt-outs

Marking an enquiry as opted out blocks drafting and clears follow-ups
for matching email addresses across all three divisions.

New enquiries with a previously opted-out email inherit that restriction.

The prototype deliberately provides no individual opt-in reversal.
Clearing all prototype data also clears the local suppression records.

### Reports and exports

Basic reports show status counts. Advanced reports include opt-outs,
scheduled appointments and follow-ups due for review. Pro analytics
also show closed opportunities and the won share of closed opportunities.

All figures are calculated from locally entered or fictional demo records.

The leads export includes all enquiries in the selected division,
regardless of active search filters, using the selected membership's
visible fields.

Report branding changes the report heading and CSV filename where the
membership permits it.

CSV cells are quoted, embedded quotes are doubled, and embedded commas
and line breaks are preserved. Potential spreadsheet formulas receive
a leading apostrophe, including values beginning with `=`, `+`, `-`
or `@`.

## PROTOTYPE, NOT PRODUCTION

The following limitations are intentional.

- **Fictional data only.** There are no real customers, testimonials,
  commercial results or revenue claims.
- **No real AI.** Every generated response is a deterministic template.
- **No sending.** There is no email, SMS, messaging or delivery service.
- **No background automation.** The approval queue runs in the open page.
- **No calendar integration.** Appointment dates are local record fields.
- **No authentication.** Anyone with access to the browser profile may
  be able to access locally saved enquiries.
- **No backend or database.** Data is held in browser localStorage under
  `leadrevive-v7-local`. Browser restrictions may cause an in-memory fallback.
- **No secure membership enforcement.** Membership rules are simulated
  in JavaScript and can be bypassed by editing browser state.
- **No billing.** Prices and tier selection are demonstration controls.
- **No real integrations, advanced AI workflows, custom automation,
  priority support service or complete white-label implementation.**
  These capabilities appear as membership entitlements.
- **No production compliance system.** The opt-out mechanism is a local
  demonstration. The STOP wording has no connected inbox or automated
  processing route. No lawful basis is established by this prototype.
- **No encryption, audit trail, retention policy, synchronisation,
  account isolation, backups or recovery service.**
- **No production analytics infrastructure.** Report calculations use
  local records only.

Browser storage behaviour for directly opened `file://` pages varies
between browsers. Moving the files, changing browser profiles, using
private browsing or clearing browser storage may remove access to data.

Clipboard permissions may also vary. A manual copy fallback is provided.

## Engineering handover

The production implementation must enforce membership entitlements and
usage limits in `src/shared/plans.ts` and database policies.

Production work also requires authenticated tenant isolation, durable
opt-out suppression, lawful-basis controls, working unsubscribe routes,
secure data handling and server-side approval enforcement.

This directory is reference material for product and UX development.

## Verification status

The files were supplied as source text in a read-only session. No browser
testing, automated tests or `npm test` execution occurred.

Claude should audit the implementation and verify the following before
accepting it as the replacement reference prototype.

- All nine division and membership combinations.
- Enquiry usage at 79%, 80%, 100% and above 100%.
- Partners account limits and downgrade behaviour.
- Opt-outs, duplicate email suppression and approval queue exclusions.
- CSV quoting, multiline input and spreadsheet formula protection.
- Local persistence, storage failure and clearing all data.
- Keyboard navigation, mobile layouts and reduced-motion preferences.
- User-entered HTML displayed as literal text.
