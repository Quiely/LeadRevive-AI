import { test } from "node:test";
import assert from "node:assert/strict";
import { chaseSince, chaseText } from "../app/src/components/chase.ts";
import type { ContactChannel, ContactEvent } from "../app/src/data/types.ts";

const both = { email: "buyer@example.invalid", phone: "+447700900000" };
const at = (hour: number, direction: ContactEvent["direction"], channel: ContactChannel): ContactEvent => ({
  id: String(hour), leadId: "lead", direction, channel, note: null, messageId: null, createdBy: null,
  occurredAt: new Date(Date.UTC(2027, 0, 4, hour)).toISOString(),
});

test("one unanswered email is counted and points at the phone", () => {
  const chase = chaseSince([at(9, "outbound", "email")], both);
  assert.deepEqual(chase, { attempts: 1, spoken: false, untried: "phone" });
  assert.equal(chaseText(chase), "Contacted once with no reply logged. You haven't logged a phone call yet.");
});

test("a reply or a visit restarts the count, whatever order the log arrives in", () => {
  const log = [at(12, "outbound", "phone"), at(9, "outbound", "email"), at(11, "inbound", "email"), at(10, "outbound", "sms")];
  assert.deepEqual(chaseSince(log, both), { attempts: 1, spoken: true, untried: "email" });
  assert.equal(chaseText(chaseSince(log, both)), "Contacted once since you last spoke. You haven't logged an email yet.");
  assert.deepEqual(chaseSince([...log, at(13, "inbound", "phone")], both), { attempts: 0, spoken: true, untried: null });
  assert.deepEqual(chaseSince([...log, at(13, "outbound", "in_person")], both), { attempts: 0, spoken: true, untried: null });
});

test("never suggests a channel without contact details, or once both were tried", () => {
  assert.equal(chaseSince([at(9, "outbound", "email")], { email: both.email, phone: null }).untried, null);
  const chase = chaseSince([at(9, "outbound", "email"), at(10, "outbound", "phone")], both);
  assert.equal(chaseText(chase), "Contacted 2 times with no reply logged.");
  assert.equal(chaseText(chaseSince([], both)), "");
});
