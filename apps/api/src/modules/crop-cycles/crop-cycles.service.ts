import { HttpStatus, Injectable } from '@nestjs/common';
import { CropCycleStatus, CropStatus, FarmStatus, FieldStatus, Prisma } from '@prisma/client';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { toAcres, withSerializableRetry } from '../../common/utils/area';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type {
  CreateCropCycleDto,
  CropCycleQueryDto,
  FailCropCycleDto,
  HarvestCropCycleDto,
  UpdateCropCycleDto,
} from './dto/crop-cycle.dto';

const openStatuses: CropCycleStatus[] = [CropCycleStatus.PLANNED, CropCycleStatus.ACTIVE];
const transitions: Record<CropCycleStatus, CropCycleStatus[]> = {
  PLANNED: [CropCycleStatus.ACTIVE, CropCycleStatus.CANCELLED],
  ACTIVE: [CropCycleStatus.HARVESTED, CropCycleStatus.FAILED],
  HARVESTED: [CropCycleStatus.ARCHIVED],
  FAILED: [CropCycleStatus.ARCHIVED],
  CANCELLED: [CropCycleStatus.ARCHIVED],
  ARCHIVED: [],
};

const detailInclude = {
  farm: { select: { id: true, name: true } },
  field: { select: { id: true, name: true, area: true, areaUnit: true } },
  crop: { select: { id: true, code: true, name: true, category: true } },
  cropVariety: { select: { id: true, code: true, name: true } },
  currentStageDefinition: true,
  _count: { select: { stageHistory: true, activities: { where: { deletedAt: null } } } },
} satisfies Prisma.CropCycleInclude;

