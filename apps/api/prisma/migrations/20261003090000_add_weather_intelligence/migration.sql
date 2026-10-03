-- CreateEnum
CREATE TYPE "WeatherForecastKind" AS ENUM ('HOURLY', 'DAILY');

-- CreateEnum
CREATE TYPE "WeatherAlertType" AS ENUM ('HEAVY_RAIN', 'HIGH_RAIN_PROBABILITY', 'HIGH_TEMPERATURE', 'LOW_TEMPERATURE', 'HIGH_WIND', 'HIGH_HUMIDITY', 'FROST_RISK', 'STORM', 'OTHER');

-- CreateEnum
CREATE TYPE "WeatherAlertSeverity" AS ENUM ('INFO', 'WATCH', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "WeatherAlertStatus" AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "WeatherAlertSource" AS ENUM ('PROVIDER', 'AGRISENSE_RULE');

-- CreateTable
CREATE TABLE "weather_snapshots" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "fieldId" UUID,
    "provider" VARCHAR(60) NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "temperatureC" DECIMAL(7,2) NOT NULL,
    "feelsLikeC" DECIMAL(7,2),
    "humidityPercent" DECIMAL(5,2),
    "windSpeedKph" DECIMAL(7,2),
    "windGustKph" DECIMAL(7,2),
    "precipitationMm" DECIMAL(9,2),
    "rainMm" DECIMAL(9,2),
    "pressureHpa" DECIMAL(8,2),
    "visibilityKm" DECIMAL(8,2),
    "conditionCode" VARCHAR(40),
    "conditionLabel" VARCHAR(120),
    "rawPayload" JSONB,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "weather_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weather_forecast_snapshots" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "fieldId" UUID,
    "kind" "WeatherForecastKind" NOT NULL,
    "provider" VARCHAR(60) NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "forecastFrom" TIMESTAMP(3) NOT NULL,
    "forecastTo" TIMESTAMP(3) NOT NULL,
    "payload" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "weather_forecast_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weather_alerts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "fieldId" UUID,
    "source" "WeatherAlertSource" NOT NULL,
    "provider" VARCHAR(60),
    "providerExternalId" VARCHAR(160),
    "fingerprint" VARCHAR(240) NOT NULL,
    "type" "WeatherAlertType" NOT NULL,
    "severity" "WeatherAlertSeverity" NOT NULL,
    "status" "WeatherAlertStatus" NOT NULL DEFAULT 'ACTIVE',
    "title" VARCHAR(180) NOT NULL,
    "message" VARCHAR(1000) NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "acknowledgedAt" TIMESTAMP(3),
    "acknowledgedByUserId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "weather_alerts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "weather_snapshots_organizationId_farmId_observedAt_idx" ON "weather_snapshots"("organizationId", "farmId", "observedAt");
CREATE INDEX "weather_snapshots_organizationId_fieldId_observedAt_idx" ON "weather_snapshots"("organizationId", "fieldId", "observedAt");
CREATE INDEX "weather_snapshots_capturedAt_idx" ON "weather_snapshots"("capturedAt");
CREATE INDEX "weather_forecast_snapshots_organizationId_farmId_kind_fetchedAt_idx" ON "weather_forecast_snapshots"("organizationId", "farmId", "kind", "fetchedAt");
CREATE INDEX "weather_forecast_snapshots_organizationId_fieldId_kind_fetchedAt_idx" ON "weather_forecast_snapshots"("organizationId", "fieldId", "kind", "fetchedAt");
CREATE INDEX "weather_forecast_snapshots_expiresAt_idx" ON "weather_forecast_snapshots"("expiresAt");
CREATE INDEX "weather_alerts_organizationId_status_severity_idx" ON "weather_alerts"("organizationId", "status", "severity");
CREATE INDEX "weather_alerts_organizationId_farmId_status_idx" ON "weather_alerts"("organizationId", "farmId", "status");
CREATE INDEX "weather_alerts_organizationId_fieldId_status_idx" ON "weather_alerts"("organizationId", "fieldId", "status");
CREATE UNIQUE INDEX "weather_alerts_organizationId_fingerprint_key" ON "weather_alerts"("organizationId", "fingerprint");
CREATE INDEX "weather_alerts_endsAt_idx" ON "weather_alerts"("endsAt");

ALTER TABLE "weather_snapshots" ADD CONSTRAINT "weather_snapshots_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "weather_snapshots" ADD CONSTRAINT "weather_snapshots_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "weather_snapshots" ADD CONSTRAINT "weather_snapshots_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "weather_forecast_snapshots" ADD CONSTRAINT "weather_forecast_snapshots_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "weather_forecast_snapshots" ADD CONSTRAINT "weather_forecast_snapshots_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "weather_forecast_snapshots" ADD CONSTRAINT "weather_forecast_snapshots_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "weather_alerts" ADD CONSTRAINT "weather_alerts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "weather_alerts" ADD CONSTRAINT "weather_alerts_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "weather_alerts" ADD CONSTRAINT "weather_alerts_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "fields"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "weather_alerts" ADD CONSTRAINT "weather_alerts_acknowledgedByUserId_fkey" FOREIGN KEY ("acknowledgedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
