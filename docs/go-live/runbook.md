# Mainnet go-live runbook — Arc chain 5042

The ordered, checkable path from "code ready" to "first real dollar".
Nothing here runs until every box in [go-no-go.md](./go-no-go.md) is
checked. Estimated execution time once unblocked: half a day, most of
it waiting on confirmations and reviews.

## 0. Preconditions (all in go-no-go.md)
Audit findings closed and re-reviewed · all step PRs merged · CI green
on main · branch protection on · four live drills passed on testnet ·
this runbook reviewed by the owner.

## 1. Money infrastructure (owner, Circle console)
- [ ] Create a **separate mainnet Circle wallet set** — never reuse
      testnet wallets or keys for mainnet funds.
- [ ] Issue a **live Circle API key**; store it only in the production
      secret manager. The testnet key must not exist in prod env.
- [ ] Fund the relayer/signer wallets with a small float (gas + first
      settlements). Record the funding tx hashes in the deploy log (§6).

## 2. Contracts (fresh deploy, chain 5042)
Deploy order matters — SpendGuard needs the other two + USDC:
1. `PolicyRegistry`
2. `AuditLog`
3. `SpendGuard(policyRegistry, auditLog, 0x3600000000000000000000000000000000000000)`
   — the constructor asserts the token reports 6 decimals (Step 5);
   a wrong token address fails loudly here, by design.
- [ ] **Initial global ceiling: 500 USDC** (500_000_000 base units) —
      deliberately tiny. Per-agent defaults for the first cohort:
      $25/day, $10/tx, $5 escalation threshold.
- [ ] Verify all three contracts on the Arc explorer; record addresses
      in §6 and in the client/server env (§3).
- [ ] Confirm admin keys are held by the owner (hardware wallet for
      the PolicyRegistry admin if available — it controls pause and
      cap increases; cap increases are timelocked on-chain regardless).

## 3. Environment separation
Production is a **separate deployment**, not a config flip:
| Variable | Testnet | Mainnet (prod) |
| --- | --- | --- |
| `ARC_RPC_URL` | testnet RPC (5042002) | `https://rpc.mainnet.arc.io` (5042) |
| Contract addresses | testnet set | §2 set |
| `CIRCLE_API_KEY` | test key | live key (§1) |
| `DATABASE_URL` | test DB | fresh prod DB (migrations from scratch) |
| `CLERK_*` | test instance | production instance |
| `WARDEN_NETWORK` | testnet | mainnet |

- [ ] `prisma migrate deploy` against the prod DB; confirm the full
      migration chain (incl. Step 3's agent keys/webhooks) applies.
- [ ] Boot once with `WARDEN_REQUIRE_SIGNED_REQUESTS=true` from the
      start — mainnet never runs with signature enforcement off
      (Step 1, issue #5 checklist).

## 4. Smoke tests (before any partner hears about it)
- [ ] `GET /health/ready` green; `/status` shows mainnet chain id,
      indexer lag ~0, relayer balances funded, `lowGas: false`
      (after the Step 2 decimals fix is in the merged build!).
- [ ] Register the owner's own test agent; set a $5/day policy.
- [ ] $1 payment to a second owner wallet → approved, tx on explorer.
- [ ] $6 payment → escalates; approve from the dashboard; webhook
      fires; audit row complete.
- [ ] Pause the agent (dashboard) → next payment blocked "agent
      paused" → unpause.
- [ ] Global pause drill: pause → payment blocked → unpause. (Muscle
      memory for the incident plan, while stakes are $1.)

## 5. Raise the ceiling gradually
| Stage | Global ceiling | Gate to advance |
| --- | --- | --- |
| Launch | 500 USDC | — |
| Week 1 | 2,500 USDC | zero incidents, drills re-run, partner live |
| Month 1 | 10,000 USDC | postmortem-free month or reviewed incidents |
| Beyond | per-demand | owner decision each time, timelock applies |

Cap increases are timelocked on-chain — schedule them, don't rush them.

## 6. Deploy log (fill in during execution)
- Date / operator:
- PolicyRegistry: / AuditLog: / SpendGuard:
- Funding txs:
- Smoke-test txs ($1 approved / escalated+approved):
- Ceiling set: 500 USDC ☐
