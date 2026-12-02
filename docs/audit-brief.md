# Audit brief — ArcCoven contracts v2 (Step 5)

Prepared 2026-12-02 for the third-party audit engagement. **Status: code
frozen on branch `step-5-contract-v2` pending this audit. No contract
feature work during the audit.**

## Scope (contracts/src, 5 files, ~660 lines)
- `SpendGuard.sol` — payment gate: requestPayment / approvePending /
  rejectPending, non-custodial settlement via USDC allowance.
- `PolicyRegistry.sol` — per-agent caps, allowlist, escalation
  reservations, global daily ceiling, cap-increase timelock, per-agent
  pause (new in v2).
- `AuditLog.sol` — append-only decision log.
- `AccessControlLite.sol` — one admin, approver set, guard set.
- `ReentrancyGuard.sol` — home-grown guard (deliberately dependency-free).

## What v2 changed (the review delta)
1. **Per-agent `paused` flag** (PolicyRegistry): `setAgentPaused`
   (admin-only); enforced in `checkPolicy` (blocks new payments),
   `reserve` (no new escalations), and `recordSpend` (queued requests
   cannot settle while paused; rejection still works so the queue can be
   emptied during an incident).
2. **Deploy-time decimals assertion** (SpendGuard constructor):
   `USDC.decimals() == 6` required. Rationale: Arc carries one USDC
   balance at two scales — native 18 decimals, ERC-20 interface 6
   (docs.arc.io, "Stablecoin native model"). All contract amounts are
   6-decimal ERC-20 units; the assertion makes a wrong-scale token
   unwirable. Everything else in the v2 list already existed and is
   test-pinned: msg.sender == agent, nonReentrant on all money paths,
   global emergency pause, global daily ceiling, 1-day timelock on cap
   increases (decreases immediate).

## Invariants the audit should try to break
- No settlement without a policy check and a recordSpend, in that order.
- Combined settled + reserved spend never exceeds the daily cap or the
  global ceiling, including across the UTC day boundary.
- A reservation is released exactly once per resolution path.
- Only the agent itself can initiate its payments; only approvers can
  resolve the queue; only the admin can change policy/pause/roles.
- Pause (global or per-agent) can stop money movement but never trap the
  queue: rejection always works.

## Tests & static analysis at freeze
- Foundry: **107 tests, 0 failed** (forge 1.10.1) — suites: SpendGuard,
  PolicyRegistry, Reservation, Hardening, AuditLog, AccessControl,
  ContractV2 (new: pause lifecycle + decimals assertion).
- Slither 0.11.6: 2 informational findings, both `missing-inheritance`
  (PolicyRegistry/AuditLog don't formally inherit the interfaces
  SpendGuard declares for them). Accepted: the interfaces are
  SpendGuard's internal view; behaviour is pinned by the test suite.
  Pre-existing day-boundary suppressions (`incorrect-equality`,
  `timestamp`) are documented at the top of PolicyRegistry.sol.

## Deliberately NOT in v2
- **Multi-approver quorum** — owner decision still open (execution order,
  Decision 5). Adding it later is a v3 batch, not a mid-audit change.
- Cap-race loser behaviour unchanged: the second of two colliding
  approvals reverts at `recordSpend` (reservations make this rare —
  collisions are refused at escalation time).

## Known related issue (app layer, not audit scope)
`/status` low-gas threshold mixes native 18-decimal balances with a
6-decimal threshold — filed as a GitHub issue against server PR #2;
fix is one constant. Contracts are unaffected.
