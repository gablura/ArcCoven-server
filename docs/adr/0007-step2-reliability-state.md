# 7. Step 2 reliability state (audit, 2026-12-02)

Audited against the execution order's Step 2 list. Already implemented
before this step (hardening review work), verified in code:
- Indexer: checkpoints persisted (IndexerCheckpoint), claim-first
  ProcessedLog idempotency (primary key txHash + logIndex), Postgres
  advisory-lock leader election with 30s retry (src/indexer/).
- RPC resilience: viem fallback transport with health ranking and a 10s
  per-endpoint timeout, shared by every client (src/chain/client.ts).
- Observability: pino structured logs; burst alerts for tx-submission
  failures (src/chain/txAlert.ts) and auth failures, via error log + WS
  broadcast.

Added in this step:
- GET /health/ready — readiness split from liveness (DB + RPC + indexer
  lag <= 100 blocks, 503 with per-check detail).
- /status now reports admin/approver relayer wallet gas with a lowGas
  flag (< 5 USDC).

Deferred, needing owner decisions/accounts (not code):
- External error tracking (e.g. Sentry): needs a project + DSN.
- KMS-backed signer for relayer/admin keys: needs a cloud account and a
  key-rotation plan; env-held keys remain until then (see README security
  recommendations).
- WebSocket shared pub/sub: only when a second API instance runs.
