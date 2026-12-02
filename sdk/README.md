# @arccoven/sdk

Policy-checked USDC payments for AI agents on Arc — the TypeScript SDK
for the ArcCoven agent API.

```ts
import { ArcCovenClient, usdc } from "@arccoven/sdk";

const client = new ArcCovenClient({
  baseUrl: process.env.ARCCOVEN_URL,
  agent: process.env.ARCCOVEN_AGENT,
  apiKey: process.env.ARCCOVEN_API_KEY, // ac_agent_… (shown once at creation)
});

const outcome = await client.requestPayment({
  counterparty: "0xSupplier…",
  amount: usdc(12.5),
  idempotencyKey: "invoice-2026-001",
});
// outcome.status: "approved" (txHash) | "escalated" (requestId) | "blocked" (reason)
```

Also exports `verifyWebhookSignature()` for approval-decision webhooks.
Full docs: [quickstart](../docs/quickstart.md) ·
[API reference](../docs/api-reference.md) · [webhooks](../docs/webhooks.md).
Examples: [plain Node](../examples/plain-node) ·
[LangChain tool](../examples/langchain) ·
[webhook listener](../examples/webhook-listener).

Develop: `npm run build`, `npm test` (node:test against a mock fetch —
no server needed).
