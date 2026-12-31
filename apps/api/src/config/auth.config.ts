import { registerAs } from '@nestjs/config';

export type CookieSameSite = 'lax' | 'strict' | 'none';

function requiredSecret(key: string) {
  const value = process.env[key];
  if (!value?.trim()) throw new Error(key + ' is required');
  return value;
}

export default registerAs('auth', () => ({
  accessSecret: requiredSecret('JWT_ACCESS_SECRET'),
  refreshSecret: requiredSecret('JWT_REFRESH_SECRET'),
  accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '30d',
  cookieName: process.env.AUTH_COOKIE_NAME ?? 'agrisense_refresh',
  cookieSecure: process.env.AUTH_COOKIE_SECURE === 'true',
  cookieSameSite: (process.env.AUTH_COOKIE_SAME_SITE ?? 'lax') as CookieSameSite,
  argon2MemoryCost: Number(process.env.ARGON2_MEMORY_COST ?? 19_456),
  argon2TimeCost: Number(process.env.ARGON2_TIME_COST ?? 2),
  loginRateLimit: Number(process.env.AUTH_LOGIN_RATE_LIMIT ?? 10),
  loginRateWindow: Number(process.env.AUTH_LOGIN_RATE_WINDOW ?? 60_000),
}));
