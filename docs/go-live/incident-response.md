# Incident response plan

Money moves on this system. The plan's first principle: **stop the
bleeding before diagnosing** — the contracts have a global pause and
per-agent pause precisely so the first move is always available and
reversible.

## Severity
| Level | Example | Response clock |
| --- | --- | --- |
| SEV-1 | Funds moving contrary to policy; pause-worthy | Immediate, 24/7 |
| SEV-2 | Payments failing/escalating wrongly; indexer halted | Same day |
| SEV-3 | Degraded reads, email/webhook delays | Next business day |

## First 30 minutes (SEV-1)
1. **Pause.** Global pause from the PolicyRegistry admin if the fault
   is systemic; per-agent pause if it's one agent. Note the time —
   the audit log is your timeline.
2. **Freeze the picture.** Screenshot `/status`, record indexer lag,
   last processed block, relayer balances. Export the audit range.
3. **Post the first status update** (template below) — within 30
   minutes of detection, even if it only says "investigating".
4. Page the owner (sole operator today — this plan names the owner as
   incident lead until a second operator exists; that is a known
   bus-factor risk, recorded, not hidden).

## Investigation rules
- The on-chain audit trail and DB audit rows are evidence: no edits,
  no "cleanup". Corrections are new entries, never rewrites.
- If a policy check failed open anywhere, treat every payment since
  the last known-good checkpoint as suspect and reconcile against the
  explorer before unpausing.
- Circle-side faults (wallet signing, API): check the signer's
  fallback behaviour (Step 1 item 2) — relayer-signed payments are
  identifiable by signer + `via` in the audit trail.

## Unpausing
- Root cause identified, fix deployed or fault external and cleared,
  reconciliation clean, owner sign-off recorded in the postmortem.
- Unpause per-agent first, global last, ceiling stays at its current
  stage (never raise during an incident week).

## Templates
**Status post (investigating):**
> [HH:MM UTC] We are investigating reports of [symptom]. Agent payments
> are [paused / degraded] as a precaution. No action is needed from
> users. Next update within 60 minutes.

**Status post (resolved):**
> [HH:MM UTC] Resolved. [One-sentence cause.] [Impact: N payments
> affected, funds status in plain words.] A full postmortem follows
> within 5 business days.

**Postmortem skeleton:** timeline (from the audit log) · root cause ·
why the gates (policy checks, drills, alerts) did or didn't catch it ·
fund impact · fixes with owners and dates · what changes in the
runbook because of this.

## Status page
Hosted status page (owner to provision — Better Stack or Instatus
free tier suffices) monitoring `GET /health/ready` every minute, plus
a manual component for "Arc chain / Circle API (external)". Link it
from the landing footer and the dashboard. Incident posts go there
first; email to org admins for SEV-1 only.
