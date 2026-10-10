import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AccountingController } from './accounting.controller';
import { AccountingService } from './accounting.service';
import { FinancialStorageService } from './storage/financial-storage.service';

@Module({
  imports: [AuditModule],
  controllers: [AccountingController],
  providers: [AccountingService, FinancialStorageService],
  exports: [AccountingService],
})
export class AccountingModule {}
