import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __modelmeshPrisma?: PrismaClient;
  __modelmeshSchemaPromise?: Promise<void>;
};

export function isPrismaConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith("postgres://") || url.startsWith("postgresql://")));
}

export function getPrisma(): PrismaClient {
  if (!globalForPrisma.__modelmeshPrisma) {
    globalForPrisma.__modelmeshPrisma = new PrismaClient({
      log: process.env.NODE_ENV === "production" ? ["error"] : ["warn", "error"],
    });
  }
  return globalForPrisma.__modelmeshPrisma;
}

const INIT_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "replacedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "UserApiKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "maskedPreview" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Personal key',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserApiKey_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "UserModel" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "modelName" TEXT NOT NULL,
    "fallbackModel" TEXT NOT NULL DEFAULT '',
    "bestFor" TEXT NOT NULL DEFAULT 'General tasks',
    "speedCostNote" TEXT NOT NULL DEFAULT 'Standard tier',
    "endpointNote" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserModel_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "ChatThread" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChatThread_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "ChatMessage" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "provider" TEXT,
    "usedFallback" BOOLEAN,
    "durationMs" INTEGER,
    "errorCode" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "isHandoff" BOOLEAN,
    "traceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash")`,
  `CREATE INDEX IF NOT EXISTS "RefreshToken_userId_idx" ON "RefreshToken"("userId")`,
  `CREATE INDEX IF NOT EXISTS "RefreshToken_familyId_idx" ON "RefreshToken"("familyId")`,
  `CREATE INDEX IF NOT EXISTS "UserApiKey_userId_idx" ON "UserApiKey"("userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "UserApiKey_userId_provider_key" ON "UserApiKey"("userId", "provider")`,
  `CREATE INDEX IF NOT EXISTS "UserModel_userId_idx" ON "UserModel"("userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "UserModel_userId_provider_modelName_key" ON "UserModel"("userId", "provider", "modelName")`,
  `CREATE INDEX IF NOT EXISTS "ChatThread_userId_updatedAt_idx" ON "ChatThread"("userId", "updatedAt")`,
  `CREATE INDEX IF NOT EXISTS "ChatMessage_threadId_createdAt_idx" ON "ChatMessage"("threadId", "createdAt")`,
  `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RefreshToken_userId_fkey') THEN ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$`,
  `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UserApiKey_userId_fkey') THEN ALTER TABLE "UserApiKey" ADD CONSTRAINT "UserApiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$`,
  `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UserModel_userId_fkey') THEN ALTER TABLE "UserModel" ADD CONSTRAINT "UserModel_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$`,
  `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ChatThread_userId_fkey') THEN ALTER TABLE "ChatThread" ADD CONSTRAINT "ChatThread_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$`,
  `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ChatMessage_threadId_fkey') THEN ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "ChatThread"("id") ON DELETE CASCADE ON UPDATE CASCADE; END IF; END $$`,
];

export async function ensureDatabaseSchema(): Promise<void> {
  if (!isPrismaConfigured()) return;

  if (!globalForPrisma.__modelmeshSchemaPromise) {
    globalForPrisma.__modelmeshSchemaPromise = (async () => {
      const prisma = getPrisma();
      for (const stmt of INIT_SCHEMA_STATEMENTS) {
        await prisma.$executeRawUnsafe(stmt);
      }
      console.log("Database schema ready");
    })().catch((err) => {

      globalForPrisma.__modelmeshSchemaPromise = undefined;
      console.error(
        "Database schema bootstrap failed:",
        err instanceof Error ? err.name : "unknown",
      );
      throw err;
    });
  }

  return globalForPrisma.__modelmeshSchemaPromise;
}
