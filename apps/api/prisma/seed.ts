import { OrganizationType, PrismaClient, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import {
  PERMISSION_DEFINITIONS,
  ROLE_CODES,
  ROLE_DEFINITIONS,
} from '../src/modules/rbac/constants/rbac.constants';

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

async function main() {
  await seedRbac();
  await seedOptionalSuperAdmin();
  console.log('RBAC seed completed.');
}

main()
  .catch((error: unknown) => {
    console.error('RBAC seed failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
