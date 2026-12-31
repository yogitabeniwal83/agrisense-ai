-- CreateEnum
CREATE TYPE "AiReviewerRole" AS ENUM ('AGRONOMIST', 'PLANT_PATHOLOGIST', 'AUTHORIZED_DOMAIN_EXPERT', 'DATASET_CURATOR', 'ENGINEERING_REVIEWER');

-- CreateEnum
CREATE TYPE "AiReviewerQualificationStatus" AS ENUM ('NOT_QUALIFIED', 'QUALIFICATION_UNVERIFIED', 'QUALIFIED_VERIFIED');

-- CreateEnum
CREATE TYPE "AiReviewerStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "AiReviewAssignmentStatus" AS ENUM ('UNASSIGNED', 'ASSIGNED', 'IN_PROGRESS', 'SUBMITTED', 'ESCALATED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AiReviewType" AS ENUM ('FIRST_PASS', 'SECOND_REVIEW', 'ADJUDICATION');

-- CreateEnum
CREATE TYPE "AiReviewAssessmentStatus" AS ENUM ('PHASE_1_SUBMITTED', 'SUBMITTED', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "ai_reviewer_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" UUID NOT NULL,
    "identityVerified" BOOLEAN NOT NULL DEFAULT false,
    "affiliation" VARCHAR(240) NOT NULL,
    "reviewerRole" "AiReviewerRole" NOT NULL,
    "qualificationStatus" "AiReviewerQualificationStatus" NOT NULL DEFAULT 'QUALIFICATION_UNVERIFIED',
    "qualificationEvidenceReference" VARCHAR(500),
    "verificationAuthority" VARCHAR(240),
    "verifiedByUserId" UUID,
    "verifiedAt" TIMESTAMP(3),
    "status" "AiReviewerStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_reviewer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_review_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "caseId" VARCHAR(160) NOT NULL,
    "reviewerId" UUID NOT NULL,
    "assignedByUserId" UUID NOT NULL,
    "reviewType" "AiReviewType" NOT NULL,
    "status" "AiReviewAssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "qualificationSnapshot" JSONB NOT NULL,
    "notes" VARCHAR(1000) NOT NULL DEFAULT '',
    "dueAt" TIMESTAMP(3),
    "supersedesAssignmentId" UUID,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_review_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_review_assignment_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignmentId" UUID NOT NULL,
    "status" "AiReviewAssignmentStatus" NOT NULL,
    "actorUserId" UUID NOT NULL,
    "reason" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_review_assignment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_review_assessments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignmentId" UUID NOT NULL,
    "caseId" VARCHAR(160) NOT NULL,
    "reviewerId" UUID NOT NULL,
    "reviewerRole" "AiReviewerRole" NOT NULL,
    "qualificationStatus" "AiReviewerQualificationStatus" NOT NULL,
    "qualificationSnapshot" JSONB NOT NULL,
    "status" "AiReviewAssessmentStatus" NOT NULL DEFAULT 'PHASE_1_SUBMITTED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "supersedesAssessmentId" UUID,
    "revisionReason" VARCHAR(1000),
    "cropConfirmation" VARCHAR(80) NOT NULL,
    "reviewerDiagnosis" VARCHAR(120) NOT NULL,
    "diseaseSeverity" VARCHAR(80),
    "visualQuality" VARCHAR(80) NOT NULL,
    "confidenceInReview" VARCHAR(80) NOT NULL,
    "ambiguityIndicators" JSONB NOT NULL,
    "rationale" TEXT NOT NULL,
    "supportingEvidence" JSONB NOT NULL,
    "phase1Attestation" BOOLEAN NOT NULL,
    "phase1SubmittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "groundTruthAssessment" VARCHAR(80),
    "modelAssessment" VARCHAR(80),
    "domainAssessment" VARCHAR(80),
    "comparisonNotes" TEXT,
    "phase2Attestation" BOOLEAN,
    "phase2SubmittedAt" TIMESTAMP(3),
    "synthetic" BOOLEAN NOT NULL DEFAULT false,
    "testOnly" BOOLEAN NOT NULL DEFAULT false,
    "caseEvidenceHash" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_review_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_review_adjudications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizationId" UUID NOT NULL,
    "caseId" VARCHAR(160) NOT NULL,
    "adjudicatorId" UUID NOT NULL,
    "adjudicatorRole" "AiReviewerRole" NOT NULL,
    "qualificationStatus" "AiReviewerQualificationStatus" NOT NULL,
    "qualificationSnapshot" JSONB NOT NULL,
    "reviewedAssessmentIds" JSONB NOT NULL,
    "conclusion" VARCHAR(120) NOT NULL,
    "evidenceQuality" VARCHAR(80) NOT NULL,
    "rationale" TEXT NOT NULL,
    "supportingEvidence" JSONB NOT NULL,
    "attestation" BOOLEAN NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_review_adjudications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_reviewer_profiles_userId_key" ON "ai_reviewer_profiles"("userId");
CREATE INDEX "ai_reviewer_profiles_qualificationStatus_status_idx" ON "ai_reviewer_profiles"("qualificationStatus", "status");
CREATE INDEX "ai_reviewer_profiles_reviewerRole_status_idx" ON "ai_reviewer_profiles"("reviewerRole", "status");
CREATE UNIQUE INDEX "ai_review_assignments_supersedesAssignmentId_key" ON "ai_review_assignments"("supersedesAssignmentId");
CREATE INDEX "ai_review_assignments_organizationId_caseId_reviewType_status_idx" ON "ai_review_assignments"("organizationId", "caseId", "reviewType", "status");
CREATE INDEX "ai_review_assignments_reviewerId_status_createdAt_idx" ON "ai_review_assignments"("reviewerId", "status", "createdAt");
CREATE INDEX "ai_review_assignments_assignedByUserId_createdAt_idx" ON "ai_review_assignments"("assignedByUserId", "createdAt");
CREATE INDEX "ai_review_assignment_events_assignmentId_createdAt_idx" ON "ai_review_assignment_events"("assignmentId", "createdAt");
CREATE INDEX "ai_review_assignment_events_actorUserId_createdAt_idx" ON "ai_review_assignment_events"("actorUserId", "createdAt");
CREATE UNIQUE INDEX "ai_review_assessments_supersedesAssessmentId_key" ON "ai_review_assessments"("supersedesAssessmentId");
CREATE UNIQUE INDEX "ai_review_assessments_assignmentId_revision_key" ON "ai_review_assessments"("assignmentId", "revision");
CREATE INDEX "ai_review_assessments_caseId_status_createdAt_idx" ON "ai_review_assessments"("caseId", "status", "createdAt");
CREATE INDEX "ai_review_assessments_reviewerId_status_createdAt_idx" ON "ai_review_assessments"("reviewerId", "status", "createdAt");
CREATE INDEX "ai_review_adjudications_organizationId_caseId_submittedAt_idx" ON "ai_review_adjudications"("organizationId", "caseId", "submittedAt");
CREATE INDEX "ai_review_adjudications_adjudicatorId_submittedAt_idx" ON "ai_review_adjudications"("adjudicatorId", "submittedAt");

-- AddForeignKey
ALTER TABLE "ai_reviewer_profiles" ADD CONSTRAINT "ai_reviewer_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_reviewer_profiles" ADD CONSTRAINT "ai_reviewer_profiles_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ai_review_assignments" ADD CONSTRAINT "ai_review_assignments_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assignments" ADD CONSTRAINT "ai_review_assignments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assignments" ADD CONSTRAINT "ai_review_assignments_assignedByUserId_fkey" FOREIGN KEY ("assignedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assignments" ADD CONSTRAINT "ai_review_assignments_supersedesAssignmentId_fkey" FOREIGN KEY ("supersedesAssignmentId") REFERENCES "ai_review_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assignment_events" ADD CONSTRAINT "ai_review_assignment_events_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ai_review_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assignment_events" ADD CONSTRAINT "ai_review_assignment_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assessments" ADD CONSTRAINT "ai_review_assessments_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ai_review_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assessments" ADD CONSTRAINT "ai_review_assessments_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_assessments" ADD CONSTRAINT "ai_review_assessments_supersedesAssessmentId_fkey" FOREIGN KEY ("supersedesAssessmentId") REFERENCES "ai_review_assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_adjudications" ADD CONSTRAINT "ai_review_adjudications_adjudicatorId_fkey" FOREIGN KEY ("adjudicatorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ai_review_adjudications" ADD CONSTRAINT "ai_review_adjudications_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
