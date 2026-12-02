import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ArcCovenClient, ArcCovenError, usdc, verifyWebhookSignature } from "../src/index.js";

const AGENT = "0x0000000000000000000000000000000000000002";
const COUNTERPARTY = "0x0000000000000000000000000000000000000003";

function mockFetch(responseBody: unknown, status = 200, capture?: (url: string, init: RequestInit) => void) {
  return (async (url: string, init: RequestInit) => {
    capture?.(url, init);
    return new Response(JSON.stringify(responseBody), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}

test("usdc() converts to 6-decimal base units", () => {
  assert.equal(usdc(1), 1_000_000n);
  assert.equal(usdc("12.5"), 12_500_000n);
  assert.equal(usdc(0.000001), 1n);
});

test("approved outcome maps through, with auth + idempotency headers", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const client = new ArcCovenClient({
    baseUrl: "https://api.example/",
    agent: AGENT,
    apiKey: "ac_agent_test",
    fetchImpl: mockFetch({ status: "approved", txHash: "0xabc", requestId: "0" }, 200, (url, init) => { seen = { url, init }; }),
  });
  const out = await client.requestPayment({ counterparty: COUNTERPARTY, amount: usdc(5), idempotencyKey: "order-123" });
  assert.deepEqual(out, { status: "approved", txHash: "0xabc", requestId: "0" });
  assert.equal(seen!.url, "https://api.example/payments");
  const headers = seen!.init.headers as Record<string, string>;
  assert.equal(headers["x-api-key"], "ac_agent_test");
  assert.equal(headers["idempotency-key"], "order-123");
  const body = JSON.parse(String(seen!.init.body));
  assert.equal(body.amount, "5000000");
  assert.equal(body.agent, AGENT);
});

test("escalated and blocked outcomes map through", async () => {
  const esc = new ArcCovenClient({ baseUrl: "https://a", agent: AGENT, apiKey: "k", fetchImpl: mockFetch({ status: "escalated", requestId: "7", txHash: "0x1" }) });
  assert.deepEqual(await esc.requestPayment({ counterparty: COUNTERPARTY, amount: 1n }), { status: "escalated", txHash: "0x1", requestId: "7" });

  const blk = new ArcCovenClient({ baseUrl: "https://a", agent: AGENT, apiKey: "k", fetchImpl: mockFetch({ status: "blocked", reason: "exceeds daily cap", requestId: "0" }) });
  assert.deepEqual(await blk.requestPayment({ counterparty: COUNTERPARTY, amount: 1n }), { status: "blocked", reason: "exceeds daily cap", requestId: "0" });
});

test("server errors surface as ArcCovenError with code + status", async () => {
  const client = new ArcCovenClient({ baseUrl: "https://a", agent: AGENT, apiKey: "k", fetchImpl: mockFetch({ error: "agent_wallet_not_provisioned", message: "no wallet" }, 422) });
  await assert.rejects(client.requestPayment({ counterparty: COUNTERPARTY, amount: 1n }), (err: unknown) => {
    assert.ok(err instanceof ArcCovenError);
    assert.equal(err.code, "agent_wallet_not_provisioned");
    assert.equal(err.httpStatus, 422);
    return true;
  });
});

test("webhook verification accepts a genuine delivery and rejects tampering", () => {
  const secret = "whsec_test";
  const payload = { event: "approval_resolved", requestId: "7", decision: "approved", agent: AGENT, txHash: "0x9", timestamp: new Date().toISOString() };
  const rawBody = JSON.stringify(payload);
  const timestamp = Date.now().toString();
  const signature = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");

  const event = verifyWebhookSignature({ secret, rawBody, signature, timestamp });
  assert.equal(event.requestId, "7");
  assert.equal(event.decision, "approved");

  assert.throws(() => verifyWebhookSignature({ secret, rawBody: rawBody.replace("7", "8"), signature, timestamp }), /signature verification failed/);
  const staleTimestamp = "1000";
  const staleSignature = crypto.createHmac("sha256", secret).update(`${staleTimestamp}.${rawBody}`).digest("hex");
  assert.throws(() => verifyWebhookSignature({ secret, rawBody, signature: staleSignature, timestamp: staleTimestamp }), /outside the tolerance window/);
});
