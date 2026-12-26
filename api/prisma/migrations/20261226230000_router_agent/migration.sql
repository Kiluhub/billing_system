ALTER TABLE "routers"
  ADD COLUMN IF NOT EXISTS "agentTokenHash" TEXT,
  ADD COLUMN IF NOT EXISTS "agentEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "agentLastSeenAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "agentVersion" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "routers_agentTokenHash_key"
  ON "routers"("agentTokenHash");
