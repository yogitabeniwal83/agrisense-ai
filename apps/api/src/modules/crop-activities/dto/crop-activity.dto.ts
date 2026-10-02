import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { CropActivityType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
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

const decimalPattern = /^\d+(?:\.\d{1,8})?$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const optionalTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });

export class CreateCropActivityDto {
  @ApiProperty({ enum: CropActivityType }) @IsEnum(CropActivityType) type!: CropActivityType;
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
  @ApiProperty({ example: '2026-11-10' }) @IsDateString() activityDate!: string;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @Matches(decimalPattern)
  quantity?: string;
  @ApiPropertyOptional()
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @MaxLength(40)
  unit?: string;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @Matches(decimalPattern)
  cost?: string;
  @ApiPropertyOptional({ default: 'INR' })
  @Transform(optionalTrim)
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{3}$/)
  currency?: string;
}

export class UpdateCropActivityDto extends PartialType(CreateCropActivityDto) {}

export class CropActivityQueryDto {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
  @ApiPropertyOptional({ enum: CropActivityType })
  @IsOptional()
  @IsEnum(CropActivityType)
  type?: CropActivityType;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}
