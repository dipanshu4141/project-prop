-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('RENT', 'SALE', 'HEAVY_DEPOSIT', 'PG', 'LEASE');

-- CreateEnum
CREATE TYPE "ChainPolicy" AS ENUM ('DIRECT', 'PLUS_ONE', 'NO_PLUS_ONE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "RequirementStatus" AS ENUM ('ACTIVE', 'STALE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BudgetConfidence" AS ENUM ('LOW', 'MED', 'HIGH');

-- AlterTable
ALTER TABLE "CanonicalProperty" ADD COLUMN     "chainPolicy" "ChainPolicy" NOT NULL DEFAULT 'UNKNOWN';

-- AlterTable
ALTER TABLE "WorkspaceListing" ADD COLUMN     "chainPolicy" "ChainPolicy" NOT NULL DEFAULT 'UNKNOWN';

-- CreateTable
CREATE TABLE "CanonicalRequirement" (
    "id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postCount" INTEGER NOT NULL DEFAULT 1,
    "status" "RequirementStatus" NOT NULL DEFAULT 'ACTIVE',
    "chainPolicy" "ChainPolicy" NOT NULL DEFAULT 'UNKNOWN',
    "transactionType" "TransactionType" NOT NULL,
    "propertyType" "PropertyCategory" NOT NULL,
    "propertySubType" TEXT,
    "bhkMin" DOUBLE PRECISION,
    "bhkMax" DOUBLE PRECISION,
    "budgetMin" BIGINT,
    "budgetMax" BIGINT,
    "budgetConfidence" "BudgetConfidence" NOT NULL DEFAULT 'LOW',
    "localities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "carpetMin" INTEGER,
    "carpetMax" INTEGER,
    "furnishing" "FurnishingType",
    "possessionBy" TIMESTAMP(3),
    "urgency" "UrgencyLevel" NOT NULL DEFAULT 'NORMAL',
    "constraints" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "clientProfile" TEXT,
    "phones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sourceGroup" TEXT,
    "workspaceId" TEXT NOT NULL,
    "messageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanonicalRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CanonicalRequirement_status_idx" ON "CanonicalRequirement"("status");

-- CreateIndex
CREATE INDEX "CanonicalRequirement_lastSeenAt_idx" ON "CanonicalRequirement"("lastSeenAt");

-- CreateIndex
CREATE INDEX "CanonicalRequirement_workspaceId_status_idx" ON "CanonicalRequirement"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CanonicalRequirement_workspaceId_fingerprint_key" ON "CanonicalRequirement"("workspaceId", "fingerprint");

-- AddForeignKey
ALTER TABLE "CanonicalRequirement" ADD CONSTRAINT "CanonicalRequirement_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanonicalRequirement" ADD CONSTRAINT "CanonicalRequirement_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;
