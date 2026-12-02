# Data retention policy

What we keep, for how long, and why. The governing principle: keep
what the audit promise requires, delete what it doesn't.

| Data | Retention | Why |
| --- | --- | --- |
| On-chain records (payments, policy events) | **Permanent** — public blockchain; outside our control | The audit trail is the product |
| Off-chain audit rows (payment requests, decisions, signer/via) | Life of the organization + 24 months after closure | Dispute window; mirrors the chain |
| Account & org records (Clerk-mirrored) | Until deletion requested; removed within 30 days | Operating the account |
| API-key records | Revoked keys' hashes kept 12 months, then purged | Abuse forensics |
| Webhook delivery logs | 90 days | Debugging deliveries |
| Approver alert emails (SMTP logs) | 90 days | Delivery debugging |
| Server request/error logs | 30 days | Operations |
| Backups | Rolling 30 days; deletions propagate within one cycle | Disaster recovery |

## Deletion mechanics
Account deletion (Privacy Policy) removes off-chain account and org
data on the schedule above, except: audit rows tied to on-chain
payments are retained for the dispute window with personal identifiers
(name/email) stripped at account deletion, leaving addresses, amounts,
and outcomes — the minimum the audit trail needs to remain meaningful.

## Review
This schedule is reviewed at every SOC 2 roadmap milestone
(soc2-roadmap.md) and whenever a new data type is introduced.
