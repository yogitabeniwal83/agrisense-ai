import { ApiPropertyOptional } from '@nestjs/swagger';
import { WeatherAlertSeverity, WeatherAlertStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export class WeatherForecastQueryDto {
  @ApiPropertyOptional({ default: 24, minimum: 1, maximum: 168 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  hours = 24;

  @ApiPropertyOptional({ default: 7, minimum: 1, maximum: 14 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(14)
  days = 7;
}

export class WeatherHistoryQueryDto {
  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 50;
}

export class WeatherAlertQueryDto {
  @ApiPropertyOptional({ enum: WeatherAlertStatus, default: WeatherAlertStatus.ACTIVE })
  @IsOptional()
  @IsEnum(WeatherAlertStatus)
  status: WeatherAlertStatus = WeatherAlertStatus.ACTIVE;

  @ApiPropertyOptional({ enum: WeatherAlertSeverity })
  @IsOptional()
  @IsEnum(WeatherAlertSeverity)
  severity?: WeatherAlertSeverity;

  @ApiPropertyOptional({ default: 100, minimum: 1, maximum: 200 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 100;
}
