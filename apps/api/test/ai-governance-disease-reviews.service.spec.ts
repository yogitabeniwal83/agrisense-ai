import { ConfigService } from '@nestjs/config';
import { AiReviewType } from '@prisma/client';
import { AiGovernanceDiseaseReviewsService } from '../src/modules/ai-governance-disease-reviews/ai-governance-disease-reviews.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { ReviewManifestService } from '../src/modules/ai-governance-disease-reviews/review-manifest.service';

const context = {
  userId: '10000000-0000-4000-8000-000000000001',
  organizationId: '20000000-0000-4000-8000-000000000001',
  memberId: '30000000-0000-4000-8000-000000000001',
  roles: ['AI_REVIEWER'],
  permissions: ['ai_review.case.read', 'ai_review.submit'],
};

function setup() {
  const prisma = {
    aiReviewAssignment: { findFirst: jest.fn(), count: jest.fn(), findMany: jest.fn() },
    aiReviewAssessment: { findFirst: jest.fn(), findMany: jest.fn() },
    aiReviewerProfile: { findUnique: jest.fn() },
    aiReviewAdjudication: { findMany: jest.fn() },
    user: { findFirst: jest.fn() },
    auditLog: { create: jest.fn() },
    aiReviewAssignmentEvent: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(
    async (callback: (transaction: unknown) => unknown): Promise<unknown> => callback(prisma),
  );
  const manifests = {
    get: jest.fn().mockResolvedValue({ sampleId: 'case-1', crop: 'TOMATO' }),
    getBlinded: jest.fn().mockResolvedValue({ caseId: 'case-1', modelPredictionHidden: true }),
    getPhaseTwo: jest.fn(),
    caseEvidenceHash: jest.fn().mockResolvedValue('a'.repeat(64)),
    resolveImage: jest.fn(),
  };
  const service = new AiGovernanceDiseaseReviewsService(
    prisma as unknown as PrismaService,
    manifests as unknown as ReviewManifestService,
    new ConfigService({ aiGovernance: { allowSyntheticTestEvidence: false } }),
  );
  return { service, prisma, manifests };
}

describe('AiGovernanceDiseaseReviewsService security boundaries', () => {
  it('prevents a verifier from qualifying their own account', async () => {
    const { service, prisma } = setup();
    await expect(
      service.verifyReviewer(context, context.userId, {
        identityVerified: true,
        affiliation: 'Test only',
        reviewerRole: 'AGRONOMIST',
        qualificationStatus: 'QUALIFIED_VERIFIED',
        verificationAuthority: 'Test only',
        qualificationEvidenceReference: 'Test only',
        status: 'ACTIVE',
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an unassigned case without resolving hidden evidence', async () => {
    const { service, prisma, manifests } = setup();
    prisma.aiReviewAssignment.findFirst.mockResolvedValue(null);

    await expect(service.getCase(context, 'case-1')).rejects.toMatchObject({ status: 403 });
    expect(manifests.getBlinded).not.toHaveBeenCalled();
  });

  it('rejects image access for an unassigned case', async () => {
    const { service, prisma, manifests } = setup();
    prisma.aiReviewAssignment.findFirst.mockResolvedValue(null);

    await expect(service.image(context, 'case-1')).rejects.toMatchObject({ status: 403 });
    expect(manifests.resolveImage).not.toHaveBeenCalled();
  });

  it('rejects assignment to a user without verified qualification', async () => {
    const { service, prisma } = setup();
    prisma.user.findFirst.mockResolvedValue({ id: 'reviewer-1' });
    prisma.aiReviewerProfile.findUnique.mockResolvedValue(null);

    await expect(
      service.createAssignment(
        { ...context, permissions: ['ai_review.assignment.manage'] },
        {
          caseId: 'case-1',
          reviewerId: '40000000-0000-4000-8000-000000000001',
          reviewType: AiReviewType.FIRST_PASS,
        },
      ),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('never reveals phase two before a durable phase-one row exists', async () => {
    const { service, prisma, manifests } = setup();
    prisma.aiReviewAssignment.findFirst.mockResolvedValue({ id: 'assignment-1' });
    prisma.aiReviewAssessment.findFirst.mockResolvedValue(null);

    const result = await service.getCase(context, 'case-1');

    expect(result.phase2).toBeUndefined();
    expect(result.modelPredictionHidden).toBe(true);
    expect(manifests.getPhaseTwo).not.toHaveBeenCalled();
  });

  it('persists a qualified blinded assessment and its audit event transactionally', async () => {
    const { service, prisma } = setup();
    prisma.aiReviewAssignment.findFirst.mockResolvedValue({ id: 'assignment-1', caseId: 'case-1' });
    prisma.aiReviewerProfile.findUnique.mockResolvedValue({
      identityVerified: true,
      affiliation: 'Institute',
      reviewerRole: 'AGRONOMIST',
      qualificationStatus: 'QUALIFIED_VERIFIED',
      qualificationEvidenceReference: 'registry:1',
      verificationAuthority: 'Institute registrar',
      verifiedByUserId: 'admin-1',
      verifiedAt: new Date(),
      status: 'ACTIVE',
    });
    prisma.aiReviewAssessment.findFirst.mockResolvedValue(null);
    (prisma.aiReviewAssessment as unknown as { create: jest.Mock }).create = jest
      .fn()
      .mockResolvedValue({ id: 'assessment-1' });
    (prisma.aiReviewAssignment as unknown as { update: jest.Mock }).update = jest.fn();

    await service.submitPhaseOne(context, {
      assignmentId: 'assignment-1',
      cropConfirmation: 'TOMATO',
      reviewerDiagnosis: 'TOMATO_HEALTHY',
      diseaseSeverity: 'NONE',
      visualQuality: 'ADEQUATE',
      confidenceInReview: 'HIGH',
      ambiguityIndicators: [],
      rationale: 'Visible healthy leaf tissue',
      supportingEvidence: [],
      attestation: true,
    });

    expect(
      (prisma.aiReviewAssessment as unknown as { create: jest.Mock }).create,
    ).toHaveBeenCalled();
    expect(prisma.aiReviewAssignmentEvent.create).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'AI_REVIEW_PHASE_ONE_SUBMITTED' }),
      }),
    );
  });

  it('blocks silent duplicate submission without append-only supersession', async () => {
    const { service, prisma } = setup();
    prisma.aiReviewAssignment.findFirst.mockResolvedValue({ id: 'assignment-1', caseId: 'case-1' });
    prisma.aiReviewerProfile.findUnique.mockResolvedValue({
      identityVerified: true,
      reviewerRole: 'AGRONOMIST',
      qualificationStatus: 'QUALIFIED_VERIFIED',
      verificationAuthority: 'Authority',
      status: 'ACTIVE',
    });
    prisma.aiReviewAssessment.findFirst.mockResolvedValue({ id: 'assessment-1', revision: 1 });

    await expect(
      service.submitPhaseOne(context, {
        assignmentId: 'assignment-1',
        cropConfirmation: 'TOMATO',
        reviewerDiagnosis: 'TOMATO_HEALTHY',
        visualQuality: 'ADEQUATE',
        confidenceInReview: 'HIGH',
        ambiguityIndicators: [],
        rationale: 'A second attempt cannot overwrite evidence',
        supportingEvidence: [],
        attestation: true,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
});
