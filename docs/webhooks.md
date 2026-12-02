# Webhooks

When an escalated payment is resolved — approved, rejected, or expired —
ArcCoven POSTs an `approval_resolved` event to your organization's
webhook endpoint, so your agent learns the human's decision without
polling.

## The delivery

```http
POST <your url>
Content-Type: application/json
x-arccoven-event: approval_resolved
x-arccoven-timestamp: 1764710400000
x-arccoven-signature: <hex HMAC-SHA256>

{
  "event": "approval_resolved",
  "requestId": "42",
  "decision": "approved",
  "agent": "0x…",
  "txHash": "0x…",
  "timestamp": "2026-12-02T10:00:00.000Z"
}
```

`reason` is present on expiries (`"expired — no approver action within
window"`). Answer `2xx` quickly — processing happens on your side after
you acknowledge.

**Retries:** 3 attempts (immediately, +1s, +4s) on network errors and
non-2xx answers, then the delivery is dropped and logged server-side.
Your handler must be idempotent on `requestId` + `decision`.

## Verifying signatures

Signature = HMAC-SHA256(secret, `"<timestamp>.<raw body>"`), hex. The
secret is the `whsec_…` value returned once by `PUT /orgs/webhook`.
Reject timestamps older than 5 minutes. **Always verify against the raw
body** — re-serialized JSON will not match.

With the SDK:

```ts
import { verifyWebhookSignature } from "@arccoven/sdk";

const event = verifyWebhookSignature({
  secret: process.env.WEBHOOK_SECRET,
  rawBody, // exact request body string
  signature: req.headers["x-arccoven-signature"],
  timestamp: req.headers["x-arccoven-timestamp"],
});
// throws ArcCovenError (bad_signature / stale_webhook) — return 401 then.
```

Without the SDK, the same check is ~5 lines of `node:crypto`
(`createHmac`, `timingSafeEqual`).

## Testing locally

Your endpoint must be publicly reachable for a hosted server to deliver.
For development:

1. Run the example receiver:
   `cd examples/webhook-listener && WEBHOOK_SECRET=whsec_… node server.mjs`
   (listens on `http://localhost:8787/arccoven/webhook`).
2. Tunnel it: `cloudflared tunnel --url http://localhost:8787`
   (or `ngrok http 8787`) and copy the public URL.
3. Register it: `PUT /orgs/webhook` with that URL (+ `/arccoven/webhook`).
4. Trigger an escalation (a payment above the agent's escalation
   threshold), approve it in the dashboard, and watch the receiver log
   the verified decision.

Running the ArcCoven server itself locally? Point the endpoint straight
at `http://localhost:8787/arccoven/webhook` — no tunnel needed.

## Rotating the secret

`PUT /orgs/webhook` again — a fresh secret is issued and returned once;
old signatures stop verifying immediately. Update your receiver's
`WEBHOOK_SECRET` in the same change window.
