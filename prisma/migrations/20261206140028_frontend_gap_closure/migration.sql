-- DropIndex
DROP INDEX "MeetingSummary_createdAt_idx";

-- CreateIndex
CREATE INDEX "Transcript_createdAt_idx" ON "Transcript"("createdAt");
