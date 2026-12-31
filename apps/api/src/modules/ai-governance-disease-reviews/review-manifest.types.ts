export interface FrozenReviewCase {
  sampleId: string;
  crop: 'POTATO' | 'TOMATO';
  benchmark: 'PROMPT_008D_POTATO_429' | 'PROMPT_008F_TOMATO_351';
  assetReference: string;
  predictionArtifactReference: string;
  originalGroundTruthClass: string;
  predictedClass: string;
  rawGlobalPredictedClass: string;
  confidence: number;
  confidenceBucket: string;
  correct: boolean;
  lowConfidence: boolean;
  highConfidenceError: boolean;
  rawCropMismatch: boolean;
  errorCategories: string[];
  severity: string;
  reviewPriority: string;
}

export interface ReviewPackageCase {
  caseId: string;
  phase1Blinded: {
    assetReference: string;
    crop: 'POTATO' | 'TOMATO';
    benchmark: FrozenReviewCase['benchmark'];
    modelPredictionHidden: true;
    modelConfidenceHidden: true;
    groundTruthHidden: true;
  };
  phase2ModelComparison: {
    originalGroundTruthClass: string;
    predictedClass: string;
    confidence: number;
    priority: string;
    severity: string;
    errorCategories: string[];
  };
  caseEvidenceHash: string;
  mandatory: boolean;
  auditSample: boolean;
  machineRiskSecondReviewRequired: boolean;
  status: string;
}

export interface ReviewCaseFilters {
  crop?: string;
  priority?: string;
  severity?: string;
  mandatoryOnly?: boolean;
  tomatoHealthy?: boolean;
  potatoRegression?: boolean;
  crossCrop?: boolean;
  search?: string;
}
