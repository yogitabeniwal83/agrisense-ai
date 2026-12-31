import {
  CropCategory,
  CropStatus,
  DiseaseKnowledgeStatus,
  OrganizationType,
  PrismaClient,
  UserStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import {
  PERMISSION_DEFINITIONS,
  ROLE_CODES,
  ROLE_DEFINITIONS,
} from '../src/modules/rbac/constants/rbac.constants';
import { CROP_STAGE_SEEDS, validateCropStageSeeds } from './seed-data/crop-stage-definitions';
import {
  categoryName,
  EXPENSE_CATEGORY_SEEDS,
  INCOME_CATEGORY_SEEDS,
} from './seed-data/accounting-categories';
import { DISEASE_KNOWLEDGE_SEEDS } from './seed-data/disease-knowledge';

const prisma = new PrismaClient();

async function seedRbac() {
  const permissions = new Map<string, string>();
  for (const definition of PERMISSION_DEFINITIONS) {
    const permission = await prisma.permission.upsert({
      where: { code: definition.code },
      update: { name: definition.name, description: definition.description },
      create: definition,
    });
    permissions.set(permission.code, permission.id);
  }

  for (const definition of ROLE_DEFINITIONS) {
    const role = await prisma.role.upsert({
      where: { code: definition.code },
      update: { name: definition.name, description: definition.description, isSystemRole: true },
      create: {
        code: definition.code,
        name: definition.name,
        description: definition.description,
        isSystemRole: true,
      },
    });

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: definition.permissions.map((code) => ({
        roleId: role.id,
        permissionId: permissions.get(code)!,
      })),
      skipDuplicates: true,
    });
  }
}

async function seedOptionalSuperAdmin() {
  const email = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
  if (!email || !password) return;
  if (password.length < 10)
    throw new Error('SEED_SUPER_ADMIN_PASSWORD must be at least 10 characters');

  const passwordHash = await argon2.hash(password);
  const user = await prisma.user.upsert({
    where: { email },
    update: { status: UserStatus.ACTIVE },
    create: {
      email,
      firstName: 'Platform',
      lastName: 'Administrator',
      passwordHash,
      status: UserStatus.ACTIVE,
      emailVerified: true,
    },
  });

  const organization = await prisma.organization.upsert({
    where: { id: '00000000-0000-4000-8000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'AgriSense Platform',
      type: OrganizationType.ENTERPRISE,
      createdByUserId: user.id,
    },
  });
  const member = await prisma.organizationMember.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: user.id } },
    update: { deletedAt: null, status: 'ACTIVE' },
    create: { organizationId: organization.id, userId: user.id },
  });
  const role = await prisma.role.findUniqueOrThrow({ where: { code: ROLE_CODES.SUPER_ADMIN } });
  await prisma.memberRole.upsert({
    where: { memberId_roleId: { memberId: member.id, roleId: role.id } },
    update: {},
    create: { memberId: member.id, roleId: role.id },
  });
}

