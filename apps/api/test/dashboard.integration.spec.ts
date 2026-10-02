import {
  AreaUnit,
  CropCategory,
  CropCycleStatus,
  CropSeason,
  FarmStatus,
  FieldStatus,
  OrganizationType,
} from '@prisma/client';
import type { AuthContext } from '../src/common/interfaces/auth-context.interface';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { DashboardService } from '../src/modules/dashboard/dashboard.service';

describe('Farmer dashboard database integration', () => {
  const prisma = new PrismaService();
  const dashboard = new DashboardService(prisma);
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const codeTag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const contexts: AuthContext[] = [];
  let cropId: string;

  beforeAll(async () => {
    await prisma.$connect();

    for (const label of ['a', 'b']) {
      const user = await prisma.user.create({
        data: {
          email: `dashboard-${label}-${suffix}@example.test`,
          firstName: `Dashboard ${label.toUpperCase()}`,
          lastName: 'Farmer',
          phone: `+9198${Math.floor(Math.random() * 1e8)
            .toString()
            .padStart(8, '0')}`,
          passwordHash: 'not-used-in-dashboard-tests',
        },
      });
      const organization = await prisma.organization.create({
        data: {
          name: `Dashboard Organization ${label} ${suffix}`,
          type: OrganizationType.FARMER,
          createdByUserId: user.id,
        },
      });
      const member = await prisma.organizationMember.create({
        data: { userId: user.id, organizationId: organization.id },
      });
      contexts.push({
        userId: user.id,
        organizationId: organization.id,
        memberId: member.id,
        roles: ['ORGANIZATION_OWNER'],
        permissions: [],
      });
      await prisma.farmerProfile.create({
        data: {
          userId: user.id,
          state: label === 'a' ? 'Haryana' : 'Punjab',
          district: label === 'a' ? 'Karnal' : null,
          preferredLanguage: 'ENGLISH',
        },
      });
    }

    const a = contexts[0]!;
    const activeFarms = [];
    for (let index = 1; index <= 7; index += 1) {
      activeFarms.push(
        await prisma.farm.create({
          data: {
            organizationId: a.organizationId,
            name: `Dashboard farm ${index}`,
            code: `DASH-A-${index}-${codeTag}`,
            totalArea: '20',
            areaUnit: AreaUnit.ACRE,
            state: 'Haryana',
            status: FarmStatus.ACTIVE,
            createdByUserId: a.userId,
            createdAt: new Date(`2040-01-${String(index).padStart(2, '0')}T00:00:00.000Z`),
          },
        }),
      );
    }
    await prisma.farm.create({
      data: {
        organizationId: a.organizationId,
        name: 'Dashboard inactive farm',
        code: `DASH-A-INACTIVE-${codeTag}`,
        totalArea: '4',
        areaUnit: AreaUnit.ACRE,
        state: 'Haryana',
        status: FarmStatus.INACTIVE,
        createdByUserId: a.userId,
        createdAt: new Date('2040-01-08T00:00:00.000Z'),
      },
    });
    await prisma.farm.create({
      data: {
        organizationId: a.organizationId,
        name: 'Dashboard deleted farm',
        code: `DASH-A-DELETED-${codeTag}`,
        totalArea: '100',
        areaUnit: AreaUnit.HECTARE,
        state: 'Haryana',
        status: FarmStatus.ACTIVE,
        createdByUserId: a.userId,
        createdAt: new Date('2040-01-09T00:00:00.000Z'),
        deletedAt: new Date('2040-01-10T00:00:00.000Z'),
      },
    });

    const primaryFarm = activeFarms.at(-1)!;
    const acreField = await prisma.field.create({
      data: {
        organizationId: a.organizationId,
        farmId: primaryFarm.id,
        name: 'Dashboard acre field',
        code: `DASH-A-ACRE-${codeTag}`,
        area: '1',
        areaUnit: AreaUnit.ACRE,
        status: FieldStatus.ACTIVE,
        createdByUserId: a.userId,
      },
    });
    await prisma.field.create({
      data: {
        organizationId: a.organizationId,
        farmId: primaryFarm.id,
        name: 'Dashboard hectare field',
        code: `DASH-A-HECTARE-${codeTag}`,
        area: '1',
        areaUnit: AreaUnit.HECTARE,
        status: FieldStatus.ACTIVE,
        createdByUserId: a.userId,
      },
    });
    await prisma.field.create({
      data: {
        organizationId: a.organizationId,
        farmId: primaryFarm.id,
        name: 'Dashboard inactive field',
        code: `DASH-A-INACTIVE-${codeTag}`,
        area: '4',
        areaUnit: AreaUnit.ACRE,
        status: FieldStatus.INACTIVE,
        createdByUserId: a.userId,
      },
    });
    await prisma.field.create({
      data: {
        organizationId: a.organizationId,
        farmId: primaryFarm.id,
        name: 'Dashboard deleted field',
        code: `DASH-A-DELETED-${codeTag}`,
        area: '5',
        areaUnit: AreaUnit.ACRE,
        status: FieldStatus.ACTIVE,
        createdByUserId: a.userId,
        deletedAt: new Date(),
      },
    });

    const crop = await prisma.crop.create({
      data: {
        code: `DASHBOARD_${codeTag}`,
        name: `Dashboard crop ${suffix}`,
        category: CropCategory.OTHER,
      },
    });
    cropId = crop.id;

    const cycleFixtures = [
      {
        name: 'Dashboard planned crop',
        status: CropCycleStatus.PLANNED,
        area: '9',
        unit: AreaUnit.ACRE,
      },
      {
        name: 'Dashboard active acre crop',
        status: CropCycleStatus.ACTIVE,
        area: '2',
        unit: AreaUnit.ACRE,
      },
      {
        name: 'Dashboard active hectare crop',
        status: CropCycleStatus.ACTIVE,
        area: '1',
        unit: AreaUnit.HECTARE,
      },
      {
        name: 'Dashboard harvested crop',
        status: CropCycleStatus.HARVESTED,
        area: '8',
        unit: AreaUnit.ACRE,
      },
      {
        name: 'Dashboard failed crop',
        status: CropCycleStatus.FAILED,
        area: '7',
        unit: AreaUnit.ACRE,
      },
      {
        name: 'Dashboard cancelled crop',
        status: CropCycleStatus.CANCELLED,
        area: '6',
        unit: AreaUnit.ACRE,
      },
    ];
    for (const [index, fixture] of cycleFixtures.entries()) {
      await prisma.cropCycle.create({
        data: {
          organizationId: a.organizationId,
          farmId: primaryFarm.id,
          fieldId: acreField.id,
          cropId,
          name: fixture.name,
          season: CropSeason.RABI,
          seasonYear: '2040-2041',
          sowingDate: new Date('2040-10-01T00:00:00.000Z'),
          cultivationArea: fixture.area,
          areaUnit: fixture.unit,
          status: fixture.status,
          createdByUserId: a.userId,
          updatedAt: new Date(`2040-02-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`),
        },
      });
    }
    await prisma.cropCycle.create({
      data: {
        organizationId: a.organizationId,
        farmId: primaryFarm.id,
        fieldId: acreField.id,
        cropId,
        name: 'Dashboard archived crop',
        season: CropSeason.RABI,
        seasonYear: '2040-2041',
        sowingDate: new Date('2040-10-01T00:00:00.000Z'),
        cultivationArea: '100',
        areaUnit: AreaUnit.HECTARE,
        status: CropCycleStatus.ARCHIVED,
        createdByUserId: a.userId,
        updatedAt: new Date('2040-02-07T00:00:00.000Z'),
        deletedAt: new Date('2040-02-08T00:00:00.000Z'),
      },
    });
    await prisma.cropCycle.create({
      data: {
        organizationId: a.organizationId,
        farmId: primaryFarm.id,
        fieldId: acreField.id,
        cropId,
        name: 'Dashboard soft-deleted crop',
        season: CropSeason.RABI,
        seasonYear: '2040-2041',
        sowingDate: new Date('2040-10-01T00:00:00.000Z'),
        cultivationArea: '100',
        areaUnit: AreaUnit.ACRE,
        status: CropCycleStatus.ACTIVE,
        createdByUserId: a.userId,
        updatedAt: new Date('2040-02-08T00:00:00.000Z'),
        deletedAt: new Date('2040-02-09T00:00:00.000Z'),
      },
    });

    const b = contexts[1]!;
    const otherFarm = await prisma.farm.create({
      data: {
        organizationId: b.organizationId,
        name: 'Other organization farm',
        code: `DASH-B-${codeTag}`,
        totalArea: '200',
        areaUnit: AreaUnit.HECTARE,
        state: 'Punjab',
        createdByUserId: b.userId,
        createdAt: new Date('2040-03-01T00:00:00.000Z'),
      },
    });
    const otherField = await prisma.field.create({
      data: {
        organizationId: b.organizationId,
        farmId: otherFarm.id,
        name: 'Other organization field',
        code: `DASH-B-${codeTag}`,
        area: '200',
        areaUnit: AreaUnit.HECTARE,
        createdByUserId: b.userId,
      },
    });
    await prisma.cropCycle.create({
      data: {
        organizationId: b.organizationId,
        farmId: otherFarm.id,
        fieldId: otherField.id,
        cropId,
        name: 'Other organization active crop',
        season: CropSeason.RABI,
        seasonYear: '2040-2041',
        sowingDate: new Date('2040-10-01T00:00:00.000Z'),
        cultivationArea: '200',
        areaUnit: AreaUnit.HECTARE,
        status: CropCycleStatus.ACTIVE,
        createdByUserId: b.userId,
        updatedAt: new Date('2040-03-01T00:00:00.000Z'),
      },
    });
  });

  afterAll(async () => {
    const organizationIds = contexts.map(({ organizationId }) => organizationId);
    const userIds = contexts.map(({ userId }) => userId);
    await prisma.cropActivity.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await prisma.cropCycleStage.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await prisma.cropCycle.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await prisma.field.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await prisma.farm.deleteMany({ where: { organizationId: { in: organizationIds } } });
    if (cropId) await prisma.crop.delete({ where: { id: cropId } });
    await prisma.farmerProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.organizationMember.deleteMany({
      where: { organizationId: { in: organizationIds } },
    });
    await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('returns complete tenant-scoped counts, active area and recent lists', async () => {
    const summary = await dashboard.farmerSummary(contexts[0]!);

    expect(summary.farms).toEqual({ total: 8, active: 7, totalAreaAcres: '140' });
    expect(summary.fields).toEqual({
      total: 3,
      active: 2,
      allocatedAreaAcres: '3.47105381',
    });
    expect(summary.crops).toEqual({
      planned: 1,
      active: 2,
      harvested: 1,
      failed: 1,
      cancelled: 1,
      cultivatedAreaAcres: '4.47105381',
    });

    expect(summary.recentFarms).toHaveLength(5);
    expect(summary.recentFarms.map(({ name }) => name)).toEqual([
      'Dashboard inactive farm',
      'Dashboard farm 7',
      'Dashboard farm 6',
      'Dashboard farm 5',
      'Dashboard farm 4',
    ]);
    expect(summary.recentFarms.find(({ name }) => name === 'Dashboard farm 7')?._count.fields).toBe(
      3,
    );

    expect(summary.recentCrops).toHaveLength(5);
    expect(summary.recentCrops.map(({ name }) => name)).toEqual([
      'Dashboard cancelled crop',
      'Dashboard failed crop',
      'Dashboard harvested crop',
      'Dashboard active hectare crop',
      'Dashboard active acre crop',
    ]);
    expect(summary.recentCrops[0]).not.toHaveProperty('organizationId');
    expect(summary.recentCrops[0]).toEqual(
      expect.objectContaining({
        crop: expect.objectContaining({ id: cropId }),
        field: expect.objectContaining({ name: 'Dashboard acre field' }),
        farm: expect.objectContaining({ name: 'Dashboard farm 7' }),
      }),
    );
  });

  it('derives profile completion with the existing required fields', async () => {
    const complete = await dashboard.farmerSummary(contexts[0]!);
    const incomplete = await dashboard.farmerSummary(contexts[1]!);

    expect(complete.farmer.profileCompleted).toBe(true);
    expect(incomplete.farmer.profileCompleted).toBe(false);
  });

  it('never includes another organization in counts or recent records', async () => {
    const summary = await dashboard.farmerSummary(contexts[1]!);

    expect(summary.farms.total).toBe(1);
    expect(summary.fields.total).toBe(1);
    expect(summary.crops).toEqual(
      expect.objectContaining({ active: 1, planned: 0, harvested: 0, failed: 0, cancelled: 0 }),
    );
    expect(summary.recentFarms.map(({ name }) => name)).toEqual(['Other organization farm']);
    expect(summary.recentCrops.map(({ name }) => name)).toEqual(['Other organization active crop']);
  });
});
