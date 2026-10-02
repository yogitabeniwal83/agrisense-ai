import { HttpStatus, Injectable } from '@nestjs/common';
import { CropCycleStatus, CropStatus, Prisma } from '@prisma/client';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { withSerializableRetry } from '../../common/utils/area';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { ChangeCropStageDto } from './dto/change-crop-stage.dto';

@Injectable()
export class CropStagesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(context: AuthContext, cropCycleId: string) {
    await this.requireCycle(context.organizationId, cropCycleId);
    return this.prisma.cropCycleStage.findMany({
      where: { cropCycleId, organizationId: context.organizationId },
      orderBy: [{ startedAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        stageDefinition: true,
        recordedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async change(context: AuthContext, cropCycleId: string, dto: ChangeCropStageDto) {
    const startedAt = new Date(dto.startedAt);
    return withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const cycle = await tx.cropCycle.findFirst({
            where: { id: cropCycleId, organizationId: context.organizationId, deletedAt: null },
            include: { currentStageDefinition: true },
          });
          if (!cycle) this.notFound();
          if (cycle.status !== CropCycleStatus.ACTIVE)
            throw new ApiException(
              'Stages can only change for an active crop cycle',
              'CROP_CYCLE_NOT_ACTIVE',
              HttpStatus.CONFLICT,
            );
          if (startedAt < cycle.sowingDate)
            throw new ApiException(
              'Stage start cannot be before the sowing date',
              'CROP_STAGE_DATE_INVALID',
              HttpStatus.BAD_REQUEST,
            );
          const currentHistory = await tx.cropCycleStage.findFirst({
            where: {
              cropCycleId,
              organizationId: context.organizationId,
              endedAt: null,
            },
            orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }],
            select: { startedAt: true },
          });
          if (currentHistory && startedAt < currentHistory.startedAt)
            throw new ApiException(
              'Stage start cannot be before the current stage start',
              'CROP_STAGE_DATE_INVALID',
              HttpStatus.BAD_REQUEST,
            );
          const nextStage = await tx.cropStageDefinition.findFirst({
            where: {
              id: dto.stageDefinitionId,
              cropId: cycle.cropId,
              status: CropStatus.ACTIVE,
            },
          });
          if (!nextStage)
            throw new ApiException(
              'Stage does not belong to the crop cycle crop',
              'CROP_STAGE_INVALID',
              HttpStatus.BAD_REQUEST,
            );
          if (cycle.currentStageDefinition) {
            const expected = await tx.cropStageDefinition.findFirst({
              where: {
                cropId: cycle.cropId,
                status: CropStatus.ACTIVE,
                sequence: { gt: cycle.currentStageDefinition.sequence },
              },
              orderBy: { sequence: 'asc' },
            });
            if (!expected || expected.id !== nextStage.id)
              throw new ApiException(
                'Crop stages must advance in sequence',
                'CROP_STAGE_PROGRESSION_INVALID',
                HttpStatus.CONFLICT,
              );
          } else {
            const first = await tx.cropStageDefinition.findFirst({
              where: { cropId: cycle.cropId, status: CropStatus.ACTIVE },
              orderBy: { sequence: 'asc' },
            });
            if (!first || first.id !== nextStage.id)
              throw new ApiException(
                'The first crop stage must be recorded first',
                'CROP_STAGE_PROGRESSION_INVALID',
                HttpStatus.CONFLICT,
              );
          }
          await tx.cropCycleStage.updateMany({
            where: { cropCycleId, organizationId: context.organizationId, endedAt: null },
            data: { endedAt: startedAt },
          });
          const history = await tx.cropCycleStage.create({
            data: {
              organizationId: context.organizationId,
              cropCycleId,
              stageDefinitionId: nextStage.id,
              startedAt,
              notes: dto.notes,
              recordedByUserId: context.userId,
            },
            include: { stageDefinition: true },
          });
          await tx.cropCycle.update({
            where: { id: cropCycleId },
            data: { currentStageDefinitionId: nextStage.id },
          });
          await tx.auditLog.create({
            data: {
              action: 'CROP_STAGE_CHANGED',
              entityType: 'CropCycleStage',
              entityId: history.id,
              organizationId: context.organizationId,
              actorUserId: context.userId,
              metadata: { cropCycleId, stageDefinitionId: nextStage.id },
            },
          });
          return history;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  private async requireCycle(organizationId: string, cropCycleId: string) {
    if (
      !(await this.prisma.cropCycle.findFirst({
        where: { id: cropCycleId, organizationId, deletedAt: null },
        select: { id: true },
      }))
    )
      this.notFound();
  }

  private notFound(): never {
    throw new ApiException('Crop cycle not found', 'CROP_CYCLE_NOT_FOUND', HttpStatus.NOT_FOUND);
  }
}
