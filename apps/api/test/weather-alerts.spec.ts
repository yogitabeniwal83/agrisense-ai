import { WeatherAlertSource, WeatherAlertStatus } from '@prisma/client';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { AuditService } from '../src/modules/audit/audit.service';
import type {
  NormalizedWeatherBundle,
  WeatherLocation,
} from '../src/modules/weather/domain/weather.types';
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

  it('persists provider and AgriSense rule alerts together with distinct sources', async () => {
    const prisma = prismaMock();
    const service = createService(prisma, undefined, activeAlertIntelligence());

    await service.evaluate(location, providerAlertBundle());

    expect(prisma.weatherAlert.upsert).toHaveBeenCalledTimes(2);
    const creates = prisma.weatherAlert.upsert.mock.calls.map(([call]) => call.create);
    expect(creates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: WeatherAlertSource.AGRISENSE_RULE,
          provider: 'test-provider',
          type: 'HIGH_TEMPERATURE',
        }),
        expect.objectContaining({
          source: WeatherAlertSource.PROVIDER,
          provider: 'test-provider',
          providerExternalId: 'storm-123',
          type: 'STORM',
        }),
      ]),
    );
  });

  it('reuses a provider external ID fingerprint across repeated synchronization', async () => {
    const prisma = prismaMock();
    const service = createService(prisma);
    const providerBundle = providerAlertBundle();

    await service.evaluate(location, providerBundle);
    await service.evaluate(location, {
      ...providerBundle,
      fetchedAt: '2026-10-03T10:30:00.000Z',
      providerAlerts: providerBundle.providerAlerts.map((alert) => ({
        ...alert,
        message: 'The provider updated the warning description.',
      })),
    });

    const providerCalls = prisma.weatherAlert.upsert.mock.calls.filter(
      ([call]) => call.create.source === WeatherAlertSource.PROVIDER,
    );
    expect(providerCalls).toHaveLength(2);
    expect(providerCalls[0]?.[0].where.organizationId_fingerprint).toEqual(
      providerCalls[1]?.[0].where.organizationId_fingerprint,
    );
  });

  it('uses stable provider properties when an external event ID is unavailable', async () => {
    const prisma = prismaMock();
    const service = createService(prisma);
    const first = providerAlertBundle();
    first.providerAlerts = first.providerAlerts.map((alert) => ({
      type: alert.type,
      severity: alert.severity,
      title: alert.title,
      message: alert.message,
      startsAt: alert.startsAt,
      endsAt: alert.endsAt,
    }));

    await service.evaluate(location, first);
    await service.evaluate(location, {
      ...first,
      providerAlerts: first.providerAlerts.map((alert) => ({
        ...alert,
        message: 'Updated provider detail for the same event.',
      })),
    });

    const providerCalls = prisma.weatherAlert.upsert.mock.calls.filter(
      ([call]) => call.create.source === WeatherAlertSource.PROVIDER,
    );
    expect(providerCalls[0]?.[0].where.organizationId_fingerprint).toEqual(
      providerCalls[1]?.[0].where.organizationId_fingerprint,
    );
  });

  it('does not collide the same provider event across different locations', async () => {
    const prisma = prismaMock();
    const service = createService(prisma);
    const providerBundle = providerAlertBundle();

    await service.evaluate(location, providerBundle);
    await service.evaluate(
      { ...location, farmId: 'farm-b', farmName: 'River Farm' },
      providerBundle,
    );

    const providerCalls = prisma.weatherAlert.upsert.mock.calls.filter(
      ([call]) => call.create.source === WeatherAlertSource.PROVIDER,
    );
    expect(providerCalls[0]?.[0].where.organizationId_fingerprint).not.toEqual(
      providerCalls[1]?.[0].where.organizationId_fingerprint,
    );
  });

  it('returns acknowledgement state only for the current user and location', async () => {
    const prisma = prismaMock();
    const acknowledgedAt = new Date('2026-10-04T10:00:00.000Z');
    prisma.weatherAlert.findMany
      .mockResolvedValueOnce([alertRecord([{ acknowledgedAt }])])
      .mockResolvedValueOnce([alertRecord([])]);
    const service = createService(prisma);
    const query = { status: WeatherAlertStatus.ACTIVE, limit: 20 };

    const userA = await service.list(
      { organizationId: 'org-a', userId: 'user-a' } as never,
      query,
      { farmId: 'farm-a', fieldId: 'field-a' },
    );
    const userB = await service.list(
      { organizationId: 'org-a', userId: 'user-b' } as never,
      query,
      { farmId: 'farm-a', fieldId: 'field-a' },
    );

    expect(userA[0]).toEqual(
      expect.objectContaining({
        status: WeatherAlertStatus.ACTIVE,
        acknowledged: true,
        acknowledgedAt,
      }),
    );
    expect(userA[0]).not.toHaveProperty('acknowledgements');
    expect(userA[0]).not.toHaveProperty('acknowledgedByUserId');
    expect(userB[0]).toEqual(
      expect.objectContaining({
        status: WeatherAlertStatus.ACTIVE,
        acknowledged: false,
        acknowledgedAt: null,
      }),
    );
    expect(prisma.weatherAlert.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'org-a',
          farmId: 'farm-a',
          fieldId: 'field-a',
        }),
        select: expect.objectContaining({
          acknowledgements: expect.objectContaining({ where: { userId: 'user-a' } }),
        }),
      }),
    );
    expect(prisma.weatherAlert.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        select: expect.objectContaining({
          acknowledgements: expect.objectContaining({ where: { userId: 'user-b' } }),
        }),
      }),
    );
  });

  it('allows two users to acknowledge the same active alert independently', async () => {
    const prisma = prismaMock();
    prisma.weatherAlert.findFirst.mockResolvedValue(alertRecord([]));
    prisma.weatherAlertAcknowledgement.create
      .mockResolvedValueOnce({ acknowledgedAt: new Date('2026-10-04T10:00:00.000Z') })
      .mockResolvedValueOnce({ acknowledgedAt: new Date('2026-10-04T10:05:00.000Z') });
    const audit = { record: jest.fn() };
    const service = createService(prisma, audit);

    const resultA = await service.acknowledge(
      { organizationId: 'org-a', userId: 'user-a' } as never,
      'alert-a',
    );
    const resultB = await service.acknowledge(
      { organizationId: 'org-a', userId: 'user-b' } as never,
      'alert-a',
    );

    expect(prisma.weatherAlertAcknowledgement.create).toHaveBeenNthCalledWith(1, {
      data: { weatherAlertId: 'alert-a', userId: 'user-a' },
      select: { acknowledgedAt: true },
    });
    expect(prisma.weatherAlertAcknowledgement.create).toHaveBeenNthCalledWith(2, {
      data: { weatherAlertId: 'alert-a', userId: 'user-b' },
      select: { acknowledgedAt: true },
    });
    expect(resultA).toEqual(
      expect.objectContaining({ status: WeatherAlertStatus.ACTIVE, acknowledged: true }),
    );
    expect(resultB).toEqual(
      expect.objectContaining({ status: WeatherAlertStatus.ACTIVE, acknowledged: true }),
    );
    expect(audit.record).toHaveBeenCalledTimes(2);
  });

  it('rejects a duplicate acknowledgement by the same user', async () => {
    const prisma = prismaMock();
    prisma.weatherAlert.findFirst.mockResolvedValue(
      alertRecord([{ acknowledgedAt: new Date('2026-10-04T10:00:00.000Z') }]),
    );
    const service = createService(prisma);

    await expect(
      service.acknowledge({ organizationId: 'org-a', userId: 'user-a' } as never, 'alert-a'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'WEATHER_ALERT_ALREADY_ACKNOWLEDGED' }),
    });
    expect(prisma.weatherAlertAcknowledgement.create).not.toHaveBeenCalled();
  });

  it('does not expose or acknowledge an alert from another organization', async () => {
    const prisma = prismaMock();
    prisma.weatherAlert.findFirst.mockResolvedValue(null);
    const service = createService(prisma);

    await expect(
      service.acknowledge({ organizationId: 'org-b', userId: 'user-b' } as never, 'alert-a'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'WEATHER_ALERT_NOT_FOUND' }),
    });
    expect(prisma.weatherAlert.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'alert-a', organizationId: 'org-b' } }),
    );
    expect(prisma.weatherAlertAcknowledgement.create).not.toHaveBeenCalled();
  });

  it('preserves per-user acknowledgements while the same alert occurrence remains active', async () => {
    const prisma = prismaMock();
    prisma.weatherAlert.findUnique.mockResolvedValue({
      id: 'alert-a',
      status: WeatherAlertStatus.ACTIVE,
    });
    const service = createService(prisma, undefined, activeAlertIntelligence());

    await service.evaluate(location, bundle);

    expect(prisma.weatherAlert.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.not.objectContaining({ status: 'ACTIVE' }) }),
    );
    expect(prisma.weatherAlert.update).not.toHaveBeenCalled();
  });

  it('expires active rule and provider alerts when their events are no longer returned', async () => {
    const prisma = prismaMock();
    const service = createService(prisma);

    await service.evaluate(location, bundle);

    expect(prisma.weatherAlert.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-a',
        farmId: 'farm-a',
        fieldId: null,
        source: WeatherAlertSource.AGRISENSE_RULE,
        status: {
          in: [WeatherAlertStatus.ACTIVE, WeatherAlertStatus.ACKNOWLEDGED],
        },
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
    expect(prisma.weatherAlert.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-a',
        farmId: 'farm-a',
        fieldId: null,
        source: WeatherAlertSource.PROVIDER,
        provider: 'test-provider',
        status: {
          in: [WeatherAlertStatus.ACTIVE, WeatherAlertStatus.ACKNOWLEDGED],
        },
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
  });

  it('runs elapsed-event expiry after provider alerts are persisted', async () => {
    const prisma = prismaMock();
    const service = createService(prisma);
    const providerBundle = providerAlertBundle();
    providerBundle.providerAlerts = providerBundle.providerAlerts.map((alert) => ({
      ...alert,
      endsAt: '2026-10-03T09:00:00.000Z',
    }));

    await service.evaluate(location, providerBundle);

    expect(prisma.weatherAlert.updateMany).toHaveBeenLastCalledWith({
      where: {
        organizationId: 'org-a',
        status: {
          in: [WeatherAlertStatus.ACTIVE, WeatherAlertStatus.ACKNOWLEDGED],
        },
        endsAt: { lt: expect.any(Date) },
      },
      data: { status: WeatherAlertStatus.EXPIRED },
    });
  });

  it('preserves acknowledgement history on the expired row and creates a new occurrence', async () => {
    const prisma = prismaMock();
    prisma.weatherAlert.findUnique.mockResolvedValue({
      id: 'alert-a',
      status: WeatherAlertStatus.EXPIRED,
      updatedAt: new Date('2026-10-03T09:00:00.000Z'),
    });
    const service = createService(prisma, undefined, activeAlertIntelligence());

    await service.evaluate(location, bundle);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.weatherAlert.update).toHaveBeenCalledWith({
      where: { id: 'alert-a' },
      data: { fingerprint: expect.any(String) },
    });
    expect(prisma.weatherAlert.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          status: WeatherAlertStatus.ACTIVE,
          acknowledgedAt: null,
          acknowledgedByUserId: null,
        }),
      }),
    );
    expect(prisma.weatherAlertAcknowledgement.deleteMany).not.toHaveBeenCalled();
  });
});

