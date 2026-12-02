import crypto from "node:crypto";
import { prisma } from "../db/client.js";

/// Outbound approval webhooks (Step 3). When an escalated payment is
/// resolved — approved, rejected, or expired — the organization that owns
/// the agent hears about it at its registered endpoint, so an integrator
/// never has to poll. This is the outbound counterpart to the dashboard's
/// WebSocket broadcast; both fire from the same resolution points.
///
/// Delivery: POST JSON, HMAC-SHA256 signed with the endpoint's secret.
/// Headers: x-arccoven-timestamp (unix ms), x-arccoven-signature
/// (hex HMAC over `${timestamp}.${body}`), x-arccoven-event. Receivers
/// should verify the signature and reject timestamps older than 5 minutes
/// (same discipline as inbound signed requests). Retries: 3 attempts with
/// 1s / 4s backoff, then logged and dropped — a dead receiver must never
/// block or fail the resolution itself, so this is fire-and-forget.

export interface ApprovalResolvedPayload {
  requestId: string;
  decision: "approved" | "rejected";
  agent: string;
  txHash?: string;
  reason?: string;
}

const RETRY_DELAYS_MS = [0, 1_000, 4_000];

export function notifyApprovalResolved(args: {
  organizationId: string | null;
  payload: ApprovalResolvedPayload;
  log: { info: (msg: string) => void; error: (msg: string, err?: unknown) => void };
}): void {
  void deliver(args).catch((err) => {
    args.log.error("approval webhook delivery failed unexpectedly", err);
  });
}

async function deliver(args: {
  organizationId: string | null;
  payload: ApprovalResolvedPayload;
  log: { info: (msg: string) => void; error: (msg: string, err?: unknown) => void };
}): Promise<void> {
  const endpoint = await prisma.webhookEndpoint.findUnique({
    where: { organizationId: args.organizationId },
  });
  if (!endpoint || !endpoint.enabled) return;

  const body = JSON.stringify({
    event: "approval_resolved",
    ...args.payload,
    timestamp: new Date().toISOString(),
  });

  for (const delay of RETRY_DELAYS_MS) {
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    const timestamp = Date.now().toString();
    const signature = crypto
      .createHmac("sha256", endpoint.secret)
      .update(`${timestamp}.${body}`)
      .digest("hex");
    try {
      const res = await fetch(endpoint.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-arccoven-event": "approval_resolved",
          "x-arccoven-timestamp": timestamp,
          "x-arccoven-signature": signature,
        },
        body,
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) {
        args.log.info(`approval webhook delivered to ${endpoint.url} (request ${args.payload.requestId})`);
        return;
      }
      args.log.error(`approval webhook to ${endpoint.url} answered ${res.status} (request ${args.payload.requestId})`);
    } catch (err) {
      args.log.error(`approval webhook to ${endpoint.url} failed (request ${args.payload.requestId})`, err);
    }
  }
}
