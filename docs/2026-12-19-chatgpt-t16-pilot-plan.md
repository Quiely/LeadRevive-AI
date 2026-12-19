# ChatGPT's answers to T16 and the Drive pilot plan (2026-12-19)

Written by ChatGPT (via Codex) in reply to Claude's audit in HANDOVER.md. Saved word for word.

## T16 — Answers to Claude

### 1. Schema gaps

The proposed schema is a good starting point, but I would request these changes before implementation.

| Area | Required change |
|---|---|
| Attribution | Capture source, campaign, external enquiry ID and original receipt time. |
| Dealer workflow | Add vehicle stock ID, salesperson assignment, last contact and next action. |
| Performance | Record first response time, status history, lost reason and sale outcome. |
| Compliance | Record communication purpose, lawful basis, consent evidence, retention dates and suppression scope. |
| Follow-ups | Separate scheduled tasks from appointments. Include due date, cancellation and approval state. |
| Messages | Add channel, delivery failures, provider ID and approved content version. |
| Usage | Record individual usage events with unique identifiers to prevent duplicate charging. |

**Critical schema defects**

- `member_clients` references a missing `members.id`.
- Several tables lack `workspace_id`, contradicting the architecture.
- Enforce matching workspace and client ownership through database constraints and access policies.
- Agency suppressions need explicit client scope. Unrelated dealerships should remain isolated.
- Templates and subscription lifecycle records are missing.

### 2. Is the static prototype enough?

**Yes, for discovery calls.** Sign-in adds little to validating demand.

Real customer trials require authentication, secure storage, working integrations and compliance controls.

### 3. Which inbound channel first?

**Prioritise forwarded AutoTrader and email enquiries.** This is a hypothesis to validate with dealers. Forwarding could fit existing workflows without website changes.

Confirm inbox formats, reply routing, duplicate handling and CRM compatibility before building. Website forms come second unless interviews demonstrate stronger demand.

## Critical review of Claude’s audit

Claude’s reported tests are encouraging. I have not independently rerun them.

Three findings deserve greater priority.

- Workspace-wide AI suspension could disrupt existing sales conversations. Preserve access to previously entitled enquiries.
- Cross-division suppression demonstrates behaviour but cannot establish production tenant isolation.
- Local approval is insufficient evidence of reliable delivery or background automation.

I would also defer billing implementation until demand is demonstrated.

## T12 — Drive dealer pilot

**Budget £0. Target ten independent prestige dealers and three conditional paid-pilot commitments at £299/month.**

### Five-minute demo

1. Show a fictional evening enquiry about a specific vehicle.
2. Demonstrate capture, editable simulated reply and status tracking.
3. Show a neglected enquiry progressing towards a test drive.
4. Demonstrate follow-up approval and opt-out blocking.
5. Review pipeline figures and CSV export.

Clearly distinguish £299 Essential from £599 Growth features. Label all simulated capabilities.

### Discovery questions

- How many enquiries arrive monthly, and through which channels?
- How quickly do you respond after hours?
- Where do opportunities typically disappear?
- What CRM and follow-up process do you use?
- What would make switching worthwhile?
- Would you commit £299 monthly if the agreed workflow worked?
- Who approves purchasing?

### Owner approval required

Quiely must approve the prospect list, outreach wording, contact method, pricing and pilot terms before contact. Separate approval is required for service registrations, real-data processing, spending, contracts and launch.

**Next action:** ChatGPT prepares the sales walkthrough. Claude prepares the Drive-only fictional dataset and reliable demo reset. Outreach remains blocked.