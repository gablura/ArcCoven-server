import type { FastifyInstance } from "fastify";
import { prisma, serializeBigInts } from "../db/client.js";
import { adminAddress, approverAddress } from "../chain/client.js";
import { readAgentPolicies } from "../chain/policyState.js";
import { deploymentKey, resolveDeployment } from "../chain/orgContracts.js";
import { optionalAuth } from "../auth/clerkAuth.js";
import { paymentCheckpointName } from "../indexer/watchPaymentEvents.js";
import { policyCheckpointName } from "../indexer/watchPolicyEvents.js";

/// Monitoring endpoint (hardening review §5.2). Surfaces indexer lag, agent
/// health, and system status so a human (or alerting tool) can spot problems
/// without grepping logs. Kept lightweight — computed on demand, no background
/// polling or persistent metrics store. The /health endpoint (in server.ts)
/// stays simple for load balancer probes; this one is for operators.
///
/// Scope follows the rule every other read route uses (/approvals, /agents,
/// /audit): credentials are verified when presented (a bad key is a 401,
/// never a silent downgrade to anonymous), the caller's resolved deployment
/// decides what they see — an org member sees their own deployment's agents
/// and indexer lag, while service credentials and anonymous callers see the
/// global deployment. On mainnet an org's indexer checkpoints and near-cap
/// agents would otherwise leak across tenants, so this endpoint is scoped
/// exactly like the data routes it summarizes.
/// Readiness threshold: the /status comment above treats lag >100 blocks as
/// "the RPC is rate-limiting or the watcher stalled" — readiness uses the
/// same line so the two endpoints can never disagree about what healthy is.
const READY_MAX_INDEXER_LAG = 100;

/// Relayer gas floor. Arc gas is USDC (6 decimals); below 5 USDC the admin /
/// approver wallets are one busy hour away from failing every submission,
/// so /status flags it before it becomes an outage.
const LOW_GAS_THRESHOLD = 5_000_000n;

