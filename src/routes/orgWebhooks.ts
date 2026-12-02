import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../db/client.js";
import { requireRole } from "../auth/clerkAuth.js";

/// Management routes for the organization's outbound webhook endpoint
/// (Step 3). One endpoint per organization. PUT creates or replaces it and
/// returns a fresh signing secret — shown once; rotating the secret is how
/// a suspected leak is handled (old signatures stop verifying immediately).

const putBody = z
  .object({
    url: z.string().url().refine((u) => u.startsWith("https://"), "webhook url must be https"),
    enabled: z.boolean().optional(),
  })
  .strict();

export async function orgWebhookRoutes(app: FastifyInstance) {
  app.put("/orgs/webhook", { preHandler: requireRole("admin") }, async (req, reply) => {
    const organizationId = req.operator?.orgId ?? null;
    const body = putBody.parse(req.body);
    const secret = "whsec_" + crypto.randomBytes(32).toString("hex");
    const endpoint = await prisma.webhookEndpoint.upsert({
      where: { organizationId },
      create: { organizationId, url: body.url, secret, enabled: body.enabled ?? true },
      update: { url: body.url, secret, enabled: body.enabled ?? true },
    });
    return reply.send({
      url: endpoint.url,
      enabled: endpoint.enabled,
      secret, // shown once — store it now
    });
  });

  app.get("/orgs/webhook", { preHandler: requireRole("admin") }, async (req, reply) => {
    const organizationId = req.operator?.orgId ?? null;
    const endpoint = await prisma.webhookEndpoint.findUnique({ where: { organizationId } });
    if (!endpoint) return reply.send({ configured: false });
    return reply.send({ configured: true, url: endpoint.url, enabled: endpoint.enabled });
  });

  app.delete("/orgs/webhook", { preHandler: requireRole("admin") }, async (req, reply) => {
    const organizationId = req.operator?.orgId ?? null;
    await prisma.webhookEndpoint.deleteMany({ where: { organizationId } });
    return reply.send({ configured: false });
  });
}
