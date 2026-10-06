-- CreateEnum
CREATE TYPE "MatchCandidateStatus" AS ENUM ('NEW', 'CALL_NO_ANSWER', 'AWAITING_AVAILABILITY', 'AWAITING_MEDIA', 'SHORTLISTED', 'VISIT_SCHEDULED', 'DEAL', 'NOT_AVAILABLE', 'REJECTED_FOR_THIS_CLIENT');

-- CreateEnum
CREATE TYPE "ContactChannel" AS ENUM ('CALL', 'WHATSAPP');

-- CreateTable
CREATE TABLE "MatchCandidate" (
    "id" TEXT NOT NULL,
    "requirementId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "explain" JSONB NOT NULL,
    "status" "MatchCandidateStatus" NOT NULL DEFAULT 'NEW',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastContactedAt" TIMESTAMP(3),
    "nextActionAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactAttempt" (
    "id" TEXT NOT NULL,
    "matchCandidateId" TEXT NOT NULL,
    "channel" "ContactChannel" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" TEXT,

    CONSTRAINT "ContactAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MatchCandidate_workspaceId_idx" ON "MatchCandidate"("workspaceId");

-- CreateIndex
CREATE INDEX "MatchCandidate_requirementId_idx" ON "MatchCandidate"("requirementId");

-- CreateIndex
CREATE INDEX "MatchCandidate_listingId_idx" ON "MatchCandidate"("listingId");

-- CreateIndex
CREATE INDEX "MatchCandidate_workspaceId_status_idx" ON "MatchCandidate"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "MatchCandidate_nextActionAt_idx" ON "MatchCandidate"("nextActionAt");

-- CreateIndex
CREATE UNIQUE INDEX "MatchCandidate_requirementId_listingId_key" ON "MatchCandidate"("requirementId", "listingId");

-- CreateIndex
CREATE INDEX "ContactAttempt_matchCandidateId_idx" ON "ContactAttempt"("matchCandidateId");

-- AddForeignKey
ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_requirementId_fkey" FOREIGN KEY ("requirementId") REFERENCES "CanonicalRequirement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "WorkspaceListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchCandidate" ADD CONSTRAINT "MatchCandidate_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactAttempt" ADD CONSTRAINT "ContactAttempt_matchCandidateId_fkey" FOREIGN KEY ("matchCandidateId") REFERENCES "MatchCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
