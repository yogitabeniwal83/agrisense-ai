import { ConfigService } from '@nestjs/config';
import { WeatherCacheService } from '../src/modules/weather/cache/weather-cache.service';
import type { RedisWireClient } from '../src/modules/weather/cache/redis-wire.client';

describe('WeatherCacheService', () => {
  const redis = { get: jest.fn(), set: jest.fn(), enabled: false };
  const config = new ConfigService({
    weather: { currentTtlSeconds: 60, staleTtlSeconds: 600 },
  });

  beforeEach(() => jest.clearAllMocks());

  it('returns fresh cached weather within the configured TTL', async () => {
    const cache = new WeatherCacheService(config, redis as unknown as RedisWireClient);
    const fetchedAt = new Date().toISOString();
    await cache.set('current', 28.6139, 77.209, { temperatureC: 30 }, fetchedAt);

    await expect(cache.get('current', 28.61391, 77.20901)).resolves.toEqual({
      value: { temperatureC: 30 },
      fetchedAt,
      stale: false,
    });
  });

  it('keeps stale data available during the stale fallback window', async () => {
    const cache = new WeatherCacheService(config, redis as unknown as RedisWireClient);
    const fetchedAt = new Date(Date.now() - 90_000).toISOString();
    await cache.set('current', 28.6139, 77.209, { temperatureC: 29 }, fetchedAt);

    await expect(cache.get('current', 28.6139, 77.209)).resolves.toEqual(
      expect.objectContaining({ stale: true, value: { temperatureC: 29 } }),
    );
  });
});
