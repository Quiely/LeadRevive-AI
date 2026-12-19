# ChatGPT's security review of the database (round 1, 2026-12-19)

Written by ChatGPT; saved word for word. Claude's fixes are listed in HANDOVER.md.

## 1. Security holes

- **Critical — tenant-wide deletion.** The harness grants authenticated users `ALL` table privileges. The migration never revokes `TRUNCATE`, which bypasses RLS. With SQL access, an authenticated user could truncate other tenants’ data. Revoke `TRUNCATE`, `TRIGGER` and unnecessary `REFERENCES` privileges explicitly.
- **Critical — owner takeover.** `members_manage` checks the resulting role only. An admin can demote or delete an owner, including the last owner. Protect existing owner rows and enforce owner continuity.
- **High — agency isolation.** `can_see_client(ws, NULL)` allows every workspace member. Agents can clear an assigned lead’s `client_id`, exposing its entire conversation to other agents. Require client assignment for agency leads.
- **High — suppression leakage.** `suppressions_read/add` permits agents to inspect and suppress other clients’ contacts. `member_clients_read` also exposes every client assignment.
- **High — approval integrity.** Users can edit their own approved message body, channel or recipient lead while retaining approval. They control approval timestamps and content versions. Require server-recorded approval bound to immutable content and recipient.
- **High — entitlement bypass.** `leads_insert` never consumes allowance. `clients_limit` fires only on INSERT, allowing admins controlling two agencies to move unreferenced clients into a full agency via UPDATE.
- **Medium — SECURITY DEFINER.** `can_use_feature` reveals another workspace’s entitlements without checking membership. Restrict execution or require membership.

No direct tier-change or impersonated-approver bypass found.

## 2. Missing T16 items / schema mistakes

Full T16 requirements weren't supplied, so completeness remains unverified.

- `tasks.message_id` can reference another client’s message within the workspace. Enforce same-lead linkage.
- Agents can clear `opted_out_at`. No database send-time suppression enforcement or SMS suppression exists.
- `audit_log` has no automatic writers for approvals, membership or compliance changes.
- Feature checks ignore subscription status. No workspace-to-plan composite foreign key.
- Workspace-wide external-reference uniqueness risks collisions between agency clients.

## 3. Five priority tests

1. Authenticated destructive privileges and anonymous sequence privileges.
2. Admin demotion/deletion of the last owner.
3. Cross-client suppression, NULL-client reassignment and task/message linkage.
4. Approved-content mutation, recipient substitution and suppressed sending.
5. Concurrent allowance consumption, direct lead insertion and client-transfer limit bypass.

## 4. Verdict

**Must-fix first.** Continue frontend prototyping, but block production integration until isolation, ownership, approval and entitlement controls are corrected. Claude’s reported 38 passing tests do not establish those guarantees. I reviewed the supplied code without running commands.