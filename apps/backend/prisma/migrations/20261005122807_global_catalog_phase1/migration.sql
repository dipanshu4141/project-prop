-- CreateEnum
CREATE TYPE "Visibility" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "PhonePurpose" AS ENUM ('PUBLIC', 'PRIVATE');

-- DropForeignKey
ALTER TABLE "Message" DROP CONSTRAINT "Message_workspaceId_fkey";

-- AlterTable
ALTER TABLE "CanonicalRequirement" ADD COLUMN     "globalRequirementId" TEXT;

-- AlterTable
ALTER TABLE "IngestionPhone" ADD COLUMN     "purpose" "PhonePurpose" NOT NULL DEFAULT 'PUBLIC';

-- AlterTable
ALTER TABLE "Message" ALTER COLUMN "workspaceId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "WorkspaceListing" ADD COLUMN     "globalListingId" TEXT;

-- CreateTable
CREATE TABLE "Listing" (
    "id" TEXT NOT NULL,
    "visibility" "Visibility" NOT NULL,
    "ownerWorkspaceId" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "canonicalPropertyId" TEXT NOT NULL,
    "listingType" "ListingType",
    "transactionType" "TransactionType",
    "propertyCategory" "PropertyCategory",
    "propertySubType" "PropertySubType",
    "city" TEXT,
    "area" TEXT,
    "location" TEXT,
    "building" TEXT,
    "price" BIGINT,
    "deposit" BIGINT,
    "bhk" TEXT,
    "areaSqft" INTEGER,
    "furnishing" "FurnishingType",
    "floor" INTEGER,
    "totalFloors" INTEGER,
    "urgencyLevel" "UrgencyLevel" NOT NULL DEFAULT 'NORMAL',
    "negotiable" BOOLEAN,
    "availableFrom" TIMESTAMP(3),
    "tenantTypes" "TenantType"[] DEFAULT ARRAY[]::"TenantType"[],
    "tenantRestrictions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "brokerType" "BrokerType",
    "agentName" TEXT,
    "firmName" TEXT,
    "contacts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "senderContact" TEXT,
    "rawContactBlock" TEXT,
    "chainPolicy" "ChainPolicy" NOT NULL DEFAULT 'UNKNOWN',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "availability" "AvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Listing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingSource" (
    "listingId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "messageId" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingSource_pkey" PRIMARY KEY ("listingId","groupId")
);

-- CreateTable
CREATE TABLE "ListingState" (
    "workspaceId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "availability" "AvailabilityStatus",
    "notes" TEXT,
    "priceOverride" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ListingState_pkey" PRIMARY KEY ("workspaceId","listingId")
);

-- CreateTable
CREATE TABLE "Requirement" (
    "id" TEXT NOT NULL,
    "visibility" "Visibility" NOT NULL,
    "ownerWorkspaceId" TEXT,
    "dedupeKey" TEXT NOT NULL,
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
    "city" TEXT,
    "localities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "carpetMin" INTEGER,
    "carpetMax" INTEGER,
    "furnishing" "FurnishingType",
    "possessionBy" TIMESTAMP(3),
    "urgency" "UrgencyLevel" NOT NULL DEFAULT 'NORMAL',
    "constraints" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "clientProfile" TEXT,
    "phones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Requirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequirementSource" (
    "requirementId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "messageId" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequirementSource_pkey" PRIMARY KEY ("requirementId","groupId")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "explain" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchFollowUp" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "status" "MatchCandidateStatus" NOT NULL DEFAULT 'NEW',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastContactedAt" TIMESTAMP(3),
    "nextActionAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUpAttempt" (
    "id" TEXT NOT NULL,
    "followUpId" TEXT NOT NULL,
    "channel" "ContactChannel" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" TEXT,

    CONSTRAINT "FollowUpAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExcludedPoster" (
    "phone" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExcludedPoster_pkey" PRIMARY KEY ("phone")
);

-- CreateIndex
CREATE UNIQUE INDEX "Listing_dedupeKey_key" ON "Listing"("dedupeKey");

-- CreateIndex
CREATE INDEX "Listing_visibility_city_lastSeenAt_idx" ON "Listing"("visibility", "city", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Listing_ownerWorkspaceId_lastSeenAt_idx" ON "Listing"("ownerWorkspaceId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Listing_transactionType_propertyCategory_availability_lastS_idx" ON "Listing"("transactionType", "propertyCategory", "availability", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Listing_canonicalPropertyId_idx" ON "Listing"("canonicalPropertyId");

-- CreateIndex
CREATE INDEX "ListingSource_groupId_lastSeenAt_idx" ON "ListingSource"("groupId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "ListingState_listingId_idx" ON "ListingState"("listingId");

-- CreateIndex
CREATE UNIQUE INDEX "Requirement_dedupeKey_key" ON "Requirement"("dedupeKey");

-- CreateIndex
CREATE INDEX "Requirement_visibility_status_city_lastSeenAt_idx" ON "Requirement"("visibility", "status", "city", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Requirement_ownerWorkspaceId_status_idx" ON "Requirement"("ownerWorkspaceId", "status");

-- CreateIndex
CREATE INDEX "Requirement_status_transactionType_propertyType_idx" ON "Requirement"("status", "transactionType", "propertyType");

-- CreateIndex
CREATE INDEX "RequirementSource_groupId_lastSeenAt_idx" ON "RequirementSource"("groupId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "Match_requirementId_score_idx" ON "Match"("requirementId", "score");

-- CreateIndex
CREATE INDEX "Match_listingId_idx" ON "Match"("listingId");

-- CreateIndex
CREATE UNIQUE INDEX "Match_requirementId_listingId_key" ON "Match"("requirementId", "listingId");

-- CreateIndex
CREATE INDEX "MatchFollowUp_workspaceId_status_idx" ON "MatchFollowUp"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "MatchFollowUp_nextActionAt_idx" ON "MatchFollowUp"("nextActionAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchFollowUp_matchId_workspaceId_key" ON "MatchFollowUp"("matchId", "workspaceId");

-- CreateIndex
CREATE INDEX "FollowUpAttempt_followUpId_idx" ON "FollowUpAttempt"("followUpId");

-- CreateIndex
CREATE INDEX "CanonicalRequirement_globalRequirementId_idx" ON "CanonicalRequirement"("globalRequirementId");

-- CreateIndex
CREATE INDEX "WorkspaceListing_globalListingId_idx" ON "WorkspaceListing"("globalListingId");

-- AddForeignKey
ALTER TABLE "WorkspaceListing" ADD CONSTRAINT "WorkspaceListing_globalListingId_fkey" FOREIGN KEY ("globalListingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanonicalRequirement" ADD CONSTRAINT "CanonicalRequirement_globalRequirementId_fkey" FOREIGN KEY ("globalRequirementId") REFERENCES "Requirement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_ownerWorkspaceId_fkey" FOREIGN KEY ("ownerWorkspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_canonicalPropertyId_fkey" FOREIGN KEY ("canonicalPropertyId") REFERENCES "CanonicalProperty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "IngestionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingState" ADD CONSTRAINT "ListingState_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingState" ADD CONSTRAINT "ListingState_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requirement" ADD CONSTRAINT "Requirement_ownerWorkspaceId_fkey" FOREIGN KEY ("ownerWorkspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequirementSource" ADD CONSTRAINT "RequirementSource_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequirementSource" ADD CONSTRAINT "RequirementSource_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "IngestionGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "Requirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchFollowUp" ADD CONSTRAINT "MatchFollowUp_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchFollowUp" ADD CONSTRAINT "MatchFollowUp_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpAttempt" ADD CONSTRAINT "FollowUpAttempt_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "MatchFollowUp"("id") ON DELETE CASCADE ON UPDATE CASCADE;
