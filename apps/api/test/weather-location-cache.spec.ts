import { ConfigService } from '@nestjs/config';
import { WeatherAlertStatus } from '@prisma/client';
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

  it('uses field coordinates when the selected field has its own location', async () => {
    const prisma = prismaMock({ latitude: 30.1, longitude: 76.9 });
    const provider = { name: 'test', getWeather: jest.fn().mockResolvedValue(bundle()) };
    const service = createService(prisma, provider);

    const response = await service.fieldCurrent(context, 'field-a');

    expect(provider.getWeather).toHaveBeenCalledWith(30.1, 76.9);
    expect(response.location).toEqual(
      expect.objectContaining({
        farmId: 'farm-a',
        fieldId: 'field-a',
        latitude: 30.1,
        longitude: 76.9,
        resolvedFrom: 'FIELD',
      }),
    );
  });

  it('refreshes and persists field-scoped weather and alerts with the field identity', async () => {
    const prisma = prismaMock({ latitude: 30.1, longitude: 76.9 });
    prisma.weatherSnapshot.findFirst.mockResolvedValue(null);
    const provider = { name: 'test', getWeather: jest.fn().mockResolvedValue(bundle()) };
    const alerts = { evaluate: jest.fn(), list: jest.fn() };
    const service = createService(prisma, provider, undefined, alerts);

    await service.refreshField('org-a', 'field-a');

    expect(provider.getWeather).toHaveBeenCalledWith(30.1, 76.9);
    expect(prisma.weatherSnapshot.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        organizationId: 'org-a',
        farmId: 'farm-a',
        fieldId: 'field-a',
      }),
      select: { id: true },
    });
    expect(prisma.weatherSnapshot.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: 'org-a',
        farmId: 'farm-a',
        fieldId: 'field-a',
        latitude: expect.anything(),
        longitude: expect.anything(),
      }),
    });
    expect(prisma.weatherForecastSnapshot.create).toHaveBeenCalledTimes(2);
    expect(prisma.weatherForecastSnapshot.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ farmId: 'farm-a', fieldId: 'field-a' }),
    });
    expect(alerts.evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-a',
        farmId: 'farm-a',
        fieldId: 'field-a',
        latitude: 30.1,
        longitude: 76.9,
        resolvedFrom: 'FIELD',
      }),
      expect.objectContaining({ provider: 'test' }),
    );
  });

  it('deduplicates simultaneous provider requests at the same coordinates but persists each scope', async () => {
    const prisma = prismaMock({ latitude: 28.6, longitude: 77.2 });
    prisma.farm.findFirst.mockResolvedValue({
      id: 'farm-a',
      name: 'Green Farm',
      latitude: { toNumber: () => 28.6 },
      longitude: { toNumber: () => 77.2 },
    });
    let resolveProvider!: (value: ReturnType<typeof bundle>) => void;
    const providerRequest = new Promise<ReturnType<typeof bundle>>((resolve) => {
      resolveProvider = resolve;
    });
    const provider = { name: 'test', getWeather: jest.fn().mockReturnValue(providerRequest) };
    const alerts = { evaluate: jest.fn(), list: jest.fn() };
    const service = createService(prisma, provider, undefined, alerts);

    const farmRefresh = service.refreshFarm('org-a', 'farm-a');
    const fieldRefresh = service.refreshField('org-a', 'field-a');
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(provider.getWeather).toHaveBeenCalledTimes(1);
    resolveProvider(bundle());
    await Promise.all([farmRefresh, fieldRefresh]);

    expect(alerts.evaluate).toHaveBeenCalledTimes(2);
    expect(alerts.evaluate.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ farmId: 'farm-a', resolvedFrom: 'FARM' }),
    );
    expect(alerts.evaluate.mock.calls[0]?.[0]).not.toHaveProperty('fieldId');
    expect(alerts.evaluate).toHaveBeenCalledWith(
      expect.objectContaining({ farmId: 'farm-a', fieldId: 'field-a' }),
      expect.anything(),
    );
  });

  it('keeps weather caches isolated for fields with different coordinates', async () => {
    const prisma = prismaMock({ latitude: 28.6, longitude: 77.2 });
    const fields = {
      'field-a': { latitude: 28.6, longitude: 77.2 },
      'field-b': { latitude: 12.9716, longitude: 77.5946 },
    };
    prisma.field.findFirst.mockImplementation(({ where }: { where: { id: string } }) => {
      const coordinates = fields[where.id as keyof typeof fields];
      return coordinates
        ? {
            id: where.id,
            name: where.id,
            latitude: { toNumber: () => coordinates.latitude },
            longitude: { toNumber: () => coordinates.longitude },
            farm: {
              id: 'farm-a',
              name: 'Green Farm',
              latitude: { toNumber: () => 28.6 },
              longitude: { toNumber: () => 77.2 },
            },
          }
        : null;
    });
    const provider = { name: 'test', getWeather: jest.fn().mockResolvedValue(bundle()) };
    const service = createService(prisma, provider);

    const first = await service.fieldCurrent(context, 'field-a');
    const second = await service.fieldCurrent(context, 'field-b');
    const cachedFirst = await service.fieldCurrent(context, 'field-a');

    expect(first.location).toEqual(expect.objectContaining({ latitude: 28.6, longitude: 77.2 }));
    expect(second.location).toEqual(
      expect.objectContaining({ latitude: 12.9716, longitude: 77.5946 }),
    );
    expect(cachedFirst.location).toEqual(
      expect.objectContaining({ latitude: 28.6, longitude: 77.2 }),
    );
    expect(provider.getWeather).toHaveBeenNthCalledWith(1, 28.6, 77.2);
    expect(provider.getWeather).toHaveBeenNthCalledWith(2, 12.9716, 77.5946);
    expect(provider.getWeather).toHaveBeenCalledTimes(2);
  });

  it('fetches and caches weather independently for farms with distinct coordinates', async () => {
    const prisma = prismaMock({ latitude: null, longitude: null });
    const farms = {
      'farm-a': { name: 'Green Farm', latitude: 28.6, longitude: 77.2 },
      'farm-b': { name: 'River Farm', latitude: 30.1, longitude: 76.9 },
    };
    prisma.farm.findFirst = jest.fn().mockImplementation(({ where }: { where: { id: string } }) => {
      const farm = farms[where.id as keyof typeof farms];
      return farm
        ? {
            id: where.id,
            name: farm.name,
            latitude: { toNumber: () => farm.latitude },
            longitude: { toNumber: () => farm.longitude },
          }
        : null;
    });
    const provider = { name: 'test', getWeather: jest.fn().mockResolvedValue(bundle()) };
    const service = createService(prisma, provider);

    const first = await service.farmCurrent(context, 'farm-a');
    const second = await service.farmCurrent(context, 'farm-b');
    const cachedFirst = await service.farmCurrent(context, 'farm-a');

    expect(first.location).toEqual(expect.objectContaining({ latitude: 28.6, longitude: 77.2 }));
    expect(second.location).toEqual(expect.objectContaining({ latitude: 30.1, longitude: 76.9 }));
    expect(cachedFirst.location).toEqual(
      expect.objectContaining({ latitude: 28.6, longitude: 77.2 }),
    );
    expect(provider.getWeather).toHaveBeenNthCalledWith(1, 28.6, 77.2);
    expect(provider.getWeather).toHaveBeenNthCalledWith(2, 30.1, 76.9);
    expect(provider.getWeather).toHaveBeenCalledTimes(2);
  });

  it('scopes field alerts to the selected field after resolving tenant ownership', async () => {
    const prisma = prismaMock({ latitude: null, longitude: null });
    const alerts = { evaluate: jest.fn(), list: jest.fn().mockResolvedValue([]) };
    const service = createService(
      prisma,
      { name: 'test', getWeather: jest.fn() },
      undefined,
      alerts,
    );
    const query = { status: WeatherAlertStatus.ACTIVE, severity: undefined, limit: 100 };

    await service.fieldAlerts(context, 'field-a', query);

    expect(prisma.field.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'field-a', organizationId: 'org-a', deletedAt: null },
      }),
    );
    expect(alerts.list).toHaveBeenCalledWith(context, query, {
      farmId: 'farm-a',
      fieldId: 'field-a',
    });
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
    alerts = { evaluate: jest.fn(), list: jest.fn() },
  ) {
    return new WeatherService(
      prisma as unknown as PrismaService,
      cache,
      config,
      {} as WeatherIntelligenceService,
      alerts as unknown as WeatherAlertsService,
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
    weatherSnapshot: {
      findFirst: jest.fn().mockResolvedValue({ id: 'recent' }),
      create: jest.fn().mockReturnValue({ operation: 'weather-snapshot' }),
    },
    weatherForecastSnapshot: {
      create: jest.fn().mockReturnValue({ operation: 'weather-forecast-snapshot' }),
    },
    $transaction: jest.fn().mockResolvedValue([]),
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
