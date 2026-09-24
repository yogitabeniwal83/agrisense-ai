-- CreateEnum
CREATE TYPE "PreferredLanguage" AS ENUM ('ENGLISH', 'HINDI');

-- CreateEnum
CREATE TYPE "FarmType" AS ENUM ('OWNED', 'LEASED', 'MANAGED', 'OTHER');

-- CreateEnum
CREATE TYPE "FarmStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FieldStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AreaUnit" AS ENUM ('ACRE', 'HECTARE');

-- CreateEnum
CREATE TYPE "SoilType" AS ENUM ('ALLUVIAL', 'BLACK', 'RED', 'LATERITE', 'SANDY', 'CLAY', 'LOAM', 'SILT', 'OTHER', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "IrrigationSource" AS ENUM ('CANAL', 'TUBE_WELL', 'BOREWELL', 'WELL', 'RIVER', 'POND', 'RAIN_FED', 'DRIP', 'SPRINKLER', 'OTHER');

-- CreateTable
CREATE TABLE "farmer_profiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "preferredLanguage" "PreferredLanguage" NOT NULL DEFAULT 'ENGLISH',
    "dateOfBirth" DATE,
    "experienceYears" INTEGER,
    "primaryOccupation" VARCHAR(120),
    "educationLevel" VARCHAR(120),
    "addressLine1" VARCHAR(200),
    "addressLine2" VARCHAR(200),
    "village" VARCHAR(120),
    "city" VARCHAR(120),
    "district" VARCHAR(120),
    "state" VARCHAR(120),
    "postalCode" VARCHAR(20),
    "country" VARCHAR(120) NOT NULL DEFAULT 'India',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "farmer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farms" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(40),
    "description" VARCHAR(1000),
    "farmType" "FarmType" NOT NULL DEFAULT 'OWNED',
    "totalArea" DECIMAL(14,4) NOT NULL,
    "areaUnit" "AreaUnit" NOT NULL,
    "addressLine1" VARCHAR(200),
    "addressLine2" VARCHAR(200),
    "village" VARCHAR(120),
    "city" VARCHAR(120),
    "district" VARCHAR(120),
    "state" VARCHAR(120) NOT NULL,
    "postalCode" VARCHAR(20),
    "country" VARCHAR(120) NOT NULL DEFAULT 'India',
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "irrigationSources" "IrrigationSource"[] DEFAULT ARRAY[]::"IrrigationSource"[],
    "soilType" "SoilType",
    "status" "FarmStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "farms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fields" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(40),
    "description" VARCHAR(1000),
    "area" DECIMAL(14,4) NOT NULL,
    "areaUnit" "AreaUnit" NOT NULL,
    "soilType" "SoilType",
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "status" "FieldStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "fields_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "farmer_profiles_userId_key" ON "farmer_profiles"("userId");

-- CreateIndex
CREATE INDEX "farmer_profiles_deletedAt_idx" ON "farmer_profiles"("deletedAt");

-- CreateIndex
CREATE INDEX "farms_organizationId_status_deletedAt_idx" ON "farms"("organizationId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "farms_organizationId_name_idx" ON "farms"("organizationId", "name");

-- CreateIndex
CREATE INDEX "farms_createdAt_idx" ON "farms"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "farms_organizationId_code_key" ON "farms"("organizationId", "code");

-- CreateIndex
CREATE INDEX "fields_organizationId_status_deletedAt_idx" ON "fields"("organizationId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "fields_farmId_status_deletedAt_idx" ON "fields"("farmId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "fields_createdAt_idx" ON "fields"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "fields_farmId_code_key" ON "fields"("farmId", "code");

-- AddForeignKey
ALTER TABLE "farmer_profiles" ADD CONSTRAINT "farmer_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fields" ADD CONSTRAINT "fields_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fields" ADD CONSTRAINT "fields_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fields" ADD CONSTRAINT "fields_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
