# ChatGPT's security review of the database (round 2, 2026-12-19)

Written by ChatGPT; saved word for word. Claude's fixes are listed in HANDOVER.md.

## 1. Round-one findings

- **Fixed — Destructive privileges.** Explicit revocations cover tables and sequences.
- **Partly fixed — Owner takeover.** Admins cannot modify owners, but backend owner continuity remains unenforced.
- **Partly fixed — Agency isolation.** NULL-client exposure is closed, but agents assigned multiple clients can transfer leads between them.
- **Fixed — Suppression leakage.** Suppression and assignment policies are appropriately scoped.
- **Partly fixed — Approval integrity.** Content changes invalidate approval, but approval metadata and actual recipient details remain mutable.
- **Fixed — Entitlements.** Workspace transfers are blocked. ADR-5 reasonably separates capture from AI consumption.
- **Fixed — Feature probing.** Membership is required.
- **Fixed — Task/message linkage.** Composite foreign key enforces same-lead linkage.
- **Partly fixed — Opt-outs.** Reversal restrictions and email checks exist. SMS suppression remains absent.
- **Partly fixed — Audit logging.** Automatic writers exist, but coverage is incomplete.
- **Partly fixed — Plan integrity.** Composite foreign key added. Subscription gating deliberately deferred.
- **Fixed — External references.** Uniqueness is client-scoped.

## 2. Additional concerns

- **High — Approval metadata.** `guard_message` must preserve server-controlled approval fields throughout the approved state.
- **High — Recipient binding.** Approval must cover the actual destination address or telephone number.
- **High — Delivery integrity.** Restrict delivery timestamps, provider identifiers and failure metadata to backend writes. Enforce valid message-state transitions.
- **Medium — Audit completeness.** Record approval invalidations, initial opt-outs and relevant before/after values.
- **Medium — SECURITY DEFINER.** Harden search paths, verify schema creation privileges and minimise function execution grants.

## 3. Verdict

**Yes for application development. No for production messaging or real customer data yet.**

Must-fix before production integration:

1. Bind approvals to immutable content, destination and server-controlled metadata.
2. Restrict cross-client reassignment.
3. Enforce delivery-state integrity and suppression immediately before dispatch, including SMS if enabled.
4. Complete audit coverage and owner-continuity safeguards.
5. Add regression tests and multi-connection PostgreSQL concurrency tests.

Claude’s reported 52 passing tests are encouraging. I reviewed the supplied code only, without running commands.