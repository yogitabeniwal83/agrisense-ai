import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FieldsController } from './fields.controller';
import { FieldsRepository } from './fields.repository';
import { FieldsService } from './fields.service';

@Module({
  imports: [AuditModule],
  controllers: [FieldsController],
  providers: [FieldsRepository, FieldsService],
  exports: [FieldsService],
})
export class FieldsModule {}
