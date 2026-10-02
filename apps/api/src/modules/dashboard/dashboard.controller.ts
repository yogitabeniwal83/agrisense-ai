import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { DashboardService } from './dashboard.service';

@ApiTags('Farmers')
@ApiBearerAuth('access-token')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('farmer-summary')
  @ApiOperation({
    summary: 'Get the tenant-scoped farmer dashboard summary',
    description: 'Requires farm.read, field.read, and crop_cycle.read permissions',
  })
  @RequirePermissions(
    PERMISSION_CODES.FARM_READ,
    PERMISSION_CODES.FIELD_READ,
    PERMISSION_CODES.CROP_CYCLE_READ,
  )
  async summary(@CurrentAuth() context: AuthContext) {
    return { success: true, data: await this.dashboard.farmerSummary(context) };
  }
}
