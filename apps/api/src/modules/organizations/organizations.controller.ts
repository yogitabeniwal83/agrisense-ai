import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import {
  CreateInvitationDto,
  ListMembersQueryDto,
  UpdateMemberRolesDto,
  UpdateOrganizationDto,
} from './dto/organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth('access-token')
@Controller('organizations/current')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @RequirePermissions(PERMISSION_CODES.ORGANIZATION_READ)
  async current(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.organizations.getCurrent(context) };
  }

  @Patch()
  @RequirePermissions(PERMISSION_CODES.ORGANIZATION_UPDATE)
  async update(@CurrentAuth() context: AuthContext, @Body() dto: UpdateOrganizationDto) {
    return {
      success: true,
      data: await this.organizations.updateCurrent(context, dto),
      message: 'Organization updated',
    };
  }

  @Get('members')
  @RequirePermissions(PERMISSION_CODES.MEMBER_READ)
  async members(@CurrentAuth() context: AuthContext, @Query() query: ListMembersQueryDto) {
    return { success: true, data: await this.organizations.listMembers(context, query) };
  }

  @Get('invitations')
  @RequirePermissions(PERMISSION_CODES.MEMBER_READ)
  async invitations(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.organizations.listInvitations(context) };
  }

  @Post('invitations')
  @RequirePermissions(PERMISSION_CODES.MEMBER_INVITE)
  async invite(@CurrentAuth() context: AuthContext, @Body() dto: CreateInvitationDto) {
    return {
      success: true,
      data: await this.organizations.createInvitation(context, dto),
      message: 'Invitation created',
    };
  }

  @Delete('invitations/:id')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.MEMBER_INVITE)
  async revoke(@CurrentAuth() context: AuthContext, @Param('id') id: string) {
    await this.organizations.revokeInvitation(context, id);
    return { success: true, message: 'Invitation revoked' };
  }

  @Patch('members/:memberId/roles')
  @RequirePermissions(PERMISSION_CODES.MEMBER_UPDATE)
  async updateRoles(
    @CurrentAuth() context: AuthContext,
    @Param('memberId') memberId: string,
    @Body() dto: UpdateMemberRolesDto,
  ) {
    await this.organizations.updateMemberRoles(context, memberId, dto);
    return { success: true, message: 'Member roles updated' };
  }

  @Delete('members/:memberId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.MEMBER_REMOVE)
  async remove(@CurrentAuth() context: AuthContext, @Param('memberId') memberId: string) {
    await this.organizations.removeMember(context, memberId);
    return { success: true, message: 'Member removed' };
  }
}
