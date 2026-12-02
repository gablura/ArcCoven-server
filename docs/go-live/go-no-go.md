# Mainnet go / no-go checklist

Every box must be checked, with evidence linked, before the runbook
(runbook.md) executes. Status as of 2026-12-02 — this list is the
honest distance between "code complete" and "live".

## Security
- [ ] Third-party audit of the v2 contracts complete; findings fixed
      and re-reviewed (Step 5 — **owner to commission; OPEN**)
- [ ] Step 1 live drills passed on testnet: explorer msg.sender check ·
      two-org isolation · indexer restart · fresh-agent first tx (OPEN)
- [ ] Step 3 E2E passed live: key → payment → webhook (OPEN)
- [ ] Signed-request enforcement ON in prod config from first boot
- [ ] `/status` low-gas decimals fix (Step 2 PR #2) in the merged build

## Code & process
- [ ] All step PRs merged in order (server #1 → client #1 → #6 → #2 →
      #7 → #8 → client Step 4 → #9 → #10 → #11/#2 → Step 8) (OPEN)
- [ ] CI green on main in both repos (blocked on workflow files —
      connector permission or owner upload) (OPEN)
- [ ] Branch protection enabled per ADR 0012 checklist (OPEN, owner)
- [ ] Full-stack E2E environment seeded; the four flows un-fixme'd
      and green (OPEN)

## Money & ops
- [ ] Separate mainnet Circle wallet set + live API key (runbook §1)
- [ ] Global ceiling set to 500 USDC at deploy; raise schedule agreed
- [ ] Status page live, monitoring /health/ready (incident-response.md)
- [ ] Privacy policy, terms, retention published after legal review
      (drafts in this folder) (OPEN)
- [ ] Incident plan rehearsed: the runbook §4 pause drills on mainnet
      at $1 stakes, before partner onboarding

## Business
- [ ] First design partner agreed (Decision 6 — OPEN, owner) and
      onboarded at launch-stage caps ($25/day per agent)
- [ ] Support channel + incident contact published

**Rule:** any box unchecked = no-go. Checking a box means linking the
evidence (PR, tx hash, audit report) next to it in the commit that
checks it.
