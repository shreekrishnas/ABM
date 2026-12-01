-- CreateTable
CREATE TABLE "Competitor" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "domain" TEXT,
    "accountId" TEXT,
    "researchedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Competitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompetitorFinancial" (
    "id" TEXT NOT NULL,
    "competitorId" TEXT NOT NULL,
    "fiscalYear" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "revenue" DOUBLE PRECISION,
    "netProfit" DOUBLE PRECISION,
    "revenueUsd" DOUBLE PRECISION,
    "netProfitUsd" DOUBLE PRECISION,
    "sourceUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "quotes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "publisher" TEXT,
    "status" "FieldStatus" NOT NULL DEFAULT 'probable',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompetitorFinancial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountCompetitor" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "competitorId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "reason" TEXT,
    "sourceUrl" TEXT,
    "quote" TEXT,
    "status" "FieldStatus" NOT NULL DEFAULT 'probable',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountCompetitor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Competitor_sellerId_idx" ON "Competitor"("sellerId");

-- CreateIndex
CREATE UNIQUE INDEX "Competitor_sellerId_nameKey_key" ON "Competitor"("sellerId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitorFinancial_competitorId_fiscalYear_key" ON "CompetitorFinancial"("competitorId", "fiscalYear");

-- CreateIndex
CREATE INDEX "AccountCompetitor_competitorId_idx" ON "AccountCompetitor"("competitorId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountCompetitor_accountId_competitorId_key" ON "AccountCompetitor"("accountId", "competitorId");

-- AddForeignKey
ALTER TABLE "CompetitorFinancial" ADD CONSTRAINT "CompetitorFinancial_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "Competitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountCompetitor" ADD CONSTRAINT "AccountCompetitor_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountCompetitor" ADD CONSTRAINT "AccountCompetitor_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "Competitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

