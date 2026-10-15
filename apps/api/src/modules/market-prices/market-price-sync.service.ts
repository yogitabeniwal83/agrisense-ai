import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CropCycleStatus, MarketWatchStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import { MarketCommodityMappingService } from './market-commodity-mapping.service';
import { MarketPricesService } from './market-prices.service';

@Injectable()
export class MarketPriceSyncService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MarketPriceSyncService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly commodityMappings: MarketCommodityMappingService,
    private readonly markets: MarketPricesService,
  ) {}

  onApplicationBootstrap() {
    if (!this.config.get<boolean>('market.syncEnabled')) return;
    const minutes = this.config.get<number>('market.syncIntervalMinutes') ?? 60;
    this.timer = setInterval(() => void this.runOnce(), Math.max(5, minutes) * 60_000);
    this.timer.unref();
    void this.runOnce();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce() {
    if (this.running) return;
    this.running = true;
    try {
      await this.commodityMappings.synchronize();
      const [cycles, watches] = await Promise.all([
        this.prisma.cropCycle.findMany({
          where: {
            status: { in: [CropCycleStatus.ACTIVE, CropCycleStatus.PLANNED] },
            deletedAt: null,
          },
          select: { cropId: true, farm: { select: { state: true, district: true } } },
        }),
        this.prisma.marketWatch.findMany({
          where: { status: MarketWatchStatus.ACTIVE, deletedAt: null },
          select: {
            cropId: true,
            state: true,
            district: true,
            market: { select: { name: true, state: true, district: true } },
          },
        }),
      ]);
      const work = new Map<
        string,
        { cropId: string; state?: string; district?: string; market?: string }
      >();
      cycles.forEach((cycle) => {
        const item = {
          cropId: cycle.cropId,
          state: cycle.farm.state,
          district: cycle.farm.district ?? undefined,
        };
        work.set(key(item), item);
      });
      watches.forEach((watch) => {
        const item = {
          cropId: watch.cropId,
          state: watch.market?.state ?? watch.state ?? undefined,
          district: watch.market?.district ?? watch.district ?? undefined,
          market: watch.market?.name,
        };
        work.set(key(item), item);
      });
      const results = await Promise.allSettled(
        [...work.values()].map((item) => this.markets.refreshCrop(item.cropId, item)),
      );
      results.forEach((result, index) => {
        if (result.status === 'rejected')
          this.logger.warn(`Market sync item ${index + 1} failed: ${safe(result.reason)}`);
      });
      this.logger.log(`Market sync completed requests=${results.length}`);
    } catch (error) {
      this.logger.error(`Market sync could not enumerate relevant crops: ${safe(error)}`);
    } finally {
      this.running = false;
    }
  }
}

function key(item: { cropId: string; state?: string; district?: string; market?: string }) {
  return `${item.cropId}|${item.state?.toLowerCase() ?? ''}|${item.district?.toLowerCase() ?? ''}|${item.market?.toLowerCase() ?? ''}`;
}

function safe(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unknown market sync error';
  return message
    .replace(/([?&](?:api-?key|key|token|password|secret)=)[^&\s]+/gi, '$1[redacted]')
    .replace(/((?:api[-_ ]?key|password|token|secret)\s*[=:]\s*)\S+/gi, '$1[redacted]')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}
