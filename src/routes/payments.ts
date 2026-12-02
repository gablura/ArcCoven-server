import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { isAddress } from "viem";
import { prisma } from "../db/client.js";
import { readAgentPolicy } from "../chain/policyState.js";
import { submitAsAgent } from "../chain/signing.js";
import { resolveDeploymentForAgent } from "../chain/orgContracts.js";
import { optionalAuth } from "../auth/clerkAuth.js";
import type { SigningResult } from "../chain/signing.js";
import { authenticateAgentKey, presentedAgentKey, hashAgentKey } from "../auth/agentKeys.js";
import { AgentWalletNotProvisionedError } from "../chain/errors.js";
import crypto from "node:crypto";

const addressField = z.string().refine((v) => isAddress(v), "invalid EVM address");

const submitPaymentBody = z.object({
  agent: addressField,
  counterparty: addressField,
  amount: z.coerce.bigint(),
}).strict();

export async function paymentRoutes(app: FastifyInstance) {
  app.post<{ Body: { agent: string; counterparty: string; amount: bigint } }>(
    "/payments",
    {
      preHandler: optionalAuth(),
      // Per-agent rate limit (Step 3): keyed by the agent API key when one
      // is presented, else by operator/IP. The global 300/min still applies.
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
          keyGenerator: (req: { headers: Record<string, string | string[] | undefined>; ip: string }) => {
            const key = presentedAgentKey(req.headers);
            return key ? `agent:${hashAgentKey(key).slice(0, 16)}` : `ip:${req.ip}`;
          },
        },
      },
    },
    async (req, reply) => {
      const body = submitPaymentBody.parse(req.body);

      // ── Authentication (Step 3) ──────────────────────────────────────
      // Two caller kinds: a person (optionalAuth already populated
      // req.operator) or an agent process presenting its per-agent API
      // key. Anonymous submission — previously allowed — is closed: this
      // endpoint moves money, and "the policy would have blocked it" is
      // not an authentication strategy.
      const presented = presentedAgentKey(req.headers);
      let agentKeyId: string | null = null;
      if (presented) {
        const identity = await authenticateAgentKey(presented);
        if (!identity) {
          return reply.code(401).send({ error: "unauthorized", message: "agent API key is invalid or revoked" });
        }
        if (identity.agentAddress !== body.agent.toLowerCase()) {
          return reply.code(403).send({ error: "forbidden", message: "agent API key is scoped to a different agent" });
        }
        agentKeyId = identity.keyId;
      } else if (!req.operator) {
        return reply.code(401).send({ error: "unauthorized", message: "authentication required: operator session or agent API key" });
      }

      // ── Idempotency (Step 3) ─────────────────────────────────────────
      // Required for agent-key callers (machines retry; a retried payment
      // must never submit twice), honored for everyone else. Same key +
      // same body replays the stored response; same key + different body
      // is a 409.
      const idemKey = req.headers["idempotency-key"];
      if (agentKeyId && (typeof idemKey !== "string" || idemKey.length < 8)) {
        return reply.code(400).send({ error: "idempotency_key_required", message: "agent API callers must send an Idempotency-Key header (min 8 characters)" });
      }
      const requestHash = crypto
        .createHash("sha256")
        .update(JSON.stringify({ agent: body.agent.toLowerCase(), counterparty: body.counterparty.toLowerCase(), amount: body.amount.toString() }))
        .digest("hex");
      const respond = async (status: number, payload: Record<string, unknown>) => {
        if (typeof idemKey === "string" && idemKey.length >= 8) {
          await prisma.paymentIdempotency.create({
            data: {
              idemKey,
              agentAddress: body.agent.toLowerCase(),
              requestHash,
              responseBody: JSON.stringify(payload),
              httpStatus: status,
            },
          }).catch(() => {}); // a concurrent twin already stored it — fine
        }
        return reply.code(status).send(payload);
      };
      if (typeof idemKey === "string" && idemKey.length >= 8) {
        const existing = await prisma.paymentIdempotency.findUnique({
          where: { idemKey_agentAddress: { idemKey, agentAddress: body.agent.toLowerCase() } },
        });
        if (existing) {
          if (existing.requestHash !== requestHash) {
            return reply.code(409).send({ error: "idempotency_key_reuse", message: "this Idempotency-Key was already used with a different payment body" });
          }
          return reply.code(existing.httpStatus).send(JSON.parse(existing.responseBody));
        }
      }

      const policy = await readAgentPolicy(body.agent);
      if (!policy.exists) {
        return reply.code(404).send({ error: "not_found", message: "Agent not found" });
      }

      const deployment = await resolveDeploymentForAgent(body.agent);

      const checkResult = await deployment.publicClient.readContract({
        address: deployment.policyRegistry,
        abi: [
          {
            name: "checkPolicy",
            type: "function",
            inputs: [
              { name: "agent", type: "address" },
              { name: "counterparty", type: "address" },
              { name: "amount", type: "uint256" },
            ],
            outputs: [
              { name: "allowed", type: "bool" },
              { name: "needsApproval", type: "bool" },
              { name: "reason", type: "string" },
            ],
            stateMutability: "view",
          },
        ],
        functionName: "checkPolicy",
        args: [body.agent as `0x${string}`, body.counterparty as `0x${string}`, body.amount],
      });

      const [allowed, needsApproval, reason] = checkResult;

      if (!allowed) {
        await prisma.event.create({
          data: {
            agent: body.agent,
            counterparty: body.counterparty,
            amount: body.amount,
            decision: `blocked: ${reason}`,
            txHash: "",
          },
        });
        return respond(200, {
          requestId: "0",
          status: "blocked",
          reason,
        });
      }

      const submitAsAgentPayment = async (): Promise<SigningResult> => {
        try {
          return await submitAsAgent({
          agentAddress: body.agent,
          deployment,
          functionName: "requestPayment",
          functionSignature: "requestPayment(address,address,uint256)",
          requestArgs: [body.agent as `0x${string}`, body.counterparty as `0x${string}`, body.amount],
            ensureUnresolved: async () => {},
          });
        } catch (err) {
          if (err instanceof AgentWalletNotProvisionedError) {
            return reply.code(422).send({ error: "agent_wallet_not_provisioned", message: err.message }) as never;
          }
          throw err;
        }
      };

      if (needsApproval) {
        const signing = await submitAsAgentPayment();
        if (reply.sent) return reply; // 422 already sent by the wrapper

        // Extract the on-chain requestId from the PaymentEscalated event
        const receipt = await deployment.publicClient.getTransactionReceipt({
          hash: signing.txHash as `0x${string}`,
        });
        const sgAddr = deployment.spendGuard.toLowerCase();
        let onChainRequestId = 0n;
        if (receipt) {
          for (const log of receipt.logs) {
            if (log.address.toLowerCase() !== sgAddr) continue;
            if (log.topics.length < 2) continue;
            // topics[1] = requestId (indexed uint256, left-padded to 32 bytes)
            try {
              const topic = log.topics[1];
              if (!topic) continue;
              const rid = BigInt(topic);
              if (rid > 0n) { onChainRequestId = rid; break; }
            } catch {}
          }
        }

        await prisma.pendingRequest.upsert({
          where: {
            deploymentKey_requestId: {
              deploymentKey: deployment.orgId ?? "global",
              requestId: onChainRequestId,
            },
          },
          create: {
            deploymentKey: deployment.orgId ?? "global",
            requestId: onChainRequestId,
            agent: body.agent.toLowerCase(),
            counterparty: body.counterparty.toLowerCase(),
            amount: body.amount,
            resolved: false,
          },
          update: {},
        });

        return respond(200, {
          requestId: onChainRequestId.toString(),
          status: "escalated",
          txHash: signing.txHash,
        });
      }

      const signing = await submitAsAgentPayment();
      if (reply.sent) return reply; // 422 already sent by the wrapper

      return respond(200, {
        requestId: "0",
        status: "approved",
        txHash: signing.txHash,
      });
    },
  );
}