@Injectable()
export class CropCyclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(context: AuthContext, fieldId: string, dto: CreateCropCycleDto) {
    this.validateDates(dto.sowingDate, dto.expectedHarvestDate);
    this.positive(dto.cultivationArea, 'CROP_AREA_INVALID');
    this.validateYieldUnit(dto.expectedYield, dto.expectedYieldUnit);
    const cycle = await withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const field = await tx.field.findFirst({
            where: { id: fieldId, organizationId: context.organizationId, deletedAt: null },
            include: { farm: true },
          });
          if (!field) this.fieldNotFound();
          if (field.status !== FieldStatus.ACTIVE || field.farm.status !== FarmStatus.ACTIVE)
            throw new ApiException(
              'Crop cycles require an active farm and field',
              'FIELD_INACTIVE',
              HttpStatus.CONFLICT,
            );
          await this.validateCrop(tx, dto.cropId, dto.cropVarietyId);
          await this.assertAllocation(tx, context.organizationId, field, {
            sowingDate: new Date(dto.sowingDate),
            expectedHarvestDate: dto.expectedHarvestDate ? new Date(dto.expectedHarvestDate) : null,
            cultivationArea: dto.cultivationArea,
            areaUnit: dto.areaUnit,
          });
          return tx.cropCycle.create({
            data: {
              organizationId: context.organizationId,
              farmId: field.farmId,
              fieldId,
              cropId: dto.cropId,
              cropVarietyId: dto.cropVarietyId,
              name: dto.name,
              season: dto.season,
              seasonYear: dto.seasonYear,
              sowingDate: new Date(dto.sowingDate),
              expectedHarvestDate: dto.expectedHarvestDate
                ? new Date(dto.expectedHarvestDate)
                : undefined,
              cultivationArea: new Prisma.Decimal(dto.cultivationArea),
              areaUnit: dto.areaUnit,
              expectedYield: dto.expectedYield ? new Prisma.Decimal(dto.expectedYield) : undefined,
              expectedYieldUnit: dto.expectedYield ? dto.expectedYieldUnit : undefined,
              notes: dto.notes,
              createdByUserId: context.userId,
            },
            include: detailInclude,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
    await this.record(context, 'CROP_CYCLE_CREATED', cycle.id);
    return cycle;
  }

  async list(
    context: AuthContext,
    query: CropCycleQueryDto,
    nested?: { farmId?: string; fieldId?: string },
  ) {
    const farmId = nested?.farmId ?? query.farmId;
    const fieldId = nested?.fieldId ?? query.fieldId;
    if (nested?.farmId) await this.requireFarm(context.organizationId, nested.farmId);
    if (nested?.fieldId) await this.requireField(context.organizationId, nested.fieldId);
    const archived = query.status === CropCycleStatus.ARCHIVED;
    const where: Prisma.CropCycleWhereInput = {
      organizationId: context.organizationId,
      farmId,
      fieldId,
      cropId: query.cropId,
      season: query.season,
      seasonYear: query.seasonYear,
      status: query.status ?? { not: CropCycleStatus.ARCHIVED },
      deletedAt: archived ? { not: null } : null,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { crop: { name: { contains: query.search, mode: 'insensitive' } } },
              { field: { name: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.cropCycle.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: detailInclude,
      }),
      this.prisma.cropCycle.count({ where }),
    ]);
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async get(context: AuthContext, cropCycleId: string) {
    const cycle = await this.prisma.cropCycle.findFirst({
      where: { id: cropCycleId, organizationId: context.organizationId, deletedAt: null },
      include: detailInclude,
    });
    if (!cycle) this.notFound();
    return cycle;
  }

  async update(context: AuthContext, cropCycleId: string, dto: UpdateCropCycleDto) {
    const cycle = await withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const existing = await this.scoped(tx, context.organizationId, cropCycleId);
          if (!existing) this.notFound();
          if (!openStatuses.includes(existing.status))
            throw new ApiException(
              'Only planned or active crop cycles can be edited',
              'CROP_CYCLE_NOT_EDITABLE',
              HttpStatus.CONFLICT,
            );
          const sowingDate = dto.sowingDate ? new Date(dto.sowingDate) : existing.sowingDate;
          const expectedHarvestDate =
            dto.expectedHarvestDate === undefined
              ? existing.expectedHarvestDate
              : new Date(dto.expectedHarvestDate);
          this.validateDates(sowingDate, expectedHarvestDate ?? undefined);
          if (dto.cultivationArea) this.positive(dto.cultivationArea, 'CROP_AREA_INVALID');
          if (dto.expectedYield !== undefined)
            this.validateYieldUnit(
              dto.expectedYield,
              dto.expectedYieldUnit ?? existing.expectedYieldUnit,
            );
          if (dto.cropVarietyId) await this.validateCrop(tx, existing.cropId, dto.cropVarietyId);
          await this.assertAllocation(
            tx,
            context.organizationId,
            existing.field,
            {
              sowingDate,
              expectedHarvestDate,
              cultivationArea: dto.cultivationArea ?? existing.cultivationArea,
              areaUnit: dto.areaUnit ?? existing.areaUnit,
            },
            cropCycleId,
          );
          return tx.cropCycle.update({
            where: { id: cropCycleId },
            data: {
              ...dto,
              sowingDate: dto.sowingDate ? sowingDate : undefined,
              expectedHarvestDate: dto.expectedHarvestDate
                ? new Date(dto.expectedHarvestDate)
                : undefined,
              cultivationArea: dto.cultivationArea
                ? new Prisma.Decimal(dto.cultivationArea)
                : undefined,
              expectedYield: dto.expectedYield ? new Prisma.Decimal(dto.expectedYield) : undefined,
            },
            include: detailInclude,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
    await this.record(context, 'CROP_CYCLE_UPDATED', cropCycleId, {
      changedFields: Object.keys(dto),
    });
    return cycle;
  }

  start(context: AuthContext, cropCycleId: string) {
    return this.transition(context, cropCycleId, CropCycleStatus.ACTIVE, 'CROP_CYCLE_STARTED');
  }

  async harvest(context: AuthContext, cropCycleId: string, dto: HarvestCropCycleDto) {
    const date = new Date(dto.actualHarvestDate);
    return withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const existing = await this.scoped(tx, context.organizationId, cropCycleId);
          if (!existing) this.notFound();
          this.assertTransition(existing.status, CropCycleStatus.HARVESTED);
          if (date < existing.sowingDate)
            throw new ApiException(
              'Actual harvest date cannot be before sowing date',
              'CROP_DATE_INVALID',
              HttpStatus.BAD_REQUEST,
            );

          const harvestStage = await tx.cropStageDefinition.findFirst({
            where: {
              cropId: existing.cropId,
              status: CropStatus.ACTIVE,
              isHarvestStage: true,
            },
            orderBy: { sequence: 'asc' },
          });
          if (!harvestStage)
            throw new ApiException(
              'No active harvest stage is configured for this crop',
              'CROP_HARVEST_STAGE_NOT_CONFIGURED',
              HttpStatus.CONFLICT,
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
          if (currentHistory && date < currentHistory.startedAt)
            throw new ApiException(
              'Actual harvest date cannot be before the current stage start',
              'CROP_HARVEST_DATE_INVALID',
              HttpStatus.BAD_REQUEST,
            );

          const existingHarvestHistory = await tx.cropCycleStage.findFirst({
            where: {
              cropCycleId,
              organizationId: context.organizationId,
              stageDefinitionId: harvestStage.id,
            },
            orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }],
            select: { id: true },
          });
          await tx.cropCycleStage.updateMany({
            where: { cropCycleId, organizationId: context.organizationId, endedAt: null },
            data: { endedAt: date },
          });
          if (!existingHarvestHistory) {
            const harvestHistory = await tx.cropCycleStage.create({
              data: {
                organizationId: context.organizationId,
                cropCycleId,
                stageDefinitionId: harvestStage.id,
                startedAt: date,
                recordedByUserId: context.userId,
              },
            });
            await tx.auditLog.create({
              data: {
                action: 'CROP_STAGE_CHANGED',
                entityType: 'CropCycleStage',
                entityId: harvestHistory.id,
                organizationId: context.organizationId,
                actorUserId: context.userId,
                metadata: { cropCycleId, stageDefinitionId: harvestStage.id },
              },
            });
          }
          const updated = await tx.cropCycle.update({
            where: { id: cropCycleId },
            data: {
              status: CropCycleStatus.HARVESTED,
              actualHarvestDate: date,
              actualYield: dto.actualYield ? new Prisma.Decimal(dto.actualYield) : undefined,
              actualYieldUnit: dto.actualYieldUnit,
              notes: dto.notes ?? existing.notes,
              currentStageDefinitionId: harvestStage.id,
            },
            include: detailInclude,
          });
          await this.transactionAudit(tx, context, 'CROP_CYCLE_HARVESTED', cropCycleId);
          return updated;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  async fail(context: AuthContext, cropCycleId: string, dto: FailCropCycleDto) {
    const failedAt = new Date(dto.date);
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.scoped(tx, context.organizationId, cropCycleId);
      if (!existing) this.notFound();
      this.assertTransition(existing.status, CropCycleStatus.FAILED);
      if (failedAt < existing.sowingDate)
        throw new ApiException(
          'Failure date cannot be before sowing date',
          'CROP_DATE_INVALID',
          HttpStatus.BAD_REQUEST,
        );
      await tx.cropCycleStage.updateMany({
        where: { cropCycleId, organizationId: context.organizationId, endedAt: null },
        data: { endedAt: failedAt },
      });
      const updated = await tx.cropCycle.update({
        where: { id: cropCycleId },
        data: {
          status: CropCycleStatus.FAILED,
          failureReason: dto.reason,
          failureNotes: dto.notes,
          failedAt,
        },
        include: detailInclude,
      });
      await this.transactionAudit(tx, context, 'CROP_CYCLE_FAILED', cropCycleId);
      return updated;
    });
  }

  cancel(context: AuthContext, cropCycleId: string) {
    return this.transition(context, cropCycleId, CropCycleStatus.CANCELLED, 'CROP_CYCLE_CANCELLED');
  }

  async archive(context: AuthContext, cropCycleId: string) {
    await this.prisma.$transaction(async (tx) => {
      const existing = await this.scoped(tx, context.organizationId, cropCycleId);
      if (!existing) this.notFound();
      this.assertTransition(existing.status, CropCycleStatus.ARCHIVED);
      await tx.cropCycle.update({
        where: { id: cropCycleId },
        data: { status: CropCycleStatus.ARCHIVED, deletedAt: new Date() },
      });
      await this.transactionAudit(tx, context, 'CROP_CYCLE_ARCHIVED', cropCycleId);
    });
  }

  private async transition(
    context: AuthContext,
    cropCycleId: string,
    next: CropCycleStatus,
    action: string,
  ) {
    return withSerializableRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const existing = await this.scoped(tx, context.organizationId, cropCycleId);
          if (!existing) this.notFound();

          const idempotentStart =
            next === CropCycleStatus.ACTIVE && existing.status === CropCycleStatus.ACTIVE;
          if (!idempotentStart) this.assertTransition(existing.status, next);

          let currentStageDefinitionId = existing.currentStageDefinitionId;
          if (next === CropCycleStatus.ACTIVE && !currentStageDefinitionId) {
            const latestHistory = await tx.cropCycleStage.findFirst({
              where: { cropCycleId, organizationId: context.organizationId },
              orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }],
              select: { stageDefinitionId: true },
            });
            currentStageDefinitionId = latestHistory?.stageDefinitionId ?? null;

            if (!currentStageDefinitionId) {
              const firstStage = await tx.cropStageDefinition.findFirst({
                where: { cropId: existing.cropId, status: CropStatus.ACTIVE },
                orderBy: { sequence: 'asc' },
              });
              if (firstStage) {
                currentStageDefinitionId = firstStage.id;
                const startedAt =
                  existing.sowingDate > new Date() ? existing.sowingDate : new Date();
                await tx.cropCycleStage.create({
                  data: {
                    organizationId: context.organizationId,
                    cropCycleId,
                    stageDefinitionId: firstStage.id,
                    startedAt,
                    recordedByUserId: context.userId,
                  },
                });
              }
            }
          }

