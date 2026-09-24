import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';

@Injectable()
export class FieldsRepository {
  constructor(readonly prisma: PrismaService) {}

  findScoped(organizationId: string, id: string, tx: Prisma.TransactionClient = this.prisma) {
    return tx.field.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        farm: { select: { id: true, name: true, totalArea: true, areaUnit: true, status: true } },
      },
    });
  }
}
