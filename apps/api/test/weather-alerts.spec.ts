import { WeatherAlertSource, WeatherAlertStatus } from '@prisma/client';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { AuditService } from '../src/modules/audit/audit.service';
import type { WeatherLocation } from '../src/modules/weather/domain/weather.types';
import { WeatherAlertsService } from '../src/modules/weather/weather-alerts.service';
import type { WeatherIntelligenceService } from '../src/modules/weather/weather-intelligence.service';

describe('WeatherAlertsService', () => {
  const location: WeatherLocation = {
    organizationId: 'org-a',
    farmId: 'farm-a',
    farmName: 'Green Farm',
    latitude: 28.6,
    longitude: 77.2,
    resolvedFrom: 'FARM',
  };
  const bundle = {
    provider: 'test-provider',
    fetchedAt: '2026-10-03T10:00:00.000Z',
    current: {
      observedAt: '2026-10-03T10:00:00.000Z',
      temperatureC: 31,
      feelsLikeC: 33,
      humidityPercent: 75,
      windSpeedKph: 12,
      windGustKph: 20,
      precipitationMm: 0,
      rainMm: 0,
      pressureHpa: 1004,
      visibilityKm: 9,
      conditionCode: '0',
      conditionLabel: 'Clear sky',
    },
    hourly: [],
    daily: [],
    providerAlerts: [],
  };

  it('uses a stable organization-scoped fingerprint so repeated evaluations do not duplicate alerts', async () => {
    const prisma = prismaMock();
    const intelligence = {
      alertMatches: jest.fn().mockImplementation((weather: typeof bundle) => [
        {
          type: 'HIGH_TEMPERATURE',
          severity: 'WARNING',
          title: 'High temperature',
          message: 'High temperature threshold reached.',
          startsAt: weather.fetchedAt,
          endsAt: '2026-10-03T11:15:00.000Z',
        },
      ]),
    };
    const service = new WeatherAlertsService(
      prisma as unknown as PrismaService,
      intelligence as unknown as WeatherIntelligenceService,
      { record: jest.fn() } as unknown as AuditService,
    );

    await service.evaluate(location, bundle);
    await service.evaluate(location, {
      ...bundle,
      fetchedAt: '2026-10-03T11:00:00.000Z',
    });

    expect(prisma.weatherAlert.upsert).toHaveBeenCalledTimes(2);
    const firstKey = prisma.weatherAlert.upsert.mock.calls[0]?.[0].where.organizationId_fingerprint;
    const secondKey =
      prisma.weatherAlert.upsert.mock.calls[1]?.[0].where.organizationId_fingerprint;
    expect(firstKey).toEqual(secondKey);
    expect(firstKey).toEqual(expect.objectContaining({ organizationId: 'org-a' }));
    expect(prisma.weatherAlert.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          farmId: 'farm-a',
          source: WeatherAlertSource.AGRISENSE_RULE,
        }),
      }),
    );
  });

  it('expires elapsed alerts before listing active tenant-scoped alerts', async () => {
    const prisma = prismaMock();
    const service = new WeatherAlertsService(
      prisma as unknown as PrismaService,
      { alertMatches: jest.fn() } as unknown as WeatherIntelligenceService,
      { record: jest.fn() } as unknown as AuditService,
    );

    await service.list({ organizationId: 'org-a' } as never, {
      status: WeatherAlertStatus.ACTIVE,
      limit: 20,
    });

    expect(prisma.weatherAlert.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: 'org-a' }),
        data: { status: WeatherAlertStatus.EXPIRED },
      }),
    );
    expect(prisma.weatherAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ organizationId: 'org-a' }) }),
    );
  });
});

function prismaMock() {
  return {
    weatherAlert: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({ id: 'alert-a' }),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}
