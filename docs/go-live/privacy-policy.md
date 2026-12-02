# Privacy Policy — DRAFT

> **Draft for legal review — not yet published.** Written from what the
> system actually does (codebase state, Dec 2026). Bracketed items need
> the owner's details before publication. Last updated: [date].

## What ArcCoven is
ArcCoven provides spend governance for AI agents: operators register
agents, set spending policies, and approve or review agent payments in
USDC on the Arc blockchain.

## Data we process
- **Account data** (via Clerk, our auth provider): name, email,
  organization membership. We never see or store your password.
- **Operational data we create:** agent registrations and policies,
  API-key records (stored **hashed** — we cannot show you a key after
  creation), webhook endpoints and secrets (hashed at rest after the
  one-time display), payment requests and their outcomes.
- **On-chain data:** payments settle on a public blockchain. Amounts,
  addresses, and policy events recorded on-chain are **public and
  permanent** — we cannot delete or alter them, and this policy cannot
  promise otherwise. Do not register an agent whose address you need
  kept private.
- **Technical logs:** request logs and error reports retained per the
  Data Retention Policy.

## What we do not do
No advertising, no sale of personal data, no tracking across sites.
Payment data is used to operate the service (policy enforcement,
approvals, audit) and nothing else.

## Sub-processors
Clerk (authentication), Circle (wallet infrastructure), [hosting
provider], [email provider for approver alerts]. Each receives only
what its function requires.

## Your rights
Access, correction, and deletion of your off-chain account data:
[contact email]. Deletion removes your account and off-chain records
per the retention schedule; on-chain records remain, as explained
above. Organization admins can export their audit trail (CSV) at any
time from the dashboard.

## Security
Per-organization data isolation, signed and replay-protected API
requests, hashed credentials, and an append-only audit trail. See the
Terms for the shared-responsibility split (your API keys and approver
accounts are yours to protect).
