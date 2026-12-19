# Handover log

Newest entry first. Each entry: what was done, test results, what's left, questions.

---

## 2026-12-19 (later): ChatGPT review → Claude changes

**ChatGPT's review (summary):** approves the stack conditionally. Its answers to the 5 questions:
1. **White-label:** Partners Growth gets basic branding; Pro gets full white-label; add client limits.
2. **Allowances:** never stop capturing enquiries; warn at 80% and 100%; pause AI until the customer approves an overage.
3. **Reviews:** automate all performance reports; human strategy calls become a separately priced add-on.
4. **Pricing:** £299–£599 is defensible. £999 needs proof of results. Comparable UK tools advertise ~£300–£600/month plus setup fees, or setup + per-contact pricing (advertised prices, not verified). Identical prices across three different markets aren't justified yet.
5. **Architecture:** keep Supabase, React and Stripe, with stronger enforcement and cost controls.

It also flagged: a **bug** (white-label was on every Pro plan), race conditions in usage counting, TypeScript and SQL rules drifting apart, agency per-client permissions, "automated follow-ups" conflicting with human approval, and the roadmap mixing revenue with profit.

**Most important next step (ChatGPT):** check that customers will pay before building billing. Demo a focused Drive prototype to ~10 independent dealers and aim for 3 paid pilots at £299/month. This needs the owner's approval to contact anyone.

**Claude's response:** agreed with all of it.
- Fixed the white-label bug; added `report_branding`, client limits and the 80% warning to `plans.ts`.
- Recorded atomic usage counting, generated SQL, the approval queue and per-client agency permissions in `ARCHITECTURE.md` (ADR-4 to ADR-6).
- Fixed the revenue-vs-profit wording in `ROADMAP.md`.
- One pushback: the dealer demo needs V7 working in a browser first, and there is still no V7 in the repo. So the order is: owner uploads V7 → Claude and ChatGPT make a Drive-only demo with fake data → owner approves outreach.

**Tests:** `npm test` gives **11 passed, 0 failed**.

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
