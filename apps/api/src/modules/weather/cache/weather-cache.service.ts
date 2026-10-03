import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisWireClient } from './redis-wire.client';

export type WeatherCacheKind = 'current' | 'hourly' | 'daily';

type CacheRecord<T> = {
  value: T;
  fetchedAt: string;
  freshUntil: string;
  expiresAt: string;
};

export interface CacheLookup<T> {
  value: T;
  fetchedAt: string;
  stale: boolean;
}

@Injectable()
export class WeatherCacheService {
  private readonly logger = new Logger(WeatherCacheService.name);
  private readonly memory = new Map<string, CacheRecord<unknown>>();
  private redisWarningLogged = false;

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisWireClient,
  ) {}

  async get<T>(kind: WeatherCacheKind, latitude: number, longitude: number) {
    const key = this.key(kind, latitude, longitude);
    let record: CacheRecord<T> | null = null;
    try {
      const serialized = await this.redis.get(key);
      record = serialized ? (JSON.parse(serialized) as CacheRecord<T>) : null;
      this.redisWarningLogged = false;
    } catch (error) {
      this.warnRedis(error);
    }
    record ??= (this.memory.get(key) as CacheRecord<T> | undefined) ?? null;
    if (!record) return null;
    const now = Date.now();
    if (new Date(record.expiresAt).getTime() <= now) {
      this.memory.delete(key);
      return null;
    }
    return {
      value: record.value,
      fetchedAt: record.fetchedAt,
      stale: new Date(record.freshUntil).getTime() <= now,
    } satisfies CacheLookup<T>;
  }

  async set<T>(
    kind: WeatherCacheKind,
    latitude: number,
    longitude: number,
    value: T,
    fetchedAt: string,
  ) {
    const freshTtl = this.ttl(kind);
    const staleTtl = this.config.get<number>('weather.staleTtlSeconds') ?? 21_600;
    const fetchedTime = new Date(fetchedAt).getTime();
    const record: CacheRecord<T> = {
      value,
      fetchedAt,
      freshUntil: new Date(fetchedTime + freshTtl * 1000).toISOString(),
      expiresAt: new Date(fetchedTime + (freshTtl + staleTtl) * 1000).toISOString(),
    };
    const key = this.key(kind, latitude, longitude);
    this.memory.set(key, record);
    try {
      await this.redis.set(key, JSON.stringify(record), freshTtl + staleTtl);
      this.redisWarningLogged = false;
    } catch (error) {
      this.warnRedis(error);
    }
  }

  coordinateKey(latitude: number, longitude: number) {
    return `${latitude.toFixed(4)}:${longitude.toFixed(4)}`;
  }

  private key(kind: WeatherCacheKind, latitude: number, longitude: number) {
    return `agrisense:weather:${kind}:${this.coordinateKey(latitude, longitude)}`;
  }

  private ttl(kind: WeatherCacheKind) {
    const suffix = `${kind}TtlSeconds`;
    return this.config.get<number>(`weather.${suffix}`) ?? 900;
  }

  private warnRedis(error: unknown) {
    if (this.redisWarningLogged) return;
    this.redisWarningLogged = true;
    this.logger.warn(`Redis weather cache unavailable; using memory fallback: ${String(error)}`);
  }
}
