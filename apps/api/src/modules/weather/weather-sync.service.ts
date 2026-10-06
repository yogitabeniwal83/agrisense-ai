import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FarmStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import { WeatherService } from './weather.service';

@Injectable()
export class WeatherSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WeatherSyncService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly weather: WeatherService,
  ) {}

  onModuleInit() {
    if (!this.config.get<boolean>('weather.syncEnabled')) return;
    const minutes = this.config.get<number>('weather.syncIntervalMinutes') ?? 30;
    this.timer = setInterval(() => void this.runOnce(), Math.max(1, minutes) * 60_000);
    this.timer.unref();
    setTimeout(() => void this.runOnce(), 5_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce() {
    if (this.running) return;
    this.running = true;
    try {
      const farms = await this.prisma.farm.findMany({
        where: {
          status: FarmStatus.ACTIVE,
          deletedAt: null,
          latitude: { not: null },
          longitude: { not: null },
        },
        select: { id: true, organizationId: true },
      });
      const fields = await this.prisma.field.findMany({
        where: {
          deletedAt: null,
          latitude: { not: null },
          longitude: { not: null },
          farm: {
            is: {
              status: FarmStatus.ACTIVE,
              deletedAt: null,
            },
          },
        },
        select: { id: true, organizationId: true },
      });
      const locations = [
        ...farms.map((farm) => ({
          type: 'FARM' as const,
          id: farm.id,
          refresh: () => this.weather.refreshFarm(farm.organizationId, farm.id),
        })),
        ...fields.map((field) => ({
          type: 'FIELD' as const,
          id: field.id,
          refresh: () => this.weather.refreshField(field.organizationId, field.id),
        })),
      ];
      const results = await Promise.allSettled(locations.map((location) => location.refresh()));
      results.forEach((result, index) => {
        if (result.status === 'rejected')
          this.logger.warn(
            `Weather sync failed for ${locations[index]?.type} ${locations[index]?.id}: ${String(result.reason)}`,
          );
      });
    } catch (error) {
      this.logger.error(`Weather sync could not enumerate locations: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