function prismaMock() {
  const prisma = {
    weatherAlert: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn(),
      upsert: jest.fn().mockResolvedValue({ id: 'alert-a' }),
      findFirst: jest.fn(),
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    weatherAlertAcknowledgement: {
      create: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
  return prisma;
}

function createService(
  prisma: ReturnType<typeof prismaMock>,
  audit: { record: jest.Mock } | undefined = undefined,
  intelligence: { alertMatches: jest.Mock } | undefined = undefined,
) {
  return new WeatherAlertsService(
    prisma as unknown as PrismaService,
    (intelligence ?? {
      alertMatches: jest.fn().mockReturnValue([]),
    }) as unknown as WeatherIntelligenceService,
    (audit ?? { record: jest.fn() }) as unknown as AuditService,
  );
}

function alertRecord(acknowledgements: Array<{ acknowledgedAt: Date }>) {
  return {
    id: 'alert-a',
    organizationId: 'org-a',
    farmId: 'farm-a',
    fieldId: 'field-a',
    status: WeatherAlertStatus.ACTIVE,
    acknowledgements,
  };
}

function activeAlertIntelligence() {
  return {
    alertMatches: jest.fn().mockReturnValue([
      {
        type: 'HIGH_TEMPERATURE',
        severity: 'WARNING',
        title: 'High temperature',
        message: 'High temperature threshold reached.',
        startsAt: '2026-10-03T10:00:00.000Z',
        endsAt: '2026-10-03T11:15:00.000Z',
      },
    ]),
  };
}

function providerAlertBundle(): NormalizedWeatherBundle {
  return {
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
    providerAlerts: [
      {
        externalId: 'storm-123',
        type: 'storm',
        severity: 'WARNING' as const,
        title: 'Severe thunderstorm warning',
        message: 'An authoritative provider issued a severe thunderstorm warning.',
        startsAt: '2026-10-03T10:00:00.000Z',
        endsAt: '2026-10-03T14:00:00.000Z',
      },
    ],
  };
}
