import crypto from "node:crypto";

/**
 * ArcCoven SDK — policy-checked USDC payments for AI agents on Arc.
 *
 * An agent holds ONE API key (created by its operator in the dashboard /
 * POST /agents/:address/api-keys) and calls requestPayment(). ArcCoven's
 * on-chain policy decides: the payment settles immediately, is blocked
 * with a reason, or escalates to a human approver — whose decision comes
 * back over a signed webhook (see verifyWebhookSignature).
 *
 * All amounts are USDC base units (6 decimals — the ERC-20 interface
 * scale). Use the usdc() helper: usdc(12.5) === 12_500_000n.
 */

export function usdc(amount: number | string): bigint {
  const [whole, frac = ""] = String(amount).split(".");
  const fracPadded = (frac + "000000").slice(0, 6);
  return BigInt(whole || "0") * 1_000_000n + BigInt(fracPadded || "0");
}

export type PaymentOutcome =
  | { status: "approved"; txHash: string; requestId: "0" }
  | { status: "escalated"; txHash: string; requestId: string }
  | { status: "blocked"; reason: string; requestId: "0" };

export class ArcCovenError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  constructor(code: string, message: string, httpStatus: number) {
    super(message);
    this.name = "ArcCovenError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface ArcCovenClientOptions {
  /** Base URL of the ArcCoven server, e.g. https://api.arccoven.example */
  baseUrl: string;
  /** The agent's own address (0x…). The API key must be scoped to it. */
  agent: string;
  /** Per-agent API key, `ac_agent_…`, shown once when created. */
  apiKey: string;
  /** Injectable for tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

export class ArcCovenClient {
  readonly #baseUrl: string;
  readonly #agent: string;
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor(opts: ArcCovenClientOptions) {
    this.#baseUrl = opts.baseUrl.replace(/\/$/, "");
    this.#agent = opts.agent;
    this.#apiKey = opts.apiKey;
    this.#fetch = opts.fetchImpl ?? fetch;
  }

  /**
   * Request a payment to `counterparty`. The policy decides the outcome;
   * this promise resolves for all three (it only rejects on transport /
   * authentication / configuration errors).
   *
   * `amount` is in base units (use usdc()). `idempotencyKey` defaults to a
   * fresh UUID — pass your own (e.g. your order id) so a retried call can
   * never pay twice: the server replays the original outcome instead.
   */
  async requestPayment(args: {
    counterparty: string;
    amount: bigint;
    idempotencyKey?: string;
  }): Promise<PaymentOutcome> {
    const idempotencyKey = args.idempotencyKey ?? crypto.randomUUID();
    const res = await this.#fetch(`${this.#baseUrl}/payments`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.#apiKey,
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify({
        agent: this.#agent,
        counterparty: args.counterparty,
        amount: args.amount.toString(),
      }),
    });

    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      throw new ArcCovenError(
        typeof body?.error === "string" ? body.error : "http_error",
        typeof body?.message === "string" ? body.message : `request failed with HTTP ${res.status}`,
        res.status,
      );
    }
    if (!body || typeof body.status !== "string") {
      throw new ArcCovenError("bad_response", "server returned an unrecognised response", res.status);
    }
    switch (body.status) {
      case "approved":
        return { status: "approved", txHash: String(body.txHash ?? ""), requestId: "0" };
      case "escalated":
        return { status: "escalated", txHash: String(body.txHash ?? ""), requestId: String(body.requestId ?? "") };
      case "blocked":
        return { status: "blocked", reason: String(body.reason ?? "blocked by policy"), requestId: "0" };
      default:
        throw new ArcCovenError("bad_response", `unknown payment status: ${body.status}`, res.status);
    }
  }
}

// ---------------------------------------------------------------------------
// Webhooks — approval decisions delivered to your endpoint.
// ---------------------------------------------------------------------------

export interface ApprovalResolvedEvent {
  event: "approval_resolved";
  requestId: string;
  decision: "approved" | "rejected";
  agent: string;
  txHash?: string;
  reason?: string;
  timestamp: string;
}

/**
 * Verify an inbound webhook and parse its payload. Throws ArcCovenError
 * (code "bad_signature" / "stale_webhook") when verification fails —
 * never act on an unverified payload.
 *
 * `rawBody` must be the exact request body string (before JSON parsing);
 * `signature` and `timestamp` come from the x-arccoven-signature /
 * x-arccoven-timestamp headers. The secret is the whsec_… value shown
 * once when the endpoint was configured.
 */
export function verifyWebhookSignature(args: {
  secret: string;
  rawBody: string;
  signature: string;
  timestamp: string;
  /** Reject deliveries older than this (default 5 minutes). */
  toleranceMs?: number;
  now?: number;
}): ApprovalResolvedEvent {
  const expected = crypto
    .createHmac("sha256", args.secret)
    .update(`${args.timestamp}.${args.rawBody}`)
    .digest("hex");
  const given = Buffer.from(args.signature, "hex");
  const want = Buffer.from(expected, "hex");
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    throw new ArcCovenError("bad_signature", "webhook signature verification failed", 401);
  }
  const age = Math.abs((args.now ?? Date.now()) - Number(args.timestamp));
  if (!Number.isFinite(age) || age > (args.toleranceMs ?? 5 * 60 * 1000)) {
    throw new ArcCovenError("stale_webhook", "webhook timestamp is outside the tolerance window", 401);
  }
  return JSON.parse(args.rawBody) as ApprovalResolvedEvent;
}
