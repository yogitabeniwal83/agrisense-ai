import { ApiPropertyOptional } from '@nestjs/swagger';
import { CropCategory, CropStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const optionalTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

export class CropQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;

  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: CropCategory })
  @IsOptional()
  @IsEnum(CropCategory)
  category?: CropCategory;

  @ApiPropertyOptional({ enum: CropStatus, default: CropStatus.ACTIVE })
  @IsOptional()
  @IsEnum(CropStatus)
  status: CropStatus = CropStatus.ACTIVE;
}
