// The smallest useful ArcCoven integration: an agent that pays an invoice
// and reacts to the three outcomes. Run it against any ArcCoven server:
//
//   ARCCOVEN_URL=http://localhost:4000 \
//   ARCCOVEN_AGENT=0xYourAgentAddress \
//   ARCCOVEN_API_KEY=ac_agent_... \
//   node pay-invoice.mjs
//
// (Build the SDK first: cd ../../sdk && npm run build.)
import { ArcCovenClient, ArcCovenError, usdc } from "@arccoven/sdk";

const client = new ArcCovenClient({
  baseUrl: process.env.ARCCOVEN_URL ?? "http://localhost:4000",
  agent: process.env.ARCCOVEN_AGENT,
  apiKey: process.env.ARCCOVEN_API_KEY,
});

const SUPPLIER = "0x0000000000000000000000000000000000000003";

try {
  const outcome = await client.requestPayment({
    counterparty: SUPPLIER,
    amount: usdc(12.5),
    // Your own reference — a retry with this key replays this outcome
    // instead of paying twice.
    idempotencyKey: "invoice-2026-001",
  });

  switch (outcome.status) {
    case "approved":
      console.log(`Paid. Settlement tx: ${outcome.txHash}`);
      break;
    case "escalated":
      // A human approver has it now (they also got an email). Their
      // decision arrives on your webhook — see ../webhook-listener.
      console.log(`Needs human approval. Request ${outcome.requestId}, escalation tx: ${outcome.txHash}`);
      break;
    case "blocked":
      // Policy said no — the reason is safe to log and to tell the user.
      console.log(`Blocked by policy: ${outcome.reason}`);
      break;
  }
} catch (err) {
  if (err instanceof ArcCovenError) {
    // e.g. code "agent_wallet_not_provisioned" (422) — an operator
    // problem, not a payment outcome. Alert a human; don't retry blindly.
    console.error(`ArcCoven error ${err.code} (HTTP ${err.httpStatus}): ${err.message}`);
    process.exit(1);
  }
  throw err;
}
