# Data Processing Agreement

**DRAFT — January 2027 dealer pilot. For owner and solicitor review. Not legal advice. Do not sign until all bracketed items are resolved.**

## Parties

- **Dealer (controller)** — [DEALER LEGAL NAME AND ADDRESS]
- **LeadRevive (processor)** — [OPERATOR LEGAL NAME, LEGAL STATUS AND ADDRESS], trading as LeadRevive AI
- **Effective date** — [DATE]
- **Dealer privacy contact** — [NAME AND CONTACT DETAILS]
- **LeadRevive contact** — hello@leadrevive.uk

This agreement forms part of the dealer's agreement to use LeadRevive AI. It takes priority on matters concerning the processing of customer personal data.

Both parties will comply with applicable UK data protection law, including the UK GDPR and the Data Protection Act 2018, as amended.

## 1. Responsibilities

The dealer decides why and how its customers' personal data is used. It is responsible for having a lawful basis, giving customers appropriate privacy information and complying with marketing rules.

LeadRevive processes customer data on the dealer's behalf as described in Schedule 1.

LeadRevive acts separately as controller for its own dealer user accounts, business correspondence and website visits. Its privacy notices explain this processing.

## 2. Instructions and permitted use

LeadRevive will process customer data only on the dealer's documented instructions, including instructions about international transfers. This agreement, the dealer's use of the service and subsequent written instructions form those instructions.

If UK law requires other processing, LeadRevive will tell the dealer before processing unless the law prohibits this on important public interest grounds.

LeadRevive will immediately inform the dealer if it believes an instruction breaches applicable data protection law.

LeadRevive will not use customer data for its own purposes, including advertising, product training, benchmarking or market reports, even in anonymised form.

The one exception is counting. LeadRevive may count records (for example, enquiries added or drafts prepared) and note when an account was last used, only to run, support, secure and bill the service for that dealer. These counts contain no customer details and are never sold, published or used for market reports.

No AI will process customer data without prior written notice to the dealer and the dealer's written agreement. Current reply drafts use templates.

## 3. Confidentiality and security

LeadRevive will ensure that anyone authorised to process customer data is bound by confidentiality obligations or an appropriate statutory duty of confidentiality.

LeadRevive will maintain appropriate technical and organisational measures under Article 32 of the UK GDPR, taking account of the risks, available technology and implementation costs. Schedule 2 describes the current measures and pilot limitations.

LeadRevive will review these measures and will not materially reduce protection during the agreement.

## 4. Sub-processors

The dealer gives general written authorisation for the sub-processors listed in Schedule 3.

LeadRevive will give at least [14 days]’ written notice before adding or replacing a sub-processor, explaining its role, location and relevant safeguards.

The dealer may object on reasonable data protection grounds during that period. Both parties will try to resolve the objection before the proposed processing starts. If they cannot agree, [AGREE WHETHER THE DEALER MAY END THE AFFECTED SERVICE WITHOUT PENALTY].

LeadRevive will put a binding written agreement in place with each sub-processor imposing equivalent data protection obligations, including appropriate security measures.

LeadRevive remains fully responsible to the dealer for each sub-processor's performance of those obligations.

## 5. International transfers

LeadRevive will make restricted international transfers only on documented instructions and in accordance with UK GDPR Chapter V.

Where required, LeadRevive will ensure appropriate safeguards are in place, such as the UK International Data Transfer Agreement or UK Addendum to the EU standard contractual clauses, and complete any required transfer assessment. It may rely on applicable UK adequacy regulations where available.

LeadRevive will provide information about relevant transfer arrangements on request.

## 6. Customer rights and complaints

Taking account of the nature of the processing, LeadRevive will assist the dealer through appropriate technical and organisational measures, so far as possible, with requests to exercise customer rights.

This includes finding, correcting, restricting, exporting or deleting records where applicable.

LeadRevive will promptly pass customer requests and complaints to the dealer and assist with investigation and response. It will not decide the outcome or respond on the dealer's behalf unless instructed or legally required.

## 7. Personal data breaches

LeadRevive will notify the dealer without undue delay and, where possible, within [48 hours] of becoming aware of a personal data breach affecting the dealer's data.

Where available, the notification will describe:

- What happened, including the categories and approximate numbers of people and records affected.
- A contact for further information.
- Likely consequences.
- Steps taken or proposed to contain the breach and reduce harm.

LeadRevive will provide further information as it becomes available and assist with the dealer's investigation, notifications and communications.