          const updated = await tx.cropCycle.update({
            where: { id: cropCycleId },
            data: { status: next, currentStageDefinitionId },
            include: detailInclude,
          });
          if (!idempotentStart) await this.transactionAudit(tx, context, action, cropCycleId);
          return updated;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  private assertTransition(current: CropCycleStatus, next: CropCycleStatus) {
    if (!transitions[current].includes(next))
      throw new ApiException(
        `Crop cycle cannot transition from ${current} to ${next}`,
        'CROP_CYCLE_TRANSITION_INVALID',
        HttpStatus.CONFLICT,
      );
  }

  private async validateCrop(tx: Prisma.TransactionClient, cropId: string, cropVarietyId?: string) {
    if (
      !(await tx.crop.findFirst({
        where: { id: cropId, status: CropStatus.ACTIVE, deletedAt: null },
        select: { id: true },
      }))
    )
      throw new ApiException('Crop not found', 'CROP_NOT_FOUND', HttpStatus.NOT_FOUND);
    if (
      cropVarietyId &&
      !(await tx.cropVariety.findFirst({
        where: {
          id: cropVarietyId,
          cropId,
          status: CropStatus.ACTIVE,
          deletedAt: null,
        },
        select: { id: true },
      }))
    )
      throw new ApiException(
        'Crop variety does not belong to the selected crop',
        'CROP_VARIETY_INVALID',
        HttpStatus.BAD_REQUEST,
      );
  }

