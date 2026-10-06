import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { CurrentAuth } from '../auth/decorators/current-auth.decorator';
import { PERMISSION_CODES } from '../rbac/constants/rbac.constants';
import { RequirePermissions } from '../rbac/decorators/require-permissions.decorator';
import {
  WeatherAlertQueryDto,
  WeatherForecastQueryDto,
  WeatherHistoryQueryDto,
} from './dto/weather-query.dto';
import { WeatherService } from './weather.service';

@ApiTags('Weather')
@ApiBearerAuth('access-token')
@Controller('weather')
export class WeatherController {
  constructor(private readonly weather: WeatherService) {}

  @Get('farms/:farmId/current')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  currentForFarm(@CurrentAuth() context: AuthContext, @Param('farmId') farmId: string) {
    return this.ok(this.weather.farmCurrent(context, farmId));
  }

  @Get('farms/:farmId/hourly')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  hourlyForFarm(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') farmId: string,
    @Query() query: WeatherForecastQueryDto,
  ) {
    return this.ok(this.weather.farmHourly(context, farmId, query.hours));
  }

  @Get('farms/:farmId/daily')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  dailyForFarm(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') farmId: string,
    @Query() query: WeatherForecastQueryDto,
  ) {
    return this.ok(this.weather.farmDaily(context, farmId, query.days));
  }

  @Get('farms/:farmId/summary')
  @ApiOperation({ summary: 'Get current weather, short forecast, and active farm alerts' })
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ, PERMISSION_CODES.WEATHER_ALERT_READ)
  summaryForFarm(@CurrentAuth() context: AuthContext, @Param('farmId') farmId: string) {
    return this.ok(this.weather.farmSummary(context, farmId));
  }

  @Get('farms/:farmId/insights')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  insightsForFarm(@CurrentAuth() context: AuthContext, @Param('farmId') farmId: string) {
    return this.ok(this.weather.farmInsights(context, farmId));
  }

  @Get('farms/:farmId/alerts')
  @RequirePermissions(PERMISSION_CODES.WEATHER_ALERT_READ)
  alertsForFarm(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') farmId: string,
    @Query() query: WeatherAlertQueryDto,
  ) {
    return this.ok(this.weather.farmAlerts(context, farmId, query));
  }

  @Get('farms/:farmId/history')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  historyForFarm(
    @CurrentAuth() context: AuthContext,
    @Param('farmId') farmId: string,
    @Query() query: WeatherHistoryQueryDto,
  ) {
    return this.ok(this.weather.farmHistory(context, farmId, query));
  }

  @Get('fields/:fieldId/current')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  currentForField(@CurrentAuth() context: AuthContext, @Param('fieldId') fieldId: string) {
    return this.ok(this.weather.fieldCurrent(context, fieldId));
  }

  @Get('fields/:fieldId/hourly')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  hourlyForField(
    @CurrentAuth() context: AuthContext,
    @Param('fieldId') fieldId: string,
    @Query() query: WeatherForecastQueryDto,
  ) {
    return this.ok(this.weather.fieldHourly(context, fieldId, query.hours));
  }

  @Get('fields/:fieldId/daily')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  dailyForField(
    @CurrentAuth() context: AuthContext,
    @Param('fieldId') fieldId: string,
    @Query() query: WeatherForecastQueryDto,
  ) {
    return this.ok(this.weather.fieldDaily(context, fieldId, query.days));
  }

  @Get('fields/:fieldId/insights')
  @RequirePermissions(PERMISSION_CODES.WEATHER_READ)
  insightsForField(@CurrentAuth() context: AuthContext, @Param('fieldId') fieldId: string) {
    return this.ok(this.weather.fieldInsights(context, fieldId));
  }

  @Get('fields/:fieldId/alerts')
  @RequirePermissions(PERMISSION_CODES.WEATHER_ALERT_READ)
  alertsForField(
    @CurrentAuth() context: AuthContext,
    @Param('fieldId') fieldId: string,
    @Query() query: WeatherAlertQueryDto,
  ) {
    return this.ok(this.weather.fieldAlerts(context, fieldId, query));
  }

  @Get('alerts')
  @RequirePermissions(PERMISSION_CODES.WEATHER_ALERT_READ)
  alerts(@CurrentAuth() context: AuthContext, @Query() query: WeatherAlertQueryDto) {
    return this.ok(this.weather.alerts(context, query));
  }

  @Post('alerts/:alertId/acknowledge')
  @RequirePermissions(PERMISSION_CODES.WEATHER_ALERT_ACKNOWLEDGE)
  acknowledge(@CurrentAuth() context: AuthContext, @Param('alertId') alertId: string) {
    return this.ok(this.weather.acknowledge(context, alertId), 'Weather alert acknowledged');
  }

  private async ok<T>(value: Promise<T>, message?: string) {
    return { success: true, data: await value, ...(message ? { message } : {}) };
  }
}
