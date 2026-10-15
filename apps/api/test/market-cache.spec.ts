import { ConfigService } from '@nestjs/config';
import { MarketCacheService } from '../src/modules/market-prices/cache/market-cache.service';
import type { RedisWireClient } from '../src/modules/weather/cache/redis-wire.client';

describe('MarketCacheService', () => {
  const redis = { get: jest.fn(), set: jest.fn() };
  const config = new ConfigService({
    market: { latestTtlSeconds: 60, staleTtlSeconds: 600 },
  });

  beforeEach(() => jest.clearAllMocks());

  it('normalizes cache keys and returns fresh data', async () => {
    const cache = new MarketCacheService(config, redis as unknown as RedisWireClient);
    const first = cache.key('latest', { cropId: 'crop', state: ' Rajasthan ' });
    const second = cache.key('latest', { state: ' Rajasthan ', cropId: 'crop' });
    expect(first).toBe(second);
    const fetchedAt = new Date().toISOString();
    await cache.set('latest', first, { modalPrice: '5350' }, fetchedAt);
    await expect(cache.get(first)).resolves.toEqual({
      value: { modalPrice: '5350' },
      fetchedAt,
      stale: false,
    });
  });

  it('keeps expired-fresh data available during the stale window', async () => {
    const cache = new MarketCacheService(config, redis as unknown as RedisWireClient);
    const key = cache.key('latest', { cropId: 'crop' });
    const fetchedAt = new Date(Date.now() - 90_000).toISOString();
    await cache.set('latest', key, { modalPrice: '5300' }, fetchedAt);
    await expect(cache.get(key)).resolves.toEqual(
      expect.objectContaining({ stale: true, value: { modalPrice: '5300' } }),
    );
  });
});
