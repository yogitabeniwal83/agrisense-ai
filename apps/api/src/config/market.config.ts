import { registerAs } from '@nestjs/config';

const number = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export default registerAs('market', () => ({
  provider: process.env.MARKET_PRICE_PROVIDER?.trim() || 'data-gov-in',
  baseUrl: process.env.MARKET_PRICE_PROVIDER_BASE_URL?.trim() || 'https://api.data.gov.in/resource',
  apiKey: process.env.MARKET_PRICE_PROVIDER_API_KEY?.trim() || null,
  resourceId: process.env.MARKET_PRICE_RESOURCE_ID?.trim() || null,
  requestTimeoutMs: number(process.env.MARKET_PRICE_REQUEST_TIMEOUT_MS, 8_000),
  latestTtlSeconds: number(process.env.MARKET_PRICE_LATEST_TTL_SECONDS, 30 * 60),
  historyTtlSeconds: number(process.env.MARKET_PRICE_HISTORY_TTL_SECONDS, 6 * 60 * 60),
  marketTtlSeconds: number(process.env.MARKET_MASTER_TTL_SECONDS, 24 * 60 * 60),
  staleTtlSeconds: number(process.env.MARKET_PRICE_STALE_TTL_SECONDS, 24 * 60 * 60),
  syncEnabled: process.env.NODE_ENV !== 'test' && process.env.MARKET_PRICE_SYNC_ENABLED === 'true',
  syncIntervalMinutes: number(process.env.MARKET_PRICE_SYNC_INTERVAL_MINUTES, 60),
  syncBatchSize: number(process.env.MARKET_PRICE_SYNC_BATCH_SIZE, 25),
  thresholds: {
    stablePercent: number(process.env.MARKET_PRICE_STABLE_PERCENT, 1),
    nearbyHigherPercent: number(process.env.MARKET_PRICE_HIGHER_NEARBY_PERCENT, 3),
    recentAveragePercent: number(process.env.MARKET_PRICE_RECENT_AVERAGE_PERCENT, 5),
    delayedHours: number(process.env.MARKET_PRICE_DELAYED_HOURS, 48),
  },
}));
