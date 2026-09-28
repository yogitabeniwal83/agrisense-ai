import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InvitationStatus, MembershipStatus } from '@prisma/client';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { ApiException } from '../../common/exceptions/api.exception';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TokenService } from '../auth/token.service';
import { EmailService } from '../email/email.service';
import { FARMER_ASSIGNABLE_ROLES, ROLE_CODES } from '../rbac/constants/rbac.constants';
import type {
  CreateInvitationDto,
  ListMembersQueryDto,
  UpdateMemberRolesDto,
  UpdateOrganizationDto,
} from './dto/organization.dto';

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
  ) {}

  getCurrent(context: AuthContext) {
    return this.prisma.organization.findFirstOrThrow({
      where: { id: context.organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        type: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { memberships: { where: { status: MembershipStatus.ACTIVE, deletedAt: null } } },
        },
      },
    });
  }

  async updateCurrent(context: AuthContext, dto: UpdateOrganizationDto) {
    const organization = await this.prisma.organization.update({
      where: { id: context.organizationId },
      data: { name: dto.name },
      select: { id: true, name: true, type: true, status: true, updatedAt: true },
    });
    await this.audit.record({
      action: 'organization.update',
      entityType: 'Organization',
      entityId: context.organizationId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
    });
    return organization;
  }

  async listMembers(context: AuthContext, query: ListMembersQueryDto) {
    const where = {
      organizationId: context.organizationId,
      deletedAt: null,
      ...(query.search
        ? {
            user: {
              OR: [
                { firstName: { contains: query.search, mode: 'insensitive' as const } },
                { lastName: { contains: query.search, mode: 'insensitive' as const } },
                { email: { contains: query.search, mode: 'insensitive' as const } },
              ],
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.organizationMember.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: { joinedAt: 'asc' },
        select: {
          id: true,
          status: true,
          joinedAt: true,
          user: { select: { id: true, email: true, firstName: true, lastName: true } },
          roles: { select: { role: { select: { code: true, name: true } } } },
        },
      }),
      this.prisma.organizationMember.count({ where }),
    ]);
    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        pages: Math.ceil(total / query.pageSize),
      },
    };
  }

  listInvitations(context: AuthContext) {
    return this.prisma.organizationInvitation.findMany({
      where: { organizationId: context.organizationId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        role: { select: { code: true, name: true } },
        invitedBy: { select: { firstName: true, lastName: true } },
      },
    });
  }

  async createInvitation(context: AuthContext, dto: CreateInvitationDto) {
    if (!FARMER_ASSIGNABLE_ROLES.includes(dto.roleCode))
      throw new ApiException(
        'This role cannot be assigned',
        'ROLE_NOT_ASSIGNABLE',
        HttpStatus.BAD_REQUEST,
      );
    const role = await this.prisma.role.findUnique({ where: { code: dto.roleCode } });
    if (!role) throw new ApiException('Role not found', 'ROLE_NOT_FOUND', HttpStatus.BAD_REQUEST);
    const existingMember = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        user: { email: dto.email },
      },
    });
    if (existingMember)
      throw new ApiException(
        'This user is already a member',
        'MEMBER_ALREADY_EXISTS',
        HttpStatus.CONFLICT,
      );

    await this.prisma.organizationInvitation.updateMany({
      where: {
        organizationId: context.organizationId,
        email: dto.email,
        status: InvitationStatus.PENDING,
      },
      data: { status: InvitationStatus.REVOKED },
    });
    const token = this.tokens.createOpaqueToken();
    const invitation = await this.prisma.organizationInvitation.create({
      data: {
        id: token.id,
        organizationId: context.organizationId,
        email: dto.email,
        roleId: role.id,
        tokenHash: token.tokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invitedByUserId: context.userId,
      },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        role: { select: { code: true, name: true } },
        organization: { select: { name: true } },
        invitedBy: { select: { firstName: true, lastName: true } },
      },
    });
    await this.audit.record({
      action: 'member.invite',
      entityType: 'OrganizationInvitation',
      entityId: invitation.id,
      actorUserId: context.userId,
      organizationId: context.organizationId,
      metadata: { email: dto.email, roleCode: dto.roleCode },
    });
    let emailSent = true;
    try {
      await this.email.sendOrganizationInvitation({
        to: invitation.email,
        organizationName: invitation.organization.name,
        inviterName: `${invitation.invitedBy.firstName} ${invitation.invitedBy.lastName}`.trim(),
        roleName: invitation.role.name,
        token: token.token,
        expiresAt: invitation.expiresAt,
      });
    } catch (error) {
      emailSent = false;
      this.logger.error(
        `Invitation ${invitation.id} was created but email delivery to ${invitation.email} failed${emailErrorContext(error)}`,
      );
    }
    return {
      id: invitation.id,
      email: invitation.email,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      role: invitation.role,
      invitationToken: token.token,
      emailSent,
    };
  }

  async revokeInvitation(context: AuthContext, invitationId: string) {
    const result = await this.prisma.organizationInvitation.updateMany({
      where: {
        id: invitationId,
        organizationId: context.organizationId,
        status: InvitationStatus.PENDING,
      },
      data: { status: InvitationStatus.REVOKED },
    });
    if (!result.count)
      throw new ApiException(
        'Pending invitation not found',
        'INVITATION_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    await this.audit.record({
      action: 'member.invitation_revoke',
      entityType: 'OrganizationInvitation',
      entityId: invitationId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
    });
  }

  async updateMemberRoles(context: AuthContext, memberId: string, dto: UpdateMemberRolesDto) {
    if (!dto.roleCodes.every((code) => FARMER_ASSIGNABLE_ROLES.includes(code)))
      throw new ApiException(
        'One or more roles cannot be assigned',
        'ROLE_NOT_ASSIGNABLE',
        HttpStatus.BAD_REQUEST,
      );
    const member = await this.getMutableMember(context, memberId);
    if (member.roles.some(({ role }) => role.code === ROLE_CODES.ORGANIZATION_OWNER))
      throw new ApiException(
        'The organization owner role cannot be changed',
        'OWNER_PROTECTED',
        HttpStatus.BAD_REQUEST,
      );
    const roles = await this.prisma.role.findMany({
      where: { code: { in: [...new Set(dto.roleCodes)] } },
    });
    if (roles.length !== new Set(dto.roleCodes).size)
      throw new ApiException(
        'One or more roles were not found',
        'ROLE_NOT_FOUND',
        HttpStatus.BAD_REQUEST,
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.memberRole.deleteMany({ where: { memberId } });
      await tx.memberRole.createMany({
        data: roles.map((role) => ({ memberId, roleId: role.id })),
      });
    });
    await this.audit.record({
      action: 'member.roles_update',
      entityType: 'OrganizationMember',
      entityId: memberId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
      metadata: { roleCodes: dto.roleCodes },
    });
  }

  async removeMember(context: AuthContext, memberId: string) {
    if (memberId === context.memberId)
      throw new ApiException(
        'You cannot remove your own membership',
        'MEMBER_SELF_REMOVE_FORBIDDEN',
        HttpStatus.BAD_REQUEST,
      );
    const member = await this.getMutableMember(context, memberId);
    if (member.roles.some(({ role }) => role.code === ROLE_CODES.ORGANIZATION_OWNER))
      throw new ApiException(
        'The organization owner cannot be removed',
        'OWNER_PROTECTED',
        HttpStatus.BAD_REQUEST,
      );
    await this.prisma.organizationMember.update({
      where: { id: memberId },
      data: { status: MembershipStatus.INACTIVE, deletedAt: new Date() },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId: member.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({
      action: 'member.remove',
      entityType: 'OrganizationMember',
      entityId: memberId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
    });
  }

  private async getMutableMember(context: AuthContext, memberId: string) {
    const member = await this.prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId: context.organizationId, deletedAt: null },
      select: { userId: true, roles: { select: { role: { select: { code: true } } } } },
    });
    if (!member)
      throw new ApiException('Member not found', 'MEMBER_NOT_FOUND', HttpStatus.NOT_FOUND);
    return member;
  }
}

function emailErrorContext(error: unknown) {
  if (typeof error !== 'object' || !error) return '';
  const details = error as { code?: unknown; command?: unknown; responseCode?: unknown };
  const values = [
    typeof details.code === 'string' ? `code=${details.code}` : null,
    typeof details.command === 'string' ? `command=${details.command}` : null,
    typeof details.responseCode === 'number' ? `status=${details.responseCode}` : null,
  ].filter(Boolean);
  return values.length ? ` (${values.join(', ')})` : '';
}
