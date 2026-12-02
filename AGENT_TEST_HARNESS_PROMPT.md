# End-to-end test harness — implementation prompt

Goal: prove the whole pipeline actually works — contract, indexer, database, WebSocket, dashboard — not just that each piece compiles in isolation.

## Step 0 — Fix first

Add `require(msg.sender == agent, "caller is not the agent")` to `SpendGuard.requestPayment`, and confirm every test call below is signed by the specific test agent's own Circle wallet, not a shared key. Do this before anything else in this file.

## Step 1 — Set up a disposable test agent

Register one specifically for testing, deliberately small limits so every path is easy to trigger without large numbers:
- `dailyCap`: $50
- `perTxCap`: $20
- `escalationThreshold`: $10
- Allowlist one test counterparty address.

Keep this agent separate from any other agent you're testing with elsewhere — its `spentToday` will persist for real against these caps, and mixing it with other test activity makes results hard to read.

## Step 2 — Exercise all three outcomes

Fire these in order, signed by the test agent's own wallet:
1. **$5** (under the escalation threshold, under caps) → expect immediate approval.
2. **$15** (above the threshold, under per-tx cap) → expect escalation, sitting in the approvals queue.
3. **$25** (above the per-tx cap) → expect an outright block.

After each call, verify the full chain of custody, in this order — don't skip to checking the dashboard first:
- The correct event was emitted on-chain.
- The indexer picked it up (check its logs or the `events` table directly).
- The database reflects it correctly (`events` row, `agents.spentToday` updated for the approved case, `pending_requests` row created for the escalated case).
- A connected WebSocket client actually receives the push.
- The dashboard (ticker, flow graph, approvals queue) updates without a manual refresh.

If something's wrong, this ordering tells you which layer to look at first — no point debugging the frontend if the event never made it into Postgres.

## Step 3 — Test the approval path itself

For the escalated $15 request: approve it through the actual dashboard (or hit the API directly), signed by a real approver's own wallet. Confirm afterward: `activeReserved` decreased, `spentToday` increased by $15, and the audit log shows both the original "escalated" entry and the later "approved" one as two distinct rows.

## Step 4 — Deliberately test the cap-conflict scenario

With the test agent's current `spentToday` and `perTxCap` in mind, fire two escalations that individually fit under `dailyCap` but combined don't (e.g., if there's $20 of headroom left, two $15 escalations). Confirm the approvals queue correctly flags the second one as not fitting *before* anyone tries to approve it — this is the reservation system from the earlier design doc actually doing its job, not just a passed unit test. Then approve the first and confirm the system handles the second exactly as designed (blocked outright, held for next-day retry, or whatever policy was actually implemented — confirm which one is live).

## Step 5 — Test expiry

Either wait out a real `reservedUntil` window or temporarily shorten it for test purposes, and confirm an unresolved pending request auto-rejects with a clear "expired" reason once past it — not left ambiguously pending forever.

## Step 6 — Clean up

Testnet state is real state — there's no "reset" button for `spentToday` short of waiting for the next day's automatic reset. Keep this test agent dedicated to testing rather than reusing it for demos, or its numbers will be confusing to reason about later.
