-- Emails sent by Apollo sequences, read from Apollo (the app sends none), their events, and Apollo's sequences.
-- Additive only: three new tables, nothing existing changes.
-- Rollback: DROP TABLE "ApolloEmailEvent"; DROP TABLE "ApolloEmail"; DROP TABLE "ApolloSequence";
CREATE TABLE "ApolloEmail" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "apolloId" TEXT NOT NULL,
    "sequenceId" TEXT,
    "sequenceName" TEXT,
    "stepNumber" INTEGER,
    "contactId" TEXT,
    "accountId" TEXT,
    "apolloContactId" TEXT,
    "toEmail" TEXT NOT NULL,
    "toName" TEXT,
    "fromEmail" TEXT,
    "fromName" TEXT,
    "subject" TEXT,
    "bodyText" TEXT,
    "status" TEXT NOT NULL,
    "apolloStatus" TEXT,
    "notSentReason" TEXT,
    "dueAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "clickedAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "unsubscribedAt" TIMESTAMP(3),
    "spamBlockedAt" TIMESTAMP(3),
    "opens" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "replyClass" TEXT,
    "lastEventAt" TIMESTAMP(3),
    "raw" JSONB,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ApolloEmail_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ApolloEmailEvent" (
    "id" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApolloEmailEvent_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ApolloSequence" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "apolloId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "steps" INTEGER,
    "stats" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ApolloSequence_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ApolloEmail_sellerId_apolloId_key" ON "ApolloEmail"("sellerId", "apolloId");
CREATE INDEX "ApolloEmail_sellerId_lastEventAt_idx" ON "ApolloEmail"("sellerId", "lastEventAt");
CREATE INDEX "ApolloEmail_contactId_idx" ON "ApolloEmail"("contactId");
CREATE INDEX "ApolloEmail_accountId_idx" ON "ApolloEmail"("accountId");
CREATE UNIQUE INDEX "ApolloEmailEvent_emailId_type_key" ON "ApolloEmailEvent"("emailId", "type");
CREATE INDEX "ApolloEmailEvent_emailId_at_idx" ON "ApolloEmailEvent"("emailId", "at");
CREATE UNIQUE INDEX "ApolloSequence_sellerId_apolloId_key" ON "ApolloSequence"("sellerId", "apolloId");
ALTER TABLE "ApolloEmail" ADD CONSTRAINT "ApolloEmail_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ApolloEmailEvent" ADD CONSTRAINT "ApolloEmailEvent_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "ApolloEmail"("id") ON DELETE CASCADE ON UPDATE CASCADE;
