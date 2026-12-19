# Changelog

## 2026-12-19 (Claude, after ChatGPT review)
- Fixed: white-label was granted to every Pro plan; it's now Partners Pro only.
- Added `report_branding` (Pro + Partners Growth), agency client limits (5/15/40, proposed) and an 80% usage warning.
- Allowance now pauses AI processing only; enquiry capture is never blocked.
- Recorded ChatGPT's review and the new decisions (ADR-4 to ADR-6). Tests: 11/11 pass.

## 2026-12-19 (Claude)
- Added shared project docs: AGENTS, README, ROADMAP, TASKS, ARCHITECTURE, SECURITY, HANDOVER, OPPORTUNITIES.
- Added `src/shared/plans.ts`: the 9 memberships, features per tier and server-side allowance checks, with 9 tests.
- Wrote a GitHub Actions test workflow, but it isn't pushed yet: GitHub needs the `workflow` permission first (TASKS T3).
