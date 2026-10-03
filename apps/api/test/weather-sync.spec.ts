import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { WeatherService } from '../src/modules/weather/weather.service';
import { WeatherSyncService } from '../src/modules/weather/weather-sync.service';

describe('WeatherSyncService', () => {
  it('isolates one farm failure and continues refreshing other eligible farms', async () => {
    const prisma = {
      farm: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'farm-a', organizationId: 'org-a' },
          { id: 'farm-b', organizationId: 'org-b' },
        ]),
      },
    };
    const weather = {
      refreshFarm: jest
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

    expect(weather.refreshFarm).toHaveBeenCalledTimes(2);
    expect(weather.refreshFarm).toHaveBeenNthCalledWith(1, 'org-a', 'farm-a');
    expect(weather.refreshFarm).toHaveBeenNthCalledWith(2, 'org-b', 'farm-b');
  });
});
