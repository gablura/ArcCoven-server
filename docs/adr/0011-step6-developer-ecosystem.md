# 0011 — Step 6: developer ecosystem (SDK, docs, examples)

Date: 2026-12-02. Status: implemented on branch `step-6-ecosystem`.

## What shipped
- **`sdk/` — `@arccoven/sdk`** (zero runtime dependencies, Node 18+):
  `ArcCovenClient.requestPayment()` returning the three outcomes as a
  discriminated union, `ArcCovenError` carrying the server's
  `{ error, message }` code + HTTP status, `usdc()` for 6-decimal
  conversion, and `verifyWebhookSignature()` (HMAC + 5-minute tolerance,
  timing-safe compare). 5 node:test tests against a mock fetch — all pass.
- **Docs**: `docs/quickstart.md` (five minutes: key → install → pay →
  outcomes → webhook), `docs/api-reference.md` (every public route, the
  one error shape, the full payments error table, the decimals note),
  `docs/webhooks.md` (payload, verification, retries, local testing).
- **Examples**, each verified as far as this environment allows:
  - `examples/plain-node` — runs (fails only on connection with no
    server, as expected).
  - `examples/langchain` — an `arccoven_pay` tool built with
    LangChain's `tool()` API; **typechecks** against real
    `@langchain/core`. (First draft used `new StructuredTool`, which is
    abstract in current LangChain — caught by the typecheck, fixed.)
  - `examples/webhook-listener` — boots and correctly rejects an
    unsigned delivery with 401 / bad_signature.

## Decisions
- **SDK lives in this repo** (`sdk/`), not a new one: one clone gives an
  integrator the server, the SDK, the docs, and the examples; publishing
  to npm as `@arccoven/sdk` is a release step, not a repo step.
- **Zero dependencies**: fetch + node:crypto only. An agent framework
  should never fight the SDK's dependency tree.
- **Idempotency by default**: the SDK generates a UUID key when the
  caller doesn't pass one, so the safest behaviour is the default
  behaviour; callers with natural references (order ids) pass their own.
- The "integrates in under 30 minutes" bar is met on paper (quickstart
  is 5 steps, ~40 lines); the honest proof — a stranger doing it timed,
  against a live deployment — joins the live-drill list.
