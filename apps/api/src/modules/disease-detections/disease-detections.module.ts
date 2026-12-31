import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DiseaseAiClient } from './disease-ai.client';
import { DiseaseDetectionsController } from './disease-detections.controller';
import { DiseaseDetectionsService } from './disease-detections.service';
import { DiseaseImageStorageService } from './storage/disease-image-storage.service';

@Module({
  imports: [AuditModule],
  controllers: [DiseaseDetectionsController],
  providers: [DiseaseDetectionsService, DiseaseAiClient, DiseaseImageStorageService],
  exports: [DiseaseDetectionsService],
})
export class DiseaseDetectionsModule {}
