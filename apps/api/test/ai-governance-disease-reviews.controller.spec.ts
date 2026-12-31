import { AiGovernanceDiseaseReviewsController } from '../src/modules/ai-governance-disease-reviews/ai-governance-disease-reviews.controller';
import type { AiGovernanceDiseaseReviewsService } from '../src/modules/ai-governance-disease-reviews/ai-governance-disease-reviews.service';
import { REQUIRED_PERMISSIONS_KEY } from '../src/modules/rbac/decorators/require-permissions.decorator';
import { PERMISSION_CODES } from '../src/modules/rbac/constants/rbac.constants';

describe('AiGovernanceDiseaseReviewsController authorization metadata', () => {
  const controller = new AiGovernanceDiseaseReviewsController(
    {} as AiGovernanceDiseaseReviewsService,
  );

  it('requires case-read permission for case and image access', () => {
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, controller.reviewCase)).toEqual([
      PERMISSION_CODES.AI_REVIEW_CASE_READ,
    ]);
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, controller.image)).toEqual([
      PERMISSION_CODES.AI_REVIEW_CASE_READ,
    ]);
  });

  it('separates qualification and assignment authority', () => {
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, controller.qualify)).toEqual([
      PERMISSION_CODES.AI_REVIEW_QUALIFICATION_MANAGE,
    ]);
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, controller.assign)).toEqual([
      PERMISSION_CODES.AI_REVIEW_ASSIGNMENT_MANAGE,
    ]);
  });

  it('requires independent adjudication permission', () => {
    expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, controller.adjudicate)).toEqual([
      PERMISSION_CODES.AI_REVIEW_ADJUDICATE,
    ]);
  });
});
