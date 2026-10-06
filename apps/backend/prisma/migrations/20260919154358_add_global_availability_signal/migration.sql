-- AlterTable
ALTER TABLE "CanonicalProperty" ADD COLUMN     "unavailableReportCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "unavailableReportedAt" TIMESTAMP(3);
