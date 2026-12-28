# The first paying customer

Prepared by Claude, 28 December 2026. The owner approved the £149 price and terms on 28 December and the page is live. **Contacting dealers is not approved yet.**

## Shortest route
Drive Essential can't take a paying customer yet. It needs a paid database plan, tested backups, a data agreement and approved legal documents, and £299 is above rivals ([evidence](drive-launch.md)).

So sell a one-off **Enquiry check for £149** first ([page](../site/enquiry-check.html)). It uses no customer records and no software, costs only time, and tells us whether slow replies are a problem dealers will pay to fix. A dealer with a poor result is the best possible prospect for Drive.

£149 is a guess to test. We found no published UK price for a similar check.

| If, after 10 dealers have been contacted… | Then |
|---|---|
| 2 or more buy | Raise the price for the next 10 |
| They reply but nobody buys | Ask why, then try £79 |
| Nobody replies | Change the message before contacting more |

## Needed before the first sale (owner)
1. ~~Approve the £149 price and the terms on the page.~~ Done.
2. ~~Choose the seller's name.~~ The owner's own name, as a sole trader trading as LeadRevive AI. Still needed: an address where legal documents can be delivered. Invoices must show both ([GOV.UK](https://www.gov.uk/invoicing-and-taking-payment-from-customers/invoices-what-they-must-include)). Keep the name and address out of this public repository.
3. Use the ICO's online self-assessment to see whether the [data protection fee](https://www.gov.uk/data-protection-register-notify-ico-personal-data) applies.
4. Lift the outreach hold, then press Send on each message.

VAT is only added if the business is VAT registered. Check with whoever handles the tax before the first invoice.

## Doing a check
1. **Get written agreement by email** from an owner or director: *"Please send [DEALERSHIP] five test enquiries between [DATE] and [DATE] at the times below, to [WEBSITE FORM / SALES EMAIL]. I can authorise this. Fee £149, once."* Ask separately whether their reply times may join the unnamed comparison ([wording](reply-benchmark.md#permission-to-ask-for-in-writing)). A no changes nothing.
2. Invoice. Start when it's paid.
3. Send five enquiries about cars they really have in stock: one weekday evening, one weekend, one in opening hours, one early morning, one owner's choice. Use our own name and a LeadRevive address. Never invent a person, never use AutoTrader or another advertising site, and never book a real test drive slot.
4. For each, note: sent, first reply, question answered (yes/no), next step offered (yes/no), follow-ups within five days. An automatic "we got your message" is noted separately and isn't a reply.
5. Tell the team it was a test once the last one is done.
6. Make the report with `npm run reply-check` ([how](reply-benchmark.md#doing-a-report)). Check it, and add what went well in your email. No staff names.
7. Hold the call. Ask: *"Which of these would you fix first, and what would it be worth to you each month?"* Record the answer.

## First message (v2, for approval)
Subject: **How do you handle after-hours car enquiries?**

> Hi [DEALERSHIP] team,
>
> If someone asks about one of your cars at 9pm on a Saturday, when do they hear back?
>
> I run a one-off check for independent dealers: five test enquiries at times you agree, then a short report on how quickly each was answered and what to change. It's £149, with no subscription, and I don't need any customer data.
>
> We're new, so I have no case studies to show you yet. There's an example report here: leadrevive.uk/enquiry-check
>
> Would a 10-minute call be useful?
>
> I found your address on your website. If you'd rather not hear from me, reply "no thanks" and I won't contact you again.
>
> [YOUR FULL NAME], LeadRevive AI

The nine Gmail drafts from 19 December use the older message. Replace them if this is approved. Follow [the outreach rules](outreach-rules.md).

## Three posts for LinkedIn (for approval)
1. A buyer asks about a car at 9pm on Saturday. Your team opens on Monday. Who picks it up, and how would you know if nobody did? We've written an example of what we'd check: leadrevive.uk/enquiry-check
2. Three questions for Monday morning: Which weekend enquiries haven't had a personal reply? Who owns each one? When will they be called? If those take more than five minutes to answer, start there.
3. "We've received your message" isn't a reply. When you measure response time, start the clock at the enquiry and stop it when a person answers the question.

## Sales pipeline
Your business → **Sales** in the app records prospects, contact history, next actions and deal values. The database refuses a cold message to an unchecked company, a second follow-up, a cold call, or anything after "no thanks". It never sends messages. It needs `20261222000001_owner_mfa.sql` and then `20261228000002_sales_pipeline.sql` applied live, after the owner sets up an authenticator.
