import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { CreateFieldDto, FieldQueryDto, UpdateFieldDto } from './dto/field.dto';
import { FieldsService } from './fields.service';

@ApiTags('Fields')
@ApiBearerAuth('access-token')
@Controller()
export class FieldsController {
  constructor(private readonly fields: FieldsService) {}
  @Post('farms/:farmId/fields')
  @ApiOperation({ summary: 'Create a field inside a farm', description: 'Requires field.create' })
  @RequirePermissions(PERMISSION_CODES.FIELD_CREATE)
  async create(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') farmId: string,
    @Body() dto: CreateFieldDto,
  ) {
    return {
      success: true,
      data: await this.fields.create(context, farmId, dto),
      message: 'Field created',
    };
  }
  @Get('farms/:farmId/fields')
  @RequirePermissions(PERMISSION_CODES.FIELD_READ)
  async farmFields(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') farmId: string,
    @Query() query: FieldQueryDto,
  ) {
    return { success: true, data: await this.fields.list(context, query, farmId) };
  }

  @Get('fields')
  @RequirePermissions(PERMISSION_CODES.FIELD_READ)
  async list(@CurrentAuth() context: AuthContext, @Query() query: FieldQueryDto) {
    return { success: true, data: await this.fields.list(context, query) };
  }

  @Get('fields/:fieldId')
  @RequirePermissions(PERMISSION_CODES.FIELD_READ)
  async get(@CurrentAuth() context: AuthContext, @Param('fieldId') id: string) {
    return { success: true, data: await this.fields.get(context, id) };
  }

  @Patch('fields/:fieldId')
  @RequirePermissions(PERMISSION_CODES.FIELD_UPDATE)
  async update(
    @CurrentAuth() context: AuthContext,
    @Param('fieldId') id: string,
    @Body() dto: UpdateFieldDto,
  ) {
    return {
      success: true,
      data: await this.fields.update(context, id, dto),
      message: 'Field updated',
    };
  }
  
  @Delete('fields/:fieldId')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.FIELD_DELETE)
  async archive(@CurrentAuth() context: AuthContext, @Param('fieldId') id: string) {
    await this.fields.archive(context, id);
    return { success: true, message: 'Field archived' };
  }
}
