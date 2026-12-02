# 0010 — Step 5: contract v2 batch

Date: 2026-12-02. Status: implemented on branch `step-5-contract-v2`,
**frozen for third-party audit** (see docs/audit-brief.md).

## Audit of the v2 list, before changing anything
Already present and test-pinned: `msg.sender == agent`, reentrancy
guards on all money paths, global emergency pause, global daily hard
ceiling, 1-day timelock on cap increases, escalation reservations with
the cap-race refused at escalation time. Two items were genuinely
missing; both are in this batch, contracts only (the working rule: never
contracts + app in one PR).

## Changes
1. **Real per-agent `paused` flag** (PolicyRegistry). Until now "pause"
   was a client stopgap (zero the caps) — ambiguous and lossy. The flag
   is admin-set, reversible without touching caps, and enforced at
   checkPolicy / reserve / recordSpend. Queued requests cannot settle
   while their agent is paused; rejection still works.
2. **18-vs-6 decimals hardening.** Verified against Arc's official docs:
   native USDC is 18 decimals, the ERC-20 interface at 0x3600…0000 is 6,
   same balance, factor 10^12. The contracts were already consistently
   6-decimal (correct for the ERC-20 path); v2 makes the assumption
   self-defending — SpendGuard's constructor now requires
   `decimals() == 6`, so a wrong-scale token cannot be wired in. The one
   real scale bug found lives in the app layer (Step 2's `/status`
   low-gas threshold) and is filed as a GitHub issue against PR #2.

Existing tests were updated for the widened Policy struct (one extra
destructure slot per site) and ReentrantUSDC gained the `decimals()` a
real token would have. New suite ContractV2.t.sol: 9 tests.

## Results at freeze
Foundry **107/107 pass**. Slither 0.11.6: 2 informational
missing-inheritance findings, accepted with rationale in the audit
brief.

## Not done, by design
- **Quorum** excluded — owner Decision 5 is still open.
- **The audit itself** is an external engagement: this step delivers the
  frozen, briefed, test-green batch. Findings → fixes → re-review happen
  on a follow-up branch once the auditor reports.
- App-side follow-ups (dashboard using setAgentPaused, /status threshold
  fix) are separate PRs after this merges.
