import { HttpStatus, Injectable } from '@nestjs/common';
import { FarmStatus, FieldStatus, Prisma } from '@prisma/client';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { ApiException } from '../../common/exceptions/api.exception';
import {
  decimalString,
  fromAcres,
  sumAreaGroups,
  toAcres,
  withSerializableRetry,
} from '../../common/utils/area';
import { AuditService } from '../audit/audit.service';
import type { CreateFarmDto, FarmQueryDto, UpdateFarmDto } from './dto/farm.dto';
import { FarmsRepository } from './farms.repository';

@Injectable()
export class FarmsService {
  constructor(
    private readonly repository: FarmsRepository,
    private readonly audit: AuditService,
  ) {}

  async create(context: AuthContext, dto: CreateFarmDto) {
    this.validateArea(dto.totalArea);
    this.validateCoordinates(dto.latitude, dto.longitude);
    try {
      const farm = await this.repository.prisma.farm.create({
        data: {
          ...dto,
          code: dto.code?.toUpperCase(),
          farmType: dto.farmType ?? 'OWNED',
          country: dto.country ?? 'India',
          organizationId: context.organizationId,
          createdByUserId: context.userId,
          totalArea: new Prisma.Decimal(dto.totalArea),
          latitude: dto.latitude ? new Prisma.Decimal(dto.latitude) : undefined,
          longitude: dto.longitude ? new Prisma.Decimal(dto.longitude) : undefined,
        },
      });
      await this.audit.record({
        action: 'FARM_CREATED',
        entityType: 'Farm',
        entityId: farm.id,
        actorUserId: context.userId,
        organizationId: context.organizationId,
      });
      return farm;
    } catch (error) {
      this.mapUnique(error, 'FARM_CODE_EXISTS', 'Farm code already exists in this organization');
      throw error;
    }
  }

