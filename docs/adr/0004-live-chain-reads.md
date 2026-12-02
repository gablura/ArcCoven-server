# 4. Live chain reads, fail with 503 instead of stale data
Date: 2026-09 (recorded 2026-12-02)

Caps and spend are read from PolicyRegistry on every API request. The
indexed spend counter is never rolled over at the UTC day boundary, so
serving it would report yesterday's total against today's cap. When the
chain cannot be read, routes answer `503 chain_unavailable` rather than
falling back to stale values. Trade-off: an RPC outage takes the affected
routes down (see execution order, Step 2: RPC fallback transport).
