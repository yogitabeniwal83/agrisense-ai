import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { WeatherModule } from '../weather/weather.module';
import { MarketCacheService } from './cache/market-cache.service';
import { MarketCommodityMappingService } from './market-commodity-mapping.service';
import { MarketIntelligenceService } from './market-intelligence.service';
import { MarketPriceSyncService } from './market-price-sync.service';
import { MarketPricesController } from './market-prices.controller';
import { MarketPricesService } from './market-prices.service';
import { DataGovInMarketProvider } from './providers/data-gov-in.provider';
import { MARKET_PRICE_PROVIDER } from './providers/market-price-provider.interface';

@Module({
  imports: [AuditModule, WeatherModule],
  controllers: [MarketPricesController],
  providers: [
    MarketCacheService,
    MarketCommodityMappingService,
    MarketIntelligenceService,
    MarketPricesService,
    MarketPriceSyncService,
    DataGovInMarketProvider,
    { provide: MARKET_PRICE_PROVIDER, useExisting: DataGovInMarketProvider },
  ],
  exports: [MarketCommodityMappingService, MarketPricesService, MarketPriceSyncService],
})
export class MarketPricesModule {}
