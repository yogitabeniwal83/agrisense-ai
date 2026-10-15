CREATE TYPE "MarketType" AS ENUM ('MANDI', 'WHOLESALE', 'APMC', 'PROCUREMENT_CENTER', 'OTHER');
CREATE TYPE "MarketStatus" AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE "MarketPriceUnit" AS ENUM ('KG', 'QUINTAL', 'TONNE');
CREATE TYPE "MarketWatchDirection" AS ENUM ('ABOVE', 'BELOW');
CREATE TYPE "MarketWatchStatus" AS ENUM ('ACTIVE', 'PAUSED', 'ARCHIVED');
CREATE TYPE "MarketAlertType" AS ENUM ('TARGET_PRICE_REACHED', 'PRICE_MOVEMENT', 'DATA_DELAYED');
CREATE TYPE "MarketAlertStatus" AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'EXPIRED');

CREATE TABLE "agricultural_markets" (
  "id" UUID NOT NULL,
  "provider" VARCHAR(60) NOT NULL,
  "providerMarketId" VARCHAR(240) NOT NULL,
  "code" VARCHAR(80),
  "name" VARCHAR(180) NOT NULL,
  "type" "MarketType" NOT NULL DEFAULT 'MANDI',
  "state" VARCHAR(120) NOT NULL,
  "district" VARCHAR(120),
  "town" VARCHAR(120),
  "latitude" DECIMAL(10,7),
  "longitude" DECIMAL(10,7),
  "status" "MarketStatus" NOT NULL DEFAULT 'ACTIVE',
  "providerUpdatedAt" TIMESTAMP(3),
  "lastFetchedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "agricultural_markets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "market_commodity_mappings" (
  "id" UUID NOT NULL,
  "cropId" UUID NOT NULL,
  "provider" VARCHAR(60) NOT NULL,
  "providerCommodityId" VARCHAR(160) NOT NULL,
  "providerCommodityName" VARCHAR(180) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "market_commodity_mappings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "market_price_observations" (
  "id" UUID NOT NULL,
  "dedupeKey" VARCHAR(64) NOT NULL,
  "marketId" UUID NOT NULL,
  "cropId" UUID,
  "commodityMappingId" UUID,
  "provider" VARCHAR(60) NOT NULL,
  "providerRecordId" VARCHAR(240),
  "providerCommodityId" VARCHAR(160) NOT NULL,
  "providerCommodityName" VARCHAR(180) NOT NULL,
  "providerVariety" VARCHAR(180),
  "grade" VARCHAR(120),
  "priceDate" DATE NOT NULL,
  "minPrice" DECIMAL(18,4),
  "maxPrice" DECIMAL(18,4),
  "modalPrice" DECIMAL(18,4),
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "unit" "MarketPriceUnit" NOT NULL,
  "arrivals" DECIMAL(18,4),
  "arrivalsUnit" VARCHAR(40),
  "providerUpdatedAt" TIMESTAMP(3),
  "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rawPayload" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "market_price_observations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "market_watches" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "cropId" UUID NOT NULL,
  "marketId" UUID,
  "state" VARCHAR(120),
  "district" VARCHAR(120),
  "targetPrice" DECIMAL(18,4),
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "unit" "MarketPriceUnit" NOT NULL DEFAULT 'QUINTAL',
  "direction" "MarketWatchDirection" NOT NULL,
  "status" "MarketWatchStatus" NOT NULL DEFAULT 'ACTIVE',
  "conditionActive" BOOLEAN NOT NULL DEFAULT false,
  "lastTriggeredAt" TIMESTAMP(3),
  "createdByUserId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "market_watches_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "market_alerts" (
  "id" UUID NOT NULL,
  "fingerprint" VARCHAR(64) NOT NULL,
  "organizationId" UUID NOT NULL,
  "marketWatchId" UUID,
  "cropId" UUID NOT NULL,
  "marketId" UUID,
  "observationId" UUID,
  "type" "MarketAlertType" NOT NULL,
  "status" "MarketAlertStatus" NOT NULL DEFAULT 'ACTIVE',
  "title" VARCHAR(180) NOT NULL,
  "message" VARCHAR(1000) NOT NULL,
  "triggerPrice" DECIMAL(18,4),
  "thresholdPrice" DECIMAL(18,4),
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "unit" "MarketPriceUnit" NOT NULL DEFAULT 'QUINTAL',
  "priceDate" DATE,
  "expiresAt" TIMESTAMP(3),
  "acknowledgedAt" TIMESTAMP(3),
  "acknowledgedByUserId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "market_alerts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "agricultural_markets_state_district_status_idx" ON "agricultural_markets"("state", "district", "status");
CREATE INDEX "agricultural_markets_name_status_idx" ON "agricultural_markets"("name", "status");
CREATE UNIQUE INDEX "agricultural_markets_provider_providerMarketId_key" ON "agricultural_markets"("provider", "providerMarketId");
CREATE INDEX "market_commodity_mappings_cropId_provider_isActive_idx" ON "market_commodity_mappings"("cropId", "provider", "isActive");
CREATE UNIQUE INDEX "market_commodity_mappings_provider_providerCommodityId_key" ON "market_commodity_mappings"("provider", "providerCommodityId");
CREATE UNIQUE INDEX "market_price_observations_dedupeKey_key" ON "market_price_observations"("dedupeKey");
CREATE INDEX "market_price_observations_cropId_priceDate_idx" ON "market_price_observations"("cropId", "priceDate" DESC);
CREATE INDEX "market_price_observations_marketId_priceDate_idx" ON "market_price_observations"("marketId", "priceDate" DESC);
CREATE INDEX "market_price_observations_provider_providerCommodityId_pric_idx" ON "market_price_observations"("provider", "providerCommodityId", "priceDate" DESC);
CREATE INDEX "market_price_observations_fetchedAt_idx" ON "market_price_observations"("fetchedAt");
CREATE INDEX "market_watches_organizationId_status_deletedAt_idx" ON "market_watches"("organizationId", "status", "deletedAt");
CREATE INDEX "market_watches_cropId_marketId_status_idx" ON "market_watches"("cropId", "marketId", "status");
CREATE UNIQUE INDEX "market_alerts_fingerprint_key" ON "market_alerts"("fingerprint");
CREATE INDEX "market_alerts_organizationId_status_createdAt_idx" ON "market_alerts"("organizationId", "status", "createdAt" DESC);
CREATE INDEX "market_alerts_marketWatchId_status_idx" ON "market_alerts"("marketWatchId", "status");
CREATE INDEX "market_alerts_cropId_marketId_priceDate_idx" ON "market_alerts"("cropId", "marketId", "priceDate");

ALTER TABLE "market_commodity_mappings" ADD CONSTRAINT "market_commodity_mappings_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "market_price_observations" ADD CONSTRAINT "market_price_observations_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "agricultural_markets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "market_price_observations" ADD CONSTRAINT "market_price_observations_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "market_price_observations" ADD CONSTRAINT "market_price_observations_commodityMappingId_fkey" FOREIGN KEY ("commodityMappingId") REFERENCES "market_commodity_mappings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "market_watches" ADD CONSTRAINT "market_watches_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "market_watches" ADD CONSTRAINT "market_watches_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "market_watches" ADD CONSTRAINT "market_watches_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "agricultural_markets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "market_watches" ADD CONSTRAINT "market_watches_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_marketWatchId_fkey" FOREIGN KEY ("marketWatchId") REFERENCES "market_watches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "agricultural_markets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_observationId_fkey" FOREIGN KEY ("observationId") REFERENCES "market_price_observations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "market_alerts" ADD CONSTRAINT "market_alerts_acknowledgedByUserId_fkey" FOREIGN KEY ("acknowledgedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
