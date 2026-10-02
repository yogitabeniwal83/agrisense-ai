import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { CropActivitiesController } from './crop-activities.controller';
import { CropActivitiesService } from './crop-activities.service';

@Module({
  imports: [AuditModule],
  controllers: [CropActivitiesController],
  providers: [CropActivitiesService],
})
export class CropActivitiesModule {}
