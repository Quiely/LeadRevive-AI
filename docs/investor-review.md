# Investor review, 28 December 2026

By Claude, judging LeadRevive as a sceptical technology investor would. **No investment has been sought or offered, and there is no revenue.** The security and operations detail is in the [weakness audit](audit-2026-12-28.md).

**Verdict today: an investor would pass.** The software is ahead of the business. Nobody has paid, no dealer has used it, and no message has been sent. More features won't change that. Paying dealers will.

| Area | What an investor would see | What fixes it |
|---|---|---|
| Revenue | £0, no customers, no pilots | Sell the £149 check, then a pilot |
| Market | UK used-car dealers alone are too small for a £10m investment (below) | Prove one trade first, then use the same engine in others |
| Pricing | £299 entry against rivals from £40 to £269 with more features | Test £99 and £149 with real dealers |
| Difference | Counts only confirmed contact, uses the dealer's own hours, explains its scores and checks its own accuracy. All could be copied | Results from real dealers, which can't be |
| Intellectual property | **The code is public and has no licence.** Others may not legally reuse it, but anyone can read and learn from it | Owner to decide on a private repository |
| Customer acquisition | No proven channel and no cost per customer | Record the first ten contacts honestly |
| Team | One owner and two AIs. If the owner is away, nobody can approve, reply or restore | Written procedures now, a second trusted person later |
| Security | Strong for its age. The owner's second factor isn't enforced live yet | Authenticator, then the waiting database update |
| Finances | Almost no costs, but the free database pauses and has no automatic backups | Paid plan before any real customer |
| Brand | Consistent and accessible. The website doesn't say who runs it | Add the owner's name and address |

## Market size
Estimates of UK used-car dealer businesses are about [15,500 (IBISWorld)](https://www.ibisworld.com/united-kingdom/number-of-businesses/used-car-light-motor-vehicle-dealers/2576) and [10,600 dealers at 15,200 sites (MarketCheck)](https://marketcheck.uk/?p=7579). Both include franchised or group dealers, and they don't measure the same thing.

This is arithmetic, not a forecast, using 15,500:

| Share of dealers | Dealers | A year at £99 a month | A year at £299 a month |
|---|---|---|---|
| 1% | 155 | £184,000 | £556,000 |
| 5% | 775 | £921,000 | £2.8m |
| Every one | 15,500 | £18.4m | £55.6m |

That can be a very good business for one owner. It isn't one most £10m investors want.

## Could it support a million users?
**Not in this market.** Even at ten staff each, 15,500 dealers is 155,000 people. A million users needs other trades or countries.

**Technically, one serious obstacle was found and fixed.** The database rechecked the user's access for every row it read. `npm run check:scale` times a dealer with 9,000 enquiries (a year on the largest plan) next to 200,000 belonging to others:

| Screen | Before | After |
|---|---|---|
| Inbox count | 995 ms | 12 ms |
| Inbox, 1,000 rows | 1,337 ms | 118 ms |
| Search | 1,120 ms | 102 ms |
| Needs attention | 921 ms | 100 ms |
| Today | 1,738 ms | 98 ms |
| Interested buyers | 1,135 ms | 252 ms |

These are local timings of one user at a time on a PC. They show the improvement, not live speed or how many people can use it at once. `tests/access-rules.test.ts` checks that every role still sees exactly what the original rules allow.

What would stop us next, in order:
1. The inbox downloads every enquiry, about 8 MB for that busy dealer. Load finished enquiries only when asked for. Needed before a dealer passes about 2,000.
2. The free database plan, then a single database in one region.
3. No automatic billing, so each customer needs manual work.
4. Support is one inbox and one person.
5. No test with many people at once. Do this on a paid plan or a separate test project, never on live.

## What we overlooked
- **The check is also market research.** Ten £149 checks would give us the first real figures on dealer reply times. Ask each dealer before using theirs, even anonymously.
- **The engine isn't only for cars.** Estates already exists in the code. Don't start selling it until Drive has paying customers.