The dealer is responsible for deciding whether to notify the Information Commissioner's Office (ICO) or affected customers.

## 8. Compliance assistance

Taking account of the nature of processing and information available, LeadRevive will assist the dealer with its obligations under Articles 32 to 36 of the UK GDPR.

This includes security, breach reporting, informing affected people, data protection impact assessments (DPIAs) and prior consultation with the ICO.

## 9. Evidence and audits

LeadRevive will make available all information necessary to demonstrate compliance with Article 28.

It will allow and contribute to audits and inspections by the dealer or its appointed auditor.

Where practical, reviews will begin with written evidence and remote checks. Inspections will take place on reasonable notice, with appropriate confidentiality arrangements and protection for other dealers' data.

Urgent incidents and regulatory requirements may justify shorter notice. These arrangements do not limit statutory audit rights.

## 10. End of service

When processing ends, the dealer may choose to have its customer data returned securely or deleted.

LeadRevive will complete the dealer's choice within [30 days] and delete remaining copies unless UK law requires retention. Any legally retained data will be isolated and used only for that requirement.

LeadRevive will confirm completion in writing.

[AGREE DEFAULT INSTRUCTION IF THE DEALER DOES NOT RESPOND.]

Confidentiality and protection obligations continue while LeadRevive holds any customer data.

## Schedule 1 — Processing details

| Item | Details |
|---|---|
| Subject | Managing dealership enquiries and follow-ups |
| Duration | From first processing until return or deletion under section 10 |
| Purpose | Help the dealer organise enquiries, prepare replies and manage appointments |
| Operations | Collect, store, display, organise, retrieve, update, draft, record, restrict, return and delete on instruction |
| People | Prospective, current and former dealership customers and other enquirers |
| Personal data | Name, email, telephone, enquiry source and message, vehicle, budget, part-exchange and finance interest, status, notes, contact history, follow-up and appointment dates, draft and approved replies, opt-out state and hashed contact details |
| Sensitive data | Not intended. Free-text fields may receive it accidentally |
| Controller's rights and duties | Issue lawful instructions, oversee processing, exercise audit rights and meet controller obligations |

Priority ordering uses dates, status and, on Growth and Pro, a score from fixed rules that read the words of the enquiry message (docs/lead-insight.md). It is worked out in the user's browser and not stored. It uses no personal characteristics, and there is no solely automated decision-making. [SOLICITOR TO CONFIRM: whether this is profiling, and whether a DPIA is needed.] Dealers send their own messages.

## Schedule 2 — Security and pilot limitations

Current measures include:

- Encrypted connections and provider encryption at rest.
- Database access rules separating dealerships, with automated tests.
- Role-based access and emailed sign-in codes.
- Server-enforced approval and opt-out rules.
- Audit records of message approvals, opt-outs and team changes, plus a history of enquiry status and logged contact. Other edits are not logged.
- SHA-256 hashes for opt-out list contact details. These remain personal data.
- One LeadRevive administrator. Coding assistants use fictional data only.

The current free database plan has no automatic backups. Lost data may be unrecoverable. [AGREE AND TEST RECOVERY ARRANGEMENTS BEFORE LIVE DATA.]

Owners and admins can export and permanently delete customer records in the app, and the owner can export or delete the whole business. Retention is currently manual. Concurrency testing [OUTSTANDING].

LeadRevive has no independent security certification, penetration test, 24-hour support or uptime guarantee.

## Schedule 3 — Sub-processors

| Provider | Processing | Location and safeguards |
|---|---|---|
| Supabase | Database and authentication | Frankfurt, Germany. Possible support and onward processing outside the UK and EU. DPA with UK Addendum [ACCEPT AND VERIFY BEFORE LIVE DATA] |

Cloudflare delivers application files and provides network security. Customer records travel directly between the browser and Supabase. [CONFIRM CLOUDFLARE'S CONTRACTUAL ROLE BEFORE SIGNATURE.]

Resend handles dealer sign-in emails only. Customer records must never be sent to the LeadRevive Gmail inbox.

## Signatures

For the dealer — [NAME, POSITION, SIGNATURE AND DATE]

For LeadRevive — [NAME, POSITION, SIGNATURE AND DATE]

[OWNER AND SOLICITOR TO AGREE LIABILITY TERMS IN THE MAIN SERVICE AGREEMENT, INCLUDING ANY CAP AND STATUTORY EXCEPTIONS.]
