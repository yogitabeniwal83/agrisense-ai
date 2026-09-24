import { AreaUnit, OrganizationType, Prisma } from '@prisma/client';
import type { AuthContext } from '../src/common/interfaces/auth-context.interface';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { AuditService } from '../src/modules/audit/audit.service';
import { DashboardService } from '../src/modules/dashboard/dashboard.service';
import { FarmersRepository } from '../src/modules/farmers/farmers.repository';
import { FarmersService } from '../src/modules/farmers/farmers.service';
import { FarmsRepository } from '../src/modules/farms/farms.repository';
import { FarmsService } from '../src/modules/farms/farms.service';
import { FieldsRepository } from '../src/modules/fields/fields.repository';
import { FieldsService } from '../src/modules/fields/fields.service';

describe('Farm domain database integration', () => {
  const prisma = new PrismaService();
  const audit = new AuditService(prisma);
  const farms = new FarmsService(new FarmsRepository(prisma), audit);
  const fields = new FieldsService(new FieldsRepository(prisma), audit);
  const farmers = new FarmersService(new FarmersRepository(prisma), audit);
  const dashboard = new DashboardService(prisma);
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const contexts: AuthContext[] = [];

  beforeAll(async () => {
    await prisma.$connect();
    for (const label of ['a', 'b']) {
      const user = await prisma.user.create({
        data: {
          email: `domain-${label}-${suffix}@example.test`,
          firstName: `Farmer ${label.toUpperCase()}`,
          lastName: 'Test',
          phone: `+9199${Math.floor(Math.random() * 1e8)
            .toString()
            .padStart(8, '0')}`,
          passwordHash: 'not-used-in-domain-tests',
        },
      });
      const organization = await prisma.organization.create({
        data: {
          name: `Test Organization ${label} ${suffix}`,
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
    }
  });

  afterAll(async () => {
    const organizationIds = contexts.map((item) => item.organizationId);
    const userIds = contexts.map((item) => item.userId);
    await prisma.auditLog.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await prisma.field.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await prisma.farm.deleteMany({ where: { organizationId: { in: organizationIds } } });
    await prisma.farmerProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.organizationMember.deleteMany({
      where: { organizationId: { in: organizationIds } },
    });
    await prisma.organization.deleteMany({ where: { id: { in: organizationIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('derives tenant ownership and permits the same code in another organization', async () => {
    const a = contexts[0]!;
    const b = contexts[1]!;
    const farmA = await farms.create(a, farmInput('SHARED-01', '10'));
    const farmB = await farms.create(b, farmInput('SHARED-01', '8'));
    expect(farmA.organizationId).toBe(a.organizationId);
    expect(farmB.organizationId).toBe(b.organizationId);
    await expect(farms.get(a, farmB.id)).rejects.toMatchObject({
      response: { code: 'FARM_NOT_FOUND' },
    });
    const listA = await farms.list(a, {
      page: 1,
      limit: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(listA.items.every((farm) => farm.organizationId === a.organizationId)).toBe(true);
  });

  it('enforces exact mixed-unit field allocation and duplicate field codes', async () => {
    const context = contexts[0]!;
    const farm = await farms.create(context, farmInput('MIXED-01', '2.47105381'));
    const field = await fields.create(
      context,
      farm.id,
      fieldInput('PLOT-01', '1', AreaUnit.HECTARE),
    );
    expect(field.organizationId).toBe(context.organizationId);
    await expect(
      fields.create(context, farm.id, fieldInput('PLOT-02', '0.0001', AreaUnit.ACRE)),
    ).rejects.toMatchObject({ response: { code: 'FIELD_AREA_EXCEEDS_FARM' } });
    const duplicateFarm = await farms.create(context, farmInput('DUPLICATE-01', '5'));
    await fields.create(context, duplicateFarm.id, fieldInput('PLOT-01', '1'));
    await expect(
      fields.create(context, duplicateFarm.id, fieldInput('PLOT-01', '1')),
    ).rejects.toMatchObject({ response: { code: 'FIELD_CODE_EXISTS' } });
  });

  it('never lets concurrent allocation exceed farm capacity', async () => {
    const context = contexts[0]!;
    const farm = await farms.create(context, farmInput('RACE-01', '10'));
    await fields.create(context, farm.id, fieldInput('BASE-01', '2'));
    const results = await Promise.allSettled([
      fields.create(context, farm.id, fieldInput('RACE-A', '6')),
      fields.create(context, farm.id, fieldInput('RACE-B', '6')),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const allocated = await prisma.field.aggregate({
      where: { farmId: farm.id, deletedAt: null, status: 'ACTIVE' },
      _sum: { area: true },
    });
    expect(new Prisma.Decimal(allocated._sum.area ?? 0).lte(farm.totalArea)).toBe(true);
  });

  it('tenant-scopes fields and rejects farm archive while active fields exist', async () => {
    const a = contexts[0]!;
    const b = contexts[1]!;
    const farm = await farms.create(b, farmInput('PRIVATE-01', '5'));
    const field = await fields.create(b, farm.id, fieldInput('PRIVATE-FIELD', '2'));
    await expect(fields.get(a, field.id)).rejects.toMatchObject({
      response: { code: 'FIELD_NOT_FOUND' },
    });
    await expect(farms.update(a, farm.id, { name: 'Cross tenant edit' })).rejects.toMatchObject({
      response: { code: 'FARM_NOT_FOUND' },
    });
    await expect(farms.archive(a, farm.id)).rejects.toMatchObject({
      response: { code: 'FARM_NOT_FOUND' },
    });
    await expect(
      fields.list(a, { page: 1, limit: 20, sortBy: 'createdAt', sortOrder: 'desc' }, farm.id),
    ).rejects.toMatchObject({ response: { code: 'FARM_NOT_FOUND' } });
    await expect(fields.create(a, farm.id, fieldInput('CROSS-TENANT', '1'))).rejects.toMatchObject({
      response: { code: 'FARM_NOT_FOUND' },
    });
    await expect(fields.update(a, field.id, { name: 'Cross tenant edit' })).rejects.toMatchObject({
      response: { code: 'FIELD_NOT_FOUND' },
    });
    await expect(fields.archive(a, field.id)).rejects.toMatchObject({
      response: { code: 'FIELD_NOT_FOUND' },
    });
    await expect(farms.archive(b, farm.id)).rejects.toMatchObject({
      response: { code: 'FARM_HAS_ACTIVE_FIELDS' },
    });
  });

  it('updates only the authenticated farmer profile and derives completion', async () => {
    const context = contexts[0]!;
    const result = await farmers.updateMe(context, {
      preferredLanguage: 'HINDI',
      state: 'Haryana',
      district: 'Karnal',
      country: 'India',
    });
    expect(result.profile?.userId).toBe(context.userId);
    expect(result.profileCompleted).toBe(true);
    expect((await farmers.getMe(contexts[1]!)).profile).toBeNull();
  });

  it('dashboard aggregations exclude the other organization', async () => {
    const a = contexts[0]!;
    const b = contexts[1]!;
    const summaryA = await dashboard.farmerSummary(a);
    const summaryB = await dashboard.farmerSummary(b);
    expect(summaryA.organization.id).toBe(a.organizationId);
    expect(summaryB.organization.id).toBe(b.organizationId);
    expect(summaryA.farms.total).toBe(
      await prisma.farm.count({ where: { organizationId: a.organizationId, deletedAt: null } }),
    );
    expect(summaryB.fields.total).toBe(
      await prisma.field.count({ where: { organizationId: b.organizationId, deletedAt: null } }),
    );
    expect(new Prisma.Decimal(summaryA.fields.allocatedAreaAcres).gte(0)).toBe(true);
  });
});

function farmInput(code: string, totalArea: string) {
  return {
    name: `Farm ${code}`,
    code,
    description: '',
    farmType: 'OWNED' as const,
    totalArea,
    areaUnit: AreaUnit.ACRE,
    state: 'Haryana',
    country: 'India',
    irrigationSources: [],
  };
}
function fieldInput(code: string, area: string, areaUnit: AreaUnit = AreaUnit.ACRE) {
  return { name: `Field ${code}`, code, description: '', area, areaUnit };
}
