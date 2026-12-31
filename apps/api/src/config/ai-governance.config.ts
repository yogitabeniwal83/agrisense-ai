import { registerAs } from '@nestjs/config';
import { basename, isAbsolute, resolve } from 'node:path';

const workspaceRoot =
  basename(process.cwd()).toLowerCase() === 'api' ? resolve(process.cwd(), '../..') : process.cwd();

function workspacePath(value: string | undefined, fallback: string) {
  const candidate = value?.trim() || fallback;
  return isAbsolute(candidate) ? candidate : resolve(workspaceRoot, candidate);
}

export default registerAs('aiGovernance', () => ({
  caseManifestPath: workspacePath(
    process.env.AI_REVIEW_CASE_MANIFEST_PATH,
    'apps/ai-service/training/field-development/prompt-008k/review-manifest.json',
  ),
  packageManifestPath: workspacePath(
    process.env.AI_REVIEW_PACKAGE_MANIFEST_PATH,
    'apps/ai-service/training/field-development/prompt-008l/review-package-manifest.json',
  ),
  prompt008kFreezePath: workspacePath(
    process.env.AI_REVIEW_008K_FREEZE_PATH,
    'apps/ai-service/training/field-development/prompt-008k/freeze.json',
  ),
  prompt008lFreezePath: workspacePath(
    process.env.AI_REVIEW_008L_FREEZE_PATH,
    'apps/ai-service/training/field-development/prompt-008l/freeze.json',
  ),
  auditSamplePath: workspacePath(
    process.env.AI_REVIEW_AUDIT_SAMPLE_PATH,
    'apps/ai-service/training/field-development/prompt-008l/audit-sample.json',
  ),
  reviewerPolicyPath: workspacePath(
    process.env.AI_REVIEW_REVIEWER_POLICY_PATH,
    'apps/ai-service/training/field-development/prompt-008l/reviewer-policy.json',
  ),
  completionPolicyPath: workspacePath(
    process.env.AI_REVIEW_COMPLETION_POLICY_PATH,
    'apps/ai-service/training/field-development/prompt-008l/completion-policy.json',
  ),
  datasetRoots: {
    PROMPT_008D_POTATO_429: workspacePath(
      process.env.AI_REVIEW_POTATO_DATASET_ROOT,
      'apps/ai-service/datasets/field-validation/potato-local-v2/Local',
    ),
    PROMPT_008F_TOMATO_351: workspacePath(
      process.env.AI_REVIEW_TOMATO_DATASET_ROOT,
      'apps/ai-service/datasets/field-validation/tomato-pakistan-mendeley-v2/extracted/Tomato Dataset/Dataset (raw)',
    ),
  },
  allowSyntheticTestEvidence:
    process.env.NODE_ENV === 'test' &&
    process.env.AI_REVIEW_ALLOW_SYNTHETIC_TEST_EVIDENCE === 'true',
}));
