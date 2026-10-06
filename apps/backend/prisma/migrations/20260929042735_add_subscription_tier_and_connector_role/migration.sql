-- CreateEnum
CREATE TYPE "SubscriptionTier" AS ENUM ('TRIAL', 'INTRO', 'BASIC', 'PLUS');

-- AlterEnum
ALTER TYPE "ChainRole" ADD VALUE 'CONNECTOR';

-- AlterTable
ALTER TABLE "DealChainLink" ADD COLUMN     "splitPercent" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "subscriptionTier" "SubscriptionTier" NOT NULL DEFAULT 'BASIC';
