# SOC 2 roadmap

Not a launch requirement — a trust trajectory for enterprise buyers.
Sequenced so each stage pays for the next in credibility.

## Where we already stand (evidence in-repo)
- Append-only, hashable audit trail on-chain + off-chain (CC7)
- Org isolation enforced and tested at the API layer (CC6)
- Signed, replay-protected requests; hashed credentials at rest (CC6)
- Change management via PRs + ADRs for every architectural decision
  (CC7/CC8) — this repository's history is the evidence
- Incident response plan with pause-first doctrine (CC7)

## Gaps to close first (pre-Type I)
1. CI actually running + branch protection enforced (Step 7 —
   workflows pending the connector's permission fix; settings pending
   owner). Change control without enforced gates is a policy, not a
   control.
2. Background checks + access reviews for anyone with prod access
   (today: the owner; document it anyway).
3. Vendor register: Clerk, Circle, hosting, email — with DPAs on file.
4. Quarterly access review + annual pen-test cadence on the calendar.
5. The seeded E2E environment (Step 7 fixme flows) — regression
   evidence for change control.

## Type I (point-in-time) — target: within 6 months of first revenue
Auditor engaged once paying customers ask; policies formalized from
the docs in this folder (incident response, retention, access,
change management); evidence collected from the systems above, not
manufactured for the audit.

## Type II (operating effectiveness) — target: 12 months after Type I
Observation window runs on the same controls; the audit log product
makes sampling easy — an auditor can trace any payment end-to-end,
which is the strongest evidence story this architecture can tell.

## Explicitly out of scope until customers require it
ISO 27001, HIPAA, PCI (no card data is ever touched — payments are
USDC via Circle; keep it that way).
