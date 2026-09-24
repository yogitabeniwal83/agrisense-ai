import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FarmsController } from './farms.controller';
import { FarmsRepository } from './farms.repository';
import { FarmsService } from './farms.service';

@Module({
  imports: [AuditModule],
  controllers: [FarmsController],
  providers: [FarmsRepository, FarmsService],
  exports: [FarmsService, FarmsRepository],
})
export class FarmsModule {}
