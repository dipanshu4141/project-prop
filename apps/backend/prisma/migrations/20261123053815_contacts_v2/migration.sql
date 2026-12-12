/*
  Warnings:

  - You are about to drop the column `agentName` on the `Listing` table. All the data in the column will be lost.
  - You are about to drop the column `rawContactBlock` on the `Listing` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "ContactEvidenceKind" AS ENUM ('NAME', 'FIRM');

-- AlterTable
ALTER TABLE "Listing" DROP COLUMN "agentName",
DROP COLUMN "rawContactBlock",
ADD COLUMN     "contactPeople" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "contactPost" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "senderName" TEXT,
ADD COLUMN     "senderPhone" TEXT;

-- AlterTable
ALTER TABLE "Requirement" ADD COLUMN     "contactPeople" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "contactPost" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "Contact" (
    "phone" TEXT NOT NULL,
    "displayName" TEXT,
    "firmName" TEXT,
    "sharedLine" BOOLEAN NOT NULL DEFAULT false,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "nameLocked" BOOLEAN NOT NULL DEFAULT false,
    "firmLocked" BOOLEAN NOT NULL DEFAULT false,
    "mentions" INTEGER NOT NULL DEFAULT 0,
    "lastMessageId" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "propagateAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("phone")
);

-- CreateTable
CREATE TABLE "ContactEvidence" (
    "phone" TEXT NOT NULL,
    "kind" "ContactEvidenceKind" NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "posts" INTEGER NOT NULL DEFAULT 0,
    "lastMessageId" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactEvidence_pkey" PRIMARY KEY ("phone","kind","key")
);

-- CreateIndex
CREATE INDEX "Contact_lastSeenAt_idx" ON "Contact"("lastSeenAt");

-- CreateIndex
CREATE INDEX "Contact_mentions_idx" ON "Contact"("mentions");

-- CreateIndex
CREATE INDEX "Contact_propagateAt_idx" ON "Contact"("propagateAt");

-- CreateIndex
CREATE INDEX "Listing_contacts_idx" ON "Listing" USING GIN ("contacts");

-- CreateIndex
CREATE INDEX "Requirement_phones_idx" ON "Requirement" USING GIN ("phones");

-- AddForeignKey
ALTER TABLE "ContactEvidence" ADD CONSTRAINT "ContactEvidence_phone_fkey" FOREIGN KEY ("phone") REFERENCES "Contact"("phone") ON DELETE CASCADE ON UPDATE CASCADE;
