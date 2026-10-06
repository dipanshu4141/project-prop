/*
  Warnings:

  - A unique constraint covering the columns `[clientId,catalogListingId]` on the table `ClientProperty` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[shortlistId,catalogListingId]` on the table `ClientShortlistItem` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[collectionId,catalogListingId]` on the table `SavedCollectionItem` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "ClientProperty" ADD COLUMN     "catalogListingId" TEXT,
ALTER COLUMN "listingId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ClientShortlistItem" ADD COLUMN     "catalogListingId" TEXT,
ALTER COLUMN "listingId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Media" ADD COLUMN     "catalogListingId" TEXT,
ALTER COLUMN "listingId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "PropertyShare" ADD COLUMN     "catalogListingId" TEXT,
ALTER COLUMN "listingId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SavedCollectionItem" ADD COLUMN     "catalogListingId" TEXT,
ALTER COLUMN "listingId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "ClientProperty_catalogListingId_idx" ON "ClientProperty"("catalogListingId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientProperty_clientId_catalogListingId_key" ON "ClientProperty"("clientId", "catalogListingId");

-- CreateIndex
CREATE INDEX "ClientShortlistItem_catalogListingId_idx" ON "ClientShortlistItem"("catalogListingId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientShortlistItem_shortlistId_catalogListingId_key" ON "ClientShortlistItem"("shortlistId", "catalogListingId");

-- CreateIndex
CREATE INDEX "Media_catalogListingId_idx" ON "Media"("catalogListingId");

-- CreateIndex
CREATE INDEX "PropertyShare_catalogListingId_idx" ON "PropertyShare"("catalogListingId");

-- CreateIndex
CREATE INDEX "SavedCollectionItem_catalogListingId_idx" ON "SavedCollectionItem"("catalogListingId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedCollectionItem_collectionId_catalogListingId_key" ON "SavedCollectionItem"("collectionId", "catalogListingId");

-- AddForeignKey
ALTER TABLE "Media" ADD CONSTRAINT "Media_catalogListingId_fkey" FOREIGN KEY ("catalogListingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyShare" ADD CONSTRAINT "PropertyShare_catalogListingId_fkey" FOREIGN KEY ("catalogListingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientProperty" ADD CONSTRAINT "ClientProperty_catalogListingId_fkey" FOREIGN KEY ("catalogListingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedCollectionItem" ADD CONSTRAINT "SavedCollectionItem_catalogListingId_fkey" FOREIGN KEY ("catalogListingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientShortlistItem" ADD CONSTRAINT "ClientShortlistItem_catalogListingId_fkey" FOREIGN KEY ("catalogListingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
