import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { CropStagesService } from './crop-stages.service';
import { ChangeCropStageDto } from './dto/change-crop-stage.dto';

@ApiTags('Crop Stages')
@ApiBearerAuth('access-token')
@Controller('crop-cycles/:cropCycleId/stages')
export class CropStagesController {
  constructor(private readonly stages: CropStagesService) {}

  @Get()
  @RequirePermissions(PERMISSION_CODES.CROP_STAGE_READ)
  async list(@CurrentAuth() context: AuthContext, @Param('cropCycleId') id: string) {
    return { success: true, data: await this.stages.list(context, id) };
  }

  @Post()
  @ApiOperation({ summary: 'Advance an active crop cycle to its next configured stage' })
  @RequirePermissions(PERMISSION_CODES.CROP_STAGE_UPDATE)
  async change(
    @CurrentAuth() context: AuthContext,
    @Param('cropCycleId') id: string,
    @Body() dto: ChangeCropStageDto,
  ) {
    return {
      success: true,
      data: await this.stages.change(context, id, dto),
      message: 'Crop stage advanced',
    };
  }
}
