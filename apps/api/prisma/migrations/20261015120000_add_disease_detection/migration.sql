CREATE TYPE "DiseaseDetectionStatus" AS ENUM ('UPLOADED', 'PROCESSING', 'COMPLETED', 'REJECTED', 'FAILED');
CREATE TYPE "DiseaseKnowledgeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

CREATE TABLE "disease_knowledge" (
    "id" UUID NOT NULL,
    "cropId" UUID NOT NULL,
    "diseaseCode" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "summary" VARCHAR(1000) NOT NULL,
    "symptoms" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "prevention" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "nextSteps" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "sourceMetadata" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "DiseaseKnowledgeStatus" NOT NULL DEFAULT 'ACTIVE',
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "disease_knowledge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "disease_detections" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "cropCycleId" UUID NOT NULL,
    "cropId" UUID NOT NULL,
    "knowledgeId" UUID,
    "createdByUserId" UUID NOT NULL,
    "status" "DiseaseDetectionStatus" NOT NULL DEFAULT 'UPLOADED',
    "storageKey" VARCHAR(500) NOT NULL,
    "originalFileName" VARCHAR(255),
    "mimeType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "imageWidth" INTEGER,
    "imageHeight" INTEGER,
    "predictedClass" VARCHAR(160),
    "diseaseCode" VARCHAR(80),
    "diseaseName" VARCHAR(160),
    "confidence" DECIMAL(6,5),
    "isHealthy" BOOLEAN,
    "topPredictions" JSONB,
    "imageQuality" JSONB,
    "modelName" VARCHAR(160),
    "modelVersion" VARCHAR(80),
    "failureCode" VARCHAR(100),
    "failureMessage" VARCHAR(500),
    "analyzedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "disease_detections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "disease_knowledge_cropId_diseaseCode_version_key" ON "disease_knowledge"("cropId", "diseaseCode", "version");
CREATE INDEX "disease_knowledge_cropId_status_diseaseCode_idx" ON "disease_knowledge"("cropId", "status", "diseaseCode");
CREATE INDEX "disease_detections_organizationId_createdAt_idx" ON "disease_detections"("organizationId", "createdAt");
CREATE INDEX "disease_detections_organizationId_cropCycleId_createdAt_idx" ON "disease_detections"("organizationId", "cropCycleId", "createdAt");
CREATE INDEX "disease_detections_organizationId_fieldId_createdAt_idx" ON "disease_detections"("organizationId", "fieldId", "createdAt");
CREATE INDEX "disease_detections_status_deletedAt_idx" ON "disease_detections"("status", "deletedAt");

ALTER TABLE "disease_knowledge" ADD CONSTRAINT "disease_knowledge_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "disease_detections" ADD CONSTRAINT "disease_detections_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "disease_detections" ADD CONSTRAINT "disease_detections_farmId_fkey" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "disease_detections" ADD CONSTRAINT "disease_detections_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "fields"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "disease_detections" ADD CONSTRAINT "disease_detections_cropCycleId_fkey" FOREIGN KEY ("cropCycleId") REFERENCES "crop_cycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "disease_detections" ADD CONSTRAINT "disease_detections_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "disease_detections" ADD CONSTRAINT "disease_detections_knowledgeId_fkey" FOREIGN KEY ("knowledgeId") REFERENCES "disease_knowledge"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "disease_detections" ADD CONSTRAINT "disease_detections_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
