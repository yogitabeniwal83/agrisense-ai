import { ConfigService } from '@nestjs/config';
import { MarketPriceUnit, Prisma } from '@prisma/client';
import { MarketIntelligenceService } from '../src/modules/market-prices/market-intelligence.service';

describe('MarketIntelligenceService', () => {
  const service = new MarketIntelligenceService(
    new ConfigService({ market: { thresholds: { stablePercent: 1 } } }),
  );

  it('calculates trends deterministically without claiming a forecast', () => {
    expect(service.trend(['5000', '5250'])).toBe('UP');
    expect(service.trend(['5000', '4750'])).toBe('DOWN');
    expect(service.trend(['5000', '5030'])).toBe('STABLE');
    expect(JSON.stringify(service.insights({ trend: 'UP' })).toLowerCase()).toContain(
      'not a future price prediction',
    );
  });

  it('normalizes compatible yield and price units for an illustrative margin', () => {
    expect(service.illustrative('2000', 'KG', '2500', MarketPriceUnit.QUINTAL, '10000')).toEqual({
      normalizedYieldQuintals: '20.0000',
      modalPricePerQuintal: '2500.0000',
      illustrativeMarketValue: '50000.00',
      recordedCropCost: '10000.00',
      illustrativeMargin: '40000.00',
    });
    expect(service.yieldInQuintals(new Prisma.Decimal(1), 'BAG')).toBeNull();
  });
});
