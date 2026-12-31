export interface ReviewAssignment {
  id: string;
  caseId: string;
  reviewerId: string;
  reviewType: 'FIRST_PASS' | 'SECOND_REVIEW' | 'ADJUDICATION';
  status: 'UNASSIGNED' | 'ASSIGNED' | 'IN_PROGRESS' | 'SUBMITTED' | 'ESCALATED' | 'CLOSED';
  dueAt?: string | null;
  notes?: string;
  assessments?: ReviewAssessment[];
  reviewer?: { id: string; firstName: string; lastName: string; email?: string };
}

export interface ReviewAssessment {
  id: string;
  status: 'PHASE_1_SUBMITTED' | 'SUBMITTED' | 'SUPERSEDED';
  reviewerDiagnosis: string;
  phase1SubmittedAt: string;
  groundTruthAssessment?: string | null;
  modelAssessment?: string | null;
}

export interface ReviewCaseSummary {
  caseId: string;
  crop: 'POTATO' | 'TOMATO';
  benchmark: string;
  imageUrl: string;
  priority: string;
  severity: string;
  mandatory: boolean;
  auditSample: boolean;
  machineRiskSecondReviewRequired: boolean;
  tomatoHealthy: boolean;
  potatoRegression: boolean;
  crossCrop: boolean;
  modelPredictionHidden: true;
  assignments: ReviewAssignment[];
}

export interface ReviewCaseDetail extends ReviewCaseSummary {
  assignment: ReviewAssignment;
  assessment?: ReviewAssessment;
  phase2?: {
    originalGroundTruthClass: string;
    predictedClass: string;
    confidence: number;
    priority: string;
    severity: string;
    errorCategories: string[];
  };
}

export interface ReviewProgress {
  totalCases: number;
  mandatoryCases: number;
  uniqueAssignedCases: number;
  uniqueReviewedCases: number;
  qualifiedFirstPassCount: number;
  qualifiedSecondReviewCount: number;
  auditCompletedCount: number;
  auditCases: number;
  unresolvedDisagreements: number;
  pendingAdjudications: number;
  invalidOrUnqualifiedReviews: number;
  syntheticTestAssessments: number;
  remainingMandatoryWorkload: number;
  mandatoryCompletionPercent: number;
  auditCompletionPercent: number;
  initialSecondReviewCases: number;
}

export interface ReviewerRecord {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  aiReviewerProfile?: {
    identityVerified: boolean;
    affiliation: string;
    reviewerRole: string;
    qualificationStatus: string;
    qualificationEvidenceReference?: string | null;
    verificationAuthority?: string | null;
    status: string;
  } | null;
}
