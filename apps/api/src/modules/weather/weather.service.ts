import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CropCycleStatus, Prisma, WeatherAlertStatus, WeatherForecastKind } from '@prisma/client';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { WeatherCacheService, type WeatherCacheKind } from './cache/weather-cache.service';
import type {
  CurrentWeather,
  DailyWeather,
  HourlyWeather,
  NormalizedWeatherBundle,
  WeatherLocation,
  WeatherResponse,
} from './domain/weather.types';
import type { WeatherAlertQueryDto, WeatherHistoryQueryDto } from './dto/weather-query.dto';
import {
  WEATHER_PROVIDER,
  WeatherProviderError,
  type WeatherProvider,
} from './providers/weather-provider.interface';
import { WeatherAlertsService } from './weather-alerts.service';
import { WeatherIntelligenceService } from './weather-intelligence.service';

type WeatherPart = CurrentWeather | HourlyWeather[] | DailyWeather[];

@Injectable()
export class WeatherService {
  private readonly logger = new Logger(WeatherService.name);
  private readonly inflight = new Map<string, Promise<NormalizedWeatherBundle>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: WeatherCacheService,
    private readonly config: ConfigService,
    private readonly intelligence: WeatherIntelligenceService,
    private readonly alertsService: WeatherAlertsService,
    @Inject(WEATHER_PROVIDER) private readonly provider: WeatherProvider,
  ) {}

  async farmCurrent(context: AuthContext, farmId: string) {
    return this.part(await this.resolveFarm(context.organizationId, farmId), 'current');
  }

  async farmHourly(context: AuthContext, farmId: string, hours: number) {
    const response = await this.part<HourlyWeather[]>(
      await this.resolveFarm(context.organizationId, farmId),
      'hourly',
    );
    return { ...response, data: response.data.slice(0, hours) };
  }

  async farmDaily(context: AuthContext, farmId: string, days: number) {
    const response = await this.part<DailyWeather[]>(
      await this.resolveFarm(context.organizationId, farmId),
      'daily',
    );
    return { ...response, data: response.data.slice(0, days) };
  }

  async fieldCurrent(context: AuthContext, fieldId: string) {
    return this.part(await this.resolveField(context.organizationId, fieldId), 'current');
  }

  async fieldHourly(context: AuthContext, fieldId: string, hours: number) {
    const response = await this.part<HourlyWeather[]>(
      await this.resolveField(context.organizationId, fieldId),
      'hourly',
    );
    return { ...response, data: response.data.slice(0, hours) };
  }

  async fieldDaily(context: AuthContext, fieldId: string, days: number) {
    const response = await this.part<DailyWeather[]>(
      await this.resolveField(context.organizationId, fieldId),
      'daily',
    );
    return { ...response, data: response.data.slice(0, days) };
  }

  async farmSummary(context: AuthContext, farmId: string) {
    const location = await this.resolveFarm(context.organizationId, farmId);
    const bundle = await this.bundle(location);
    const alerts = await this.alertsService.list(
      context,
      { status: WeatherAlertStatus.ACTIVE, limit: 20 },
      { farmId },
    );
    return {
      current: bundle.response(bundle.bundle.current),
      daily: bundle.response(bundle.bundle.daily.slice(0, 3)),
      activeAlerts: alerts,
    };
  }

  async farmInsights(context: AuthContext, farmId: string) {
    const location = await this.resolveFarm(context.organizationId, farmId);
    return this.insights(location);
  }

  async fieldInsights(context: AuthContext, fieldId: string) {
    const location = await this.resolveField(context.organizationId, fieldId);
    return this.insights(location);
  }

  async farmAlerts(context: AuthContext, farmId: string, query: WeatherAlertQueryDto) {
    await this.resolveFarm(context.organizationId, farmId);
    return this.alertsService.list(context, query, { farmId });
  }

  async fieldAlerts(context: AuthContext, fieldId: string, query: WeatherAlertQueryDto) {
    const location = await this.resolveField(context.organizationId, fieldId);
    return this.alertsService.list(context, query, {
      farmId: location.farmId,
      fieldId: location.fieldId,
    });
  }

  async farmHistory(context: AuthContext, farmId: string, query: WeatherHistoryQueryDto) {
    await this.resolveFarm(context.organizationId, farmId);
    return this.prisma.weatherSnapshot.findMany({
      where: { organizationId: context.organizationId, farmId },
      orderBy: { observedAt: 'desc' },
      take: query.limit,
    });
  }

  alerts(context: AuthContext, query: WeatherAlertQueryDto) {
    return this.alertsService.list(context, query);
  }

  acknowledge(context: AuthContext, alertId: string) {
    return this.alertsService.acknowledge(context, alertId);
  }

  async refreshFarm(organizationId: string, farmId: string) {
    const location = await this.resolveFarm(organizationId, farmId);
    const bundle = await this.fetchAndCache(location);
    await this.persist(location, bundle);
    return bundle;
  }

  async refreshField(organizationId: string, fieldId: string) {
    const location = await this.resolveField(organizationId, fieldId);
    const bundle = await this.fetchAndCache(location);
    await this.persist(location, bundle);
    return bundle;
  }

  private async insights(location: WeatherLocation) {
    const result = await this.bundle(location);
    const cropContexts = await this.prisma.cropCycle.findMany({
      where: {
        organizationId: location.organizationId,
        farmId: location.farmId,
        fieldId: location.fieldId,
        status: CropCycleStatus.ACTIVE,
        deletedAt: null,
      },
      select: {
        id: true,
        crop: { select: { name: true } },
        field: { select: { name: true } },
        currentStageDefinition: { select: { name: true } },
      },
    });
    return result.response(
      this.intelligence.insights(
        result.bundle,
        cropContexts.map((cycle) => ({
          cropCycleId: cycle.id,
          cropName: cycle.crop.name,
          fieldName: cycle.field.name,
          currentStage: cycle.currentStageDefinition?.name ?? null,
        })),
      ),
    );
  }

  private async part<T extends WeatherPart>(location: WeatherLocation, kind: WeatherCacheKind) {
    const cached = await this.cache.get<T>(kind, location.latitude, location.longitude);
    if (cached && !cached.stale)
      return this.response(location, cached.value, this.provider.name, cached.fetchedAt, false);
    try {
      const bundle = await this.fetchAndCache(location);
      await this.persist(location, bundle);
      return this.response(location, bundle[kind] as T, bundle.provider, bundle.fetchedAt, false);
    } catch (error) {
      if (cached)
        return this.response(location, cached.value, this.provider.name, cached.fetchedAt, true);
      this.providerUnavailable(error);
    }
  }

  private async bundle(location: WeatherLocation) {
    const [current, hourly, daily] = await Promise.all([
      this.cache.get<CurrentWeather>('current', location.latitude, location.longitude),
      this.cache.get<HourlyWeather[]>('hourly', location.latitude, location.longitude),
      this.cache.get<DailyWeather[]>('daily', location.latitude, location.longitude),
    ]);
    if (current && hourly && daily && !current.stale && !hourly.stale && !daily.stale) {
      const bundle: NormalizedWeatherBundle = {
        provider: this.provider.name,
        fetchedAt: current.fetchedAt,
        current: current.value,
        hourly: hourly.value,
        daily: daily.value,
        providerAlerts: [],
      };
      return {
        bundle,
        response: <T>(data: T) =>
          this.response(location, data, bundle.provider, bundle.fetchedAt, false),
      };
    }
    try {
      const fresh = await this.fetchAndCache(location);
      await this.persist(location, fresh);
      return {
        bundle: fresh,
        response: <T>(data: T) =>
          this.response(location, data, fresh.provider, fresh.fetchedAt, false),
      };
    } catch (error) {
      if (current && hourly && daily) {
        const staleBundle: NormalizedWeatherBundle = {
          provider: this.provider.name,
          fetchedAt: current.fetchedAt,
          current: current.value,
          hourly: hourly.value,
          daily: daily.value,
          providerAlerts: [],
        };
        return {
          bundle: staleBundle,
          response: <T>(data: T) =>
            this.response(location, data, staleBundle.provider, staleBundle.fetchedAt, true),
        };
      }
      this.providerUnavailable(error);
    }
  }

  private async fetchAndCache(location: WeatherLocation) {
    const key = this.cache.coordinateKey(location.latitude, location.longitude);
    let request = this.inflight.get(key);
    if (!request) {
      request = this.provider.getWeather(location.latitude, location.longitude);
      this.inflight.set(key, request);
      void request.then(
        () => this.inflight.delete(key),
        () => this.inflight.delete(key),
      );
    }
    const bundle = await request;
    await Promise.all([
      this.cache.set(
        'current',
        location.latitude,
        location.longitude,
        bundle.current,
        bundle.fetchedAt,
      ),
      this.cache.set(
        'hourly',
        location.latitude,
        location.longitude,
        bundle.hourly,
        bundle.fetchedAt,
      ),
      this.cache.set(
        'daily',
        location.latitude,
        location.longitude,
        bundle.daily,
        bundle.fetchedAt,
      ),
    ]);
    return bundle;
  }

  private async persist(location: WeatherLocation, bundle: NormalizedWeatherBundle) {
    try {
      const cutoff = new Date(
        Date.now() - (this.config.get<number>('weather.snapshotMinMinutes') ?? 30) * 60_000,
      );
      const recent = await this.prisma.weatherSnapshot.findFirst({
        where: {
          organizationId: location.organizationId,
          farmId: location.farmId,
          fieldId: location.fieldId ?? null,
          capturedAt: { gte: cutoff },
        },
        select: { id: true },
      });
      if (!recent) {
        const hourlyFrom = bundle.hourly[0]?.forecastAt ?? bundle.fetchedAt;
        const hourlyTo = bundle.hourly.at(-1)?.forecastAt ?? hourlyFrom;
        const dailyFrom = bundle.daily[0]?.forecastDate ?? bundle.fetchedAt;
        const dailyTo = bundle.daily.at(-1)?.forecastDate ?? dailyFrom;
        await this.prisma.$transaction([
          this.prisma.weatherSnapshot.create({
            data: {
              organizationId: location.organizationId,
              farmId: location.farmId,
              fieldId: location.fieldId,
              provider: bundle.provider,
              latitude: new Prisma.Decimal(location.latitude),
              longitude: new Prisma.Decimal(location.longitude),
              observedAt: new Date(bundle.current.observedAt),
              temperatureC: new Prisma.Decimal(bundle.current.temperatureC),
              feelsLikeC: decimal(bundle.current.feelsLikeC),
              humidityPercent: decimal(bundle.current.humidityPercent),
              windSpeedKph: decimal(bundle.current.windSpeedKph),
              windGustKph: decimal(bundle.current.windGustKph),
              precipitationMm: decimal(bundle.current.precipitationMm),
              rainMm: decimal(bundle.current.rainMm),
              pressureHpa: decimal(bundle.current.pressureHpa),
              visibilityKm: decimal(bundle.current.visibilityKm),
              conditionCode: bundle.current.conditionCode,
              conditionLabel: bundle.current.conditionLabel,
              rawPayload: bundle.rawPayload === undefined ? undefined : json(bundle.rawPayload),
            },
          }),
          this.prisma.weatherForecastSnapshot.create({
            data: {
              organizationId: location.organizationId,
              farmId: location.farmId,
              fieldId: location.fieldId,
              kind: WeatherForecastKind.HOURLY,
              provider: bundle.provider,
              latitude: new Prisma.Decimal(location.latitude),
              longitude: new Prisma.Decimal(location.longitude),
              forecastFrom: new Date(hourlyFrom),
              forecastTo: new Date(hourlyTo),
              payload: json(bundle.hourly),
              expiresAt: new Date(
                Date.now() + (this.config.get<number>('weather.hourlyTtlSeconds') ?? 1800) * 1000,
              ),
            },
          }),
          this.prisma.weatherForecastSnapshot.create({
            data: {
              organizationId: location.organizationId,
              farmId: location.farmId,
              fieldId: location.fieldId,
              kind: WeatherForecastKind.DAILY,
              provider: bundle.provider,
              latitude: new Prisma.Decimal(location.latitude),
              longitude: new Prisma.Decimal(location.longitude),
              forecastFrom: new Date(`${dailyFrom.slice(0, 10)}T00:00:00Z`),
              forecastTo: new Date(`${dailyTo.slice(0, 10)}T23:59:59Z`),
              payload: json(bundle.daily),
              expiresAt: new Date(
                Date.now() + (this.config.get<number>('weather.dailyTtlSeconds') ?? 3600) * 1000,
              ),
            },
          }),
        ]);
      }
      await this.alertsService.evaluate(location, bundle);
    } catch (error) {
      this.logger.warn(`Weather persistence failed for farm ${location.farmId}: ${String(error)}`);
    }
  }

  private async resolveFarm(organizationId: string, farmId: string): Promise<WeatherLocation> {
    const farm = await this.prisma.farm.findFirst({
      where: { id: farmId, organizationId, deletedAt: null },
      select: { id: true, name: true, latitude: true, longitude: true },
    });
    if (!farm) throw new ApiException('Farm not found', 'FARM_NOT_FOUND', HttpStatus.NOT_FOUND);
    if (farm.latitude === null || farm.longitude === null) this.locationUnavailable();
    return {
      organizationId,
      farmId: farm.id,
      farmName: farm.name,
      latitude: farm.latitude.toNumber(),
      longitude: farm.longitude.toNumber(),
      resolvedFrom: 'FARM',
    };
  }

  private async resolveField(organizationId: string, fieldId: string): Promise<WeatherLocation> {
    const field = await this.prisma.field.findFirst({
      where: { id: fieldId, organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        latitude: true,
        longitude: true,
        farm: { select: { id: true, name: true, latitude: true, longitude: true } },
      },
    });
    if (!field) throw new ApiException('Field not found', 'FIELD_NOT_FOUND', HttpStatus.NOT_FOUND);
    const fieldCoordinates = field.latitude !== null && field.longitude !== null;
    const farmCoordinates = field.farm.latitude !== null && field.farm.longitude !== null;
    if (!fieldCoordinates && !farmCoordinates) this.locationUnavailable();
    return {
      organizationId,
      farmId: field.farm.id,
      farmName: field.farm.name,
      fieldId: field.id,
      fieldName: field.name,
      latitude: (fieldCoordinates ? field.latitude : field.farm.latitude)!.toNumber(),
      longitude: (fieldCoordinates ? field.longitude : field.farm.longitude)!.toNumber(),
      resolvedFrom: fieldCoordinates ? 'FIELD' : 'FARM',
    };
  }

  private response<T>(
    location: WeatherLocation,
    data: T,
    provider: string,
    fetchedAt: string,
    stale: boolean,
  ): WeatherResponse<T> {
    const publicLocation: WeatherResponse<T>['location'] = {
      farmId: location.farmId,
      farmName: location.farmName,
      fieldId: location.fieldId,
      fieldName: location.fieldName,
      latitude: location.latitude,
      longitude: location.longitude,
      resolvedFrom: location.resolvedFrom,
    };
    return { data, provider, fetchedAt, stale, location: publicLocation };
  }

  private providerUnavailable(error: unknown): never {
    const detail =
      error instanceof WeatherProviderError ? error.message : 'Weather provider failed';
    this.logger.warn(detail);
    throw new ApiException(
      'Weather data is temporarily unavailable',
      'WEATHER_PROVIDER_UNAVAILABLE',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }

  private locationUnavailable(): never {
    throw new ApiException(
      'Weather requires coordinates on the field or its farm',
      'WEATHER_LOCATION_UNAVAILABLE',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}

function decimal(value: number | null) {
  return value === null ? undefined : new Prisma.Decimal(value);
}

function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}
