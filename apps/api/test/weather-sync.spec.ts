import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { WeatherService } from '../src/modules/weather/weather.service';
import { WeatherSyncService } from '../src/modules/weather/weather-sync.service';

describe('WeatherSyncService', () => {
  it('refreshes active farms and only explicitly located fields on active non-deleted farms', async () => {
    const prisma = {
      farm: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'farm-a', organizationId: 'org-a' },
          { id: 'farm-b', organizationId: 'org-b' },
        ]),
      },
      field: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'field-with-coordinates', organizationId: 'org-a' }]),
      },
    };
    const weather = {
      refreshFarm: jest
        .fn()
        .mockRejectedValueOnce(new Error('provider timeout'))
        .mockResolvedValueOnce(undefined),
      refreshField: jest.fn().mockResolvedValue(undefined),
    };
    const service = new WeatherSyncService(
      prisma as unknown as PrismaService,
      new ConfigService({ weather: { syncEnabled: false } }),
      weather as unknown as WeatherService,
    );

    await expect(service.runOnce()).resolves.toBeUndefined();

    expect(weather.refreshFarm).toHaveBeenCalledTimes(2);
    expect(weather.refreshFarm).toHaveBeenNthCalledWith(1, 'org-a', 'farm-a');
    expect(weather.refreshFarm).toHaveBeenNthCalledWith(2, 'org-b', 'farm-b');
    expect(weather.refreshField).toHaveBeenCalledTimes(1);
    expect(weather.refreshField).toHaveBeenCalledWith('org-a', 'field-with-coordinates');
    expect(prisma.farm.findMany).toHaveBeenCalledWith({
      where: {
        status: 'ACTIVE',
        deletedAt: null,
        latitude: { not: null },
        longitude: { not: null },
      },
      select: { id: true, organizationId: true },
    });
    expect(prisma.field.findMany).toHaveBeenCalledWith({
      where: {
        deletedAt: null,
        latitude: { not: null },
        longitude: { not: null },
        farm: {
          is: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        },
      },
      select: { id: true, organizationId: true },
    });
  });

  it('isolates field failures without preventing other farm or field refreshes', async () => {
    const prisma = {
      farm: {
        findMany: jest.fn().mockResolvedValue([{ id: 'farm-a', organizationId: 'org-a' }]),
      },
      field: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'field-a', organizationId: 'org-a' },
          { id: 'field-b', organizationId: 'org-b' },
        ]),
      },
    };
    const weather = {
      refreshFarm: jest.fn().mockResolvedValue(undefined),
      refreshField: jest
        .fn()
        .mockRejectedValueOnce(new Error('provider timeout'))
        .mockResolvedValueOnce(undefined),
    };
    const service = new WeatherSyncService(
      prisma as unknown as PrismaService,
      new ConfigService({ weather: { syncEnabled: false } }),
      weather as unknown as WeatherService,
    );

    await expect(service.runOnce()).resolves.toBeUndefined();

    expect(weather.refreshFarm).toHaveBeenCalledWith('org-a', 'farm-a');
    expect(weather.refreshField).toHaveBeenCalledTimes(2);
    expect(weather.refreshField).toHaveBeenNthCalledWith(1, 'org-a', 'field-a');
    expect(weather.refreshField).toHaveBeenNthCalledWith(2, 'org-b', 'field-b');
  });
});