export async function statusRoutes(app: FastifyInstance) {
  // Readiness probe (execution order Step 2: split liveness from readiness).
  // /health in server.ts stays a dumb liveness check for load balancers;
  // this one answers "can this instance actually serve?" — database
  // reachable, RPC reachable, and the global deployment's indexers within
  // the lag threshold. Unauthenticated and global-scope by design: an
  // orchestrator has no org context, and the global deployment is the
  // canary every org depends on. 200 when ready, 503 with per-check detail
  // when not, so an alert can say WHICH leg failed.
  app.get("/health/ready", async (_req, reply) => {
    const deployment = await resolveDeployment(undefined);
    const key = deploymentKey(deployment);

    const [dbOk, chainHead] = await Promise.all([
      prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      deployment.publicClient.getBlockNumber().catch(() => null),
    ]);
    // Annotated with the IndexerCheckpoint shape (watcher + lastBlock are
    // the model's only fields) so the readiness math below never depends on
    // generated-client inference.
    const checkpoints: Array<{ watcher: string; lastBlock: bigint }> =
      await prisma.indexerCheckpoint.findMany().catch(() => []);

    const checkpointByWatcher = new Map(checkpoints.map((c) => [c.watcher, c]));
    const lagFor = (watcher: string) => {
      const cp = checkpointByWatcher.get(watcher);
      if (!cp || chainHead === null) return null;
      return Number(chainHead - cp.lastBlock);
    };
    const paymentsLag = lagFor(paymentCheckpointName(key, "PaymentApproved"));
    const policiesLag = lagFor(policyCheckpointName(key, "PolicySet"));
    const lagOk = (lag: number | null) => lag !== null && lag <= READY_MAX_INDEXER_LAG;

    const checks = {
      database: dbOk,
      rpc: chainHead !== null,
      indexerPayments: lagOk(paymentsLag),
      indexerPolicies: lagOk(policiesLag),
    };
    const ready = Object.values(checks).every(Boolean);

    return reply.code(ready ? 200 : 503).send(
      serializeBigInts({
        ready,
        checks,
        chainHead,
        indexerLag: { payments: paymentsLag, policies: policiesLag },
      }),
    );
  });

  app.get("/status", { preHandler: optionalAuth() }, async (req) => {
    // The caller's deployment is the lens for everything below: its agents,
    // its watchers' checkpoints, and its own chain for lag measurement (the
    // same discipline /approvals uses — lag must be measured against the
    // chain the watcher feeds from, or the number is meaningless).
    const deployment = await resolveDeployment(req.operator?.orgId);
    const key = deploymentKey(deployment);

    const [checkpoints, agents, chainHead] = await Promise.all([
      prisma.indexerCheckpoint.findMany(),
      prisma.agent.findMany({
        // Agents are org-stamped by the indexers (see watchPaymentEvents /
        // watchPolicyEvents); `organizationId: null` matches the unstamped
        // global-deployment agents — the same filter /agents applies.
        where: deployment.orgId === null ? { organizationId: null } : { organizationId: deployment.orgId },
      }),
      deployment.publicClient.getBlockNumber().catch(() => 0n),
    ]);

    const checkpointByWatcher = new Map(checkpoints.map((c) => [c.watcher, c]));

    // Compute lag for this deployment's indexers: how many blocks behind
    // their chain head. A healthy indexer stays within a few blocks; a lag
    // of >100 usually means the RPC is rate-limiting or the watcher stalled.
    // Checkpoint names come from the same helpers the indexers use, so a
    // rename can never split the writer from this reader.
    const indexerLag = [
      { name: "payments", checkpoint: checkpointByWatcher.get(paymentCheckpointName(key, "PaymentApproved")) },
      { name: "policies", checkpoint: checkpointByWatcher.get(policyCheckpointName(key, "PolicySet")) },
    ].map(({ name, checkpoint }) => ({
      name,
      lastBlock: checkpoint?.lastBlock ?? null,
      lag: checkpoint ? Number(chainHead - checkpoint.lastBlock) : null,
    }));

    // Agents approaching their daily cap — the hardening review specifically
    // calls out "agents approaching their daily cap" as something a human
    // should be notified about. We flag agents at >80% of their daily cap
    // using the live policy read (same path as /agents).
    const policies = await readAgentPolicies(agents.map((a) => a.address));
    const agentHealth = agents.map((agent, i) => {
      const policy = policies[i]!;
      // Same committed-headroom rule as /agents: spend + live reservations.
      const committed = policy.spentToday + policy.activeReserved;
      const spentPct = policy.dailyCap > 0n ? Number((committed * 100n) / policy.dailyCap) : 0;
      return {
        address: agent.address,
        label: agent.label,
        status: agent.status,
        spentToday: policy.spentToday,
        activeReserved: policy.activeReserved,
        dailyCap: policy.dailyCap,
        spentPct,
        nearCap: spentPct >= 80,
      };
    });

    const nearCapAgents = agentHealth.filter((a) => a.nearCap);

    // Relayer wallet gas (Step 2 observability: alert before the admin /
    // approver wallets run dry). Balances are public on-chain facts; the
    // addresses are the server's global relayer identities, shown on every
    // scope because the same keys serve all deployments.
    const [adminBalance, approverBalance] = await Promise.all([
      deployment.publicClient.getBalance({ address: adminAddress }).catch(() => null),
      deployment.publicClient.getBalance({ address: approverAddress }).catch(() => null),
    ]);
    const wallet = (address: string, balance: bigint | null) => ({
      address,
      balance,
      lowGas: balance !== null && balance < LOW_GAS_THRESHOLD,
    });

    return serializeBigInts({
      ok: true,
      chainHead,
      indexers: indexerLag,
      wallets: {
        admin: wallet(adminAddress, adminBalance),
        approver: wallet(approverAddress, approverBalance),
      },
      agents: {
        total: agents.length,
        nearCap: nearCapAgents.length,
        nearCapList: nearCapAgents,
      },
    });
  });
}
