import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiReviewerQualificationStatus,
  AiReviewerRole,
  AiReviewerStatus,
  AiReviewAssessmentStatus,
  AiReviewAssignmentStatus,
  AiReviewType,
  type Prisma,
} from '@prisma/client';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { ApiException } from '../../common/exceptions/api.exception';
import { PrismaService } from '../../database/prisma/prisma.service';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import type {
  CreateReviewAssignmentDto,
  ReviewCaseQueryDto,
  SubmitPhaseOneAssessmentDto,
  SubmitPhaseTwoAssessmentDto,
  SubmitReviewAdjudicationDto,
  VerifyReviewerQualificationDto,
} from './dto/review.dto';
import { ReviewManifestService } from './review-manifest.service';

const QUALIFIED_ROLES = new Set<AiReviewerRole>([
  AiReviewerRole.AGRONOMIST,
  AiReviewerRole.PLANT_PATHOLOGIST,
  AiReviewerRole.AUTHORIZED_DOMAIN_EXPERT,
]);
const ACTIVE_ASSIGNMENT_STATUSES: AiReviewAssignmentStatus[] = [
  AiReviewAssignmentStatus.ASSIGNED,
  AiReviewAssignmentStatus.IN_PROGRESS,
  AiReviewAssignmentStatus.ESCALATED,
];

