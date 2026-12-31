import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, resolve, sep } from 'node:path';
import { ApiException } from '../../common/exceptions/api.exception';
import type {
  FrozenReviewCase,
  ReviewCaseFilters,
  ReviewPackageCase,
} from './review-manifest.types';

const EXPECTED_008K_FREEZE = 'c303c0c02a8643336d7ebbc66f81038e5c2f39ab843b9d272fe862e8581b6d55';
const EXPECTED_008L_FREEZE = '67992aa2ca08a2f02288bd9f4ab373683c0bb6081b6a4630d25b30ebfdc8bb7e';
const MACHINE_FIELDS: Array<keyof FrozenReviewCase> = [
  'sampleId',
  'benchmark',
  'assetReference',
  'predictionArtifactReference',
  'crop',
  'originalGroundTruthClass',
  'predictedClass',
  'rawGlobalPredictedClass',
  'confidence',
  'correct',
  'reviewPriority',
  'severity',
  'highConfidenceError',
  'lowConfidence',
  'rawCropMismatch',
  'errorCategories',
];

interface LoadedManifests {
  cases: FrozenReviewCase[];
  caseById: Map<string, FrozenReviewCase>;
  packageById: Map<string, ReviewPackageCase>;
}

@Injectable()
export class ReviewManifestService implements OnModuleInit {
  private manifests?: Promise<LoadedManifests>;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    // A source-only checkout has no private review package. Partial installs must fail.
    const cases = this.config.getOrThrow<string>('aiGovernance.caseManifestPath');
    const packages = this.config.getOrThrow<string>('aiGovernance.packageManifestPath');
    if (!existsSync(cases) && !existsSync(packages)) return;
    await this.load();
  }

  async list(filters: ReviewCaseFilters = {}) {
    const { cases, packageById } = await this.load();
    const search = filters.search?.trim().toLowerCase();
    return cases
      .filter((reviewCase) => {
        const packaged = packageById.get(reviewCase.sampleId)!;
        return (
          (!filters.crop || reviewCase.crop === filters.crop) &&
          (!filters.priority || reviewCase.reviewPriority === filters.priority) &&
          (!filters.severity || reviewCase.severity === filters.severity) &&
          (!filters.mandatoryOnly || packaged.mandatory) &&
          (!filters.tomatoHealthy || this.isTomatoHealthy(reviewCase)) &&
          (!filters.potatoRegression || this.isPotatoRegression(reviewCase)) &&
          (!filters.crossCrop || reviewCase.rawCropMismatch) &&
          (!search || reviewCase.sampleId.toLowerCase().includes(search))
        );
      })
      .map((reviewCase) => this.blindedSummary(reviewCase, packageById.get(reviewCase.sampleId)!));
  }

  async get(caseId: string) {
    const { caseById } = await this.load();
    const reviewCase = caseById.get(caseId);
    if (!reviewCase) {
      throw new ApiException('Review case was not found', 'AI_REVIEW_CASE_NOT_FOUND', 404);
    }
    return reviewCase;
  }

  async getBlinded(caseId: string) {
    const loaded = await this.load();
    const reviewCase = await this.get(caseId);
    return this.blindedSummary(reviewCase, loaded.packageById.get(caseId)!);
  }

  async getPhaseTwo(caseId: string) {
    const loaded = await this.load();
    await this.get(caseId);
    return loaded.packageById.get(caseId)!.phase2ModelComparison;
  }

  async caseEvidenceHash(caseId: string) {
    const reviewCase = await this.get(caseId);
    const evidence = Object.fromEntries(MACHINE_FIELDS.map((field) => [field, reviewCase[field]]));
    return canonicalSha256(evidence);
  }

  async resolveImage(caseId: string) {
    const reviewCase = await this.get(caseId);
    validateRelativeAsset(reviewCase.assetReference);
    const roots = this.config.get<Record<string, string>>('aiGovernance.datasetRoots', {});
    const configuredRoot = roots[reviewCase.benchmark];
    if (!configuredRoot) {
      throw new ApiException('The review image is unavailable', 'AI_REVIEW_IMAGE_UNAVAILABLE', 404);
    }
    try {
      const root = await realpath(configuredRoot);
      const candidate = resolve(root, reviewCase.assetReference);
      const target = await realpath(candidate);
      if (target !== root && !target.startsWith(`${root}${sep}`)) {
        throw new Error('Image resolved outside approved root');
      }
      const info = await stat(target);
      if (!info.isFile()) throw new Error('Image is not a file');
      return {
        stream: createReadStream(target),
        mimeType: mimeType(target),
        contentLength: info.size,
      };
    } catch {
      throw new ApiException('The review image is unavailable', 'AI_REVIEW_IMAGE_UNAVAILABLE', 404);
    }
  }

  async counts() {
    const loaded = await this.load();
    const packaged = [...loaded.packageById.values()];
    return {
      total: loaded.cases.length,
      mandatory: packaged.filter((item) => item.mandatory).length,
      initialSecondReview: packaged.filter((item) => item.machineRiskSecondReviewRequired).length,
      audit: packaged.filter((item) => item.auditSample).length,
      tomatoHealthy: loaded.cases.filter((item) => this.isTomatoHealthy(item)).length,
      potatoRegression: loaded.cases.filter((item) => this.isPotatoRegression(item)).length,
      crossCrop: loaded.cases.filter((item) => item.rawCropMismatch).length,
    };
  }

  private async load() {
    this.manifests ??= this.readAndVerify().catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        throw new ApiException('Review evidence unavailable', 'AI_REVIEW_UNAVAILABLE', 503);
      }
      throw error;
    });
    return this.manifests;
  }

  private async readAndVerify(): Promise<LoadedManifests> {
    const casePath = this.config.getOrThrow<string>('aiGovernance.caseManifestPath');
    const packagePath = this.config.getOrThrow<string>('aiGovernance.packageManifestPath');
    const freezeKPath = this.config.getOrThrow<string>('aiGovernance.prompt008kFreezePath');
    const freezeLPath = this.config.getOrThrow<string>('aiGovernance.prompt008lFreezePath');
    const auditSamplePath = this.config.getOrThrow<string>('aiGovernance.auditSamplePath');
    const completionPolicyPath = this.config.getOrThrow<string>(
      'aiGovernance.completionPolicyPath',
    );
    const reviewerPolicyPath = this.config.getOrThrow<string>('aiGovernance.reviewerPolicyPath');

    if ((await sha256File(freezeKPath)) !== EXPECTED_008K_FREEZE) {
      throw new Error('AI_REVIEW_008K_FREEZE_MISMATCH');
    }
    if ((await sha256File(freezeLPath)) !== EXPECTED_008L_FREEZE) {
      throw new Error('AI_REVIEW_008L_FREEZE_MISMATCH');
    }
    const freezeK = JSON.parse(await readFile(freezeKPath, 'utf8')) as {
      artifacts: Record<string, string>;
    };
    const freezeL = JSON.parse(await readFile(freezeLPath, 'utf8')) as {
      frozenWorkflowArtifacts: Record<string, string>;
    };
    if ((await sha256File(casePath)) !== freezeK.artifacts['review-manifest.json']) {
      throw new Error('AI_REVIEW_CASE_MANIFEST_MISMATCH');
    }
    if (
      (await sha256File(packagePath)) !==
      freezeL.frozenWorkflowArtifacts['review-package-manifest.json']
    ) {
      throw new Error('AI_REVIEW_PACKAGE_MANIFEST_MISMATCH');
    }
    if (
      (await sha256File(auditSamplePath)) !== freezeL.frozenWorkflowArtifacts['audit-sample.json']
    ) {
      throw new Error('AI_REVIEW_AUDIT_SAMPLE_MISMATCH');
    }
    if (
      (await sha256File(completionPolicyPath)) !==
      freezeL.frozenWorkflowArtifacts['completion-policy.json']
    ) {
      throw new Error('AI_REVIEW_COMPLETION_POLICY_MISMATCH');
    }
    if (
      (await sha256File(reviewerPolicyPath)) !==
      freezeL.frozenWorkflowArtifacts['reviewer-policy.json']
    ) {
      throw new Error('AI_REVIEW_REVIEWER_POLICY_MISMATCH');
    }

    const caseManifest = JSON.parse(await readFile(casePath, 'utf8')) as {
      cases: FrozenReviewCase[];
    };
    const packageManifest = JSON.parse(await readFile(packagePath, 'utf8')) as {
      cases: ReviewPackageCase[];
    };
    const caseById = new Map(caseManifest.cases.map((item) => [item.sampleId, item]));
    const packageById = new Map(packageManifest.cases.map((item) => [item.caseId, item]));
    if (
      caseById.size !== packageById.size ||
      [...caseById.keys()].some((caseId) => !packageById.has(caseId))
    ) {
      throw new Error('AI_REVIEW_MANIFEST_CASE_SET_MISMATCH');
    }
    return { cases: caseManifest.cases, caseById, packageById };
  }

  private blindedSummary(reviewCase: FrozenReviewCase, packaged: ReviewPackageCase) {
    return {
      caseId: reviewCase.sampleId,
      crop: reviewCase.crop,
      benchmark: reviewCase.benchmark,
      assetHandle: opaqueAssetHandle(reviewCase),
      imageUrl: `/ai-governance/disease-reviews/cases/${encodeURIComponent(reviewCase.sampleId)}/image`,
      priority: reviewCase.reviewPriority,
      severity: reviewCase.severity,
      mandatory: packaged.mandatory,
      auditSample: packaged.auditSample,
      machineRiskSecondReviewRequired: packaged.machineRiskSecondReviewRequired,
      tomatoHealthy: this.isTomatoHealthy(reviewCase),
      potatoRegression: this.isPotatoRegression(reviewCase),
      crossCrop: reviewCase.rawCropMismatch,
      modelPredictionHidden: true,
      modelConfidenceHidden: true,
      groundTruthHidden: true,
    };
  }

  private isTomatoHealthy(reviewCase: FrozenReviewCase) {
    return (
      reviewCase.crop === 'TOMATO' &&
      reviewCase.originalGroundTruthClass === 'Tomato___healthy' &&
      !reviewCase.correct
    );
  }

  private isPotatoRegression(reviewCase: FrozenReviewCase) {
    return reviewCase.errorCategories.includes('POTATO_V2_TO_V4_REGRESSION_CASE');
  }
}

function validateRelativeAsset(value: string) {
  const normalized = value.replaceAll('\\', '/');
  if (
    !normalized ||
    isAbsolute(value) ||
    normalized.startsWith('/') ||
    normalized.includes('://') ||
    normalized.split('/').includes('..')
  ) {
    throw new ApiException('Invalid review image handle', 'AI_REVIEW_IMAGE_INVALID', 400);
  }
}

function canonicalSha256(value: unknown) {
  return createHash('sha256')
    .update(JSON.stringify(sortObject(value)))
    .digest('hex');
}

function sortObject(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortObject);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, sortObject(nested)]),
    );
  }
  return value;
}

function opaqueAssetHandle(reviewCase: FrozenReviewCase) {
  return `asset-${canonicalSha256({ caseId: reviewCase.sampleId, benchmark: reviewCase.benchmark }).slice(0, 24)}`;
}

async function sha256File(path: string) {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
}

function mimeType(path: string) {
  switch (extname(path).toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    default:
      return 'image/jpeg';
  }
}
