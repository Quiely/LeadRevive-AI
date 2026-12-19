# ChatGPT's review of the dealer app (2026-12-19)

Written by ChatGPT; saved word for word. All items were implemented the same day (see HANDOVER.md).

## 1. Bugs and UX problems

| File | Problem and fix |
|---|---|
| `localRepo.ts` | Phone numbers aren't searchable. Dealers frequently identify returning callers by number. Search `phone_e164` using normalised input. |
| `Inbox.tsx` | Opted-out and lost leads can still receive priority if they have pending tasks. Exclude them from actionable priority ranking. |
| `Schedule.tsx` | Dealers can enter past appointments and see irrelevant options such as property viewings. Validate future dates and filter appointment types by division. |
| `Messages.tsx` | Repeatedly clicking “Draft a reply” creates multiple drafts. Reopen the existing draft or explicitly offer “Create another draft”. |
| `LeadDetail.tsx` | Unsaved edits disappear when navigating away. Add a dirty-form warning, including workspace switching. |
| `localRepo.ts` | Allowance consumption and draft creation run in separate transactions. A failed insert could consume allowance without producing a draft. Make them atomic. |
| `localRepo.ts` | Jordan's fictional enquiry says marketplace at 21:47, but the database records website and a dynamically calculated time. Make seeded records consistent. |

## 2. Three highest-value dealer demo improvements

### 1. Add a “Today” summary above the inbox

Show clickable counts for **New enquiries · Overdue follow-ups · Due today · Today's test drives**.

The dealer should immediately understand what needs attention when opening the showroom.

### 2. Make commercial context visible in the inbox

Show vehicle, formatted budget (£89,500), stock reference and enquiry age. Add an overdue duration badge.

A salesperson should be able to prioritise work without opening every lead.

### 3. Make approval a confident decision

Show the recipient and channel **before approval**. Add a clear preview and display who approved the reply and when afterwards. The existing message model already exposes approval metadata.

## 3. Misleading wording

- **“Monthly enquiries”** suggests every captured enquiry counts. Use “Enquiries drafted this month” and explain that repeat drafts do not consume another allowance.
- **“AI drafting paused”** implies AI was active. Use “Drafting allowance reached”.
- **“Booked”** could imply customer confirmation. Use “Scheduled locally” until confirmation exists.
- **“Blocks all future messages”** overstates the demonstrated scope. Specify that messaging is blocked within this workspace.

**January verdict:** Ready for a guided prototype demonstration. Real-customer pilots should wait for production authentication, verified suppression enforcement and live messaging safeguards.