async function seedCropMaster() {
  const crops = [
    ['WHEAT', 'Wheat', CropCategory.CEREAL, 'Triticum aestivum'],
    ['RICE', 'Rice', CropCategory.CEREAL, 'Oryza sativa'],
    ['MUSTARD', 'Mustard', CropCategory.OILSEED, 'Brassica juncea'],
    ['MAIZE', 'Maize', CropCategory.CEREAL, 'Zea mays'],
    ['COTTON', 'Cotton', CropCategory.FIBER, 'Gossypium'],
    ['SUGARCANE', 'Sugarcane', CropCategory.SUGARCANE, 'Saccharum officinarum'],
    ['POTATO', 'Potato', CropCategory.VEGETABLE, 'Solanum tuberosum'],
    ['TOMATO', 'Tomato', CropCategory.VEGETABLE, 'Solanum lycopersicum'],
    ['ONION', 'Onion', CropCategory.VEGETABLE, 'Allium cepa'],
    ['SOYBEAN', 'Soybean', CropCategory.OILSEED, 'Glycine max'],
  ] as const;
  const ids = new Map<string, string>();
  for (const [code, name, category, scientificName] of crops) {
    const crop = await prisma.crop.upsert({
      where: { code },
      update: { name, category, scientificName, status: CropStatus.ACTIVE, deletedAt: null },
      create: { code, name, category, scientificName },
    });
    ids.set(code, crop.id);
  }

  const varieties = [
    ['WHEAT', 'HD-2967', 'HD 2967'],
    ['WHEAT', 'PBW-343', 'PBW 343'],
    ['RICE', 'PUSA-1121', 'Pusa Basmati 1121'],
    ['RICE', 'IR-64', 'IR 64'],
    ['MUSTARD', 'PUSA-BOLD', 'Pusa Bold'],
    ['MAIZE', 'HQPM-1', 'HQPM 1'],
    ['COTTON', 'RCH-2', 'RCH 2'],
    ['SUGARCANE', 'CO-0238', 'Co 0238'],
    ['POTATO', 'KUFRI-JYOTI', 'Kufri Jyoti'],
    ['TOMATO', 'PUSA-RUBY', 'Pusa Ruby'],
    ['ONION', 'AGRIFOUND-DARK-RED', 'Agrifound Dark Red'],
    ['SOYBEAN', 'JS-335', 'JS 335'],
  ] as const;
  for (const [cropCode, code, name] of varieties) {
    const cropId = ids.get(cropCode)!;
    await prisma.cropVariety.upsert({
      where: { cropId_code: { cropId, code } },
      update: { name, status: CropStatus.ACTIVE, deletedAt: null },
      create: { cropId, code, name },
    });
  }

  validateCropStageSeeds();
  for (const [cropCode, stages] of Object.entries(CROP_STAGE_SEEDS)) {
    const cropId = ids.get(cropCode)!;
    for (const [index, stage] of stages.entries()) {
      await prisma.cropStageDefinition.upsert({
        where: { cropId_code: { cropId, code: stage.code } },
        update: {
          name: stage.name,
          sequence: index + 1,
          typicalStartDay: stage.typicalStartDay,
          typicalEndDay: stage.typicalEndDay,
          isHarvestStage: stage.isHarvestStage ?? false,
          status: CropStatus.ACTIVE,
        },
        create: {
          cropId,
          code: stage.code,
          name: stage.name,
          sequence: index + 1,
          typicalStartDay: stage.typicalStartDay,
          typicalEndDay: stage.typicalEndDay,
          isHarvestStage: stage.isHarvestStage ?? false,
        },
      });
    }
  }
}

async function seedAccountingCategories() {
  for (const code of EXPENSE_CATEGORY_SEEDS) {
    const existing = await prisma.expenseCategory.findFirst({
      where: { organizationId: null, code },
    });
    const data = {
      code,
      name: categoryName(code),
      isSystem: true,
      isActive: true,
      deletedAt: null,
    };
    if (existing) await prisma.expenseCategory.update({ where: { id: existing.id }, data });
    else await prisma.expenseCategory.create({ data });
  }
  for (const code of INCOME_CATEGORY_SEEDS) {
    const existing = await prisma.incomeCategory.findFirst({
      where: { organizationId: null, code },
    });
    const data = {
      code,
      name: categoryName(code),
      isSystem: true,
      isActive: true,
      deletedAt: null,
    };
    if (existing) await prisma.incomeCategory.update({ where: { id: existing.id }, data });
    else await prisma.incomeCategory.create({ data });
  }
}

async function seedDiseaseKnowledge() {
  for (const entry of DISEASE_KNOWLEDGE_SEEDS) {
    const crop = await prisma.crop.findUniqueOrThrow({ where: { code: entry.cropCode } });
    await prisma.diseaseKnowledge.upsert({
      where: {
        cropId_diseaseCode_version: {
          cropId: crop.id,
          diseaseCode: entry.diseaseCode,
          version: 1,
        },
      },
      update: {
        name: entry.name,
        summary: entry.summary,
        symptoms: [...entry.symptoms],
        prevention: [...entry.prevention],
        nextSteps: [...entry.nextSteps],
        status: DiseaseKnowledgeStatus.ACTIVE,
        reviewedAt: new Date('2026-10-15T00:00:00.000Z'),
        sourceMetadata: {
          source: 'AgriSense reviewed starter knowledge',
          safety: 'Confirm with a local agronomist; follow locally registered product labels.',
        },
      },
      create: {
        cropId: crop.id,
        diseaseCode: entry.diseaseCode,
        name: entry.name,
        summary: entry.summary,
        symptoms: [...entry.symptoms],
        prevention: [...entry.prevention],
        nextSteps: [...entry.nextSteps],
        status: DiseaseKnowledgeStatus.ACTIVE,
        reviewedAt: new Date('2026-10-15T00:00:00.000Z'),
        sourceMetadata: {
          source: 'AgriSense reviewed starter knowledge',
          safety: 'Confirm with a local agronomist; follow locally registered product labels.',
        },
      },
    });
  }
}

async function main() {
  await seedRbac();
  await seedCropMaster();
  await seedAccountingCategories();
  await seedDiseaseKnowledge();
  await seedOptionalSuperAdmin();
  console.log('RBAC, crop master, disease knowledge, and accounting category seed completed.');
}

main()
  .catch((error: unknown) => {
    console.error('RBAC seed failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
