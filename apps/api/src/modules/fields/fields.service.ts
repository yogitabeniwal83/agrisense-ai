import { HttpStatus, Injectable } from '@nestjs/common';
import { FarmStatus, FieldStatus, Prisma } from '@prisma/client';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { sumAreaGroups, toAcres, withSerializableRetry } from '../../common/utils/area';
import { AuditService } from '../audit/audit.service';
import type { CreateFieldDto, FieldQueryDto, UpdateFieldDto } from './dto/field.dto';
import { FieldsRepository } from './fields.repository';

@Injectable()
export class FieldsService {
  constructor(
    private readonly repository: FieldsRepository,
    private readonly audit: AuditService,
  ) {}

  async create(context: AuthContext, farmId: string, dto: CreateFieldDto) {
    this.validateArea(dto.area);
    this.validateCoordinates(dto.latitude, dto.longitude);
    try {
      const field = await withSerializableRetry(() =>
        this.repository.prisma.$transaction(
          async (tx) => {
            const farm = await tx.farm.findFirst({
              where: { id: farmId, organizationId: context.organizationId, deletedAt: null },
            });
            if (!farm) this.farmNotFound();
            if (farm.status !== FarmStatus.ACTIVE)
              throw new ApiException(
                'Fields can only be added to an active farm',
                'FARM_INACTIVE',
                HttpStatus.CONFLICT,
              );
            const groups = await tx.field.groupBy({
              by: ['areaUnit'],
              orderBy: { areaUnit: 'asc' },
              where: {
                farmId,
                organizationId: context.organizationId,
                status: FieldStatus.ACTIVE,
                deletedAt: null,
              },
              _sum: { area: true },
            });
            const requested = toAcres(dto.area, dto.areaUnit);
            if (sumAreaGroups(groups).add(requested).gt(toAcres(farm.totalArea, farm.areaUnit)))
              this.areaExceeded();
            return tx.field.create({
              data: {
                ...dto,
                code: dto.code?.toUpperCase(),
                area: new Prisma.Decimal(dto.area),
                latitude: dto.latitude ? new Prisma.Decimal(dto.latitude) : undefined,
                longitude: dto.longitude ? new Prisma.Decimal(dto.longitude) : undefined,
                farmId,
                organizationId: context.organizationId,
                createdByUserId: context.userId,
              },
              include: { farm: { select: { id: true, name: true } } },
            });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      );
      await this.audit.record({
        action: 'FIELD_CREATED',
        entityType: 'Field',
        entityId: field.id,
        actorUserId: context.userId,
        organizationId: context.organizationId,
      });
      return field;
    } catch (error) {
      this.mapUnique(error);
      throw error;
    }
  }

  async list(context: AuthContext, query: FieldQueryDto, nestedFarmId?: string) {
    const farmId = nestedFarmId ?? query.farmId;
    if (nestedFarmId) 
      await this.requireFarm(
       context.organizationId,
       nestedFarmId);
       
    const archived = query.status === FieldStatus.ARCHIVED;
    const where: Prisma.FieldWhereInput = {
      organizationId: context.organizationId,
      farmId,
      deletedAt: archived ? { not: null } : null,
      status: query.status ?? { not: FieldStatus.ARCHIVED },
      soilType: query.soilType,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { code: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.repository.prisma.$transaction([
      this.repository.prisma.field.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: { farm: { select: { id: true, name: true } } },
      }),
      this.repository.prisma.field.count({ where }),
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

  async get(context: AuthContext, fieldId: string) {
    const field = await this.repository.findScoped(context.organizationId, fieldId);
    if (!field) this.notFound();
    return field;
  }

  async update(context: AuthContext, fieldId: string, dto: UpdateFieldDto) {
    if (dto.area !== undefined) this.validateArea(dto.area);
    this.validateCoordinates(dto.latitude, dto.longitude);
    if (dto.status === FieldStatus.ARCHIVED)
      throw new ApiException(
        'Use the archive endpoint to archive a field',
        'FIELD_STATUS_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    try {
      const field = await withSerializableRetry(() =>
        this.repository.prisma.$transaction(
          async (tx) => {
            const existing = await this.repository.findScoped(context.organizationId, fieldId, tx);
            if (!existing) this.notFound();
            const nextStatus = dto.status ?? existing.status;
            if (nextStatus === FieldStatus.ACTIVE) {
              if (existing.farm.status !== FarmStatus.ACTIVE)
                throw new ApiException(
                  'Field cannot be activated inside an inactive farm',
                  'FARM_INACTIVE',
                  HttpStatus.CONFLICT,
                );
              const groups = await tx.field.groupBy({
                by: ['areaUnit'],
                orderBy: { areaUnit: 'asc' },
                where: {
                  farmId: existing.farmId,
                  organizationId: context.organizationId,
                  status: FieldStatus.ACTIVE,
                  deletedAt: null,
                  id: { not: fieldId },
                },
                _sum: { area: true },
              });
              const area = dto.area ?? existing.area.toString();
              const areaUnit = dto.areaUnit ?? existing.areaUnit;
              if (
                sumAreaGroups(groups)
                  .add(toAcres(area, areaUnit))
                  .gt(toAcres(existing.farm.totalArea, existing.farm.areaUnit))
              )
                this.areaExceeded();
            }
            return tx.field.update({
              where: { id: fieldId },
              data: {
                ...dto,
                code: dto.code === undefined ? undefined : dto.code?.toUpperCase(),
                area: dto.area === undefined ? undefined : new Prisma.Decimal(dto.area),
                latitude: dto.latitude === undefined ? undefined : new Prisma.Decimal(dto.latitude),
                longitude:
                  dto.longitude === undefined ? undefined : new Prisma.Decimal(dto.longitude),
              },
              include: { farm: { select: { id: true, name: true } } },
            });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      );
      await this.audit.record({
        action: 'FIELD_UPDATED',
        entityType: 'Field',
        entityId: fieldId,
        actorUserId: context.userId,
        organizationId: context.organizationId,
        metadata: { changedFields: Object.keys(dto) },
      });
      return field;
    } catch (error) {
      this.mapUnique(error);
      throw error;
    }
  }

  async archive(context: AuthContext, fieldId: string) {
    const result = await this.repository.prisma.field.updateMany({
      where: { id: fieldId, organizationId: context.organizationId, deletedAt: null },
      data: { status: FieldStatus.ARCHIVED, deletedAt: new Date() },
    });
    if (!result.count) this.notFound();
    await this.audit.record({
      action: 'FIELD_ARCHIVED',
      entityType: 'Field',
      entityId: fieldId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
    });
  }

  private async requireFarm(organizationId: string, farmId: string) {
    if (
      !(await this.repository.prisma.farm.findFirst({
        where: { id: farmId, organizationId, deletedAt: null },
        select: { id: true },
      }))
    )
      this.farmNotFound();
  }
  private validateArea(value: string) {
    if (!new Prisma.Decimal(value).gt(0))
      throw new ApiException(
        'Area must be greater than zero',
        'FIELD_AREA_INVALID',
        HttpStatus.BAD_REQUEST,
      );
  }
  private validateCoordinates(latitude?: string, longitude?: string) {
    if (
      latitude !== undefined &&
      (new Prisma.Decimal(latitude).lt(-90) || new Prisma.Decimal(latitude).gt(90))
    )
      throw new ApiException(
        'Latitude must be between -90 and 90',
        'COORDINATES_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    if (
      longitude !== undefined &&
      (new Prisma.Decimal(longitude).lt(-180) || new Prisma.Decimal(longitude).gt(180))
    )
      throw new ApiException(
        'Longitude must be between -180 and 180',
        'COORDINATES_INVALID',
        HttpStatus.BAD_REQUEST,
      );
  }
  private mapUnique(error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      throw new ApiException(
        'Field code already exists in this farm',
        'FIELD_CODE_EXISTS',
        HttpStatus.CONFLICT,
      );
  }
  private areaExceeded(): never {
    throw new ApiException(
      'Field area exceeds the farm remaining area.',
      'FIELD_AREA_EXCEEDS_FARM',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
  private farmNotFound(): never {
    throw new ApiException('Farm not found', 'FARM_NOT_FOUND', HttpStatus.NOT_FOUND);
  }
  private notFound(): never {
    throw new ApiException('Field not found', 'FIELD_NOT_FOUND', HttpStatus.NOT_FOUND);
  }
}
