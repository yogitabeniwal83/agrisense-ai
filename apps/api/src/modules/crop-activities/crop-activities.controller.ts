import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { CropActivitiesService } from './crop-activities.service';
import {
  CreateCropActivityDto,
  CropActivityQueryDto,
  UpdateCropActivityDto,
} from './dto/crop-activity.dto';

@ApiTags('Crop Activities')
@ApiBearerAuth('access-token')
@Controller()
export class CropActivitiesController {
  constructor(private readonly activities: CropActivitiesService) {}

  @Get('crop-cycles/:cropCycleId/activities')
  @RequirePermissions(PERMISSION_CODES.CROP_ACTIVITY_READ)
  async list(
    @CurrentAuth() context: AuthContext,
    @Param('cropCycleId') cropCycleId: string,
    @Query() query: CropActivityQueryDto,
  ) {
    return { success: true, data: await this.activities.list(context, cropCycleId, query) };
  }

  @Post('crop-cycles/:cropCycleId/activities')
  @RequirePermissions(PERMISSION_CODES.CROP_ACTIVITY_CREATE)
  async create(
    @CurrentAuth() context: AuthContext,
    @Param('cropCycleId') cropCycleId: string,
    @Body() dto: CreateCropActivityDto,
  ) {
    return {
      success: true,
      data: await this.activities.create(context, cropCycleId, dto),
      message: 'Crop activity created',
    };
  }

  @Patch('crop-activities/:activityId')
  @RequirePermissions(PERMISSION_CODES.CROP_ACTIVITY_UPDATE)
  async update(
    @CurrentAuth() context: AuthContext,
    @Param('activityId') id: string,
    @Body() dto: UpdateCropActivityDto,
  ) {
    return {
      success: true,
      data: await this.activities.update(context, id, dto),
      message: 'Crop activity updated',
    };
  }

  @Delete('crop-activities/:activityId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.CROP_ACTIVITY_DELETE)
  async archive(@CurrentAuth() context: AuthContext, @Param('activityId') id: string) {
    await this.activities.archive(context, id);
    return { success: true, message: 'Crop activity archived' };
  }
}
