# Lead insight

For Drive on Growth and Pro. Rules are in `src/shared/insight.ts`. **Its accuracy is unknown**: we have no real sales results yet. Don't claim it predicts sales, increases sales or uses AI.

## What it does
| Asked for | What we built |
|---|---|
| Quality and purchase intent | Points for what the customer's message says, with every point shown |
| Prioritisation | New enquiries with the clearest signals come first, after follow-ups that are due |
| Missed opportunities | "Keen buyers waiting": signals in the message and nobody has got back to them |
| Duplicates | Open enquiries sharing an email or phone within 30 days, always "possible" |
| Follow-up recommendation | One suggested next step with a reason. It never sends anything |
| Conversion probability | The dealer's own win rate per band with a 95% range, only after 20 finished enquiries in that band |
| Forecast | Open enquiries at those win rates, shown as a range |
| Response times | Already in the performance report |

## Points
See or drive the car 30 · buying, reserving or collecting 30 · makes an offer 25 · part exchange 20 · finance 15 · a day or short timescale 15 · still for sale 10 · asks for a call 10 · condition or history 5 · only looking −25. Strong is 45 or more, some is 20 or more.

These are our starting judgement, not findings.

## Why only the message is read
Budget, finance and status can be filled in by staff as a deal progresses. Scoring them would make past sales look predictable when they weren't. Nothing about the person is used: not their name, area, email or phone.

## How accuracy is tested
"Does the score work for you?" compares every sale with every lost enquiry and counts how often the sale had scored higher (50% is chance). It needs 10 of each. It says "helping" only when the 95% range is above chance, and says so plainly if the score points the wrong way. Results are per dealer and stay in their account.

Checked so far on fictional emails only. Four were used while writing the rules. Eight more were then tried unseen: two were scored too low and one phrase was misread. Those were fixed, so none of the twelve is an independent test now.

## Limits
- English only. Sarcasm, spelling mistakes and unusual wording will be missed.
- A short message can come from a serious buyer. Low never means "ignore": Needs attention still lists everyone by waiting time.
- If staff type the message in after a phone call, their wording affects the score.
- Lost enquiries that nobody replied to count as lost, so slow replies can hide a good signal.

## Before real customers
The draft dealer notice and data agreement no longer say "does not score you". A solicitor should confirm whether this is profiling and whether a data protection impact assessment is needed.
