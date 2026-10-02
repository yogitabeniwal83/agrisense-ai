import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { CropCyclesService } from './crop-cycles.service';
import {
  CreateCropCycleDto,
  CropCycleQueryDto,
  FailCropCycleDto,
  HarvestCropCycleDto,
  UpdateCropCycleDto,
} from './dto/crop-cycle.dto';

@ApiTags('Crop Cycles')
@ApiBearerAuth('access-token')
@Controller()
export class CropCyclesController {
  constructor(private readonly cycles: CropCyclesService) {}

  @Post('fields/:fieldId/crop-cycles')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_CREATE)
  @ApiOperation({
    summary: 'Plan a crop cycle in a field',
    description: 'Tenant and farm ownership are derived server-side.',
  })
  async create(
    @CurrentAuth() context: AuthContext,
    @Param('fieldId') fieldId: string,
    @Body() dto: CreateCropCycleDto,
  ) {
    return {
      success: true,
      data: await this.cycles.create(context, fieldId, dto),
      message: 'Crop cycle created',
    };
  }

  @Get('fields/:fieldId/crop-cycles')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_READ)
  async fieldCycles(
    @CurrentAuth() context: AuthContext,
    @Param('fieldId') fieldId: string,
    @Query() query: CropCycleQueryDto,
  ) {
    return { success: true, data: await this.cycles.list(context, query, { fieldId }) };
  }

  @Get('farms/:farmId/crop-cycles')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_READ)
  async farmCycles(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') farmId: string,
    @Query() query: CropCycleQueryDto,
  ) {
    return { success: true, data: await this.cycles.list(context, query, { farmId }) };
  }

  @Get('crop-cycles')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_READ)
  async list(@CurrentAuth() context: AuthContext, @Query() query: CropCycleQueryDto) {
    return { success: true, data: await this.cycles.list(context, query) };
  }

  @Get('crop-cycles/:cropCycleId')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_READ)
  async get(@CurrentAuth() context: AuthContext, @Param('cropCycleId') id: string) {
    return { success: true, data: await this.cycles.get(context, id) };
  }

  @Patch('crop-cycles/:cropCycleId')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_UPDATE)
  async update(
    @CurrentAuth() context: AuthContext,
    @Param('cropCycleId') id: string,
    @Body() dto: UpdateCropCycleDto,
  ) {
    return {
      success: true,
      data: await this.cycles.update(context, id, dto),
      message: 'Crop cycle updated',
    };
  }

  @Post('crop-cycles/:cropCycleId/start')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_UPDATE)
  async start(
    @CurrentAuth() context: AuthContext,
   @Param('cropCycleId') id: string) {
    return {
      success: true,
      data: await this.cycles.start(context, id),
      message: 'Crop cycle started',
    };
  }

  @Post('crop-cycles/:cropCycleId/harvest')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_UPDATE)
  async harvest(
    @CurrentAuth() context: AuthContext,
    @Param('cropCycleId') id: string,
    @Body() dto: HarvestCropCycleDto,
  ) {
    return {
      success: true,
      data: await this.cycles.harvest(context, id, dto),
      message: 'Crop cycle harvested',
    };
  }

  @Post('crop-cycles/:cropCycleId/fail')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_UPDATE)
  async fail(
    @CurrentAuth() context: AuthContext,
    @Param('cropCycleId') id: string,
    @Body() dto: FailCropCycleDto,
  ) {
    return {
      success: true,
      data: await this.cycles.fail(context, id, dto),
      message: 'Crop cycle failed',
    };
  }

  @Post('crop-cycles/:cropCycleId/cancel')
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_UPDATE)
  async cancel(@CurrentAuth() context: AuthContext, @Param('cropCycleId') id: string) {
    return {
      success: true,
      data: await this.cycles.cancel(context, id),
      message: 'Crop cycle cancelled',
    };
  }

  @Delete('crop-cycles/:cropCycleId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.CROP_CYCLE_DELETE)
  async archive(@CurrentAuth() context: AuthContext, @Param('cropCycleId') id: string) {
    await this.cycles.archive(context, id);
    return { success: true, message: 'Crop cycle archived' };
  }
}
