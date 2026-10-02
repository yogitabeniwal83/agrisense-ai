import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { CropCyclesController } from './crop-cycles.controller';
import { CropCyclesService } from './crop-cycles.service';

@Module({
  imports: [AuditModule],
  controllers: [CropCyclesController],
  providers: [CropCyclesService],
  exports: [CropCyclesService],
})
export class CropCyclesModule {}
