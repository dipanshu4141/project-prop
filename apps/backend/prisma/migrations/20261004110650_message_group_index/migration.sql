-- CreateIndex
CREATE INDEX "Message_groupName_receivedAt_idx" ON "Message"("groupName", "receivedAt");
