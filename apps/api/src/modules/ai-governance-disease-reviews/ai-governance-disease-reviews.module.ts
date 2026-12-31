import { Module } from '@nestjs/common';
import { AiGovernanceDiseaseReviewsController } from './ai-governance-disease-reviews.controller';
import { AiGovernanceDiseaseReviewsService } from './ai-governance-disease-reviews.service';
import { ReviewManifestService } from './review-manifest.service';

@Module({
  controllers: [AiGovernanceDiseaseReviewsController],
  providers: [AiGovernanceDiseaseReviewsService, ReviewManifestService],
  exports: [AiGovernanceDiseaseReviewsService, ReviewManifestService],
})
export class AiGovernanceDiseaseReviewsModule {}
