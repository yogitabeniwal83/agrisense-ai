import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { RedisWireClient } from '../../weather/cache/redis-wire.client';

type CacheRecord<T> = {
  value: T;
  fetchedAt: string;
  freshUntil: string;
  expiresAt: string;
};

export interface MarketCacheResult<T> {
  value: T;
  fetchedAt: string;
  stale: boolean;
}

@Injectable()
export class MarketCacheService {
  private readonly logger = new Logger(MarketCacheService.name);
  private readonly memory = new Map<string, CacheRecord<unknown>>();
  private warned = false;

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisWireClient,
  ) {}

  key(kind: 'latest' | 'history' | 'markets' | 'compare', input: unknown) {
    const digest = createHash('sha256').update(stable(input)).digest('hex').slice(0, 32);
    return `agrisense:market:${kind}:${digest}`;
  }

  async get<T>(key: string): Promise<MarketCacheResult<T> | null> {
    let record: CacheRecord<T> | null = null;
    try {
      const serialized = await this.redis.get(key);
      record = serialized ? (JSON.parse(serialized) as CacheRecord<T>) : null;
      this.warned = false;
    } catch (error) {
      this.warn(error);
    }
    record ??= (this.memory.get(key) as CacheRecord<T> | undefined) ?? null;
    if (!record || Date.parse(record.expiresAt) <= Date.now()) return null;
    return {
      value: record.value,
      fetchedAt: record.fetchedAt,
      stale: Date.parse(record.freshUntil) <= Date.now(),
    };
  }

  async set<T>(
    kind: 'latest' | 'history' | 'markets' | 'compare',
    key: string,
    value: T,
    fetchedAt = new Date().toISOString(),
  ) {
    const freshTtl =
      this.config.get<number>(
        kind === 'latest'
          ? 'market.latestTtlSeconds'
          : kind === 'markets'
            ? 'market.marketTtlSeconds'
            : 'market.historyTtlSeconds',
      ) ?? 1_800;
    const staleTtl = this.config.get<number>('market.staleTtlSeconds') ?? 86_400;
    const origin = Date.parse(fetchedAt);
    const record: CacheRecord<T> = {
      value,
      fetchedAt,
      freshUntil: new Date(origin + freshTtl * 1_000).toISOString(),
      expiresAt: new Date(origin + (freshTtl + staleTtl) * 1_000).toISOString(),
    };
    this.memory.set(key, record);
    try {
      await this.redis.set(key, JSON.stringify(record), freshTtl + staleTtl);
      this.warned = false;
    } catch (error) {
      this.warn(error);
    }
  }

  private warn(error: unknown) {
    if (this.warned) return;
    this.warned = true;
    this.logger.warn(`Redis market cache unavailable; using memory fallback: ${String(error)}`);
  }
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined && item !== '')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
