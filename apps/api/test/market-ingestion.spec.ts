import { ConfigService } from '@nestjs/config';
import { MarketPriceUnit, MarketType } from '@prisma/client';
import { MarketPricesService } from '../src/modules/market-prices/market-prices.service';
import type { ProviderMarketPrice } from '../src/modules/market-prices/domain/market.types';

describe('MarketPricesService ingestion', () => {
  const record: ProviderMarketPrice = {
    market: {
      providerMarketId: 'market-hash',
      name: 'APMC Satana',
      type: MarketType.MANDI,
      state: 'Maharashtra',
      district: 'Nashik',
    },
    providerCommodityId: 'onion',
    providerCommodityName: 'Onion',
    variety: 'Local',
    priceDate: '2026-10-12T00:00:00.000Z',
    minPrice: '4500',
    maxPrice: '5200',
    modalPrice: '4900',
    currency: 'INR',
    unit: MarketPriceUnit.QUINTAL,
    fetchedAt: '2026-10-12T12:00:00.000Z',
    rawPayload: { commodity: 'Onion', market: 'APMC Satana' },
  };
  const observation = { id: 'observation-a' };
  const prisma = {
    marketCommodityMapping: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'mapping-a',
        providerCommodityId: 'onion',
        providerCommodityName: '',
      }),
    },
    agriculturalMarket: {
      upsert: jest.fn().mockResolvedValue({ id: 'market-a' }),
    },
    marketPriceObservation: {
      upsert: jest.fn().mockResolvedValue(observation),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const provider = {
    name: 'data-gov-in',
    configured: () => true,
    discoverCommodities: jest.fn().mockResolvedValue([]),
    searchMarkets: jest.fn().mockResolvedValue([record]),
    latestPrices: jest.fn().mockResolvedValue([record]),
  };
  const service = new MarketPricesService(
    prisma as never,
    new ConfigService({ market: { syncBatchSize: 6 } }),
    {} as never,
    {} as never,
    { record: jest.fn() } as never,
    provider,
  );

  beforeEach(() => jest.clearAllMocks());

  it('upserts a valid provider record idempotently using a stable dedupe key', async () => {
    await expect(service.refreshCrop('crop-a')).resolves.toEqual([observation]);
    await expect(service.refreshCrop('crop-a')).resolves.toEqual([observation]);

    expect(provider.latestPrices).toHaveBeenCalledWith(
      expect.objectContaining({ commodityId: 'onion', commodityName: '' }),
    );
    expect(prisma.agriculturalMarket.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.agriculturalMarket.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          provider_providerMarketId: {
            provider: 'data-gov-in',
            providerMarketId: 'market-hash',
          },
        },
      }),
    );
    expect(prisma.marketPriceObservation.upsert).toHaveBeenCalledTimes(2);
    const first = prisma.marketPriceObservation.upsert.mock.calls[0]![0];
    const second = prisma.marketPriceObservation.upsert.mock.calls[1]![0];
    expect(first.where.dedupeKey).toBe(second.where.dedupeKey);
    expect(first.create).toEqual(
      expect.objectContaining({
        marketId: 'market-a',
        cropId: 'crop-a',
        commodityMappingId: 'mapping-a',
        providerCommodityId: 'onion',
        providerCommodityName: 'Onion',
      }),
    );
  });
});
