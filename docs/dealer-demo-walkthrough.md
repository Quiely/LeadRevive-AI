# LeadRevive Drive: 5-minute dealer walkthrough

Script by ChatGPT; dataset by Claude ([prototype/dealer-demo.js](../prototype/dealer-demo.js)). 2026-12-19.
**Nobody is contacted until Quiely approves the prospect list, wording, contact method, pricing and pilot terms (TASKS T13).**

## Before the call
- Run `npm run prototype`, then open **http://localhost:4330/?demo=drive** in a dedicated browser window. Every load starts from the same 8 fictional enquiries on **Drive · Growth**.
- Mid-call reset: click **Reset dealer demo**.
- Everything is fictional and local. No AI model is connected, and nothing is ever sent.

## 0:00–0:30 · Set the scene
Click **Reset dealer demo**.
> "Imagine opening your showroom tomorrow morning. Eight enquiries are waiting, already prioritised. These are fictional examples in a working prototype: capture and AI replies are simulated, and nothing gets sent."

## 0:30–1:30 · The evening enquiry: Jordan (4th in the list)
> "This came in yesterday at 21:47 about a GT Coupé: £89,500 budget, finance and part-exchange interest. Who picks that up when your showroom is closed?"

Click **Draft response** and edit the wording.
> "Your salesperson personalises the reply before anything goes out. In the prototype it's a template; the real product drafts it with AI."

Set the status dropdown to **Contacted**.

## 1:30–2:30 · Recover a neglected opportunity: Casey (1st in the list)
> "£112,000 budget. Brochure sent nine days ago and no reply since. Today it comes back to your team's attention automatically."

In the follow-up queue, click **Review draft**, then **Approve locally**.
> "Nothing is sent without a person approving it."

Point to **Morgan**: test drive tomorrow at 11:00.
> "That's the outcome we're aiming for."

## 2:30–3:15 · Respect opt-outs
Point to **Taylor**, whose button shows **Contact blocked**. Click **Mark opted out** on **Quinn**.
> "Once someone opts out, the system blocks any further drafts or follow-ups to them."

## 3:15–4:00 · Management view
Show the report figures and Drew (**Won**) and Avery (**Lost**).
> "Avery bought elsewhere after waiting two days for our reply. Where does that happen in your business?"

Click **Export leads CSV**.

## 4:00–5:00 · Compare plans and close
Switch the membership to **Essential**.
> "Growth is proposed at £599 a month and includes priority ordering and the follow-up queue. Essential is £299. Here's the difference."

> "If we delivered the agreed Essential workflow reliably, would you commit to a £299 monthly pilot?"

## Discovery questions (from ChatGPT's pilot plan)
- How many enquiries arrive each month, and through which channels?
- How quickly do you respond after hours?
- Where do opportunities usually get lost?
- What CRM and follow-up process do you use now?
- What would make switching worthwhile?
- Would you commit £299 a month if the agreed workflow worked?
- Who approves purchases?