@Injectable()
export class AiGovernanceDiseaseReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly manifests: ReviewManifestService,
    private readonly config: ConfigService,
  ) {}

  async summary(context: AuthContext) {
    const [frozen, progress, assigned] = await Promise.all([
      this.manifests.counts(),
      this.progress(context),
      this.prisma.aiReviewAssignment.count({
        where: {
          organizationId: context.organizationId,
          reviewerId: context.userId,
          status: { in: ACTIVE_ASSIGNMENT_STATUSES },
        },
      }),
    ]);
    return { frozen, assignedToMe: assigned, ...progress };
  }

  async listCases(context: AuthContext, query: ReviewCaseQueryDto) {
    const all = await this.manifests.list(query);
    const assignments = await this.prisma.aiReviewAssignment.findMany({
      where: {
        organizationId: context.organizationId,
        ...(this.canManage(context) ? {} : { reviewerId: context.userId }),
        ...(query.reviewerId ? { reviewerId: query.reviewerId } : {}),
        ...(query.reviewType ? { reviewType: query.reviewType } : {}),
        ...(query.assignmentStatus ? { status: query.assignmentStatus } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        caseId: true,
        reviewerId: true,
        reviewType: true,
        status: true,
        dueAt: true,
      },
    });
    const byCase = new Map<string, typeof assignments>();
    for (const assignment of assignments) {
      byCase.set(assignment.caseId, [...(byCase.get(assignment.caseId) ?? []), assignment]);
    }
    const visible = this.canManage(context) ? all : all.filter((item) => byCase.has(item.caseId));
    const items = visible.slice(query.offset, query.offset + query.limit).map((item) => ({
      ...item,
      assignments: byCase.get(item.caseId) ?? [],
    }));
    return { items, total: visible.length, limit: query.limit, offset: query.offset };
  }

  async getCase(context: AuthContext, caseId: string) {
    const assignment = await this.currentAssignment(context, caseId);
    const blinded = await this.manifests.getBlinded(caseId);
    const assessment = await this.prisma.aiReviewAssessment.findFirst({
      where: { assignmentId: assignment.id },
      orderBy: { revision: 'desc' },
    });
    return {
      ...blinded,
      assignment,
      assessment,
      phase2: assessment ? await this.manifests.getPhaseTwo(caseId) : undefined,
    };
  }

  async image(context: AuthContext, caseId: string) {
    await this.currentAssignment(context, caseId);
    return this.manifests.resolveImage(caseId);
  }

  async myAssignments(context: AuthContext) {
    return this.prisma.aiReviewAssignment.findMany({
      where: { organizationId: context.organizationId, reviewerId: context.userId },
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }],
      include: { assessments: { orderBy: { revision: 'desc' }, take: 1 } },
    });
  }

  async listAssignments(context: AuthContext) {
    return this.prisma.aiReviewAssignment.findMany({
      where: { organizationId: context.organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        reviewer: { select: { id: true, firstName: true, lastName: true, email: true } },
        events: { orderBy: { createdAt: 'asc' } },
        assessments: { orderBy: { revision: 'asc' } },
      },
    });
  }

  async listReviewers(context: AuthContext) {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null,
        memberships: {
          some: { organizationId: context.organizationId, status: 'ACTIVE', deletedAt: null },
        },
      },
      select: { id: true, firstName: true, lastName: true, email: true, aiReviewerProfile: true },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
  }

  async verifyReviewer(
    context: AuthContext,
    reviewerId: string,
    dto: VerifyReviewerQualificationDto,
  ) {
    if (reviewerId === context.userId)
      throw new ApiException(
        'Reviewer qualification requires a separate verifier',
        'AI_REVIEW_SELF_QUALIFICATION_FORBIDDEN',
        HttpStatus.FORBIDDEN,
      );
    await this.assertOrganizationUser(context.organizationId, reviewerId);
    if (dto.qualificationStatus === AiReviewerQualificationStatus.QUALIFIED_VERIFIED) {
      if (
        !dto.identityVerified ||
        !QUALIFIED_ROLES.has(dto.reviewerRole) ||
        !dto.qualificationEvidenceReference?.trim() ||
        !dto.verificationAuthority?.trim()
      ) {
        throw new ApiException(
          'Verified qualification requires verified identity, a qualified role, authority, and evidence reference',
          'AI_REVIEW_QUALIFICATION_INVALID',
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    const verified = dto.qualificationStatus === AiReviewerQualificationStatus.QUALIFIED_VERIFIED;
    return this.prisma.$transaction(async (tx) => {
      const data = {
        ...dto,
        verifiedByUserId: verified ? context.userId : null,
        verifiedAt: verified ? new Date() : null,
      };
      const profile = await tx.aiReviewerProfile.upsert({
        where: { userId: reviewerId },
        create: { userId: reviewerId, ...data },
        update: data,
      });
      await tx.auditLog.create({
        data: {
          action: 'AI_REVIEW_QUALIFICATION_UPDATED',
          entityType: 'AiReviewerProfile',
          entityId: profile.id,
          organizationId: context.organizationId,
          actorUserId: context.userId,
          metadata: {
            reviewerId,
            reviewerRole: dto.reviewerRole,
            qualificationStatus: dto.qualificationStatus,
            status: dto.status,
          },
        },
      });
      return profile;
    });
  }

  async createAssignment(context: AuthContext, dto: CreateReviewAssignmentDto) {
    await this.manifests.get(dto.caseId);
    await this.assertOrganizationUser(context.organizationId, dto.reviewerId);
    const profile = await this.assertQualifiedReviewer(dto.reviewerId);
    const priorReviewerEvidence = await this.prisma.aiReviewAssessment.findFirst({
      where: { caseId: dto.caseId, reviewerId: dto.reviewerId },
    });
    if (dto.reviewType === AiReviewType.SECOND_REVIEW && priorReviewerEvidence) {
      throw new ApiException(
        'The second reviewer must be independent from the first reviewer',
        'AI_REVIEW_INDEPENDENCE_REQUIRED',
        HttpStatus.CONFLICT,
      );
    }
    if (dto.reviewType === AiReviewType.SECOND_REVIEW) {
      const first = await this.prisma.aiReviewAssessment.findFirst({
        where: {
          caseId: dto.caseId,
          status: AiReviewAssessmentStatus.SUBMITTED,
          synthetic: false,
          testOnly: false,
          assignment: { organizationId: context.organizationId },
        },
      });
      if (!first) {
        throw new ApiException(
          'A qualified first review is required before assigning a second review',
          'AI_REVIEW_FIRST_REVIEW_REQUIRED',
          HttpStatus.CONFLICT,
        );
      }
    }
    const duplicate = await this.prisma.aiReviewAssignment.findFirst({
      where: {
        organizationId: context.organizationId,
        caseId: dto.caseId,
        reviewerId: dto.reviewerId,
        reviewType: dto.reviewType,
        status: { in: ACTIVE_ASSIGNMENT_STATUSES },
      },
    });
    if (duplicate) {
      throw new ApiException(
        'An active assignment already exists',
        'AI_REVIEW_ASSIGNMENT_EXISTS',
        HttpStatus.CONFLICT,
      );
    }
    const snapshot = qualificationSnapshot(profile);
    return this.prisma.$transaction(async (tx) => {
      if (dto.supersedesAssignmentId) {
        const prior = await tx.aiReviewAssignment.findFirst({
          where: {
            id: dto.supersedesAssignmentId,
            organizationId: context.organizationId,
            caseId: dto.caseId,
            reviewerId: dto.reviewerId,
          },
        });
        if (!prior) this.notFound('Superseded assignment');
        await tx.aiReviewAssignment.update({
          where: { id: prior.id },
          data: { status: AiReviewAssignmentStatus.CLOSED, revokedAt: new Date() },
        });
        await tx.aiReviewAssignmentEvent.create({
          data: {
            assignmentId: prior.id,
            status: AiReviewAssignmentStatus.CLOSED,
            actorUserId: context.userId,
            reason: 'Superseded by reassignment',
          },
        });
      }
      const assignment = await tx.aiReviewAssignment.create({
        data: {
          organizationId: context.organizationId,
          caseId: dto.caseId,
          reviewerId: dto.reviewerId,
          assignedByUserId: context.userId,
          reviewType: dto.reviewType,
          qualificationSnapshot: snapshot,
          notes: dto.notes ?? '',
          dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
          supersedesAssignmentId: dto.supersedesAssignmentId,
          events: {
            create: {
              status: AiReviewAssignmentStatus.ASSIGNED,
              actorUserId: context.userId,
              reason: dto.notes,
            },
          },
        },
      });
      await tx.auditLog.create({
        data: this.auditData(
          context,
          'AI_REVIEW_ASSIGNMENT_CREATED',
          'AiReviewAssignment',
          assignment.id,
          {
            caseId: dto.caseId,
            reviewerId: dto.reviewerId,
            reviewType: dto.reviewType,
          },
        ),
      });
      return assignment;
    });
  }

  async revokeAssignment(context: AuthContext, assignmentId: string, reason: string) {
    const assignment = await this.prisma.aiReviewAssignment.findFirst({
      where: { id: assignmentId, organizationId: context.organizationId },
    });
    if (!assignment) this.notFound('Assignment');
    if (assignment.status === AiReviewAssignmentStatus.CLOSED) {
      throw new ApiException(
        'Assignment is already closed',
        'AI_REVIEW_ASSIGNMENT_CLOSED',
        HttpStatus.CONFLICT,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.aiReviewAssignment.update({
        where: { id: assignment.id },
        data: { status: AiReviewAssignmentStatus.CLOSED, revokedAt: new Date() },
      });
      await tx.aiReviewAssignmentEvent.create({
        data: {
          assignmentId: assignment.id,
          status: AiReviewAssignmentStatus.CLOSED,
          actorUserId: context.userId,
          reason,
        },
      });
      await tx.auditLog.create({
        data: this.auditData(
          context,
          'AI_REVIEW_ASSIGNMENT_REVOKED',
          'AiReviewAssignment',
          assignment.id,
          { reason },
        ),
      });
      return updated;
    });
  }

  async submitPhaseOne(context: AuthContext, dto: SubmitPhaseOneAssessmentDto) {
    if (!dto.attestation) {
      throw new ApiException(
        'Reviewer attestation is required',
        'AI_REVIEW_ATTESTATION_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }
    const assignment = await this.prisma.aiReviewAssignment.findFirst({
      where: {
        id: dto.assignmentId,
        organizationId: context.organizationId,
        reviewerId: context.userId,
        status: { not: AiReviewAssignmentStatus.CLOSED },
      },
    });
    if (!assignment) this.notFound('Assignment');
    const frozenCase = await this.manifests.get(assignment.caseId);
    this.assertDiagnosisMatchesCrop(frozenCase.crop, dto.cropConfirmation, dto.reviewerDiagnosis);
    const profile = await this.assertQualifiedReviewer(context.userId);
    const synthetic = dto.syntheticTest === true;
    if (synthetic && !this.config.get<boolean>('aiGovernance.allowSyntheticTestEvidence', false)) {
      throw new ApiException(
        'Synthetic evidence is disabled',
        'AI_REVIEW_SYNTHETIC_DISABLED',
        HttpStatus.FORBIDDEN,
      );
    }
    const latest = await this.prisma.aiReviewAssessment.findFirst({
      where: { assignmentId: assignment.id },
      orderBy: { revision: 'desc' },
    });
    if (latest && dto.supersedesAssessmentId !== latest.id) {
      throw new ApiException(
        'A correction must supersede the latest assessment',
        'AI_REVIEW_REVISION_REQUIRED',
        HttpStatus.CONFLICT,
      );
    }
    if (latest && !dto.revisionReason?.trim()) {
      throw new ApiException(
        'A correction reason is required',
        'AI_REVIEW_REVISION_REASON_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!latest && dto.supersedesAssessmentId) this.notFound('Superseded assessment');
    const snapshot = qualificationSnapshot(profile);
    const caseEvidenceHash = await this.manifests.caseEvidenceHash(assignment.caseId);
    return this.prisma.$transaction(async (tx) => {
      if (latest) {
        await tx.aiReviewAssessment.update({
          where: { id: latest.id },
          data: { status: AiReviewAssessmentStatus.SUPERSEDED },
        });
      }
      const assessment = await tx.aiReviewAssessment.create({
        data: {
          assignmentId: assignment.id,
          caseId: assignment.caseId,
          reviewerId: context.userId,
          reviewerRole: profile.reviewerRole,
          qualificationStatus: profile.qualificationStatus,
          qualificationSnapshot: snapshot,
          revision: (latest?.revision ?? 0) + 1,
          supersedesAssessmentId: dto.supersedesAssessmentId,
          revisionReason: dto.revisionReason,
          cropConfirmation: dto.cropConfirmation,
          reviewerDiagnosis: dto.reviewerDiagnosis,
          diseaseSeverity: dto.diseaseSeverity,
          visualQuality: dto.visualQuality,
          confidenceInReview: dto.confidenceInReview,
          ambiguityIndicators: dto.ambiguityIndicators,
          rationale: dto.rationale,
          supportingEvidence: dto.supportingEvidence,
          phase1Attestation: true,
          synthetic,
          testOnly: synthetic,
          caseEvidenceHash,
        },
      });
      await tx.aiReviewAssignment.update({
        where: { id: assignment.id },
        data: { status: AiReviewAssignmentStatus.IN_PROGRESS },
      });
      await tx.aiReviewAssignmentEvent.create({
        data: {
          assignmentId: assignment.id,
          status: AiReviewAssignmentStatus.IN_PROGRESS,
          actorUserId: context.userId,
          reason: 'Blinded phase-one assessment submitted',
        },
      });
      await tx.auditLog.create({
        data: this.auditData(
          context,
          'AI_REVIEW_PHASE_ONE_SUBMITTED',
          'AiReviewAssessment',
          assessment.id,
          {
            caseId: assignment.caseId,
            assignmentId: assignment.id,
            synthetic,
          },
        ),
      });
      return assessment;
    });
  }

  async submitPhaseTwo(
    context: AuthContext,
    assessmentId: string,
    dto: SubmitPhaseTwoAssessmentDto,
  ) {
    if (!dto.attestation) {
      throw new ApiException(
        'Reviewer attestation is required',
        'AI_REVIEW_ATTESTATION_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }
    const assessment = await this.prisma.aiReviewAssessment.findFirst({
      where: {
        id: assessmentId,
        reviewerId: context.userId,
        assignment: { organizationId: context.organizationId },
      },
      include: { assignment: true },
    });
    if (!assessment) this.notFound('Assessment');
    if (assessment.status !== AiReviewAssessmentStatus.PHASE_1_SUBMITTED) {
      throw new ApiException(
        'Phase two has already been submitted',
        'AI_REVIEW_PHASE_TWO_EXISTS',
        HttpStatus.CONFLICT,
      );
    }
    await this.assertQualifiedReviewer(context.userId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.aiReviewAssessment.update({
        where: { id: assessment.id },
        data: {
          status: AiReviewAssessmentStatus.SUBMITTED,
          groundTruthAssessment: dto.groundTruthAssessment,
          modelAssessment: dto.modelAssessment,
          domainAssessment: dto.domainAssessment,
          comparisonNotes: dto.comparisonNotes,
          phase2Attestation: true,
          phase2SubmittedAt: new Date(),
        },
      });
      await tx.aiReviewAssignment.update({
        where: { id: assessment.assignmentId },
        data: { status: AiReviewAssignmentStatus.SUBMITTED },
      });
      await tx.aiReviewAssignmentEvent.create({
        data: {
          assignmentId: assessment.assignmentId,
          status: AiReviewAssignmentStatus.SUBMITTED,
          actorUserId: context.userId,
          reason: 'Model-comparison phase submitted',
        },
      });
      await tx.auditLog.create({
        data: this.auditData(
          context,
          'AI_REVIEW_PHASE_TWO_SUBMITTED',
          'AiReviewAssessment',
          assessment.id,
          {
            caseId: assessment.caseId,
            assignmentId: assessment.assignmentId,
          },
        ),
      });
      return updated;
    });
  }

  async listAdjudications(context: AuthContext) {
    return this.prisma.aiReviewAdjudication.findMany({
      where: { organizationId: context.organizationId },
      orderBy: { submittedAt: 'desc' },
    });
  }

  async adjudicate(context: AuthContext, dto: SubmitReviewAdjudicationDto) {
    if (!dto.attestation) {
      throw new ApiException(
        'Adjudicator attestation is required',
        'AI_REVIEW_ATTESTATION_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.manifests.get(dto.caseId);
    const profile = await this.assertQualifiedReviewer(context.userId);
    const assessments = await this.prisma.aiReviewAssessment.findMany({
      where: {
        id: { in: dto.reviewedAssessmentIds },
        caseId: dto.caseId,
        status: AiReviewAssessmentStatus.SUBMITTED,
        synthetic: false,
        testOnly: false,
        assignment: { organizationId: context.organizationId },
      },
    });
    if (
      assessments.length !== new Set(dto.reviewedAssessmentIds).size ||
      new Set(assessments.map((item) => item.reviewerId)).size < 2
    ) {
      throw new ApiException(
        'Adjudication requires two independent real submitted assessments',
        'AI_REVIEW_ADJUDICATION_EVIDENCE_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const adjudication = await tx.aiReviewAdjudication.create({
        data: {
          organizationId: context.organizationId,
          caseId: dto.caseId,
          adjudicatorId: context.userId,
          adjudicatorRole: profile.reviewerRole,
          qualificationStatus: profile.qualificationStatus,
          qualificationSnapshot: qualificationSnapshot(profile),
          reviewedAssessmentIds: dto.reviewedAssessmentIds,
          conclusion: dto.conclusion,
          evidenceQuality: dto.evidenceQuality,
          rationale: dto.rationale,
          supportingEvidence: dto.supportingEvidence,
          attestation: true,
        },
      });
      await tx.auditLog.create({
        data: this.auditData(
          context,
          'AI_REVIEW_ADJUDICATION_SUBMITTED',
          'AiReviewAdjudication',
          adjudication.id,
          {
            caseId: dto.caseId,
            reviewedAssessmentIds: dto.reviewedAssessmentIds,
          },
        ),
      });
      return adjudication;
    });
  }

  async progress(context: AuthContext) {
    const [frozen, cases, assignments, assessments, adjudications] = await Promise.all([
      this.manifests.counts(),
      this.manifests.list(),
      this.prisma.aiReviewAssignment.findMany({
        where: { organizationId: context.organizationId },
        select: { caseId: true },
      }),
      this.prisma.aiReviewAssessment.findMany({
        where: { assignment: { organizationId: context.organizationId } },
      }),
      this.prisma.aiReviewAdjudication.findMany({
        where: { organizationId: context.organizationId },
      }),
    ]);
    const submitted = assessments.filter(
      (item) =>
        item.status === AiReviewAssessmentStatus.SUBMITTED && !item.synthetic && !item.testOnly,
    );
    const qualified = submitted.filter(
      (item) =>
        item.qualificationStatus === AiReviewerQualificationStatus.QUALIFIED_VERIFIED &&
        QUALIFIED_ROLES.has(item.reviewerRole),
    );
    const byCase = new Map<string, typeof qualified>();
    for (const item of qualified)
      byCase.set(item.caseId, [...(byCase.get(item.caseId) ?? []), item]);
    const completed = new Set(
      [...byCase].filter(([, rows]) => rows.length > 0).map(([caseId]) => caseId),
    );
    const secondCompleted = new Set(
      [...byCase]
        .filter(([, rows]) => new Set(rows.map((row) => row.reviewerId)).size >= 2)
        .map(([caseId]) => caseId),
    );
    const disagreementCases = new Set(
      [...byCase].filter(([, rows]) => materialDisagreement(rows)).map(([caseId]) => caseId),
    );
    const adjudicatedCases = new Set(adjudications.map((item) => item.caseId));
    const mandatoryIds = new Set(cases.filter((item) => item.mandatory).map((item) => item.caseId));
    const auditIds = new Set(cases.filter((item) => item.auditSample).map((item) => item.caseId));
    const caseById = new Map(cases.map((item) => [item.caseId, item]));
    const completeCase = (caseId: string) => {
      const rows = byCase.get(caseId) ?? [];
      if (!rows.length) return false;
      const requiresSecond =
        caseById.get(caseId)?.machineRiskSecondReviewRequired ||
        materialDisagreement(rows) ||
        rows.some(
          (row) =>
            ['QUESTION_ORIGINAL', 'INCORRECT_ORIGINAL', 'UNABLE_TO_DETERMINE'].includes(
              row.groundTruthAssessment ?? '',
            ) || ['AMBIGUOUS', 'UNABLE_TO_DETERMINE'].includes(row.reviewerDiagnosis),
        );
      if (requiresSecond && new Set(rows.map((row) => row.reviewerId)).size < 2) return false;
      if (materialDisagreement(rows) && !adjudicatedCases.has(caseId)) return false;
      return true;
    };
    const mandatoryComplete = [...mandatoryIds].filter(completeCase).length;
    const auditComplete = [...auditIds].filter(completeCase).length;
    return {
      totalCases: frozen.total,
      mandatoryCases: frozen.mandatory,
      uniqueAssignedCases: new Set(assignments.map((item) => item.caseId)).size,
      uniqueReviewedCases: completed.size,
      qualifiedFirstPassCount: completed.size,
      qualifiedSecondReviewCount: secondCompleted.size,
      auditCompletedCount: auditComplete,
      auditCases: frozen.audit,
      unresolvedDisagreements: [...disagreementCases].filter((id) => !adjudicatedCases.has(id))
        .length,
      pendingAdjudications: [...disagreementCases].filter((id) => !adjudicatedCases.has(id)).length,
      invalidOrUnqualifiedReviews: submitted.length - qualified.length,
      syntheticTestAssessments: assessments.filter((item) => item.synthetic || item.testOnly)
        .length,
      remainingMandatoryWorkload: Math.max(0, frozen.mandatory - mandatoryComplete),
      mandatoryCompletionPercent: frozen.mandatory
        ? Number(((mandatoryComplete / frozen.mandatory) * 100).toFixed(6))
        : 100,
      auditCompletionPercent: frozen.audit
        ? Number(((auditComplete / frozen.audit) * 100).toFixed(6))
        : 100,
      initialSecondReviewCases: frozen.initialSecondReview,
      reviewCompletionDoesNotApproveProduction: true,
    };
  }

  async audit(context: AuthContext) {
    return this.prisma.auditLog.findMany({
      where: { organizationId: context.organizationId, action: { startsWith: 'AI_REVIEW_' } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }

  async exportEvidence(context: AuthContext) {
    const [assignments, assessments, adjudications] = await Promise.all([
      this.prisma.aiReviewAssignment.findMany({
        where: { organizationId: context.organizationId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.aiReviewAssessment.findMany({
        where: {
          assignment: { organizationId: context.organizationId },
          status: { in: [AiReviewAssessmentStatus.SUBMITTED, AiReviewAssessmentStatus.SUPERSEDED] },
          phase2SubmittedAt: { not: null },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.aiReviewAdjudication.findMany({
        where: { organizationId: context.organizationId },
        orderBy: { submittedAt: 'asc' },
      }),
    ]);
    return {
      schemaVersion: 1,
      source: 'agrisense-ai-governance-review-portal',
      generatedAt: new Date().toISOString(),
      assignments: assignments.map((item) => {
        const snapshot = asSnapshot(item.qualificationSnapshot);
        return {
          assignmentId: item.id,
          caseId: item.caseId,
          assignedReviewerId: item.reviewerId,
          assignedReviewerRole: snapshot.reviewerRole,
          qualificationVerificationStatus: snapshot.qualificationStatus,
          assignmentTimestamp: item.createdAt.toISOString(),
          assignmentStatus: item.status,
          assignmentNotes: item.notes,
          reviewDueDate: item.dueAt?.toISOString() ?? null,
          supersedesAssignmentId: item.supersedesAssignmentId,
        };
      }),
      assessments: assessments.map((item) => {
        const snapshot = asSnapshot(item.qualificationSnapshot);
        return {
          assessmentId: item.id,
          caseId: item.caseId,
          reviewerId: item.reviewerId,
          reviewerRole: item.reviewerRole,
          qualificationStatus: item.qualificationStatus,
          organizationAuthority: snapshot.verificationAuthority ?? '',
          timestamp: (item.phase2SubmittedAt ?? item.phase1SubmittedAt).toISOString(),
          reviewSource: 'AgriSense AI Governance Review Portal',
          importBatch: `portal-${context.organizationId}`,
          visualQuality: item.visualQuality,
          groundTruthAssessment: item.groundTruthAssessment,
          reviewerDiagnosis: item.reviewerDiagnosis,
          modelAssessment: item.modelAssessment,
          domainAssessment: item.domainAssessment,
          confidenceInReview: item.confidenceInReview,
          notes: [item.rationale, item.comparisonNotes].filter(Boolean).join('\n\n'),
          attestation: item.phase1Attestation && item.phase2Attestation === true,
          synthetic: item.synthetic,
          testOnly: item.testOnly,
          caseEvidenceHash: item.caseEvidenceHash,
          supersedesAssessmentId: item.supersedesAssessmentId,
          revisionReason: item.revisionReason,
        };
      }),
      adjudications: adjudications.map((item) => {
        const snapshot = asSnapshot(item.qualificationSnapshot);
        return {
          adjudicationId: item.id,
          caseId: item.caseId,
          adjudicatorId: item.adjudicatorId,
          adjudicatorRole: item.adjudicatorRole,
          qualificationStatus: item.qualificationStatus,
          organizationAuthority: snapshot.verificationAuthority ?? '',
          timestamp: item.submittedAt.toISOString(),
          reviewedAssessmentIds: item.reviewedAssessmentIds,
          adjudicatedConclusion: item.conclusion,
          evidenceQuality: item.evidenceQuality,
          notes: item.rationale,
          attestation: item.attestation,
        };
      }),
    };
  }

  private async currentAssignment(context: AuthContext, caseId: string) {
    await this.manifests.get(caseId);
    const assignment = await this.prisma.aiReviewAssignment.findFirst({
      where: {
        organizationId: context.organizationId,
        caseId,
        reviewerId: context.userId,
        status: { not: AiReviewAssignmentStatus.CLOSED },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!assignment) {
      throw new ApiException(
        'This case is not assigned to you',
        'AI_REVIEW_CASE_UNASSIGNED',
        HttpStatus.FORBIDDEN,
      );
    }
    return assignment;
  }

  private async assertOrganizationUser(organizationId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        deletedAt: null,
        memberships: { some: { organizationId, status: 'ACTIVE', deletedAt: null } },
      },
      select: { id: true },
    });
    if (!user) this.notFound('Reviewer');
  }

  private async assertQualifiedReviewer(userId: string) {
    const profile = await this.prisma.aiReviewerProfile.findUnique({ where: { userId } });
    if (
      !profile ||
      !profile.identityVerified ||
      profile.status !== AiReviewerStatus.ACTIVE ||
      profile.qualificationStatus !== AiReviewerQualificationStatus.QUALIFIED_VERIFIED ||
      !QUALIFIED_ROLES.has(profile.reviewerRole) ||
      !profile.verificationAuthority?.trim()
    ) {
      throw new ApiException(
        'A verified qualified reviewer profile is required',
        'AI_REVIEW_QUALIFICATION_REQUIRED',
        HttpStatus.FORBIDDEN,
      );
    }
    return profile;
  }

  private assertDiagnosisMatchesCrop(crop: string, confirmation: string, diagnosis: string) {
    if (confirmation !== crop && confirmation !== 'UNABLE_TO_DETERMINE') {
      throw new ApiException(
        'Crop confirmation does not match the frozen case',
        'AI_REVIEW_CROP_MISMATCH',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (
      (diagnosis.startsWith('TOMATO_') && crop !== 'TOMATO') ||
      (diagnosis.startsWith('POTATO_') && crop !== 'POTATO')
    ) {
      throw new ApiException(
        'Diagnosis is incompatible with the case crop',
        'AI_REVIEW_DIAGNOSIS_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private canManage(context: AuthContext) {
    return context.permissions.includes(PERMISSION_CODES.AI_REVIEW_ASSIGNMENT_MANAGE);
  }

  private auditData(
    context: AuthContext,
    action: string,
    entityType: string,
    entityId: string,
    metadata: Prisma.InputJsonValue,
  ) {
    return {
      action,
      entityType,
      entityId,
      organizationId: context.organizationId,
      actorUserId: context.userId,
      metadata,
    };
  }

  private notFound(entity: string): never {
    throw new ApiException(`${entity} was not found`, 'AI_REVIEW_NOT_FOUND', HttpStatus.NOT_FOUND);
  }
}

function qualificationSnapshot(profile: {
  identityVerified: boolean;
  affiliation: string;
  reviewerRole: AiReviewerRole;
  qualificationStatus: AiReviewerQualificationStatus;
  qualificationEvidenceReference: string | null;
  verificationAuthority: string | null;
  verifiedByUserId: string | null;
  verifiedAt: Date | null;
  status: AiReviewerStatus;
}): Prisma.InputJsonObject {
  return {
    identityVerified: profile.identityVerified,
    affiliation: profile.affiliation,
    reviewerRole: profile.reviewerRole,
    qualificationStatus: profile.qualificationStatus,
    qualificationEvidenceReference: profile.qualificationEvidenceReference,
    verificationAuthority: profile.verificationAuthority,
    verifiedByUserId: profile.verifiedByUserId,
    verifiedAt: profile.verifiedAt?.toISOString() ?? null,
    status: profile.status,
  };
}

function asSnapshot(value: Prisma.JsonValue) {
  return value as {
    reviewerRole?: string;
    qualificationStatus?: string;
    verificationAuthority?: string;
  };
}

function materialDisagreement(
  rows: Array<{
    reviewerDiagnosis: string;
    groundTruthAssessment: string | null;
    modelAssessment: string | null;
  }>,
) {
  if (rows.length < 2) return false;
  return (
    new Set(rows.map((row) => row.reviewerDiagnosis)).size > 1 ||
    new Set(rows.map((row) => row.groundTruthAssessment)).size > 1 ||
    new Set(rows.map((row) => row.modelAssessment)).size > 1
  );
}
