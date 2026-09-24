import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { AreaUnit, FarmStatus, FarmType, IrrigationSource, SoilType } from '@prisma/client';

const decimalPattern = /^\d+(?:\.\d{1,8})?$/;
const coordinatePattern = /^-?\d+(?:\.\d{1,8})?$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const optionalTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });

export class CreateFarmDto {
  @ApiProperty({ example: 'Green Valley Farm' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'GREEN-01' })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)
  @MaxLength(40)
  code?: string;

  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ enum: FarmType, default: FarmType.OWNED })
  @IsOptional()
  @IsEnum(FarmType)
  farmType?: FarmType;

  @ApiProperty({ example: '16.5', type: String })
  @IsString()
  @Matches(decimalPattern)
  totalArea!: string;

  @ApiProperty({ enum: AreaUnit })
  @IsEnum(AreaUnit)
  areaUnit!: AreaUnit;

  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine1?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine2?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  village?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  district?: string;

  @ApiProperty({ example: 'Haryana' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  state!: string;

  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;
  @ApiPropertyOptional({ default: 'India' })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  country?: string;

  @ApiPropertyOptional({ example: '29.6857', type: String })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @Matches(coordinatePattern)
  latitude?: string;

  @ApiPropertyOptional({ example: '76.9905', type: String })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @Matches(coordinatePattern)
  longitude?: string;

  @ApiPropertyOptional({ enum: SoilType }) @IsOptional() @IsEnum(SoilType) soilType?: SoilType;
  @ApiPropertyOptional({ enum: IrrigationSource, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsEnum(IrrigationSource, { each: true })
  irrigationSources?: IrrigationSource[];
}

export class UpdateFarmDto extends PartialType(CreateFarmDto) {
  @ApiPropertyOptional({ enum: [FarmStatus.ACTIVE, FarmStatus.INACTIVE] })
  @IsOptional()
  @IsEnum(FarmStatus)
  status?: FarmStatus;
}

export class FarmQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsOptional() @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
  @ApiPropertyOptional({ enum: FarmStatus }) @IsOptional() @IsEnum(FarmStatus) status?: FarmStatus;
  @ApiPropertyOptional({ enum: FarmType }) @IsOptional() @IsEnum(FarmType) farmType?: FarmType;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  state?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  district?: string;
  @ApiPropertyOptional({ enum: ['name', 'createdAt', 'totalArea', 'state'] })
  @IsOptional()
  @IsEnum(['name', 'createdAt', 'totalArea', 'state'])
  sortBy: 'name' | 'createdAt' | 'totalArea' | 'state' = 'createdAt';
  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
