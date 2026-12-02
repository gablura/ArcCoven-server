# ArcCoven Server — agent notes

## Current status (2026-12-02)
- Testnet deployment (Arc testnet, chain 5042002). Arc mainnet is live
  (chain 5042) — go-live is gated only by this project's readiness.
- Step 0 of the execution order (docs & repo hygiene) is done on branch
  `step-0-docs-hygiene`: READMEs corrected, rename to ArcCoven completed
  for docs, package names, and code identifiers (client included).
- Next: Step 1 verification sprint — security items 1, 2, 3, 5, 7 of the
  verification table must pass before any new feature work.

## Rename inventory — legacy "Warden" names deliberately retained
The project was renamed Warden → ArcCoven. These names still contain
"Warden" ON PURPOSE; do not rename them casually:
- Server env vars `WARDEN_API_KEYS`, `WARDEN_NETWORK` — read by the running
  code and set in real deployments. Renaming needs a coordinated code +
  deployment change.
- Client browser storage keys `warden-theme`, `warden_api_key`,
  `warden_user`, `warden_api_session` — renaming resets saved themes and
  signed-in sessions for existing users.

## Working rules
- One step per branch, one PR per step (execution order).
- Never change contracts and application code in the same PR.
- Update this file's status section and add an ADR (docs/adr/) at the end
  of each step.
