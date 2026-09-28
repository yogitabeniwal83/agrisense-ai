import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvitationStatus, MembershipStatus, OrganizationType, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { ApiException } from '../../common/exceptions/api.exception';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ROLE_CODES } from '../rbac/constants/rbac.constants';
import type { AcceptInvitationDto } from './dto/accept-invitation.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import { TokenService } from './token.service';

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}

interface SessionResult {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string | null; firstName: string; lastName: string };
  organization: { id: string; name: string; type: OrganizationType };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async register(dto: RegisterDto, metadata: RequestMetadata): Promise<SessionResult> {
    const existing = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null },
      select: { id: true },
    });
    if (existing)
      throw new ApiException(
        'An account with this email already exists',
        'AUTH_EMAIL_EXISTS',
        HttpStatus.CONFLICT,
      );

    const ownerRole = await this.prisma.role.findUnique({
      where: { code: ROLE_CODES.ORGANIZATION_OWNER },
    });
    if (!ownerRole)
      throw new ApiException(
        'Authentication roles are not initialized',
        'AUTH_SETUP_REQUIRED',
        HttpStatus.SERVICE_UNAVAILABLE,
      );

    const passwordHash = await this.hashPassword(dto.password);
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email,
          firstName: dto.firstName,
          lastName: dto.lastName,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
      });
      const organization = await tx.organization.create({
        data: {
          name: dto.organizationName,
          type: OrganizationType.FARMER,
          createdByUserId: user.id,
        },
      });
      const member = await tx.organizationMember.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          roles: { create: { roleId: ownerRole.id } },
        },
      });
      return { user, organization, member };
    });

    const session = await this.createSession(
      {
        userId: result.user.id,
        organizationId: result.organization.id,
        memberId: result.member.id,
        roles: [],
        permissions: [],
      },
      metadata,
    );
    await this.audit.record({
      action: 'auth.register',
      entityType: 'User',
      entityId: result.user.id,
      actorUserId: result.user.id,
      organizationId: result.organization.id,
      ...metadata,
    });
    return {
      ...session,
      user: this.publicUser(result.user),
      organization: this.publicOrganization(result.organization),
    };
  }

  async login(dto: LoginDto, metadata: RequestMetadata): Promise<SessionResult> {
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null },
      include: {
        memberships: {
          where: {
            status: MembershipStatus.ACTIVE,
            deletedAt: null,
            organization: { deletedAt: null },
          },
          include: { organization: true },
          orderBy: { joinedAt: 'asc' },
          take: 1,
        },
      },
    });
    const valid = user
      ? await argon2.verify(user.passwordHash, dto.password).catch(() => false)
      : false;
    if (!user || !valid || user.status !== UserStatus.ACTIVE || user.memberships.length === 0) {
      throw new ApiException(
        'Invalid email or password',
        'AUTH_INVALID_CREDENTIALS',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const member = user.memberships[0]!;
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const session = await this.createSession(
      {
        userId: user.id,
        organizationId: member.organizationId,
        memberId: member.id,
        roles: [],
        permissions: [],
      },
      metadata,
    );
    await this.audit.record({
      action: 'auth.login',
      entityType: 'User',
      entityId: user.id,
      actorUserId: user.id,
      organizationId: member.organizationId,
      ...metadata,
    });
    return {
      ...session,
      user: this.publicUser(user),
      organization: this.publicOrganization(member.organization),
    };
  }

  async refresh(rawToken: string | undefined, metadata: RequestMetadata): Promise<SessionResult> {
    if (!rawToken)
      throw new ApiException(
        'Refresh token is required',
        'AUTH_REFRESH_REQUIRED',
        HttpStatus.UNAUTHORIZED,
      );
    const id = this.tokens.parseOpaqueTokenId(rawToken);
    const stored = id
      ? await this.prisma.refreshToken.findUnique({
          where: { id },
          include: {
            user: {
              include: {
                memberships: {
                  where: { status: MembershipStatus.ACTIVE, deletedAt: null },
                  include: { organization: true },
                  orderBy: { joinedAt: 'asc' },
                  take: 1,
                },
              },
            },
          },
        })
      : null;
    if (!stored || !this.tokens.verifyOpaqueToken(rawToken, stored.tokenHash)) {
      throw new ApiException(
        'Invalid refresh token',
        'AUTH_REFRESH_INVALID',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (stored.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new ApiException(
        'Refresh token has already been used',
        'AUTH_REFRESH_REUSED',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const member = stored.user.memberships[0];
    if (stored.expiresAt <= new Date() || stored.user.status !== UserStatus.ACTIVE || !member) {
      throw new ApiException(
        'Refresh token has expired',
        'AUTH_REFRESH_EXPIRED',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const context = {
      userId: stored.userId,
      organizationId: member.organizationId,
      memberId: member.id,
      roles: [],
      permissions: [],
    };
    const opaque = this.tokens.createOpaqueToken();
    const accessToken = await this.tokens.createAccessToken(context);
    await this.prisma.$transaction([
      this.prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.create({
        data: {
          id: opaque.id,
          userId: stored.userId,
          tokenHash: opaque.tokenHash,
          expiresAt: opaque.expiresAt,
          createdByIp: metadata.ipAddress,
          userAgent: metadata.userAgent,
        },
      }),
    ]);
    return {
      accessToken,
      refreshToken: opaque.token,
      user: this.publicUser(stored.user),
      organization: this.publicOrganization(member.organization),
    };
  }

  async logout(
    userId: string,
    rawToken: string | undefined,
    metadata: RequestMetadata,
  ): Promise<void> {
    const id = rawToken ? this.tokens.parseOpaqueTokenId(rawToken) : null;
    if (id)
      await this.prisma.refreshToken.updateMany({
        where: { id, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    await this.audit.record({
      action: 'auth.logout',
      entityType: 'User',
      entityId: userId,
      actorUserId: userId,
      ...metadata,
    });
  }

  async logoutAll(context: AuthContext, metadata: RequestMetadata): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId: context.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.record({
      action: 'auth.logout_all',
      entityType: 'User',
      entityId: context.userId,
      actorUserId: context.userId,
      organizationId: context.organizationId,
      ...metadata,
    });
  }

  async acceptInvitation(
    dto: AcceptInvitationDto,
    metadata: RequestMetadata,
  ): Promise<SessionResult> {
    const id = this.tokens.parseOpaqueTokenId(dto.token);
    const invitation = id
      ? await this.prisma.organizationInvitation.findUnique({
          where: { id },
          include: { organization: true },
        })
      : null;
    if (!invitation || !this.tokens.verifyOpaqueToken(dto.token, invitation.tokenHash)) {
      throw new ApiException('Invitation is invalid', 'INVITATION_INVALID', HttpStatus.BAD_REQUEST);
    }
    if (invitation.status === InvitationStatus.ACCEPTED) {
      throw new ApiException(
        'Invitation has already been accepted',
        'INVITATION_ALREADY_USED',
        HttpStatus.CONFLICT,
      );
    }
    if (invitation.status !== InvitationStatus.PENDING) {
      throw new ApiException(
        'Invitation is no longer available',
        'INVITATION_INVALID',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (invitation.expiresAt <= new Date()) {
      throw new ApiException('Invitation has expired', 'INVITATION_EXPIRED', HttpStatus.GONE);
    }
    const existing = await this.prisma.user.findUnique({ where: { email: invitation.email } });
    if (
      existing &&
      !(await argon2.verify(existing.passwordHash, dto.password).catch(() => false))
    ) {
      throw new ApiException(
        'Unable to accept invitation',
        'INVITATION_CREDENTIALS_INVALID',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (!existing && (!dto.firstName || !dto.lastName)) {
      throw new ApiException(
        'First and last name are required for a new account',
        'INVITATION_PROFILE_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }

    const passwordHash = existing ? undefined : await this.hashPassword(dto.password);
    const accepted = await this.prisma.$transaction(async (tx) => {
      const user =
        existing ??
        (await tx.user.create({
          data: {
            email: invitation.email,
            firstName: dto.firstName!,
            lastName: dto.lastName!,
            passwordHash: passwordHash!,
            status: UserStatus.ACTIVE,
          },
        }));

      const member = await tx.organizationMember.upsert({
        where: {
          organizationId_userId: { organizationId: invitation.organizationId, userId: user.id },
        },
        create: { organizationId: invitation.organizationId, userId: user.id },
        update: { status: MembershipStatus.ACTIVE, deletedAt: null },
      });
      await tx.memberRole.upsert({
        where: { memberId_roleId: { memberId: member.id, roleId: invitation.roleId } },
        create: { memberId: member.id, roleId: invitation.roleId },
        update: {},
      });
      await tx.organizationInvitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.ACCEPTED, acceptedAt: new Date() },
      });
      return { user, member };
    });
    const session = await this.createSession(
      {
        userId: accepted.user.id,
        organizationId: invitation.organizationId,
        memberId: accepted.member.id,
        roles: [],
        permissions: [],
      },
      metadata,
    );
    await this.audit.record({
      action: 'invitation.accept',
      entityType: 'OrganizationInvitation',
      entityId: invitation.id,
      actorUserId: accepted.user.id,
      organizationId: invitation.organizationId,
      ...metadata,
    });
    return {
      ...session,
      user: this.publicUser(accepted.user),
      organization: this.publicOrganization(invitation.organization),
    };
  }

  private async createSession(context: AuthContext, metadata: RequestMetadata) {
    const opaque = this.tokens.createOpaqueToken();
    const accessToken = await this.tokens.createAccessToken(context);
    await this.prisma.refreshToken.create({
      data: {
        id: opaque.id,
        userId: context.userId,
        tokenHash: opaque.tokenHash,
        expiresAt: opaque.expiresAt,
        createdByIp: metadata.ipAddress,
        userAgent: metadata.userAgent,
      },
    });
    return { accessToken, refreshToken: opaque.token };
  }

  private hashPassword(password: string) {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: this.config.get<number>('auth.argon2MemoryCost', 19_456),
      timeCost: this.config.get<number>('auth.argon2TimeCost', 2),
    });
  }

  private publicUser(user: {
    id: string;
    email: string | null;
    firstName: string;
    lastName: string;
  }) {
    return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName };
  }

  private publicOrganization(organization: { id: string; name: string; type: OrganizationType }) {
    return { id: organization.id, name: organization.name, type: organization.type };
  }
}
