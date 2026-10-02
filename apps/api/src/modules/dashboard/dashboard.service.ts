import { Injectable } from '@nestjs/common';
import { CropCycleStatus, FarmStatus, FieldStatus } from '@prisma/client';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { decimalString, sumAreaGroups } from '../../common/utils/area';
import { PrismaService } from '../../database/prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async farmerSummary(context: AuthContext) {
    const farmWhere = { organizationId: context.organizationId, deletedAt: null };
    const fieldWhere = { organizationId: context.organizationId, deletedAt: null };
    const [
      user,
      organization,
      totalFarms,
      activeFarms,
      farmArea,
      totalFields,
      activeFields,
      fieldArea,
      recentFarms,
      cropCounts,
      cultivatedArea,
      recentCrops,
    ] = await this.prisma.$transaction([
      this.prisma.user.findUniqueOrThrow({
        where: { id: context.userId },
        select: {
          firstName: true,
          lastName: true,
          phone: true,
          farmerProfile: { select: { state: true, district: true, preferredLanguage: true } },
        },
      }),
      this.prisma.organization.findUniqueOrThrow({
        where: { id: context.organizationId },
        select: { id: true, name: true },
      }),
      this.prisma.farm.count({ where: farmWhere }),
      this.prisma.farm.count({ where: { ...farmWhere, status: FarmStatus.ACTIVE } }),
      this.prisma.farm.groupBy({
        by: ['areaUnit'],
        orderBy: { areaUnit: 'asc' },
        where: { ...farmWhere, status: FarmStatus.ACTIVE },
        _sum: { totalArea: true },
      }),
      this.prisma.field.count({ where: fieldWhere }),
      this.prisma.field.count({ where: { ...fieldWhere, status: FieldStatus.ACTIVE } }),
      this.prisma.field.groupBy({
        by: ['areaUnit'],
        orderBy: { areaUnit: 'asc' },
        where: { ...fieldWhere, status: FieldStatus.ACTIVE },
        _sum: { area: true },
      }),
      this.prisma.farm.findMany({
        where: farmWhere,
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          name: true,
          state: true,
          district: true,
          totalArea: true,
          areaUnit: true,
          status: true,
          createdAt: true,
          _count: { select: { fields: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.cropCycle.groupBy({
        by: ['status'],
        orderBy: { status: 'asc' },
        where: {
          organizationId: context.organizationId,
          status: { not: CropCycleStatus.ARCHIVED },
          deletedAt: null,
        },
        _count: true,
      }),
      this.prisma.cropCycle.groupBy({
        by: ['areaUnit'],
        orderBy: { areaUnit: 'asc' },
        where: {
          organizationId: context.organizationId,
          status: CropCycleStatus.ACTIVE,
          deletedAt: null,
        },
        _sum: { cultivationArea: true },
      }),
      this.prisma.cropCycle.findMany({
        where: {
          organizationId: context.organizationId,
          status: { not: CropCycleStatus.ARCHIVED },
          deletedAt: null,
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          name: true,
          status: true,
          season: true,
          seasonYear: true,
          sowingDate: true,
          expectedHarvestDate: true,
          actualHarvestDate: true,
          cultivationArea: true,
          areaUnit: true,
          updatedAt: true,
          crop: { select: { id: true, name: true } },
          field: { select: { id: true, name: true } },
          farm: { select: { id: true, name: true } },
          currentStageDefinition: { select: { id: true, name: true, sequence: true } },
        },
      }),
    ]);
    const cropCountsByStatus = new Map(cropCounts.map(({ status, _count }) => [status, _count]));
    return {
      farmer: {
        firstName: user.firstName,
        profileCompleted: Boolean(
          user.firstName &&
          user.lastName &&
          user.phone &&
          user.farmerProfile?.state &&
          user.farmerProfile.district &&
          user.farmerProfile.preferredLanguage,
        ),
      },
      organization,
      farms: {
        total: totalFarms,
        active: activeFarms,
        totalAreaAcres: decimalString(sumAreaGroups(farmArea)),
      },
      fields: {
        total: totalFields,
        active: activeFields,
        allocatedAreaAcres: decimalString(sumAreaGroups(fieldArea)),
      },
      crops: {
        active: cropCountsByStatus.get(CropCycleStatus.ACTIVE) ?? 0,
        planned: cropCountsByStatus.get(CropCycleStatus.PLANNED) ?? 0,
        harvested: cropCountsByStatus.get(CropCycleStatus.HARVESTED) ?? 0,
        failed: cropCountsByStatus.get(CropCycleStatus.FAILED) ?? 0,
        cancelled: cropCountsByStatus.get(CropCycleStatus.CANCELLED) ?? 0,
        cultivatedAreaAcres: decimalString(sumAreaGroups(cultivatedArea)),
      },
      recentFarms,
      recentCrops,
    };
  }
}
