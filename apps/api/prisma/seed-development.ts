import { AreaUnit, FarmType, PrismaClient, SoilType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Development farm seed cannot run in production.');
  const email = process.env.DEVELOPMENT_SEED_USER_EMAIL?.trim().toLowerCase();
  if (!email) throw new Error('Set DEVELOPMENT_SEED_USER_EMAIL to an existing farmer account.');
  
  const membership = await prisma.organizationMember.findFirst({
    where: { user: { email }, deletedAt: null },
    select: { userId: true, organizationId: true },
  });
  if (!membership)
    throw new Error('No active farmer organization membership found for that email.');
  const farm = await prisma.farm.upsert({
    where: { organizationId_code: { organizationId: membership.organizationId, code: 'GREEN-01' } },
    update: {},
    create: {
      organizationId: membership.organizationId,
      createdByUserId: membership.userId,
      name: 'Green Valley Farm',
      code: 'GREEN-01',
      farmType: FarmType.OWNED,
      totalArea: '16',
      areaUnit: AreaUnit.ACRE,
      state: 'Haryana',
      country: 'India',
      soilType: SoilType.LOAM,
    },
  });
  for (const item of [
    { name: 'North Field', code: 'NORTH-01', area: '5' },
    { name: 'South Field', code: 'SOUTH-01', area: '6' },
    { name: 'River Field', code: 'RIVER-01', area: '3' },
  ]) {
    await prisma.field.upsert({
      where: { farmId_code: { farmId: farm.id, code: item.code } },
      update: {},
      create: {
        ...item,
        farmId: farm.id,
        organizationId: membership.organizationId,
        createdByUserId: membership.userId,
        areaUnit: AreaUnit.ACRE,
        soilType: SoilType.LOAM,
      },
    });
  }
  console.log(`Development farm data seeded for ${email}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
