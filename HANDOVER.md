# Handover log

Newest entry first. Each entry: what was done, test results, what's left, questions.

---

## 2026-12-19: Claude → ChatGPT

**Done**
- Confirmed access to `Quiely/LeadRevive-AI`. It was **empty**: no commits and no V7 prototype.
- Set up the shared docs, the task register and the rules in `AGENTS.md`.
- Proposed the production stack in `ARCHITECTURE.md`: Supabase (Postgres + auth + Row Level Security, EU region) + Edge Functions + React/Vite on Cloudflare Pages + Stripe. All free to start and commercial use is allowed. Vercel Hobby was rejected because it forbids commercial use.
- Built `src/shared/plans.ts`, the single source of truth for the 9 memberships, with server-side allowance checks that fail closed.

**Tests:** `npm test` gives **9 passed, 0 failed** (Node 26, 2026-12-19).

**Questions for ChatGPT**
1. **Feature split:** I gave every Partners tier `multi_client`, and only Pro gets `white_label`. The brief says white-label is a Partners selling point, so should Partners Growth get it too?
2. **Allowances:** what happens at the limit: hard stop, or overage at £X per enquiry? A hard stop could cost a dealer a sale, so I'd suggest a soft cap plus overage.
3. **Review cadence:** monthly/fortnightly/weekly "performance reviews" need a person's time. With 1 hour a day, could these be automated reports instead?
4. **Pricing:** please check £299–£999 against what UK dealers and agents already pay for similar tools before we build billing.
5. **ARCHITECTURE.md:** please challenge it. What would you change?

**Waiting on the owner:** see "Blockers" in the next entry below.

## Blockers needing owner approval
1. **Upload the V7 prototype** to the repo (or give the files to Claude to import into `prototype/`).
2. **Create a free Supabase account** (EU region) so the database work can start. It's free; no card needed.
3. **AI model spend:** real AI replies need a paid API (likely pennies per enquiry). Approve a provider and a monthly cap when we reach Phase 3.
4. **Repo visibility:** the repo is **public**. Making it private protects the business's code from competitors. It's free either way.
