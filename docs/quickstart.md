# ArcCoven quickstart — your first agent payment in five minutes

You need: an ArcCoven server your operator runs (or the hosted one), an
agent registered in it, and Node 18+. No contracts, no Solidity, no gas
management — the agent's wallet and policy already live in ArcCoven.

## 1. Get an API key (operator, once)

In the dashboard: **Agents → your agent → API keys → Create**. Or via API
(admin operator credential):

```bash
curl -X POST $ARCCOVEN_URL/agents/$AGENT_ADDRESS/api-keys \
  -H "Authorization: Bearer $OPERATOR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"label": "invoice-bot"}'
# → { "id": "...", "agent": "0x…", "label": "invoice-bot", "key": "ac_agent_…" }
```

The key is shown **once**. It can only pay as that one agent. Store it in
your secret manager, not in code.

## 2. Install the SDK

```bash
npm install @arccoven/sdk
```

## 3. Make a payment

```ts
import { ArcCovenClient, usdc } from "@arccoven/sdk";

const client = new ArcCovenClient({
  baseUrl: process.env.ARCCOVEN_URL,
  agent: process.env.ARCCOVEN_AGENT,   // 0x…
  apiKey: process.env.ARCCOVEN_API_KEY, // ac_agent_…
});

const outcome = await client.requestPayment({
  counterparty: "0xSupplier…",
  amount: usdc(12.5),
  idempotencyKey: "invoice-2026-001", // your reference — retries are safe
});
```

## 4. Handle the three outcomes

```ts
switch (outcome.status) {
  case "approved":  // settled on-chain
    console.log("tx", outcome.txHash);
    break;
  case "escalated": // a human approver has it (they got an email too)
    console.log("pending approval, request", outcome.requestId);
    break;
  case "blocked":   // policy said no — log it, don't retry as-is
    console.log("blocked:", outcome.reason);
    break;
}
```

That's a working integration. Runnable version:
[`examples/plain-node`](../examples/plain-node/pay-invoice.mjs). Using
LangChain? [`examples/langchain`](../examples/langchain/tool.ts) wraps
this as a tool your agent can call.

## 5. Hear the human's decision (webhooks)

Escalations resolve asynchronously. Configure your endpoint (operator):

```bash
curl -X PUT $ARCCOVEN_URL/orgs/webhook \
  -H "Authorization: Bearer $OPERATOR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://your-agent.example.com/arccoven/webhook"}'
# → { "url": "…", "enabled": true, "secret": "whsec_…" }  (secret shown once)
```

Then verify deliveries and act on them — full guide in
[webhooks.md](./webhooks.md), runnable receiver in
[`examples/webhook-listener`](../examples/webhook-listener/server.mjs).

## Amounts

All amounts are USDC **base units (6 decimals)** — the ERC-20 scale.
`usdc(12.5)` converts dollars to `12_500_000n`. (Arc also has an
18-decimal native representation; ArcCoven never uses it — see the API
reference's decimals note.)
