import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { isAddress } from "viem";
import { prisma } from "../db/client.js";
import { requireRole } from "../auth/clerkAuth.js";
import { createAgentKey } from "../auth/agentKeys.js";

/// Management routes for per-agent API keys (Step 3). Admin operators only.
/// The plaintext key is returned exactly once, in the creation response;
/// list returns metadata only, forever.

const createBody = z.object({ label: z.string().min(2).max(64) }).strict();

export async function agentKeyRoutes(app: FastifyInstance) {
  app.post<{ Params: { address: string } }>(
    "/agents/:address/api-keys",
    { preHandler: requireRole("admin") },
    async (req, reply) => {
      const address = req.params.address.toLowerCase();
      if (!isAddress(address)) {
        return reply.code(400).send({ error: "invalid_request", message: "agent address is invalid" });
      }
      const agent = await prisma.agent.findUnique({ where: { address } });
      if (!agent) {
        return reply.code(404).send({ error: "not_found", message: "Agent not found" });
      }
      // An operator administers only their own organization's agents.
      if (req.operator?.orgId && agent.organizationId !== req.operator.orgId) {
        return reply.code(404).send({ error: "not_found", message: "Agent not found" });
      }
      const body = createBody.parse(req.body);
      const { key, identity } = await createAgentKey({
        agentAddress: address,
        organizationId: agent.organizationId,
        label: body.label,
      });
      return reply.code(201).send({
        id: identity.keyId,
        agent: identity.agentAddress,
        label: identity.label,
        key, // shown once — store it now
      });
    },
  );

  app.get<{ Params: { address: string } }>(
    "/agents/:address/api-keys",
    { preHandler: requireRole("admin") },
    async (req, reply) => {
      const address = req.params.address.toLowerCase();
      const keys = await prisma.agentApiKey.findMany({
        where: { agentAddress: address },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          label: true,
          createdAt: true,
          lastUsedAt: true,
          revokedAt: true,
        },
      });
      return reply.send({ keys });
    },
  );

  app.delete<{ Params: { address: string; keyId: string } }>(
    "/agents/:address/api-keys/:keyId",
    { preHandler: requireRole("admin") },
    async (req, reply) => {
      const address = req.params.address.toLowerCase();
      const existing = await prisma.agentApiKey.findFirst({
        where: { id: req.params.keyId, agentAddress: address },
      });
      if (!existing) {
        return reply.code(404).send({ error: "not_found", message: "API key not found" });
      }
      if (!existing.revokedAt) {
        await prisma.agentApiKey.update({
          where: { id: existing.id },
          data: { revokedAt: new Date() },
        });
      }
      return reply.send({ id: existing.id, revoked: true });
    },
  );

  // Referenced so deployments resolve consistently with the payment path.
}
