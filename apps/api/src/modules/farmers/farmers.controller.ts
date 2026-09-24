import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { UpdateFarmerProfileDto } from './dto/update-farmer-profile.dto';
import { FarmersService } from './farmers.service';

@ApiTags('Farmers')
@ApiBearerAuth('access-token')
@Controller('farmers')
export class FarmersController {
  constructor(private readonly farmers: FarmersService) {}

  @Get('me')
  @ApiOperation({
    summary: 'Get the authenticated farmer profile',
    description: 'Requires profile.read',
  })
  @RequirePermissions(PERMISSION_CODES.PROFILE_READ)
  async me(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.farmers.getMe(context) };
  }

  @Patch('me')
  @ApiOperation({
    summary: 'Update the authenticated farmer profile',
    description: 'Requires profile.update',
  })
  @RequirePermissions(PERMISSION_CODES.PROFILE_UPDATE)
  async update(@CurrentAuth() context: AuthContext, @Body() dto: UpdateFarmerProfileDto) {
    return {
      success: true,
      data: await this.farmers.updateMe(context, dto),
      message: 'Farmer profile updated',
    };
  }
}
