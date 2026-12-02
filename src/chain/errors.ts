/// Thrown when authoritative on-chain state cannot be read — the RPC is
/// unreachable, times out, or the call reverts.
///
/// This exists so callers can fail closed. For spend and cap values there
/// is no safe fallback: serving an indexed row instead would hand the
/// dashboard a figure the chain has not confirmed, and the indexed
/// `spent_today` column is known to be stale across the UTC day boundary.
/// A 503 that the client retries is the correct outcome.
export class ChainUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ChainUnavailableError";
  }
}

/// Thrown when an agent has no provisioned Circle wallet to sign with.
/// SpendGuard requires msg.sender == agent, so no other key can submit a
/// payment for the agent — this is a permanent configuration problem, not
/// a transient chain failure, and it must surface as its own error (Step 1
/// verification issue #3) instead of a misleading chain_unavailable.
export class AgentWalletNotProvisionedError extends Error {
  constructor(agentAddress: string) {
    super(`agent ${agentAddress} has no provisioned Circle wallet; payments cannot be submitted for it`);
    this.name = "AgentWalletNotProvisionedError";
  }
}
