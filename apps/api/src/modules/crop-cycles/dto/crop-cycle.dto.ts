import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { AreaUnit, CropCycleStatus, CropSeason } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const decimalPattern = /^\d+(?:\.\d{1,8})?$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const optionalTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });

export class CreateCropCycleDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() cropId!: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() cropVarietyId?: string;
  @ApiProperty({ example: 'Wheat 2026-27' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;
  @ApiProperty({ enum: CropSeason }) @IsEnum(CropSeason) season!: CropSeason;
  @ApiProperty({ example: '2026-27' })
  @Transform(trim)
  @IsString()
  @MinLength(4)
  @MaxLength(20)
  seasonYear!: string;
  @ApiProperty({ example: '2026-11-10' }) @IsDateString() sowingDate!: string;
  @ApiPropertyOptional({ example: '2027-04-10' })
  @IsOptional()
  @IsDateString()
  expectedHarvestDate?: string;
  @ApiProperty({ example: '5', type: String })
  @IsString()
  @Matches(decimalPattern)
  cultivationArea!: string;
  @ApiProperty({ enum: AreaUnit }) @IsEnum(AreaUnit) areaUnit!: AreaUnit;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @Matches(decimalPattern)
  expectedYield?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  expectedYieldUnit?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateCropCycleDto extends PartialType(
  OmitType(CreateCropCycleDto, ['cropId', 'sowingDate'] as const),
) {
  @ApiPropertyOptional({ example: '2026-11-10' })
  @IsOptional()
  @IsDateString()
  sowingDate?: string;
}

export class HarvestCropCycleDto {
  @ApiProperty({ example: '2027-04-08' }) @IsDateString() actualHarvestDate!: string;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @Matches(decimalPattern)
  actualYield?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  actualYieldUnit?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class FailCropCycleDto {
  @ApiProperty({ example: 'Crop damaged due to flooding' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  reason!: string;
  @ApiProperty({ example: '2027-01-15' }) @IsDateString() date!: string;
  @ApiPropertyOptional({ example: 'Severe pest infestation damaged the crop.' })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class CropCycleQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() farmId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() fieldId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() cropId?: string;
  @ApiPropertyOptional({ enum: CropCycleStatus })
  @IsOptional()
  @IsEnum(CropCycleStatus)
  status?: CropCycleStatus;
  @ApiPropertyOptional({ enum: CropSeason }) @IsOptional() @IsEnum(CropSeason) season?: CropSeason;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  seasonYear?: string;
  @ApiPropertyOptional({ enum: ['createdAt', 'sowingDate', 'expectedHarvestDate', 'name'] })
  @IsOptional()
  @IsEnum(['createdAt', 'sowingDate', 'expectedHarvestDate', 'name'])
  sortBy: 'createdAt' | 'sowingDate' | 'expectedHarvestDate' | 'name' = 'createdAt';
  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
