# The reply benchmark: our hard-to-copy advantage

**The idea:** every £149 enquiry check measures how one real dealer replies to buyers. With permission, each adds to a record of real reply times. On 22 December 2026 we found [no independent, current UK figures](drive-launch.md) for this. Rivals can copy a feature quickly, but would have to repeat every check to copy the record.

**Today it holds no dealers.** It is worth nothing until checks are sold. Don't advertise a benchmark, an index or an average yet.

## Why it could compound
1. A dealer pays to find out how quickly they reply.
2. With permission, their result joins the comparison without their name.
3. The next check is worth more, because it shows where that dealer stands.
4. After ten other dealers, reports include a comparison. Later, published figures could bring dealers to us.

What could stop it: dealers not buying, dealers refusing permission, or a large rival using data it already holds. AutoTrader or a big dealer system could measure its own customers. Ours is independent and tests the whole reply from the buyer's side.

## Rules the code enforces
- The clock stops when a person replies. Automatic messages don't count.
- No reply counts as the slowest result, so ignoring buyers never improves a score.
- "Typical" is the middle of five. Opening-hours time is shown separately, so a 9pm enquiry isn't unfair.
- No comparison until **ten other dealers** have given permission. Repeat checks count once.
- No other dealer is ever named. Made-up examples never mix with real results.
- Real results can't be processed outside the private `data/` folder.

## Permission to ask for in writing
> May we include your reply times, without your name, when we compare dealers? You can say no, and it won't change your report or price. You can change your mind later and we'll leave you out of future comparisons.

Set `benchmarkAllowed` to `true` only after a clear yes. Delete a dealer's file if they ask.

## Doing a report
1. Copy `tests/fixtures/reply-check.json` to `data/checks/DEALER.json`. Set `fictional` to `false` and fill in the results in UK time.
2. Run `npm run reply-check -- data/checks/DEALER.json`.
3. Read the report, then open it in a browser and save it as a PDF to send.

## Limits
- Five enquiries are a small sample. The report says so.
- Dealers who buy a check aren't typical of all dealers. Never call this "the UK average".
- Test enquiries go only to dealers who agreed in writing. Never test a dealer without permission to fill the benchmark.
