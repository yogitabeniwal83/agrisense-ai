import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { RedisWireClient } from '../src/modules/weather/cache/redis-wire.client';
import { WeatherCacheService } from '../src/modules/weather/cache/weather-cache.service';
import type { WeatherProvider } from '../src/modules/weather/providers/weather-provider.interface';
import type { WeatherAlertsService } from '../src/modules/weather/weather-alerts.service';
import type { WeatherIntelligenceService } from '../src/modules/weather/weather-intelligence.service';
import { WeatherService } from '../src/modules/weather/weather.service';
import type { AuthContext } from '../src/common/interfaces/auth-context.interface';
import { ApiException } from '../src/common/exceptions/api.exception';

describe('WeatherService location and stale fallback', () => {
  const context = { organizationId: 'org-a', userId: 'user-a' } as AuthContext;
  const config = new ConfigService({
    redis: { enabled: false },
    weather: {
      currentTtlSeconds: 1,
      hourlyTtlSeconds: 1,
      dailyTtlSeconds: 1,
      staleTtlSeconds: 600,
      snapshotMinMinutes: 30,
    },
  });

  it('uses farm coordinates when a scoped field has no coordinates', async () => {
    const prisma = prismaMock({ latitude: null, longitude: null });
    const provider = { name: 'test', getWeather: jest.fn().mockResolvedValue(bundle()) };
    const service = createService(prisma, provider);

    const response = await service.fieldCurrent(context, 'field-a');

    expect(provider.getWeather).toHaveBeenCalledWith(28.6, 77.2);
    expect(response.location).toEqual(
      expect.objectContaining({ resolvedFrom: 'FARM', fieldId: 'field-a' }),
    );
    expect(prisma.field.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) }),
    );
  });

  it('keeps farm weather lookup scoped to the authenticated organization', async () => {
    const prisma = prismaMock({ latitude: 28.6, longitude: 77.2 });
    prisma.farm = {
      findFirst: jest.fn().mockResolvedValue({
        id: 'farm-a',
        name: 'Green Farm',
        latitude: { toNumber: () => 28.6 },
        longitude: { toNumber: () => 77.2 },
      }),
    };
    const provider = { name: 'test', getWeather: jest.fn().mockResolvedValue(bundle()) };
    const service = createService(prisma, provider);

    await service.farmCurrent(context, 'farm-a');

    expect(prisma.farm.findFirst).toHaveBeenCalledWith({
      where: { id: 'farm-a', organizationId: 'org-a', deletedAt: null },
      select: { id: true, name: true, latitude: true, longitude: true },
    });
  });

  it('rejects missing field and farm coordinates without inventing a location', async () => {
    const prisma = prismaMock(
      { latitude: null, longitude: null },
      { latitude: null, longitude: null },
    );
    const service = createService(prisma, { name: 'test', getWeather: jest.fn() });
    try {
      await service.fieldCurrent(context, 'field-a');
      throw new Error('Expected fieldCurrent to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).getResponse()).toMatchObject({
        code: 'WEATHER_LOCATION_UNAVAILABLE',
      });
    }
  });

  it('returns explicitly stale cached data when the provider fails', async () => {
    const prisma = prismaMock({ latitude: 28.6, longitude: 77.2 });
    const provider = {
      name: 'test',
      getWeather: jest.fn().mockRejectedValue(new Error('offline')),
    };
    const cache = new WeatherCacheService(config, new RedisWireClient(config));
    await cache.set(
      'current',
      28.6,
      77.2,
      bundle().current,
      new Date(Date.now() - 5_000).toISOString(),
    );
    const service = createService(prisma, provider, cache);

    await expect(service.fieldCurrent(context, 'field-a')).resolves.toEqual(
      expect.objectContaining({ stale: true }),
    );
  });

  function createService(
    prisma: ReturnType<typeof prismaMock>,
    provider: Partial<WeatherProvider>,
    cache = new WeatherCacheService(config, new RedisWireClient(config)),
  ) {
    return new WeatherService(
      prisma as unknown as PrismaService,
      cache,
      config,
      {} as WeatherIntelligenceService,
      { evaluate: jest.fn(), list: jest.fn() } as unknown as WeatherAlertsService,
      provider as WeatherProvider,
    );
  }
});

function prismaMock(
  fieldCoordinates: { latitude: number | null; longitude: number | null },
  farmCoordinates: { latitude: number | null; longitude: number | null } = {
    latitude: 28.6,
    longitude: 77.2,
  },
) {
  const decimal = (value: number | null) => (value === null ? null : { toNumber: () => value });
  return {
    farm: {
      findFirst: jest.fn(),
    },
    field: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'field-a',
        name: 'North',
        latitude: decimal(fieldCoordinates.latitude),
        longitude: decimal(fieldCoordinates.longitude),
        farm: {
          id: 'farm-a',
          name: 'Green Farm',
          latitude: decimal(farmCoordinates.latitude),
          longitude: decimal(farmCoordinates.longitude),
        },
      }),
    },
    weatherSnapshot: { findFirst: jest.fn().mockResolvedValue({ id: 'recent' }) },
  };
}

function bundle() {
  return {
    provider: 'test',
    fetchedAt: new Date().toISOString(),
    current: {
      observedAt: new Date().toISOString(),
      temperatureC: 30,
      feelsLikeC: 31,
      humidityPercent: 60,
      windSpeedKph: 10,
      windGustKph: 15,
      precipitationMm: 0,
      rainMm: 0,
      pressureHpa: 1005,
      visibilityKm: 10,
      conditionCode: '0',
      conditionLabel: 'Clear sky',
    },
    hourly: [],
    daily: [],
    providerAlerts: [],
  };
}
