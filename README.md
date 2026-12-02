# ArcCoven Server

Fastify API server for the ArcCoven governance and visibility layer for AI agent spending. This server provides the REST API and WebSocket connections for the ArcCoven dashboard, serving data from PostgreSQL while maintaining a live connection to the Arc blockchain via chain event indexers.

## 🏗️ Architecture

### Data Flow
```
Agent Payment → Smart Contracts → Chain Events → Indexer → PostgreSQL → API/WebSocket → Dashboard
```

### Components
- **Fastify Server**: REST API and WebSocket hub
- **Chain Indexers**: Live event listeners for SpendGuard and PolicyRegistry contracts
- **Prisma ORM**: Database access with PostgreSQL
- **Viem Clients**: Blockchain interaction for Arc network
- **WebSocket**: Real-time updates to connected dashboard clients

### Technology Stack
- **Runtime**: Node.js with TypeScript
- **Server**: Fastify 5.0
- **Database**: PostgreSQL with Prisma 7
- **Blockchain**: Arc (Circle's EVM-compatible L1) via Viem
- **Validation**: Zod for schema validation

## 📋 Prerequisites

- Node.js 18+ 
- PostgreSQL 14+
- Arc blockchain RPC access
- Deployed ArcCoven smart contracts

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Set Up Environment Variables
Copy the example environment file and configure:
```bash
cp .env.example .env
```

Required environment variables (full list with explanations in `.env.example` —
copy it and fill every value; a fresh setup following only this README must be
able to start):

```bash
# Server
PORT=4000
CORS_ORIGIN=http://localhost:3000

# Database (Prisma reads this directly)
DATABASE_URL=postgresql://user:password@localhost:5432/arccoven?schema=public

# Arc blockchain (testnet shown; mainnet is chain 5042)
ARC_RPC_URL=https://arc-testnet.circle.com
ARC_CHAIN_ID=5042002
ARC_RPC_FALLBACK_URLS=            # optional, comma-separated backup RPCs

# Deployed contract addresses
POLICY_REGISTRY_ADDRESS=0x...
SPEND_GUARD_ADDRESS=0x...
AUDIT_LOG_ADDRESS=0x...

# Server-held keys (never commit; never reuse one key for both roles)
ADMIN_PRIVATE_KEY=0x...
APPROVER_PRIVATE_KEY=0x...

# API-key auth for service callers (role:label:key — see scripts/generate-api-keys.mjs)
WARDEN_API_KEYS=
WARDEN_NETWORK=testnet

# Request signing / replay protection (set at least one enforcement option)
REQUIRE_SIGNED_REQUESTS=false
UNSIGNED_REQUESTS_ALLOWED_UNTIL=

# Human auth — Clerk (without CLERK_SECRET_KEY, human sign-in is disabled)
CLERK_SECRET_KEY=
CLERK_WEBHOOK_SECRET=

# Circle wallets for human users (without these, wallets report `unavailable`)
CIRCLE_API_KEY=
CIRCLE_ENTITY_SECRET=
CIRCLE_WALLET_SET_ID=
CIRCLE_BLOCKCHAIN=
CIRCLE_USDC_TOKEN_ID=

# JWT signing key for org-scoped session tokens (always required)
JWT_SECRET=
```

> Legacy names: `WARDEN_API_KEYS` and `WARDEN_NETWORK` keep their original
> "Warden" names because the running code reads them under those names.
> Renaming them is a coordinated code + deployment change, tracked in
> `AGENTS.md` (rename inventory) — do not rename them in config alone.

### 3. Set Up Database
```bash
# Run database migrations
npm run db:migrate

# (Optional) Open Prisma Studio for database management
npm run db:studio
```

### 4. Start the Server
```bash
# Development mode with hot reload
npm run dev

# Production build and start
npm run build
npm start
```

The server will start on `http://localhost:4000` by default.

## 🌐 API Endpoints

### Health Check
```http
GET /health
```
Returns server health status.

### Agents

Both routes read caps and spend live from `PolicyRegistry` on every request.
The `agents` rows are used only for dashboard metadata (label, status,
timestamps) and payment history, because the indexed spend counter is never
rolled over at the UTC day boundary and would report yesterday's total against
today's cap. If the chain can't be read the route answers
`503 { "error": "chain_unavailable" }` instead of falling back to stale values.

```http
POST /agents
```
Registers an agent (creates its Circle wallet, then sets its policy on-chain).
Money-moving route: requires per-person credentials (Clerk session, scoped
token, or API key).

```http
GET /agents
```
Returns all agents ordered by current on-chain spend. Each entry carries the
live caps (`dailyCap`, `perTxCap`, `escalationThreshold`), `spentToday`,
`remainingToday`, the UTC `currentDay` the counter applies to, `policyExists`
(false when the registry has never seen the address), `policySource`, and the
`blockNumber` all of those were read at.

```http
GET /agents/:address
```
Returns agent details with recent payment history (last 50 transactions).
Addresses are matched case-insensitively.

### Policies (Admin)
```http
POST /policies
Content-Type: application/json

{
  "agent": "0x...",
  "dailyCap": "1000000000",
  "perTxCap": "100000000", 
  "escalationThreshold": "50000000"
}
```
Sets policy for an agent. Returns transaction hash.

```http
POST /policies/allowlist
Content-Type: application/json

{
  "agent": "0x...",
  "counterparty": "0x...",
  "allowed": true
}
```
Updates allowlist for an agent. Returns transaction hash.

### Approvals
```http
GET /approvals
```
Returns all pending approval requests.

```http
POST /approvals/:id/approve
```
Approves a pending payment request. Returns transaction hash.

```http
POST /approvals/:id/reject
```
Rejects a pending payment request. Returns transaction hash.

### Audit
```http
GET /audit?agent=0x...&from=2024-01-01&to=2024-12-31
```
Returns audit log events with optional filtering by agent and date range.

```http
GET /audit/export
```
Exports all audit events as CSV file for compliance.

### Auth & Organizations
```http
POST /auth/token            Exchange credentials for a short-lived org-scoped session token
GET  /auth/me               Current human user
PATCH /auth/me/external-wallet
POST /auth/me/wallet        Provision the user's embedded Circle wallet
GET  /auth/orgs             Organizations the user belongs to
POST /auth/orgs             Create an organization
GET  /auth/users            Members of the current organization
GET  /auth/invites/pending
POST /auth/ws-ticket        One-time ticket for the WebSocket connection
```
All data routes are scoped by organization: the client sends
`x-organization-id` and the server only returns rows belonging to that org.

### Payments
Agent payment submission and payment history routes live in
`src/routes/payments.ts`. A submitted payment is checked against the agent's
on-chain policy and ends in one of three outcomes: settled, blocked (with
reason), or escalated into the approvals queue.

### Approval signing
Approval and rejection are authenticated per person (Clerk session, scoped
token, or API key), and the authenticated identity is recorded with the
decision in `OperatorAction`. The on-chain resolution transaction is
submitted by the server's approver wallet (`APPROVER_PRIVATE_KEY`).

### Status
```http
GET /status
```
Indexer and service status.

### Webhooks
```http
POST /webhooks/clerk
```
Clerk user/organization events (signature verified with `CLERK_WEBHOOK_SECRET`).

### WebSocket
```http
WS /ws
```
Real-time updates for payment events and approval resolutions.

**Event Types:**
- `payment_approved` - New payment approved
- `payment_blocked` - Payment blocked with reason
- `payment_escalated` - Payment escalated for approval
- `approval_resolved` - Pending request approved/rejected
- `policy_set` - Agent policy updated
- `allowlist_updated` - Allowlist updated

## 🗄️ Database Schema

### Tables (Prisma models)
- **Agent** / **Allowlist**: agent metadata and counterparty permissions (caps and spend live on-chain)
- **Event**: payment decisions indexed from SpendGuard
- **PendingRequest**: escalated payments awaiting approval
- **IndexerCheckpoint** / **ProcessedLog**: indexer progress and idempotency records
- **User** / **Organization** / **Membership** / **Invitation**: human accounts and org scoping
- **OperatorAction**: recorded operator/approver decisions
- **SignatureNonce**: replay-protection nonces for signed requests

### Key Features
- USDC amounts stored as BigInt (6 decimals) to avoid precision loss
- Spend totals are read live from `PolicyRegistry` on every request; the indexed counter is never rolled over at the UTC day boundary, so it is used for history, not for today's totals
- Indexed queries for performance

## 🔧 Development

### File Structure
```
src/
├── server.ts              # Fastify entry point
├── config.ts              # Environment configuration
├── chain/
│   └── client.ts         # Viem blockchain clients
├── db/
│   └── client.ts         # Prisma database client
├── indexer/
│   ├── watchPaymentEvents.ts    # SpendGuard event listener
│   └── watchPolicyEvents.ts     # PolicyRegistry event listener
├── ws/
│   └── broadcast.ts      # WebSocket event broadcasting
└── routes/
    ├── agents.ts         # Agent endpoints
    ├── policies.ts       # Policy management endpoints
    ├── approvals.ts      # Approval queue endpoints
    └── audit.ts          # Audit log endpoints
```

### Available Scripts
```bash
npm run dev          # Start development server with hot reload
npm run build        # Compile TypeScript to JavaScript
npm start            # Start production server
npm run db:migrate   # Run database migrations
npm run db:studio    # Open Prisma Studio
```

## 🧪 Testing

- **Smart contracts** (in `contracts/`): Foundry test suite — run `forge test`
  there. This is the project's automated test coverage today.
- **API server**: there is no automated TypeScript test suite yet. Behaviour
  that must hold (auth, org scoping, replay protection, reservation
  lifecycle) is verified manually against a dedicated low-cap test agent;
  results are recorded during the verification sprint (see the execution
  order, Step 1).
- **Indexer resilience** (by design): individual event-processing errors are
  logged but don't crash the indexer; the server keeps running if an indexer
  fails to start; WebSocket broadcasts tolerate disconnected clients.

## 🔌 Chain Integration

### Indexers
The server runs two chain event indexers that:

1. **watchPaymentEvents**: Monitors SpendGuard for payment lifecycle events
   - Approvals, blocks, escalations
   - Pending request approvals/rejections
   - Updates database and broadcasts via WebSocket

2. **watchPolicyEvents**: Monitors PolicyRegistry for policy changes
   - Policy updates (caps, thresholds)
   - Allowlist modifications
   - Keeps agent data synchronized

### Blockchain Clients
- **Public Client**: Read-only access for event watching
- **Admin Wallet**: Policy management transactions
- **Approver Wallet**: Approval/rejection transactions

## 🔐 Security

### Current Status
- Per-person credentials with Clerk/scoped-token auth on all money-moving routes
- HMAC request signing (replay protection) — enforcement config-driven via
  `REQUIRE_SIGNED_REQUESTS` / `UNSIGNED_REQUESTS_ALLOWED_UNTIL`
- Rate limiting on all routes with tighter limits on gas-spending endpoints
- Private keys stored in environment variables
- CORS configured for frontend origin
- Input validation via Zod schemas

### Security Recommendations
1. Use secrets management for production deployments
2. Move server-held relayer keys to hardware/KMS-backed signers

## 🚢 Deployment

### Environment Setup
1. Set production environment variables
2. Configure production database
3. Deploy smart contracts to target Arc network
4. Update contract addresses in environment

### Production Start
```bash
npm run build
npm start
```

### Recommended Setup
- Use process manager (PM2, systemd)
- Configure reverse proxy (nginx)
- Enable SSL/TLS
- Set up monitoring and logging
- Configure database backups

## 📊 Monitoring

### Health Endpoints
- `/health` - Server health check
- Indexer status logged on startup and errors

### Logs
- Chain event processing errors logged with context
- Server startup logs include indexer status
- WebSocket connection status logged

## 🐛 Troubleshooting

### Database Connection Issues
```bash
# Check DATABASE_URL format
# Ensure PostgreSQL is running
# Verify network connectivity
```

### Chain Connection Issues
```bash
# Verify ARC_RPC_URL is accessible
# Check contract addresses are correct
# Ensure wallet has gas for transactions
```

### Indexer Not Starting
```bash
# Check environment variables are set
# Verify contract addresses are deployed
# Check RPC URL connectivity
# Review server logs for specific errors
```

### Auth & Organizations
```http
POST /auth/token            Exchange credentials for a short-lived org-scoped session token
GET  /auth/me               Current human user
PATCH /auth/me/external-wallet
POST /auth/me/wallet        Provision the user's embedded Circle wallet
GET  /auth/orgs             Organizations the user belongs to
POST /auth/orgs             Create an organization
GET  /auth/users            Members of the current organization
GET  /auth/invites/pending
POST /auth/ws-ticket        One-time ticket for the WebSocket connection
```
All data routes are scoped by organization: the client sends
`x-organization-id` and the server only returns rows belonging to that org.

### Payments
Agent payment submission and payment history routes live in
`src/routes/payments.ts`. A submitted payment is checked against the agent's
on-chain policy and ends in one of three outcomes: settled, blocked (with
reason), or escalated into the approvals queue.

### Approval signing
Approval and rejection are authenticated per person (Clerk session, scoped
token, or API key), and the authenticated identity is recorded with the
decision in `OperatorAction`. The on-chain resolution transaction is
submitted by the server's approver wallet (`APPROVER_PRIVATE_KEY`).

### Status
```http
GET /status
```
Indexer and service status.

### Webhooks
```http
POST /webhooks/clerk
```
Clerk user/organization events (signature verified with `CLERK_WEBHOOK_SECRET`).

### WebSocket Connection Issues
```bash
# Verify CORS_ORIGIN matches frontend
# Check firewall settings
# Review browser console for WebSocket errors
```

## 📝 Notes

### Known Limitations
- Spend records only at settlement time (not escalation time)
- Escalation reservations (`activeReserved` / `reservedUntil`) are implemented to stop two large pending requests from both passing the daily-cap check; the full lifecycle (create, convert on approve, release on reject) is a Step 1 verification item
- Arc network values should be verified against official docs

### Performance Considerations
- Database queries are optimized with proper indexing
- Chain event processing is non-blocking
- WebSocket broadcasts are efficient for multiple clients
- BigInt serialization handles large USDC amounts safely

## 🔗 Related Projects

- **[ArcCoven-client](https://github.com/gablura/ArcCoven-client)**: Next.js dashboard frontend
- **Smart contracts**: in this repo, under [`contracts/`](contracts/)

## 📄 License

MIT

## 🤝 Contributing

This is a governance and visibility layer for AI agent spending. Contributions should focus on security, reliability, and auditability.
