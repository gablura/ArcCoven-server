// Minimal approval-webhook receiver. Point your organization's webhook
// endpoint at this server (PUT /orgs/webhook), or — for local testing —
// tunnel it:  cloudflared tunnel --url http://localhost:8787
// (see docs/webhooks.md, "Testing locally").
//
//   WEBHOOK_SECRET=whsec_... node server.mjs
import { createServer } from "node:http";
import { verifyWebhookSignature, ArcCovenError } from "@arccoven/sdk";

const secret = process.env.WEBHOOK_SECRET;
if (!secret) {
  console.error("Set WEBHOOK_SECRET to the whsec_… value from PUT /orgs/webhook");
  process.exit(1);
}

createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/arccoven/webhook") {
    res.writeHead(404).end();
    return;
  }
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const rawBody = Buffer.concat(chunks).toString("utf8");
    try {
      const event = verifyWebhookSignature({
        secret,
        rawBody,
        signature: String(req.headers["x-arccoven-signature"] ?? ""),
        timestamp: String(req.headers["x-arccoven-timestamp"] ?? ""),
      });
      // Verified — safe to act on.
      console.log(`Request ${event.requestId}: ${event.decision}` + (event.txHash ? ` (tx ${event.txHash})` : ""));
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ received: true }));
    } catch (err) {
      if (err instanceof ArcCovenError) {
        console.warn(`Rejected webhook: ${err.code}`);
        res.writeHead(401).end();
        return;
      }
      res.writeHead(500).end();
    }
  });
}).listen(8787, () => console.log("Listening on http://localhost:8787/arccoven/webhook"));
