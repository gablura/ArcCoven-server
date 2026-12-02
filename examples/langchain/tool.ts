// ArcCoven as a LangChain tool: give your agent the ability to spend —
// inside the limits its operator set on-chain. The tool returns the
// outcome as text the model can reason about; a blocked payment is a
// normal result, not an exception, so the agent can adapt (ask the user,
// pick a cheaper option, stop) instead of crashing.
//
//   const agent = createAgent({ ...tools: [createArcCovenPaymentTool()] })
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { ArcCovenClient, usdc } from "@arccoven/sdk";

export function createArcCovenPaymentTool(env: NodeJS.ProcessEnv = process.env) {
  const client = new ArcCovenClient({
    baseUrl: env.ARCCOVEN_URL ?? "http://localhost:4000",
    agent: env.ARCCOVEN_AGENT!,
    apiKey: env.ARCCOVEN_API_KEY!,
  });

  return tool(
    async ({ counterparty, amountUsdc, reference }) => {
      const outcome = await client.requestPayment({
        counterparty,
        amount: usdc(amountUsdc),
        idempotencyKey: reference,
      });
      switch (outcome.status) {
        case "approved":
          return `Payment settled. Transaction: ${outcome.txHash}`;
        case "escalated":
          return `Payment of ${amountUsdc} USDC needs human approval (request ${outcome.requestId}). It has NOT been paid yet — tell the user it is pending approval and continue with other work. The decision will arrive via webhook.`;
        case "blocked":
          return `Payment blocked by policy: ${outcome.reason}. Do not retry the same payment — adjust the amount or ask the user.`;
      }
    },
    {
      name: "arccoven_pay",
      description:
        "Pay a counterparty in USDC from this agent's wallet. The payment is checked against the agent's on-chain policy: it settles immediately, is blocked with a reason, or escalates to a human approver. Amount is in whole USDC (e.g. 12.5).",
      schema: z.object({
        counterparty: z.string().describe("Recipient address (0x…)"),
        amountUsdc: z.number().positive().describe("Amount in USDC, e.g. 12.5"),
        reference: z.string().describe("Your idempotency reference for this payment (e.g. an order or invoice id) — retries with the same reference never pay twice"),
      }),
    },
  );
}
