# ArcCoven API reference

Base URL: your deployment (examples use `$ARCCOVEN_URL`). All request and
response bodies are JSON. Every error has ONE shape:

```json
{ "error": "machine_readable_code", "message": "human-readable detail" }
```

## Authentication

| Caller | Credential | Header |
| --- | --- | --- |
| Agent process | Per-agent API key (`ac_agent_…`) | `x-api-key: ac_agent_…` or `Authorization: Bearer ac_agent_…` |
| Human / operator | Clerk session, scoped token, or operator API key | `Authorization: Bearer …` |

Agent keys are scoped to **one agent in one organization**. A key used
for a different agent's payment gets `403 forbidden`. Keys are stored
hashed, shown once at creation, and revocable individually.

Rate limits: 30 requests/minute per agent key on `POST /payments`;
300/minute global per IP.

## POST /payments

Submit a payment as an agent. The on-chain policy decides the outcome.

**Headers:** auth (above) + `Idempotency-Key` — **required** for
agent-key callers (min 8 chars), honored for everyone. Replaying a key
with the same body returns the original response without paying again;
reusing it with a different body is `409 idempotency_key_reuse`.

**Body:**

```json
{ "agent": "0x…", "counterparty": "0x…", "amount": "12500000" }
```

`amount` is a string of base units (6 decimals — see the decimals note).

**Responses (all HTTP 200 — an outcome is not an error):**

```json
{ "status": "approved",  "requestId": "0",  "txHash": "0x…" }
{ "status": "escalated", "requestId": "42", "txHash": "0x…" }
{ "status": "blocked",   "requestId": "0",  "reason": "exceeds daily cap" }
```

- `approved` — settled immediately; `txHash` is the settlement.
- `escalated` — above the agent's escalation threshold; a human approver
  decides. `requestId` identifies the pending request; the decision
  arrives via webhook (and the approver is emailed).
- `blocked` — policy refused (cap, allowlist, paused agent, …). `reason`
  is the on-chain reason string. Do not retry unchanged.

**Errors:**

| HTTP | `error` | Meaning |
| --- | --- | --- |
| 400 | `idempotency_key_required` | Agent-key caller sent no/short Idempotency-Key |
| 401 | `unauthorized` | No valid credential, or key invalid/revoked |
| 403 | `forbidden` | Key is scoped to a different agent |
| 404 | `not_found` | Agent has no policy / doesn't exist |
| 409 | `idempotency_key_reuse` | Key already used with a different body |
| 422 | `agent_wallet_not_provisioned` | The agent has no Circle wallet yet — an operator problem; alert a human, don't retry |
| 503 | `chain_unavailable` | The chain/RPC can't be reached — safe to retry later with the same Idempotency-Key |

## Agent key management (admin operators)

```http
POST   /agents/:address/api-keys          { "label": "invoice-bot" } → 201 { id, agent, label, key }  (key shown once)
GET    /agents/:address/api-keys          → { keys: [{ id, label, createdAt, lastUsedAt, revokedAt }] }
DELETE /agents/:address/api-keys/:keyId   → { id, revoked: true }
```

## Webhooks (admin operators)

```http
PUT    /orgs/webhook    { "url": "https://…", "enabled": true } → { url, enabled, secret }  (secret shown once; re-PUT rotates it)
GET    /orgs/webhook    → { configured, url?, enabled? }
DELETE /orgs/webhook    → { configured: false }
```

Deliveries, signatures, retries, and local testing: [webhooks.md](./webhooks.md).

## Read APIs (operators)

- `GET /agents`, `GET /agents/:address` — agents with live on-chain policy state.
- `GET /approvals` — the pending queue; `POST /approvals/:id/approve` / `reject`.
- `GET /audit?agent=&from=&to=&limit=&cursor=` — keyset-paginated audit
  trail (limit default 50, hard cap 200; response `{ data, hasMore, nextCursor }`).
- `GET /audit/export?agent=&from=&to=` — the same filters, as CSV.
- `GET /status` — deployment, indexer lag, relayer gas balances.
- `GET /health` (liveness), `GET /health/ready` (DB + RPC + indexer lag).

## Decimals note (read this once)

Arc carries one USDC balance at two scales: **native = 18 decimals**,
**ERC-20 interface = 6 decimals**. ArcCoven speaks **only the 6-decimal
ERC-20 scale** everywhere — API amounts, policies, events. Never send
native-scale (18-decimal) amounts; they are 10¹² too large and the policy
caps will (correctly) treat them as enormous payments.
