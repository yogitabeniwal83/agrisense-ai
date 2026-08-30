import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth('access-token')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @RequirePermissions(PERMISSION_CODES.PROFILE_READ)
  async getMe(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.users.getMe(context) };
  }

  @Patch('me')
  @RequirePermissions(PERMISSION_CODES.PROFILE_UPDATE)
  async updateMe(@CurrentAuth() context: AuthContext, @Body() dto: UpdateProfileDto) {
    return {
      success: true,
      data: await this.users.updateMe(context, dto),
      message: 'Profile updated',
    };
  }
}
