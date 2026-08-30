import { Injectable, UnauthorizedException } from '@nestjs/common';
import { MembershipStatus, OrganizationStatus, UserStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  async loadAuthorizationContext(payload: {
    sub: string;
    organizationId: string;
    memberId: string;
  }): Promise<AuthContext> {
    const member = await this.prisma.organizationMember.findFirst({
      where: {
        id: payload.memberId,
        userId: payload.sub,
        organizationId: payload.organizationId,
        status: MembershipStatus.ACTIVE,
        deletedAt: null,
        user: { status: UserStatus.ACTIVE, deletedAt: null },
        organization: { status: OrganizationStatus.ACTIVE, deletedAt: null },
      },
      include: {
        roles: {
          include: {
            role: {
              include: { permissions: { include: { permission: true } } },
            },
          },
        },
      },
    });
    if (!member) throw new UnauthorizedException('Authentication context is no longer active');

    const roles = member.roles.map(({ role }) => role.code);
    const permissions = [
      ...new Set(
        member.roles.flatMap(({ role }) =>
          role.permissions.map(({ permission }) => permission.code),
        ),
      ),
    ];
    return {
      userId: member.userId,
      organizationId: member.organizationId,
      memberId: member.id,
      roles,
      permissions,
    };
  }
}
