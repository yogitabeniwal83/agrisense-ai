import { Transform, Type } from 'class-transformer';
import {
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
import { AreaUnit, FieldStatus, SoilType } from '@prisma/client';

const decimalPattern = /^\d+(?:\.\d{1,8})?$/;
const coordinatePattern = /^-?\d+(?:\.\d{1,8})?$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const optionalTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });

export class CreateFieldDto {
  @ApiProperty({ example: 'North Field' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;
  @ApiPropertyOptional({ example: 'NORTH-01' })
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
  @ApiProperty({ example: '5', type: String }) @IsString() @Matches(decimalPattern) area!: string;
  @ApiProperty({ enum: AreaUnit }) @IsEnum(AreaUnit) areaUnit!: AreaUnit;
  @ApiPropertyOptional({ enum: SoilType }) @IsOptional() @IsEnum(SoilType) soilType?: SoilType;
  @ApiPropertyOptional({ type: String })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @Matches(coordinatePattern)
  latitude?: string;
  @ApiPropertyOptional({ type: String })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @Matches(coordinatePattern)
  longitude?: string;
}

export class UpdateFieldDto extends PartialType(CreateFieldDto) {
  @ApiPropertyOptional({ enum: [FieldStatus.ACTIVE, FieldStatus.INACTIVE] })
  @IsOptional()
  @IsEnum(FieldStatus)
  status?: FieldStatus;
}

export class FieldQueryDto {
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
  @ApiPropertyOptional() @IsOptional() @IsString() farmId?: string;
  @ApiPropertyOptional({ enum: FieldStatus })
  @IsOptional()
  @IsEnum(FieldStatus)
  status?: FieldStatus;
  @ApiPropertyOptional({ enum: SoilType }) @IsOptional() @IsEnum(SoilType) soilType?: SoilType;
  @ApiPropertyOptional({ enum: ['name', 'createdAt', 'area'] })
  @IsOptional()
  @IsEnum(['name', 'createdAt', 'area'])
  sortBy: 'name' | 'createdAt' | 'area' = 'createdAt';
  @ApiPropertyOptional({ enum: ['asc', 'desc'] }) @IsOptional() @IsEnum(['asc', 'desc']) sortOrder:
    'asc' | 'desc' = 'desc';
}
