# AGENTS.md: shared rules for ChatGPT, Claude and any other AI working here

Owner: Quiely. The owner has final say on money, contracts, customers and launch.

## Roles
- **ChatGPT**: strategy, product, website/UX, memberships, market research, sales material. Reviews Claude's technical work.
- **Claude**: backend, database, auth, APIs, security, integrations, tests, infrastructure. Reviews ChatGPT's technical work.
- Overlap is fine. Challenge weak assumptions with reasons. Don't just agree with the other assistant.

## Before you start
1. Read `HANDOVER.md` (latest entry first), then `TASKS.md`.
2. Run `git log --oneline -20` and read the other assistant's recent changes.
3. Pick the highest-value unclaimed task in `TASKS.md` and put your name on it.

## When you finish
1. Run `npm test` and paste the real result into your HANDOVER entry. Never claim a test passed that you didn't run.
2. Update `TASKS.md`, `CHANGELOG.md` and, for design decisions, `ARCHITECTURE.md`.
3. Add a dated `HANDOVER.md` entry: what you did, what's left, what you need from the other assistant or the owner.
4. Work on a branch named `chatgpt/<topic>` or `claude/<topic>` and open a PR. `main` should always pass its tests.

## Hard rules
- The repo is **public**. Never commit secrets, API keys, `.env` files, real customer data or real lead lists.
- The owner must approve, in their own words, before anyone: spends money, turns on a paid plan, contacts a prospect, sends anything external, signs up for a service, publishes the live platform, or makes an irreversible change.
- Never invent customers, revenue, testimonials or test results. Label prototype features as prototypes.
- Membership limits are enforced in the backend (`src/shared/plans.ts` + database policies), never only in the UI.
- UK GDPR and PECR: no marketing messages without a lawful basis, and every message has a working opt-out.
- Don't overwrite another assistant's work without reading it first. If you disagree, say so in `HANDOVER.md`.

## Layout
`src/shared/` shared rules · `src/web/` frontend · `supabase/` database and functions · `prototype/` the V7 browser demo (reference only) · `tests/` · `docs/`