  async list(context: AuthContext, query: FarmQueryDto) {
    const archived = query.status === FarmStatus.ARCHIVED;
    const where: Prisma.FarmWhereInput = {
      organizationId: context.organizationId,
      deletedAt: archived ? { not: null } : null,
      status: query.status ?? { not: FarmStatus.ARCHIVED },
      farmType: query.farmType,
      state: query.state ? { equals: query.state, mode: 'insensitive' } : undefined,
      district: query.district ? { equals: query.district, mode: 'insensitive' } : undefined,
      ...(query.search
        ? {
            OR: ['name', 'code', 'village', 'district', 'state'].map((key) => ({
              [key]: { contains: query.search, mode: 'insensitive' },
            })),
          }
        : {}),
    };
    const [items, total] = await this.repository.prisma.$transaction([
      this.repository.prisma.farm.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: { _count: { select: { fields: { where: { deletedAt: null } } } } },
      }),
      this.repository.prisma.farm.count({ where }),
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

  async get(context: AuthContext, farmId: string) {
    const farm = await this.requireFarm(context.organizationId, farmId);
    const [groups, fieldCount, activeFieldCount] = await this.repository.prisma.$transaction([
      this.repository.prisma.field.groupBy({
        by: ['areaUnit'],
        orderBy: { areaUnit: 'asc' },
        where: {
          farmId,
          organizationId: context.organizationId,
          status: FieldStatus.ACTIVE,
          deletedAt: null,
        },
        _sum: { area: true },
      }),
      this.repository.prisma.field.count({
        where: { farmId, organizationId: context.organizationId, deletedAt: null },
      }),
      this.repository.prisma.field.count({
        where: {
          farmId,
          organizationId: context.organizationId,
          status: FieldStatus.ACTIVE,
          deletedAt: null,
        },
      }),
    ]);
    const allocatedAcres = sumAreaGroups(groups);
    const totalAcres = toAcres(farm.totalArea, farm.areaUnit);
    return {
      ...farm,
      fieldCount,
      activeFieldCount,
      allocatedArea: decimalString(fromAcres(allocatedAcres, farm.areaUnit)),
      remainingArea: decimalString(
        fromAcres(Prisma.Decimal.max(totalAcres.minus(allocatedAcres), 0), farm.areaUnit),
      ),
    };
  }

  async update(context: AuthContext, farmId: string, dto: UpdateFarmDto) {
    if (dto.totalArea !== undefined) this.validateArea(dto.totalArea);
    this.validateCoordinates(dto.latitude, dto.longitude);
    if (dto.status === FarmStatus.ARCHIVED)
      throw new ApiException(
        'Use the archive endpoint to archive a farm',
        'FARM_STATUS_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    try {
      const farm = await withSerializableRetry(() =>
        this.repository.prisma.$transaction(
          async (tx) => {
            const existing = await this.repository.findScoped(context.organizationId, farmId, tx);
            if (!existing) this.notFound();
            const nextArea = new Prisma.Decimal(dto.totalArea ?? existing.totalArea);
            const nextUnit = dto.areaUnit ?? existing.areaUnit;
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
            if (sumAreaGroups(groups).gt(toAcres(nextArea, nextUnit))) {
              throw new ApiException(
                'Farm area cannot be smaller than the total active field area.',
                'FARM_AREA_BELOW_ALLOCATED_FIELDS',
                HttpStatus.UNPROCESSABLE_ENTITY,
              );
            }
            return tx.farm.update({
              where: { id: farmId },
              data: {
                ...dto,
                code: dto.code === undefined ? undefined : dto.code?.toUpperCase(),
                totalArea:
                  dto.totalArea === undefined ? undefined : new Prisma.Decimal(dto.totalArea),
                latitude: dto.latitude === undefined ? undefined : new Prisma.Decimal(dto.latitude),
                longitude:
                  dto.longitude === undefined ? undefined : new Prisma.Decimal(dto.longitude),
              },
            });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      );
      await this.audit.record({
        action: 'FARM_UPDATED',
        entityType: 'Farm',
        entityId: farmId,
        actorUserId: context.userId,
        organizationId: context.organizationId,
        metadata: { changedFields: Object.keys(dto) },
      });
      return farm;
    } catch (error) {
      this.mapUnique(error, 'FARM_CODE_EXISTS', 'Farm code already exists in this organization');
      throw error;
    }
  }

  async archive(context: AuthContext, farmId: string) {
    await withSerializableRetry(() =>
      this.repository.prisma.$transaction(
        async (tx) => {
          const farm = await this.repository.findScoped(context.organizationId, farmId, tx);
          if (!farm) this.notFound();
          const activeFields = await tx.field.count({
            where: {
              farmId,
              organizationId: context.organizationId,
              status: FieldStatus.ACTIVE,
              deletedAt: null,
            },
          });
          if (activeFields)
            throw new ApiException(
              'Archive active fields before archiving this farm.',
              'FARM_HAS_ACTIVE_FIELDS',
              HttpStatus.CONFLICT,
            );
          await tx.farm.update({
            where: { id: farmId },
            data: { status: FarmStatus.ARCHIVED, deletedAt: new Date() },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
    await this.audit.record({
      action: 'FARM_ARCHIVED',
      entityType: 'Farm',
      entityId: farmId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
    });
  }

  private requireFarm(organizationId: string, farmId: string) {
    return this.repository.findScoped(organizationId, farmId).then((farm) => {
      if (!farm) this.notFound();
      return farm;
    });
  }

  private validateArea(value: string) {
    if (!new Prisma.Decimal(value).gt(0))
      throw new ApiException(
        'Area must be greater than zero',
        'FARM_AREA_INVALID',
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

  private mapUnique(error: unknown, code: string, message: string): never | void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      throw new ApiException(message, code, HttpStatus.CONFLICT);
  }

  private notFound(): never {
    throw new ApiException('Farm not found', 'FARM_NOT_FOUND', HttpStatus.NOT_FOUND);
  }
}