  private async assertAllocation(
    tx: Prisma.TransactionClient,
    organizationId: string,
    field: { id: string; area: Prisma.Decimal; areaUnit: import('@prisma/client').AreaUnit },
    candidate: {
      sowingDate: Date;
      expectedHarvestDate: Date | null;
      cultivationArea: Prisma.Decimal.Value;
      areaUnit: import('@prisma/client').AreaUnit;
    },
    excludeId?: string,
  ) {
    const overlapping = await tx.cropCycle.findMany({
      where: {
        organizationId,
        fieldId: field.id,
        deletedAt: null,
        status: { in: openStatuses },
        id: excludeId ? { not: excludeId } : undefined,
        sowingDate: candidate.expectedHarvestDate
          ? { lte: candidate.expectedHarvestDate }
          : undefined,
        OR: [
          { actualHarvestDate: { gte: candidate.sowingDate } },
          {
            actualHarvestDate: null,
            expectedHarvestDate: { gte: candidate.sowingDate },
          },
          { actualHarvestDate: null, expectedHarvestDate: null },
        ],
      },
      select: { cultivationArea: true, areaUnit: true },
    });
    const allocated = overlapping.reduce(
      (sum, item) => sum.add(toAcres(item.cultivationArea, item.areaUnit)),
      new Prisma.Decimal(0),
    );
    const requested = toAcres(candidate.cultivationArea, candidate.areaUnit);
    if (allocated.add(requested).gt(toAcres(field.area, field.areaUnit)))
      throw new ApiException(
        'Overlapping crop cultivation area exceeds the field area',
        'CROP_AREA_EXCEEDS_FIELD',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
  }

  private validateDates(sowing: string | Date, expected?: string | Date | null) {
    const sowingDate = new Date(sowing);
    if (expected && new Date(expected) < sowingDate)
      throw new ApiException(
        'Expected harvest date cannot be before sowing date',
        'CROP_DATE_INVALID',
        HttpStatus.BAD_REQUEST,
      );
  }

  private positive(value: Prisma.Decimal.Value, code: string) {
    if (!new Prisma.Decimal(value).gt(0))
      throw new ApiException('Value must be greater than zero', code, HttpStatus.BAD_REQUEST);
  }

  private validateYieldUnit(value?: Prisma.Decimal.Value | null, unit?: string | null) {
    if (value !== undefined && value !== null && !unit?.trim())
      throw new ApiException(
        'Yield unit is required when expected yield is provided',
        'EXPECTED_YIELD_UNIT_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
  }

  private scoped(tx: Prisma.TransactionClient, organizationId: string, cropCycleId: string) {
    return tx.cropCycle.findFirst({
      where: { id: cropCycleId, organizationId, deletedAt: null },
      include: { field: true },
    });
  }

  private async requireFarm(organizationId: string, farmId: string) {
    if (
      !(await this.prisma.farm.findFirst({
        where: { id: farmId, organizationId, deletedAt: null },
        select: { id: true },
      }))
    )
      throw new ApiException('Farm not found', 'FARM_NOT_FOUND', HttpStatus.NOT_FOUND);
  }

  private async requireField(organizationId: string, fieldId: string) {
    if (
      !(await this.prisma.field.findFirst({
        where: { id: fieldId, organizationId, deletedAt: null },
        select: { id: true },
      }))
    )
      this.fieldNotFound();
  }

  private fieldNotFound(): never {
    throw new ApiException('Field not found', 'FIELD_NOT_FOUND', HttpStatus.NOT_FOUND);
  }

  private notFound(): never {
    throw new ApiException('Crop cycle not found', 'CROP_CYCLE_NOT_FOUND', HttpStatus.NOT_FOUND);
  }

  private record(
    context: AuthContext,
    action: string,
    entityId: string,
    metadata?: Prisma.InputJsonValue,
  ) {
    return this.audit.record({
      action,
      entityType: 'CropCycle',
      entityId,
      organizationId: context.organizationId,
      actorUserId: context.userId,
      metadata,
    });
  }

  private transactionAudit(
    tx: Prisma.TransactionClient,
    context: AuthContext,
    action: string,
    entityId: string,
  ) {
    return tx.auditLog.create({
      data: {
        action,
        entityType: 'CropCycle',
        entityId,
        organizationId: context.organizationId,
        actorUserId: context.userId,
      },
    });
  }
}
