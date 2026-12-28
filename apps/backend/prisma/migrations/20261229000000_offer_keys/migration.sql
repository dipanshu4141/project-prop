ALTER TABLE "Workspace" DROP COLUMN IF EXISTS "foundingPartner";
ALTER TABLE "Workspace" DROP COLUMN IF EXISTS "foundingPartnerAt";
ALTER TABLE "Workspace" ADD COLUMN "offerKey" TEXT;
ALTER TABLE "Workspace" ADD COLUMN "offerActivatedAt" TIMESTAMP(3);