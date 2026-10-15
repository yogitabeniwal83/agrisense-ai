import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  MarketAlertStatus,
  MarketPriceUnit,
  MarketStatus,
  MarketWatchDirection,
  MarketWatchStatus,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

export class MarketListQueryDto {
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() search?: string;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() state?: string;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() district?: string;
  @ApiPropertyOptional({ enum: MarketStatus })
  @IsOptional()
  @IsEnum(MarketStatus)
  status: MarketStatus = MarketStatus.ACTIVE;
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;
}

export class RelevantMarketsQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() farmId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() fieldId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() cropId?: string;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() state?: string;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() district?: string;
  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class MarketPriceQueryDto extends RelevantMarketsQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() marketId?: string;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() grade?: string;
  @ApiPropertyOptional({ enum: MarketPriceUnit })
  @IsOptional()
  @IsEnum(MarketPriceUnit)
  unit?: MarketPriceUnit;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @Matches(/^[A-Za-z]{3}$/) currency?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional({ default: 100, maximum: 500 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit = 100;
}

export class CropSummaryQueryDto {
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() state?: string;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() district?: string;
  @ApiPropertyOptional({ enum: [7, 30, 90], default: 30 })
  @Type(() => Number)
  @IsIn([7, 30, 90])
  days: 7 | 30 | 90 = 30;
}

export class CreateMarketWatchDto {
  @ApiProperty() @IsUUID() cropId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() marketId?: string;
  @ApiPropertyOptional() @Transform(trim) @IsOptional() @IsString() @MaxLength(120) state?: string;
  @ApiPropertyOptional()
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  district?: string;
  @ApiProperty({ type: String, example: '5000.00' })
  @IsString()
  @Matches(/^(?=.*[1-9])\d+(?:\.\d{1,2})?$/, {
    message: 'targetPrice must be greater than zero with at most 2 decimal places',
  })
  targetPrice!: string;
  @ApiPropertyOptional({ default: 'INR' })
  @Transform(trim)
  @IsOptional()
  @Matches(/^[A-Za-z]{3}$/)
  currency?: string;
  @ApiPropertyOptional({ enum: MarketPriceUnit, default: MarketPriceUnit.QUINTAL })
  @IsOptional()
  @IsEnum(MarketPriceUnit)
  unit?: MarketPriceUnit;
  @ApiProperty({ enum: MarketWatchDirection })
  @IsEnum(MarketWatchDirection)
  direction!: MarketWatchDirection;
}

export class UpdateMarketWatchDto extends PartialType(CreateMarketWatchDto) {
  @ApiPropertyOptional({ enum: MarketWatchStatus })
  @IsOptional()
  @IsEnum(MarketWatchStatus)
  status?: MarketWatchStatus;
}

export class MarketWatchQueryDto {
  @ApiPropertyOptional({ enum: MarketWatchStatus })
  @IsOptional()
  @IsEnum(MarketWatchStatus)
  status?: MarketWatchStatus;
}

export class MarketAlertQueryDto {
  @ApiPropertyOptional({ enum: MarketAlertStatus, default: MarketAlertStatus.ACTIVE })
  @IsOptional()
  @IsEnum(MarketAlertStatus)
  status: MarketAlertStatus = MarketAlertStatus.ACTIVE;
  @ApiPropertyOptional({ default: 100, maximum: 200 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 100;
}
