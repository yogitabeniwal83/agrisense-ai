import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { RedisWireClient } from './cache/redis-wire.client';
import { WeatherCacheService } from './cache/weather-cache.service';
import { OpenMeteoProvider } from './providers/open-meteo.provider';
import { WEATHER_PROVIDER } from './providers/weather-provider.interface';
import { WeatherAlertsService } from './weather-alerts.service';
import { WeatherController } from './weather.controller';
import { WeatherIntelligenceService } from './weather-intelligence.service';
import { WeatherSyncService } from './weather-sync.service';
import { WeatherService } from './weather.service';

@Module({
  imports: [AuditModule],
  controllers: [WeatherController],
  providers: [
    RedisWireClient,
    WeatherCacheService,
    OpenMeteoProvider,
    { provide: WEATHER_PROVIDER, useExisting: OpenMeteoProvider },
    WeatherIntelligenceService,
    WeatherAlertsService,
    WeatherService,
    WeatherSyncService,
  ],
  exports: [WeatherService, WeatherSyncService, RedisWireClient],
})
export class WeatherModule {}
