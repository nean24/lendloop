import test from "node:test";
import assert from "node:assert/strict";
import { signPayload, verifySignedRequest } from "../convex/hmac.ts";

test("signPayload and verifySignedRequest accept valid signed payload", async () => {
  const secret = "test-secret-32-bytes-hex-example";
  const ts = String(Date.now());
  const body = JSON.stringify({ loanId: "loan_123", idempotencyKey: "k1" });
  const sig = await signPayload(secret, ts, body);

  const res = await verifySignedRequest(secret, ts, `sha256=${sig}`, body);
  assert.equal(res.ok, true);
});

test("verifySignedRequest rejects tampered payload and expired timestamp", async () => {
  const secret = "test-secret-32-bytes-hex-example";
  const ts = String(Date.now());
  const body = JSON.stringify({ loanId: "loan_123" });
  const sig = await signPayload(secret, ts, body);

  const tampered = await verifySignedRequest(secret, ts, `sha256=${sig}`, '{"loanId":"hacked"}');
  assert.equal(tampered.ok, false);

  const oldTs = String(Date.now() - 10 * 60 * 1000);
  const oldSig = await signPayload(secret, oldTs, body);
  const expired = await verifySignedRequest(secret, oldTs, `sha256=${oldSig}`, body);
  assert.equal(expired.ok, false);
});
