# 3. Prisma + PostgreSQL for server state
Date: 2026-09 (recorded 2026-12-02)

All off-chain state (agents metadata, events, pending requests, orgs,
indexer checkpoints) lives in PostgreSQL via Prisma. USDC amounts are
stored as BigInt (6 decimals) to avoid float precision loss. On-chain
state is never duplicated as a source of truth — see ADR 0004.
