import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';

export interface AuditEvent {
  action: string;
  entityType: string;
  entityId?: string;
  organizationId?: string;
  actorUserId?: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(event: AuditEvent): Promise<void> {
    try {
      await this.prisma.auditLog.create({ data: event });
    } catch (error) {
      this.logger.warn(`Could not record audit event ${event.action}: ${String(error)}`);
    }
  }
}
