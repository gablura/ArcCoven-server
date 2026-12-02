-- Step 3: agent-facing API — per-agent API keys, payment idempotency,
-- outbound webhook endpoints.
CREATE TABLE "agent_api_keys" (
    "id" TEXT NOT NULL,
    "agent_address" TEXT NOT NULL,
    "organization_id" TEXT,
    "label" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    CONSTRAINT "agent_api_keys_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "agent_api_keys_key_hash_key" ON "agent_api_keys"("key_hash");
CREATE INDEX "agent_api_keys_agent_address_idx" ON "agent_api_keys"("agent_address");

CREATE TABLE "payment_idempotency" (
    "id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "agent_address" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_body" TEXT NOT NULL,
    "http_status" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payment_idempotency_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_idempotency_idempotency_key_agent_address_key" ON "payment_idempotency"("idempotency_key", "agent_address");

CREATE TABLE "webhook_endpoints" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "webhook_endpoints_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "webhook_endpoints_organization_id_key" ON "webhook_endpoints"("organization_id");
