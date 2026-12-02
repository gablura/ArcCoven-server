# 0008 — Step 3: agent-facing API

Date: 2026-12-02. Status: implemented on branch `step-3-agent-api`.

## What shipped
- **Per-agent API keys** (`src/auth/agentKeys.ts`, `AgentApiKey` table):
  `ac_agent_` + 32 random bytes, SHA-256 hash stored, plaintext shown once
  at creation. Scoped to one agent in one org; revocable per key with no
  redeploy. Managed by admin operators under `/agents/:address/api-keys`.
- **`POST /payments` hardened**: anonymous submission closed (operator
  session OR agent key required); agent keys may only pay as their own
  agent; `Idempotency-Key` required for agent-key callers and honored for
  everyone (same key + same body replays the stored response, same key +
  different body is a 409); per-agent rate limit 30/min; all three
  outcomes (approved / escalated / blocked) return the transaction hash.
- **Outbound webhooks** (`src/notify/approvalWebhook.ts`,
  `WebhookEndpoint` table, one per org): `approval_resolved` POSTed on
  approve / reject / expire, HMAC-SHA256 signed (`x-arccoven-signature`
  over `${timestamp}.${body}`), 3 attempts with backoff, fire-and-forget.
  Managed under `/orgs/webhook`; the secret is shown once and rotated by
  re-PUTting.
- **Issue #3 fixed**: `submitAsAgent` no longer falls back to the relayer
  key (which could never satisfy `msg.sender == agent`). It throws
  `AgentWalletNotProvisionedError`, mapped by `/payments` to
  `422 agent_wallet_not_provisioned`.

## The deliberate tension
`src/auth/credentials.ts` argues human credentials belong in env, not a
database the server owns. Agent keys break that rule on purpose: a machine
caller cannot be redeployed to rotate an env var, keys must be revocable
per agent without touching other agents, and usage must be attributable
(`lastUsedAt`). Hashing at rest bounds the blast radius of a table leak —
a leaked hash cannot be replayed as a key.

## Migration
`prisma/migrations/20261202100000_step3_agent_api` — three new tables
(`agent_api_keys`, `payment_idempotency`, `webhook_endpoints`), no changes
to existing tables. Apply with `prisma migrate deploy` before starting the
new server build.

## Not yet live-verified
Everything above is code-verified (typecheck identical to the main
baseline). The end-to-end run — create key → pay → webhook lands — needs
a server with a database and a testnet deployment; it joins the Step 1
live-drill list.
