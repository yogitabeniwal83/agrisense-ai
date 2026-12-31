import { ConfigService } from '@nestjs/config';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ReviewManifestService } from '../src/modules/ai-governance-disease-reviews/review-manifest.service';

describe('ReviewManifestService image security', () => {
  it('verifies the frozen case, package, audit, reviewer, and completion-policy artifacts', async () => {
    const root = resolve(__dirname, '../../..');
    const service = new ReviewManifestService(
      new ConfigService({
        aiGovernance: {
          caseManifestPath: resolve(
            root,
            'apps/ai-service/training/field-development/prompt-008k/review-manifest.json',
          ),
          packageManifestPath: resolve(
            root,
            'apps/ai-service/training/field-development/prompt-008l/review-package-manifest.json',
          ),
          prompt008kFreezePath: resolve(
            root,
            'apps/ai-service/training/field-development/prompt-008k/freeze.json',
          ),
          prompt008lFreezePath: resolve(
            root,
            'apps/ai-service/training/field-development/prompt-008l/freeze.json',
          ),
          auditSamplePath: resolve(
            root,
            'apps/ai-service/training/field-development/prompt-008l/audit-sample.json',
          ),
          completionPolicyPath: resolve(
            root,
            'apps/ai-service/training/field-development/prompt-008l/completion-policy.json',
          ),
          reviewerPolicyPath: resolve(
            root,
            'apps/ai-service/training/field-development/prompt-008l/reviewer-policy.json',
          ),
        },
      }),
    );

    await service.onModuleInit();
    const packageFile = resolve(
      root,
      'apps/ai-service/training/field-development/prompt-008l/review-package-manifest.json',
    );
    if (!existsSync(packageFile)) {
      await expect(service.counts()).rejects.toMatchObject({ status: 503 });
      return;
    }

    await expect(service.counts()).resolves.toMatchObject({ total: 780, mandatory: 501, audit: 9 });
  });

  it('rejects path traversal before filesystem access', async () => {
    const service = new ReviewManifestService(
      new ConfigService({ aiGovernance: { datasetRoots: { PROMPT_008D_POTATO_429: 'C:\\safe' } } }),
    );
    jest.spyOn(service, 'get').mockResolvedValue({
      sampleId: 'case-1',
      crop: 'POTATO',
      benchmark: 'PROMPT_008D_POTATO_429',
      assetReference: '../secret.txt',
      predictionArtifactReference: '',
      originalGroundTruthClass: '',
      predictedClass: '',
      rawGlobalPredictedClass: '',
      confidence: 0,
      confidenceBucket: '',
      correct: false,
      lowConfidence: false,
      highConfidenceError: false,
      rawCropMismatch: false,
      errorCategories: [],
      severity: 'HIGH',
      reviewPriority: 'P0',
    });

    await expect(service.resolveImage('case-1')).rejects.toMatchObject({ status: 400 });
  });

  it('returns a clear unavailable error for a missing approved image', async () => {
    const service = new ReviewManifestService(
      new ConfigService({
        aiGovernance: { datasetRoots: { PROMPT_008D_POTATO_429: 'C:\\missing-root' } },
      }),
    );
    jest.spyOn(service, 'get').mockResolvedValue({
      sampleId: 'case-1',
      crop: 'POTATO',
      benchmark: 'PROMPT_008D_POTATO_429',
      assetReference: 'Healthy/missing.jpg',
      predictionArtifactReference: '',
      originalGroundTruthClass: '',
      predictedClass: '',
      rawGlobalPredictedClass: '',
      confidence: 0,
      confidenceBucket: '',
      correct: false,
      lowConfidence: false,
      highConfidenceError: false,
      rawCropMismatch: false,
      errorCategories: [],
      severity: 'HIGH',
      reviewPriority: 'P0',
    });

    await expect(service.resolveImage('case-1')).rejects.toMatchObject({ status: 404 });
  });
});
