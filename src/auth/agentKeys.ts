import crypto from "node:crypto";
import { prisma } from "../db/client.js";

/// Per-agent API keys (Step 3). An agent process is not a person: it cannot
/// hold a Clerk session or an env-declared operator credential, and a human
/// credential must never be handed to a machine. Agent keys are therefore
/// DB-backed and scoped to exactly one agent in one organization.
///
/// Shape: `ac_agent_<64 hex>` (32 random bytes). Only the SHA-256 hash is
/// stored (AgentApiKey.keyHash); the plaintext is returned once, at
/// creation, and can never be read back. Revocation is per key and
/// immediate — no redeploy, no rotation window, no other key affected.

export const AGENT_KEY_PREFIX = "ac_agent_";

export interface AgentKeyIdentity {
  keyId: string;
  agentAddress: string;
  organizationId: string | null;
  label: string;
}

export function hashAgentKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export async function createAgentKey(args: {
  agentAddress: string;
  organizationId: string | null;
  label: string;
}): Promise<{ key: string; identity: AgentKeyIdentity }> {
  const key = AGENT_KEY_PREFIX + crypto.randomBytes(32).toString("hex");
  const row = await prisma.agentApiKey.create({
    data: {
      agentAddress: args.agentAddress.toLowerCase(),
      organizationId: args.organizationId,
      label: args.label,
      keyHash: hashAgentKey(key),
    },
  });
  return {
    key,
    identity: {
      keyId: row.id,
      agentAddress: row.agentAddress,
      organizationId: row.organizationId,
      label: row.label,
    },
  };
}

/// Resolve a presented key to its identity, or null. Revoked keys resolve
/// to null. lastUsedAt is touched fire-and-forget — a bookkeeping write
/// must never fail or slow the payment path.
export async function authenticateAgentKey(
  presented: string | undefined,
): Promise<AgentKeyIdentity | null> {
  if (!presented || !presented.startsWith(AGENT_KEY_PREFIX)) return null;
  const row = await prisma.agentApiKey.findUnique({
    where: { keyHash: hashAgentKey(presented) },
  });
  if (!row || row.revokedAt) return null;
  void prisma.agentApiKey
    .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});
  return {
    keyId: row.id,
    agentAddress: row.agentAddress,
    organizationId: row.organizationId,
    label: row.label,
  };
}

/// Extract an agent key from the headers agents actually send: x-api-key,
/// or Authorization: Bearer <key>. Anything not carrying the agent-key
/// prefix is not an agent key (operator credentials go through clerkAuth).
export function presentedAgentKey(headers: Record<string, string | string[] | undefined>): string | undefined {
  const apiKey = headers["x-api-key"];
  if (typeof apiKey === "string" && apiKey.startsWith(AGENT_KEY_PREFIX)) return apiKey;
  const auth = headers["authorization"];
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    const token = auth.slice("Bearer ".length);
    if (token.startsWith(AGENT_KEY_PREFIX)) return token;
  }
  return undefined;
}
