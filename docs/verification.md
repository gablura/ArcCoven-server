# Verification record — Step 1 sprint

Date: 2026-12-02. Method: full Foundry suite run locally (forge 1.10.1 —
**98 tests, 0 failed**) plus a line-level code audit of the server.
Verdicts: **PASS** (proven), **PASS\*** (proven in code, one live drill
still owed), **CODE-READY** (implemented, needs a live environment to
confirm), **FAIL** (defect found, issue filed).

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | `requestPayment` requires `msg.sender == agent` | **PASS** | `contracts/src/SpendGuard.sol:106` — `require(msg.sender == agent, "caller is not the agent")`. Covered by `test_RequestPayment_RevertWhen_CallerNotAgent` (SpendGuard.t.sol:504); suite green. |
| 2 | Approvals signed by the approver's own wallet | **PASS\*** | `src/chain/signing.ts` `submitAsApprover`: tries the operator's own embedded Circle wallet first (`via: "circle"`, signer = their wallet); falls back to the shared relayer key (`via: "relayer"`) only when no wallet is provisioned. Every decision records `signer` + `via` (OperatorAction + API response), so the fallback is visible, never silent. Owed: explorer check of a live approval's `from` address on the testnet deployment. |
| 3 | Reservation lifecycle (create / convert / release; cap collision) | **PASS** | `PolicyRegistry.reserve` (onlyGuard) with `activeReserved` / `reservedUntil`; SpendGuard settles atomically so a losing race reverts at approval instead of overspending. `contracts/test/Reservation.t.sol` — 12 tests including the two-escalations-that-only-fit-alone scenario; suite green. |
| 4 | Expiry job for stale reservations | **PASS** | `src/indexer/expirePendingRequests.ts`, started in `server.ts` (`startExpirySweeper`). Expired pendings are rejected explicitly with reason `"expired — no approver action within window"` through the same writes as an approver reject (audit row + WS broadcast), which releases the reservation. |
| 5 | Every route filtered by organization | **PASS\*** | Agents and audit filter `organizationId` by the caller's resolved deployment (`src/routes/agents.ts:23`, `audit.ts:15`); approvals resolve and scope by deployment (`withinApprovalScope`); `/status` follows the same rule. Owed: the two-org live drill (needs a running deployment with two orgs). |
| 6 | Indexer checkpoints + idempotent processing | **PASS\*** | Step 2 audit: `ProcessedLog` claim-first with primary key (txHash, logIndex); `IndexerCheckpoint` resumed at `lastBlock + 1` on boot; Postgres advisory-lock leader election with 30s retry. Owed: the stop → payment → restart live drill. |
| 7 | Signed-request replay protection enforced | **PASS\*** | `src/auth/requestSignature.ts`: HMAC-SHA256 over timestamp.nonce.body-hash, nonces stored in DB (`SignatureNonce`), 5-minute window, replayed nonce rejected. **Condition:** enforcement is config-gated — with neither `REQUIRE_SIGNED_REQUESTS=true` nor `UNSIGNED_REQUESTS_ALLOWED_UNTIL` set, unsigned API-key requests are accepted (boot warning only). Production deployments MUST set one of them (issue filed as a deployment-checklist item). |
| 8 | RPC down behaviour | **PASS** | Chain failures raise `ChainUnavailableError`; the global error handler maps it to `503 { error: "chain_unavailable" }` (`src/server.ts:109`). The fallback transport retries backup RPCs first, so a single dead endpoint degrades silently; total outage surfaces as the 503 and recovers when an endpoint returns. |
| 9 | Agent wallets funded / gas-sponsored | **CODE-READY** | Wallets are created as SCA accounts specifically to enable Circle gas sponsorship (`src/auth/wallet.ts`). No server-side funding transfer exists — sponsorship depends on the Circle account's configuration. Owed: a fresh agent's first transaction on testnet, confirmed to submit without manual funding. |
| 10 | Agent-facing payment endpoint exists | **PASS, with FAIL sub-item** | `POST /payments` exists (`src/routes/payments.ts`): authenticated (Clerk / scoped token / API key), runs `checkPolicy`, settles / blocks / escalates, and submits via the agent's own Circle wallet (`submitAsAgent`). **FAIL:** the relayer fallback in `submitAsAgent` calls `requestPayment` from the approver wallet, which can never satisfy the contract's `msg.sender == agent` check (item 1) — an agent without a provisioned Circle wallet fails late with a misleading `chain_unavailable` instead of a clear "wallet not provisioned" error. Issue filed. |

## Gate (from the execution order)
No new features until items 1, 2, 3, 5, 7 pass. **Gate: PASSED at code
level** — 1 and 3 proven by the green Foundry suite; 2, 5, 7 proven in
code with the conditions and live drills recorded above. The drills
(items 2, 5, 6, 9) need a running testnet deployment and are the first
tasks when one is stood up.

## Issues filed from this sprint
1. `submitAsAgent` relayer fallback can never succeed — fail fast instead.
2. Contract tests not reproducible from a fresh clone — `forge-std` is
   gitignored and nowhere documented; add `forge install` to
   `contracts/README.md` (or vendor the dependency).
3. Deployment checklist: signed-request enforcement must be switched on
   (`REQUIRE_SIGNED_REQUESTS=true`) in production — config-gated today.

## Reproduce the contract run
```bash
cd contracts
forge install foundry-rs/forge-std --no-git   # lib/ is gitignored
forge test                                     # 98 passed, 0 failed
```
