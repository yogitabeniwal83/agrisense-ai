import {
  AiReviewerQualificationStatus,
  AiReviewerRole,
  AiReviewerStatus,
  AiReviewAssignmentStatus,
  AiReviewType,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const DIAGNOSES = [
  'AMBIGUOUS',
  'OTHER',
  'POTATO_EARLY_BLIGHT',
  'POTATO_HEALTHY',
  'POTATO_LATE_BLIGHT',
  'TOMATO_EARLY_BLIGHT',
  'TOMATO_HEALTHY',
  'TOMATO_LATE_BLIGHT',
  'UNABLE_TO_DETERMINE',
] as const;

export class ReviewCaseQueryDto {
  @IsOptional()
  @IsIn(['POTATO', 'TOMATO'])
  crop?: string;

  @IsOptional()
  @IsIn(['P0', 'P1', 'P2', 'P3'])
  priority?: string;

  @IsOptional()
  @IsIn(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'AUDIT'])
  severity?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  mandatoryOnly?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  tomatoHealthy?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  potatoRegression?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  crossCrop?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;

  @IsOptional()
  @IsEnum(AiReviewType)
  reviewType?: AiReviewType;

  @IsOptional()
  @IsEnum(AiReviewAssignmentStatus)
  assignmentStatus?: AiReviewAssignmentStatus;

  @IsOptional()
  @IsUUID()
  reviewerId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;
}

export class CreateReviewAssignmentDto {
  @IsString()
  @Length(1, 160)
  caseId!: string;

  @IsUUID()
  reviewerId!: string;

  @IsEnum(AiReviewType)
  reviewType!: AiReviewType;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  dueAt?: string;

  @IsOptional()
  @IsUUID()
  supersedesAssignmentId?: string;
}

export class RevokeReviewAssignmentDto {
  @IsString()
  @Length(3, 1000)
  reason!: string;
}

export class VerifyReviewerQualificationDto {
  @IsBoolean()
  identityVerified!: boolean;

  @IsString()
  @Length(2, 240)
  affiliation!: string;

  @IsEnum(AiReviewerRole)
  reviewerRole!: AiReviewerRole;

  @IsEnum(AiReviewerQualificationStatus)
  qualificationStatus!: AiReviewerQualificationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  qualificationEvidenceReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  verificationAuthority?: string;

  @IsEnum(AiReviewerStatus)
  status!: AiReviewerStatus;
}

export class SubmitPhaseOneAssessmentDto {
  @IsUUID()
  assignmentId!: string;

  @IsIn(['POTATO', 'TOMATO', 'UNABLE_TO_DETERMINE'])
  cropConfirmation!: string;

  @IsIn(DIAGNOSES)
  reviewerDiagnosis!: string;

  @IsOptional()
  @IsIn(['NONE', 'MILD', 'MODERATE', 'SEVERE', 'UNKNOWN'])
  diseaseSeverity?: string;

  @IsIn(['ADEQUATE', 'POOR', 'UNKNOWN', 'UNUSABLE'])
  visualQuality!: string;

  @IsIn(['HIGH', 'MEDIUM', 'LOW'])
  confidenceInReview!: string;

  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  ambiguityIndicators!: string[];

  @IsString()
  @Length(10, 4000)
  rationale!: string;

  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  supportingEvidence!: string[];

  @IsBoolean()
  attestation!: boolean;

  @IsOptional()
  @IsUUID()
  supersedesAssessmentId?: string;

  @IsOptional()
  @IsString()
  @Length(5, 1000)
  revisionReason?: string;

  @IsOptional()
  @IsBoolean()
  syntheticTest?: boolean;
}

export class SubmitPhaseTwoAssessmentDto {
  @IsIn(['CONFIRM_ORIGINAL', 'INCORRECT_ORIGINAL', 'QUESTION_ORIGINAL', 'UNABLE_TO_DETERMINE'])
  groundTruthAssessment!: string;

  @IsIn(['MODEL_CORRECT', 'MODEL_INCORRECT', 'MODEL_PARTIALLY_SUPPORTED', 'UNABLE_TO_DETERMINE'])
  modelAssessment!: string;

  @IsIn(['DOMAIN_SHIFT_SUSPECTED', 'IN_DOMAIN', 'OUT_OF_DOMAIN', 'UNKNOWN'])
  domainAssessment!: string;

  @IsString()
  @Length(3, 4000)
  comparisonNotes!: string;

  @IsBoolean()
  attestation!: boolean;
}

export class SubmitReviewAdjudicationDto {
  @IsString()
  @Length(1, 160)
  caseId!: string;

  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID(undefined, { each: true })
  reviewedAssessmentIds!: string[];

  @IsIn([
    'GROUND_TRUTH_SUPPORTED',
    'GROUND_TRUTH_QUESTIONED',
    'MODEL_ERROR_CONFIRMED',
    'MODEL_BEHAVIOR_ACCEPTABLE',
    'AMBIGUOUS_VISUAL_EVIDENCE',
    'OUT_OF_DOMAIN',
    'INSUFFICIENT_EVIDENCE',
    'REQUIRES_DATASET_GOVERNANCE',
  ])
  conclusion!: string;

  @IsIn(['ADEQUATE', 'LIMITED', 'INSUFFICIENT'])
  evidenceQuality!: string;

  @IsString()
  @Length(10, 4000)
  rationale!: string;

  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  supportingEvidence!: string[];

  @IsBoolean()
  attestation!: boolean;
}
