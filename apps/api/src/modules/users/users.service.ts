import { Injectable } from '@nestjs/common';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getMe(context: AuthContext) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: context.userId },
      select: {
        id: true,
        email: true,
        phone: true,
        firstName: true,
        lastName: true,
        status: true,
        emailVerified: true,
        phoneVerified: true,
        lastLoginAt: true,
        memberships: {
          where: { id: context.memberId, organizationId: context.organizationId, deletedAt: null },
          select: {
            id: true,
            status: true,
            joinedAt: true,
            organization: { select: { id: true, name: true, type: true, status: true } },
            roles: {
              select: {
                role: {
                  select: {
                    code: true,
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    return {
      ...user,
      authorization: {
        roles: context.roles,
        permissions: context.permissions,
      },
    };
  }

  async updateMe(context: AuthContext, dto: UpdateProfileDto) {
    const user = await this.prisma.user.update({
      where: { id: context.userId },
      data: dto,
      select: { id: true, email: true, phone: true, firstName: true, lastName: true, status: true },
    });
    await this.audit.record({
      action: 'profile.update',
      entityType: 'User',
      entityId: context.userId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
    });
    return user;
  }
}
