import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';

@Injectable()
export class FarmsRepository {
  constructor(readonly prisma: PrismaService) {}

  findScoped(organizationId: string, id: string, tx: Prisma.TransactionClient = this.prisma) {
    return tx.farm.findFirst({ where: { id, organizationId, deletedAt: null } });
  }
}
