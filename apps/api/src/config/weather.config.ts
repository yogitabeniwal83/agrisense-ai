import { registerAs } from '@nestjs/config';

const number = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export default registerAs('weather', () => ({
  provider: process.env.WEATHER_PROVIDER?.trim() || 'open-meteo',
  baseUrl: process.env.WEATHER_PROVIDER_BASE_URL?.trim() || 'https://api.open-meteo.com/v1',
  apiKey: process.env.WEATHER_PROVIDER_API_KEY || null,
  requestTimeoutMs: number(process.env.WEATHER_REQUEST_TIMEOUT_MS, 8_000),
  currentTtlSeconds: number(process.env.WEATHER_CURRENT_TTL_SECONDS, 15 * 60),
  hourlyTtlSeconds: number(process.env.WEATHER_HOURLY_TTL_SECONDS, 30 * 60),
  dailyTtlSeconds: number(process.env.WEATHER_DAILY_TTL_SECONDS, 60 * 60),
  staleTtlSeconds: number(process.env.WEATHER_STALE_TTL_SECONDS, 6 * 60 * 60),
  snapshotMinMinutes: number(process.env.WEATHER_SNAPSHOT_MIN_MINUTES, 30),
  syncEnabled: process.env.WEATHER_SYNC_ENABLED === 'true',
  syncIntervalMinutes: number(process.env.WEATHER_SYNC_INTERVAL_MINUTES, 30),
  thresholds: {
    heavyRainMm: number(process.env.WEATHER_HEAVY_RAIN_MM, 25),
    rainProbabilityPercent: number(process.env.WEATHER_RAIN_PROBABILITY_PERCENT, 70),
    highTemperatureC: number(process.env.WEATHER_HIGH_TEMPERATURE_C, 38),
    lowTemperatureC: number(process.env.WEATHER_LOW_TEMPERATURE_C, 8),
    highHumidityPercent: number(process.env.WEATHER_HIGH_HUMIDITY_PERCENT, 85),
    strongWindKph: number(process.env.WEATHER_STRONG_WIND_KPH, 40),
    frostRiskC: number(process.env.WEATHER_FROST_RISK_C, 2),
    dryPeriodDays: number(process.env.WEATHER_DRY_PERIOD_DAYS, 5),
  },
}));
