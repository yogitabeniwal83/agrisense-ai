import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { CropMasterService } from './crop-master.service';
import { CropQueryDto } from './dto/crop-query.dto';

@ApiTags('Crops')
@ApiBearerAuth('access-token')
@Controller('crops')
@RequirePermissions(PERMISSION_CODES.CROP_CYCLE_READ)
export class CropMasterController {
  constructor(private readonly crops: CropMasterService) {}

  @Get()
  @ApiOperation({ summary: 'List active crop master records' })
  async list(@Query() query: CropQueryDto) {
    return { success: true, data: await this.crops.list(query) };
  }

  @Get(':cropId')
  async get(@Param('cropId') cropId: string) {
    return { success: true, data: await this.crops.get(cropId) };
  }

  @Get(':cropId/varieties')
  async varieties(@Param('cropId') cropId: string) {
    return { success: true, data: await this.crops.varieties(cropId) };
  }

  @Get(':cropId/stages')
  async stages(@Param('cropId') cropId: string) {
    return { success: true, data: await this.crops.stages(cropId) };
  }
}
