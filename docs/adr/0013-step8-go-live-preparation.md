# 0013 — Step 8 prepared, not executed: go-live package

Date: 2026-12-02. Status: preparation complete on branch
`step-8-go-live-prep`; execution gated (below).

## What this step delivers now
`docs/go-live/` — the full go-live package, written from the system's
real mechanics rather than templates:
- **runbook.md** — mainnet deploy on chain 5042: separate Circle
  wallet set + live key, contract deploy order (the SpendGuard
  constructor's 6-decimal assertion as a built-in tripwire), full
  testnet/mainnet env-separation table, $1-stakes smoke tests incl.
  pause drills, and the gradual ceiling schedule (500 → 2,500 →
  10,000 USDC with gates).
- **incident-response.md** — pause-first doctrine, severity table,
  first-30-minutes playbook, status/postmortem templates, status-page
  spec (monitors Step 2's /health/ready).
- **privacy-policy.md / terms.md / data-retention.md** — DRAFTS for
  legal review, grounded in actual behaviour (hashed keys, Clerk auth,
  and the honest disclosure that on-chain records are public and
  permanent — no policy may promise otherwise).
- **soc2-roadmap.md** — existing controls mapped to CC criteria, the
  five gaps to close before Type I, Type I/II sequencing.
- **go-no-go.md** — every gate in one list with its current status.

## What gates execution (unchanged by this preparation)
1. The third-party contract audit — owner's engagement (Step 5).
2. The live drills + Step 3 E2E on a running testnet deployment.
3. CI running (Step 7 workflow files — connector permission) and the
   PR merge queue drained in order.
4. Owner decisions: design partner (Decision 6), legal review of the
   drafts, status-page provisioning.

Step 8's "done" state — audit public, partner live, first real
mainnet transaction — remains open until those clear. This ADR
records preparation so the execution day is mechanical, and so no one
mistakes a prepared step for a completed one.
