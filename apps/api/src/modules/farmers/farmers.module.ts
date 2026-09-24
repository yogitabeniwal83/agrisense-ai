import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FarmersController } from './farmers.controller';
import { FarmersRepository } from './farmers.repository';
import { FarmersService } from './farmers.service';

@Module({
  imports: [AuditModule],
  controllers: [FarmersController],
  providers: [FarmersRepository, FarmersService],
  exports: [FarmersService],
})
export class FarmersModule {}
