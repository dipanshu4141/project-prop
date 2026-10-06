-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "processAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "processError" TEXT,
ADD COLUMN     "processedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "CanonicalRequirement_status_transactionType_propertyType_idx" ON "CanonicalRequirement"("status", "transactionType", "propertyType");

-- CreateIndex
CREATE INDEX "Message_processedAt_receivedAt_idx" ON "Message"("processedAt", "receivedAt");

-- CreateIndex
CREATE INDEX "WorkspaceListing_transactionType_propertyCategory_availabil_idx" ON "WorkspaceListing"("transactionType", "propertyCategory", "availability", "lastSeenAt");
