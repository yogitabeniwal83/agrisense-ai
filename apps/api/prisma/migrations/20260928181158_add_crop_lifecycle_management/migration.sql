-- CreateEnum
CREATE TYPE "CropStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "CropCategory" AS ENUM ('CEREAL', 'PULSE', 'OILSEED', 'VEGETABLE', 'FRUIT', 'FIBER', 'SUGARCANE', 'SPICE', 'FODDER', 'OTHER');

-- CreateEnum
CREATE TYPE "CropSeason" AS ENUM ('RABI', 'KHARIF', 'ZAID', 'PERENNIAL', 'OTHER');

-- CreateEnum
CREATE TYPE "CropCycleStatus" AS ENUM ('PLANNED', 'ACTIVE', 'HARVESTED', 'FAILED', 'CANCELLED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CropActivityType" AS ENUM ('LAND_PREPARATION', 'SOWING', 'TRANSPLANTING', 'IRRIGATION', 'FERTILIZER', 'PESTICIDE', 'HERBICIDE', 'WEEDING', 'INSPECTION', 'HARVEST', 'OTHER');

-- CreateTable
CREATE TABLE "crops" (
    "id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "scientificName" VARCHAR(180),
    "category" "CropCategory" NOT NULL,
    "description" VARCHAR(1000),
    "defaultGrowingDays" INTEGER,
    "status" "CropStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "crops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_varieties" (
    "id" UUID NOT NULL,
    "cropId" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1000),
    "maturityDays" INTEGER,
    "status" "CropStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "crop_varieties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_stage_definitions" (
    "id" UUID NOT NULL,
    "cropId" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(1000),
    "sequence" INTEGER NOT NULL,
    "typicalStartDay" INTEGER,
    "typicalEndDay" INTEGER,
    "isHarvestStage" BOOLEAN NOT NULL DEFAULT false,
    "status" "CropStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crop_stage_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_cycles" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "cropId" UUID NOT NULL,
    "cropVarietyId" UUID,
    "name" VARCHAR(160) NOT NULL,
    "season" "CropSeason" NOT NULL,
    "seasonYear" VARCHAR(20) NOT NULL,
    "sowingDate" DATE NOT NULL,
    "expectedHarvestDate" DATE,
    "actualHarvestDate" DATE,
    "currentStageDefinitionId" UUID,
    "status" "CropCycleStatus" NOT NULL DEFAULT 'PLANNED',
    "cultivationArea" DECIMAL(14,4) NOT NULL,
    "areaUnit" "AreaUnit" NOT NULL,
    "expectedYield" DECIMAL(14,4),
    "expectedYieldUnit" VARCHAR(40),
    "actualYield" DECIMAL(14,4),
    "actualYieldUnit" VARCHAR(40),
    "failureReason" VARCHAR(1000),
    "failedAt" DATE,
    "notes" VARCHAR(2000),
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "crop_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_cycle_stages" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "cropCycleId" UUID NOT NULL,
    "stageDefinitionId" UUID NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "notes" VARCHAR(1000),
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crop_cycle_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_activities" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "cropCycleId" UUID NOT NULL,
    "type" "CropActivityType" NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" VARCHAR(2000),
    "activityDate" DATE NOT NULL,
    "quantity" DECIMAL(14,4),
    "unit" VARCHAR(40),
    "cost" DECIMAL(14,2),
    "currency" VARCHAR(3),
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "crop_activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "crops_code_key" ON "crops"("code");

-- CreateIndex
CREATE INDEX "crops_status_deletedAt_idx" ON "crops"("status", "deletedAt");

-- CreateIndex
CREATE INDEX "crops_category_name_idx" ON "crops"("category", "name");

-- CreateIndex
CREATE INDEX "crop_varieties_cropId_status_deletedAt_idx" ON "crop_varieties"("cropId", "status", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "crop_varieties_cropId_code_key" ON "crop_varieties"("cropId", "code");

-- CreateIndex
CREATE INDEX "crop_stage_definitions_cropId_status_sequence_idx" ON "crop_stage_definitions"("cropId", "status", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "crop_stage_definitions_cropId_sequence_key" ON "crop_stage_definitions"("cropId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "crop_stage_definitions_cropId_code_key" ON "crop_stage_definitions"("cropId", "code");

-- CreateIndex
CREATE INDEX "crop_cycles_organizationId_status_deletedAt_idx" ON "crop_cycles"("organizationId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "crop_cycles_farmId_status_deletedAt_idx" ON "crop_cycles"("farmId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "crop_cycles_fieldId_sowingDate_expectedHarvestDate_idx" ON "crop_cycles"("fieldId", "sowingDate", "expectedHarvestDate");

-- CreateIndex
CREATE INDEX "crop_cycles_cropId_status_idx" ON "crop_cycles"("cropId", "status");

-- CreateIndex
CREATE INDEX "crop_cycles_season_seasonYear_idx" ON "crop_cycles"("season", "seasonYear");

-- CreateIndex
CREATE INDEX "crop_cycle_stages_organizationId_cropCycleId_startedAt_idx" ON "crop_cycle_stages"("organizationId", "cropCycleId", "startedAt");

-- CreateIndex
CREATE INDEX "crop_cycle_stages_cropCycleId_endedAt_idx" ON "crop_cycle_stages"("cropCycleId", "endedAt");

-- CreateIndex
CREATE INDEX "crop_activities_organizationId_cropCycleId_activityDate_idx" ON "crop_activities"("organizationId", "cropCycleId", "activityDate");

-- CreateIndex
CREATE INDEX "crop_activities_cropCycleId_type_deletedAt_idx" ON "crop_activities"("cropCycleId", "type", "deletedAt");

-- AddForeignKey
ALTER TABLE "crop_varieties" ADD CONSTRAINT "crop_varieties_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_stage_definitions" ADD CONSTRAINT "crop_stage_definitions_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "fields"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_cropVarietyId_fkey" FOREIGN KEY ("cropVarietyId") REFERENCES "crop_varieties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_currentStageDefinitionId_fkey" FOREIGN KEY ("currentStageDefinitionId") REFERENCES "crop_stage_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_stages" ADD CONSTRAINT "crop_cycle_stages_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_stages" ADD CONSTRAINT "crop_cycle_stages_cropCycleId_fkey" FOREIGN KEY ("cropCycleId") REFERENCES "crop_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_stages" ADD CONSTRAINT "crop_cycle_stages_stageDefinitionId_fkey" FOREIGN KEY ("stageDefinitionId") REFERENCES "crop_stage_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_stages" ADD CONSTRAINT "crop_cycle_stages_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_activities" ADD CONSTRAINT "crop_activities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_activities" ADD CONSTRAINT "crop_activities_cropCycleId_fkey" FOREIGN KEY ("cropCycleId") REFERENCES "crop_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_activities" ADD CONSTRAINT "crop_activities_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
