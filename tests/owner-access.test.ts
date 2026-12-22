import { test } from "node:test";
import assert from "node:assert/strict";
import { ownerAccess } from "../app/src/data/ownerAccess.ts";

function fixture() {
  const state = { level: "aal1", factors: [] as object[], fail: false, verified: false, attempts: 0, enrolments: 0 };
  const api = {
    getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: state.level }, error: null }),
    listFactors: async () => ({ data: { all: state.factors, totp: state.factors }, error: state.fail ? {} : null }),
    enroll: async () => {
      state.enrolments++;
      return { data: { id: "new", totp: { qr_code: "data:image/svg+xml;utf-8,test", secret: "test" } } };
    },
    challengeAndVerify: async ({ factorId, code }: { factorId: string; code: string }) => {
      state.attempts++;
      if (factorId !== "new" || code !== "012345") return { error: { message: "sensitive" } };
      if (state.verified) state.level = "aal2";
      return { error: null };
    },
  };
  return { state, access: ownerAccess(api as unknown as Parameters<typeof ownerAccess>[0]) };
}

test("setup requires an explicit click, challenge uses verified TOTP factors only", async () => {
  const { state, access } = fixture();
  state.factors = [{ id: "ignored", status: "unverified" }];
  assert.deepEqual(await access.check(), { state: "setup" });
  assert.equal(state.enrolments, 0);
  assert.equal((await access.start()).id, "new");
  state.factors.push({ id: "next", status: "verified", friendly_name: "Spare" });
  assert.deepEqual(await access.check(), { state: "challenge", factors: [{ id: "next", label: "Spare" }] });
  await assert.rejects(access.start());
  assert.equal(state.enrolments, 1);
  state.fail = true;
  await assert.rejects(access.check());
});

test("bad input stays local, rejected or stale sessions cannot open the owner view", async () => {
  const { access, state } = fixture();
  await assert.rejects(access.verify("new", "12 345"));
  assert.equal(state.attempts, 0);
  await assert.rejects(access.verify("new", "999999"), /Code not accepted/);
  await assert.rejects(access.verify("new", "012345"), /sign back in/);
  state.verified = true;
  await access.verify("new", "012345");
  assert.deepEqual(await access.check(), { state: "verified" });
});
