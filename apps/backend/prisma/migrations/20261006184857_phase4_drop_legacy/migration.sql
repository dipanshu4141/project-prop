/*
  Warnings:

  - You are about to drop the column `masterListingId` on the `CanonicalProperty` table. All the data in the column will be lost.
  - You are about to drop the column `listingId` on the `ClientProperty` table. All the data in the column will be lost.
  - You are about to drop the column `listingId` on the `ClientShortlistItem` table. All the data in the column will be lost.
  - You are about to drop the column `listingId` on the `Media` table. All the data in the column will be lost.
  - You are about to drop the column `listingId` on the `PropertyShare` table. All the data in the column will be lost.
  - You are about to drop the column `listingId` on the `SavedCollectionItem` table. All the data in the column will be lost.
  - You are about to drop the `Agent` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `AgentMergeLog` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `AgentPhone` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `CanonicalRequirement` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ContactAttempt` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ListingActivity` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `ListingAgent` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `MatchCandidate` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `WorkspaceListing` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "Agent" DROP CONSTRAINT "Agent_mergedIntoId_fkey";

-- DropForeignKey
ALTER TABLE "Agent" DROP CONSTRAINT "Agent_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "AgentPhone" DROP CONSTRAINT "AgentPhone_agentId_fkey";

-- DropForeignKey
ALTER TABLE "CanonicalRequirement" DROP CONSTRAINT "CanonicalRequirement_globalRequirementId_fkey";

-- DropForeignKey
ALTER TABLE "CanonicalRequirement" DROP CONSTRAINT "CanonicalRequirement_messageId_fkey";

-- DropForeignKey
ALTER TABLE "CanonicalRequirement" DROP CONSTRAINT "CanonicalRequirement_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "ClientProperty" DROP CONSTRAINT "ClientProperty_listingId_fkey";

-- DropForeignKey
ALTER TABLE "ClientShortlistItem" DROP CONSTRAINT "ClientShortlistItem_listingId_fkey";

-- DropForeignKey
ALTER TABLE "ContactAttempt" DROP CONSTRAINT "ContactAttempt_matchCandidateId_fkey";

-- DropForeignKey
ALTER TABLE "ListingActivity" DROP CONSTRAINT "ListingActivity_listingId_fkey";

-- DropForeignKey
ALTER TABLE "ListingAgent" DROP CONSTRAINT "ListingAgent_agentId_fkey";

-- DropForeignKey
ALTER TABLE "ListingAgent" DROP CONSTRAINT "ListingAgent_listingId_fkey";

-- DropForeignKey
ALTER TABLE "MatchCandidate" DROP CONSTRAINT "MatchCandidate_listingId_fkey";

-- DropForeignKey
ALTER TABLE "MatchCandidate" DROP CONSTRAINT "MatchCandidate_requirementId_fkey";

-- DropForeignKey
ALTER TABLE "MatchCandidate" DROP CONSTRAINT "MatchCandidate_workspaceId_fkey";

-- DropForeignKey
ALTER TABLE "Media" DROP CONSTRAINT "Media_listingId_fkey";

-- DropForeignKey
ALTER TABLE "PropertyShare" DROP CONSTRAINT "PropertyShare_listingId_fkey";

-- DropForeignKey
ALTER TABLE "SavedCollectionItem" DROP CONSTRAINT "SavedCollectionItem_listingId_fkey";

-- DropForeignKey
ALTER TABLE "WorkspaceListing" DROP CONSTRAINT "WorkspaceListing_areaId_fkey";

-- DropForeignKey
ALTER TABLE "WorkspaceListing" DROP CONSTRAINT "WorkspaceListing_canonicalPropertyId_fkey";

-- DropForeignKey
ALTER TABLE "WorkspaceListing" DROP CONSTRAINT "WorkspaceListing_globalListingId_fkey";

-- DropForeignKey
ALTER TABLE "WorkspaceListing" DROP CONSTRAINT "WorkspaceListing_messageId_fkey";

-- DropForeignKey
ALTER TABLE "WorkspaceListing" DROP CONSTRAINT "WorkspaceListing_workspaceId_fkey";

-- DropIndex
DROP INDEX "CanonicalProperty_masterListingId_key";

-- DropIndex
DROP INDEX "ClientProperty_clientId_listingId_key";

-- DropIndex
DROP INDEX "ClientProperty_listingId_idx";

-- DropIndex
DROP INDEX "ClientShortlistItem_shortlistId_listingId_key";

-- DropIndex
DROP INDEX "Media_listingId_idx";

-- DropIndex
DROP INDEX "PropertyShare_listingId_idx";

-- DropIndex
DROP INDEX "SavedCollectionItem_collectionId_listingId_key";

-- AlterTable
ALTER TABLE "CanonicalProperty" DROP COLUMN "masterListingId";

-- AlterTable
ALTER TABLE "ClientProperty" DROP COLUMN "listingId";

-- AlterTable
ALTER TABLE "ClientShortlistItem" DROP COLUMN "listingId";

-- AlterTable
ALTER TABLE "Media" DROP COLUMN "listingId";

-- AlterTable
ALTER TABLE "PropertyShare" DROP COLUMN "listingId";

-- AlterTable
ALTER TABLE "SavedCollectionItem" DROP COLUMN "listingId";

-- DropTable
DROP TABLE "Agent";

-- DropTable
DROP TABLE "AgentMergeLog";

-- DropTable
DROP TABLE "AgentPhone";

-- DropTable
DROP TABLE "CanonicalRequirement";

-- DropTable
DROP TABLE "ContactAttempt";

-- DropTable
DROP TABLE "ListingActivity";

-- DropTable
DROP TABLE "ListingAgent";

-- DropTable
DROP TABLE "MatchCandidate";

-- DropTable
DROP TABLE "WorkspaceListing";
