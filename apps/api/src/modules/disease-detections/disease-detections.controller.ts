import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import { DiseaseDetectionsService } from './disease-detections.service';
import { CreateDiseaseDetectionDto, DiseaseDetectionQueryDto } from './dto/disease-detection.dto';
import type { DiseaseImageFile } from './storage/disease-image-storage.service';

@ApiTags('Disease Detections')
@ApiBearerAuth('access-token')
@Controller('disease-detections')
export class DiseaseDetectionsController {
  constructor(private readonly detections: DiseaseDetectionsService) {}

  @Post()
  @RequirePermissions(PERMISSION_CODES.DISEASE_DETECTION_CREATE)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: 8 * 1024 * 1024, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Analyze a crop leaf image for an active crop cycle' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['cropCycleId', 'image'],
      properties: {
        cropCycleId: { type: 'string', format: 'uuid' },
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  async create(
    @CurrentAuth() context: AuthContext,
    @Body() dto: CreateDiseaseDetectionDto,
    @UploadedFile() file?: DiseaseImageFile,
  ) {
    return {
      success: true,
      data: await this.detections.create(context, dto.cropCycleId, file),
      message: 'Disease scan processed',
    };
  }

  @Get()
  @RequirePermissions(PERMISSION_CODES.DISEASE_DETECTION_READ)
  async list(@CurrentAuth() context: AuthContext, @Query() query: DiseaseDetectionQueryDto) {
    return { success: true, data: await this.detections.list(context, query) };
  }

  @Get(':id/image')
  @RequirePermissions(PERMISSION_CODES.DISEASE_DETECTION_READ)
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@CurrentAuth() context: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    const image = await this.detections.image(context, id);
    return new StreamableFile(image.content, {
      type: image.mimeType,
      disposition: 'inline',
      length: image.content.length,
    });
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_CODES.DISEASE_DETECTION_READ)
  async get(@CurrentAuth() context: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    return { success: true, data: await this.detections.get(context, id) };
  }

  @Delete(':id')
  @HttpCode(200)
  @RequirePermissions(PERMISSION_CODES.DISEASE_DETECTION_DELETE)
  async archive(@CurrentAuth() context: AuthContext, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.detections.archive(context, id);
    return { success: true, message: 'Disease scan archived' };
  }
}
