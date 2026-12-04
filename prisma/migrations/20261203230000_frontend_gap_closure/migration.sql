CREATE TYPE "ProjectStatus" AS ENUM ('ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED');

ALTER TABLE "Project"
ADD COLUMN "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "startDate" TIMESTAMP(3),
ADD COLUMN "dueDate" TIMESTAMP(3);

ALTER TABLE "User"
ADD COLUMN "notificationPreferences" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "ActionItem"
ADD COLUMN "confidence" DOUBLE PRECISION;

CREATE TABLE "PasswordResetToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" VARCHAR(128) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key"
ON "PasswordResetToken"("tokenHash");

CREATE INDEX "PasswordResetToken_userId_idx"
ON "PasswordResetToken"("userId");

CREATE INDEX "PasswordResetToken_expiresAt_idx"
ON "PasswordResetToken"("expiresAt");

CREATE INDEX "Project_teamId_status_idx"
ON "Project"("teamId", "status");

CREATE INDEX "Project_dueDate_idx"
ON "Project"("dueDate");

CREATE INDEX "Task_teamId_status_dueDate_idx"
ON "Task"("teamId", "status", "dueDate");

CREATE INDEX "Meeting_teamId_status_scheduledAt_idx"
ON "Meeting"("teamId", "status", "scheduledAt");

CREATE INDEX "MeetingSummary_createdAt_idx"
ON "MeetingSummary"("createdAt");

CREATE INDEX "ActionItem_teamId_status_createdAt_idx"
ON "ActionItem"("teamId", "status", "createdAt");

ALTER TABLE "PasswordResetToken"
ADD CONSTRAINT "PasswordResetToken_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
