import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { CreateFarmDto, FarmQueryDto, UpdateFarmDto } from './dto/farm.dto';
import { FarmsService } from './farms.service';

@ApiTags('Farms')
@ApiBearerAuth('access-token')
@Controller('farms')
export class FarmsController {
  constructor(private readonly farms: FarmsService) {}
  @Post()
  @ApiOperation({ summary: 'Create a farm', description: 'Requires farm.create' })
  @RequirePermissions(PERMISSION_CODES.FARM_CREATE)
  async create(@CurrentAuth() context: AuthContext, @Body() dto: CreateFarmDto) {
    return { success: true, data: await this.farms.create(context, dto), message: 'Farm created' };
  }
  @Get()
  @ApiOperation({ summary: 'List organization farms', description: 'Requires farm.read' })
  @RequirePermissions(PERMISSION_CODES.FARM_READ)
  async list(
    @CurrentAuth() context: AuthContext,
    @Query() query: FarmQueryDto) {
    return { success: true, data: await this.farms.list(context, query) };
  }
  @Get(':farmId')
  @RequirePermissions(PERMISSION_CODES.FARM_READ)
  async get(@CurrentAuth() context: AuthContext, @Param('farmId') id: string) {
    return { success: true, data: await this.farms.get(context, id) };
  }
  @Patch(':farmId')
  @RequirePermissions(PERMISSION_CODES.FARM_UPDATE)
  async update(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') id: string,
    @Body() dto: UpdateFarmDto,
  ) {
    return {
      success: true,
      data: await this.farms.update(context, id, dto),
      message: 'Farm updated',
    };
  }
  @Delete(':farmId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.FARM_DELETE)
  async archive(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') id: string) {
    await this.farms.archive(context, id);
    return { success: true, message: 'Farm archived' };
  }
}
