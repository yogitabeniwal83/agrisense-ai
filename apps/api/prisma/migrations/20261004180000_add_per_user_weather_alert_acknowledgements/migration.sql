-- CreateTable
CREATE TABLE "weather_alert_acknowledgements" (
    "id" UUID NOT NULL,
    "weatherAlertId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "weather_alert_acknowledgements_pkey" PRIMARY KEY ("id")
);

-- Preserve acknowledgements created by the previous organization-wide design.
INSERT INTO "weather_alert_acknowledgements" (
    "id",
    "weatherAlertId",
    "userId",
    "acknowledgedAt",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid(),
    "id",
    "acknowledgedByUserId",
    "acknowledgedAt",
    "acknowledgedAt",
    "acknowledgedAt"
FROM "weather_alerts"
WHERE "acknowledgedByUserId" IS NOT NULL
  AND "acknowledgedAt" IS NOT NULL
ON CONFLICT DO NOTHING;

-- Acknowledgement is now user-specific; alert status only tracks its lifecycle.
UPDATE "weather_alerts"
SET "status" = 'ACTIVE'
WHERE "status" = 'ACKNOWLEDGED';

-- CreateIndex
CREATE UNIQUE INDEX "weather_alert_acknowledgements_weatherAlertId_userId_key" ON "weather_alert_acknowledgements"("weatherAlertId", "userId");

-- CreateIndex
CREATE INDEX "weather_alert_acknowledgements_userId_acknowledgedAt_idx" ON "weather_alert_acknowledgements"("userId", "acknowledgedAt");

-- AddForeignKey
ALTER TABLE "weather_alert_acknowledgements" ADD CONSTRAINT "weather_alert_acknowledgements_weatherAlertId_fkey" FOREIGN KEY ("weatherAlertId") REFERENCES "weather_alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weather_alert_acknowledgements" ADD CONSTRAINT "weather_alert_acknowledgements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
