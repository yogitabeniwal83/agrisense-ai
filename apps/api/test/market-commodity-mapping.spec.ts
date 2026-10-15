import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CropStatus, MarketPriceUnit, MarketType } from '@prisma/client';
import { MarketCommodityMappingService } from '../src/modules/market-prices/market-commodity-mapping.service';
import { MarketPriceSyncService } from '../src/modules/market-prices/market-price-sync.service';
import { MarketPricesService } from '../src/modules/market-prices/market-prices.service';
import type {
  ProviderCommodity,
  ProviderMarketPrice,
} from '../src/modules/market-prices/domain/market.types';

describe('MarketCommodityMappingService', () => {
  const onion = { id: 'crop-onion', code: 'ONION', name: 'Onion', status: CropStatus.ACTIVE };
  const mustard = {
    id: 'crop-mustard',
    code: 'MUSTARD',
    name: 'Mustard',
    status: CropStatus.ACTIVE,
  };
  const cotton = { id: 'crop-cotton', code: 'COTTON', name: 'Cotton', status: CropStatus.ACTIVE };
  const soybean = {
    id: 'crop-soybean',
    code: 'SOYBEAN',
    name: 'Soybean',
    status: CropStatus.ACTIVE,
  };
  const sugarcane = {
    id: 'crop-sugarcane',
    code: 'SUGARCANE',
    name: 'Sugarcane',
    status: CropStatus.ACTIVE,
  };
  let crops: Array<typeof onion>;
  let mappings: Array<{
    id: string;
    cropId: string;
    provider: string;
    providerCommodityId: string;
    providerCommodityName: string;
    isActive: boolean;
  }>;
  let providerCommodities: ProviderCommodity[];
  let providerFailure: Error | undefined;
  let sequence: number;
  let prisma: ReturnType<typeof prismaMock>;
  let provider: ReturnType<typeof providerMock>;
  let service: MarketCommodityMappingService;

  beforeEach(() => {
    crops = [onion];
    mappings = [];
    providerCommodities = [{ providerCommodityId: 'onion', providerCommodityName: 'Onion' }];
    providerFailure = undefined;
    sequence = 0;
    prisma = prismaMock(
      () => crops,
      () => mappings,
      (mapping) => mappings.push(mapping),
      () => ++sequence,
    );
    provider = providerMock(
      () => providerCommodities,
      () => providerFailure,
    );
    service = new MarketCommodityMappingService(
      prisma as never,
      new ConfigService({ market: { syncEnabled: true } }),
      provider,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('creates a mapping only for a verified exact normalized match', async () => {
    providerCommodities = [
      { providerCommodityId: 'onion', providerCommodityName: '  ONION  ' },
      { providerCommodityId: 'mustard-oil', providerCommodityName: 'Mustard Oil' },
    ];

    const result = await service.synchronize();

    expect(result.created).toEqual([
      expect.objectContaining({ cropId: onion.id, providerCommodityId: 'onion' }),
    ]);
    expect(prisma.marketCommodityMapping.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          cropId: onion.id,
          providerCommodityName: '  ONION  ',
          isActive: true,
        }),
      }),
    );
  });

  it('creates a mapping from an explicit verified provider alias', async () => {
    crops = [soybean];
    providerCommodities = [{ providerCommodityId: 'soyabean', providerCommodityName: 'Soyabean' }];

    const result = await service.synchronize();

    expect(provider.discoverCommodities).toHaveBeenCalledWith(['Soybean', 'Soyabean']);
    expect(result.created).toEqual([
      expect.objectContaining({
        cropId: soybean.id,
        providerCommodityId: 'soyabean',
        providerCommodityName: 'Soyabean',
        matchType: 'VERIFIED_ALIAS',
      }),
    ]);
  });

  it('gives an exact provider match priority over a verified alias', async () => {
    crops = [soybean];
    providerCommodities = [
      { providerCommodityId: 'soybean', providerCommodityName: 'Soybean' },
      { providerCommodityId: 'soyabean', providerCommodityName: 'Soyabean' },
    ];

    const result = await service.synchronize();

    expect(result.created).toEqual([
      expect.objectContaining({
        providerCommodityId: 'soybean',
        matchType: 'EXACT',
      }),
    ]);
  });

  it('preserves an existing active mapping without querying or overwriting it', async () => {
    crops = [cotton];
    mappings.push(mapping('mapping-cotton', cotton.id, 'cotton', 'Verified Cotton'));

    const result = await service.synchronize();

    expect(result.preserved).toEqual([
      expect.objectContaining({ providerCommodityName: 'Verified Cotton' }),
    ]);
    expect(provider.discoverCommodities).not.toHaveBeenCalled();
    expect(prisma.marketCommodityMapping.upsert).not.toHaveBeenCalled();
  });

  it('is idempotent when synchronization is repeated', async () => {
    const first = await service.synchronize();
    const second = await service.synchronize();

    expect(first.created).toHaveLength(1);
    expect(second.created).toHaveLength(0);
    expect(second.preserved).toHaveLength(1);
    expect(prisma.marketCommodityMapping.upsert).toHaveBeenCalledTimes(1);
  });

  it('leaves unmatched and non-exact crop names unmapped', async () => {
    crops = [mustard];
    providerCommodities = [
      { providerCommodityId: 'mustard-oil', providerCommodityName: 'Mustard Oil' },
    ];

    const result = await service.synchronize();

    expect(result.unmapped).toEqual([
      expect.objectContaining({ cropId: mustard.id, reason: 'NO_EXACT_PROVIDER_MATCH' }),
    ]);
    expect(prisma.marketCommodityMapping.upsert).not.toHaveBeenCalled();
  });

  it('does not map an unknown or unverified provider alias', async () => {
    crops = [sugarcane];
    providerCommodities = [
      { providerCommodityId: 'sugar', providerCommodityName: 'Sugar' },
      { providerCommodityId: 'gur(jaggery)', providerCommodityName: 'Gur(Jaggery)' },
    ];

    const result = await service.synchronize();

    expect(result.unmapped).toEqual([
      expect.objectContaining({ cropId: sugarcane.id, reason: 'NO_EXACT_PROVIDER_MATCH' }),
    ]);
    expect(prisma.marketCommodityMapping.upsert).not.toHaveBeenCalled();
  });

  it('does not map an ambiguous exact provider name', async () => {
    crops = [mustard];
    providerCommodities = [
      { providerCommodityId: 'mustard-a', providerCommodityName: 'Mustard' },
      { providerCommodityId: 'mustard-b', providerCommodityName: ' MUSTARD ' },
    ];

    const result = await service.synchronize();

    expect(result.unmapped).toEqual([
      expect.objectContaining({
        cropId: mustard.id,
        reason: 'AMBIGUOUS_EXACT_PROVIDER_MATCH',
      }),
    ]);
    expect(prisma.marketCommodityMapping.upsert).not.toHaveBeenCalled();
  });

  it('preserves mappings and redacts secrets when provider discovery fails', async () => {
    crops = [cotton, mustard];
    mappings.push(mapping('mapping-cotton', cotton.id, 'cotton', 'Cotton'));
    providerFailure = new Error('request failed api-key=do-not-log-this');
    const warning = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const result = await service.synchronize();

    expect(result.preserved).toHaveLength(1);
    expect(result.unmapped).toEqual([
      expect.objectContaining({ cropId: mustard.id, reason: 'PROVIDER_UNAVAILABLE' }),
    ]);
    expect(mappings).toHaveLength(1);
    expect(warning.mock.calls.flat().join(' ')).not.toContain('do-not-log-this');
  });

  it('makes a newly verified mapping available to market ingestion', async () => {
    await service.synchronize();
    const observation = { id: 'observation-onion' };
    prisma.agriculturalMarket.upsert.mockResolvedValue({ id: 'market-onion' });
    prisma.marketPriceObservation.upsert.mockResolvedValue(observation);
    prisma.marketPriceObservation.findMany.mockResolvedValue([]);

    const markets = new MarketPricesService(
      prisma as never,
      new ConfigService({ market: { syncBatchSize: 10 } }),
      {} as never,
      {} as never,
      {} as never,
      provider,
    );

    await expect(markets.refreshCrop(onion.id)).resolves.toEqual([observation]);
    expect(prisma.marketPriceObservation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          cropId: onion.id,
          commodityMappingId: 'mapping-1',
          providerCommodityId: 'onion',
        }),
      }),
    );
  });

  it('completes mapping bootstrap before a background price refresh starts', async () => {
    const events: string[] = [];
    const mappingBootstrap = {
      synchronize: jest.fn(async () => {
        events.push('mapping');
      }),
    };
    const syncPrisma = {
      cropCycle: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { cropId: onion.id, farm: { state: 'Maharashtra', district: 'Nashik' } },
          ]),
      },
      marketWatch: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const markets = {
      refreshCrop: jest.fn(async () => {
        events.push('refresh');
      }),
    };
    const sync = new MarketPriceSyncService(
      syncPrisma as never,
      new ConfigService({ market: { syncIntervalMinutes: 60 } }),
      mappingBootstrap as never,
      markets as never,
    );

    await sync.runOnce();

    expect(events).toEqual(['mapping', 'refresh']);
  });

  it('starts enabled synchronization after bootstrap without waiting for provider work', async () => {
    let release!: () => void;
    const providerWork = new Promise<void>((resolve) => {
      release = resolve;
    });
    const mappingBootstrap = { synchronize: jest.fn(() => providerWork) };
    const syncPrisma = {
      cropCycle: { findMany: jest.fn().mockResolvedValue([]) },
      marketWatch: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const sync = new MarketPriceSyncService(
      syncPrisma as never,
      new ConfigService({ market: { syncEnabled: true, syncIntervalMinutes: 60 } }),
      mappingBootstrap as never,
      { refreshCrop: jest.fn() } as never,
    );

    expect(sync.onApplicationBootstrap()).toBeUndefined();
    expect(mappingBootstrap.synchronize).toHaveBeenCalledTimes(1);
    expect(syncPrisma.cropCycle.findMany).not.toHaveBeenCalled();

    release();
    await providerWork;
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(syncPrisma.cropCycle.findMany).toHaveBeenCalledTimes(1);
    sync.onModuleDestroy();
  });

  it('does not start background synchronization when disabled', () => {
    const mappingBootstrap = { synchronize: jest.fn() };
    const sync = new MarketPriceSyncService(
      {} as never,
      new ConfigService({ market: { syncEnabled: false, syncIntervalMinutes: 60 } }),
      mappingBootstrap as never,
      {} as never,
    );

    sync.onApplicationBootstrap();

    expect(mappingBootstrap.synchronize).not.toHaveBeenCalled();
  });

  it('contains background failures and redacts provider secrets', async () => {
    const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const sync = new MarketPriceSyncService(
      {} as never,
      new ConfigService({ market: { syncEnabled: true } }),
      {
        synchronize: jest
          .fn()
          .mockRejectedValue(new Error('provider failed api-key=must-not-appear')),
      } as never,
      {} as never,
    );

    await expect(sync.runOnce()).resolves.toBeUndefined();
    expect(errorLog).toHaveBeenCalledWith(expect.stringContaining('api-key=[redacted]'));
    expect(errorLog.mock.calls.flat().join(' ')).not.toContain('must-not-appear');
  });

  it('refreshes an active market watch using the selected provider market scope', async () => {
    const mappingBootstrap = { synchronize: jest.fn().mockResolvedValue(undefined) };
    const syncPrisma = {
      cropCycle: { findMany: jest.fn().mockResolvedValue([]) },
      marketWatch: {
        findMany: jest.fn().mockResolvedValue([
          {
            cropId: onion.id,
            state: null,
            district: null,
            market: {
              name: 'Sanawad(F&V) APMC',
              state: 'Madhya Pradesh',
              district: 'Khargone',
            },
          },
        ]),
      },
    };
    const markets = { refreshCrop: jest.fn().mockResolvedValue([]) };
    const sync = new MarketPriceSyncService(
      syncPrisma as never,
      new ConfigService({ market: { syncIntervalMinutes: 60 } }),
      mappingBootstrap as never,
      markets as never,
    );

    await sync.runOnce();

    expect(markets.refreshCrop).toHaveBeenCalledWith(onion.id, {
      cropId: onion.id,
      state: 'Madhya Pradesh',
      district: 'Khargone',
      market: 'Sanawad(F&V) APMC',
    });
  });
});

function mapping(id: string, cropId: string, providerCommodityId: string, name: string) {
  return {
    id,
    cropId,
    provider: 'data-gov-in',
    providerCommodityId,
    providerCommodityName: name,
    isActive: true,
  };
}

function prismaMock(
  crops: () => Array<{ id: string; code: string; name: string }>,
  mappings: () => Array<ReturnType<typeof mapping>>,
  addMapping: (item: ReturnType<typeof mapping>) => void,
  sequence: () => number,
) {
  const marketCommodityMapping = {
    findMany: jest.fn(async () => mappings()),
    findFirst: jest.fn(async ({ where }: { where: { cropId: string; provider: string } }) =>
      mappings().find(
        (item) => item.cropId === where.cropId && item.provider === where.provider && item.isActive,
      ),
    ),
    upsert: jest.fn(async ({ where, create }: { where: any; create: any }) => {
      const identity = where.provider_providerCommodityId;
      const existing = mappings().find(
        (item) =>
          item.provider === identity.provider &&
          item.providerCommodityId === identity.providerCommodityId,
      );
      if (existing) return existing;
      const created = mapping(
        `mapping-${sequence()}`,
        create.cropId,
        create.providerCommodityId,
        create.providerCommodityName,
      );
      addMapping(created);
      return created;
    }),
  };
  return {
    crop: { findMany: jest.fn(async () => crops()) },
    marketCommodityMapping,
    agriculturalMarket: { upsert: jest.fn() },
    marketPriceObservation: { upsert: jest.fn(), findMany: jest.fn() },
  };
}

function providerMock(commodities: () => ProviderCommodity[], failure: () => Error | undefined) {
  const price: ProviderMarketPrice = {
    market: {
      providerMarketId: 'market-onion',
      name: 'Onion Market',
      type: MarketType.MANDI,
      state: 'Maharashtra',
    },
    providerCommodityId: 'onion',
    providerCommodityName: 'Onion',
    priceDate: '2026-10-13T00:00:00.000Z',
    minPrice: '1000',
    maxPrice: '1200',
    modalPrice: '1100',
    currency: 'INR',
    unit: MarketPriceUnit.QUINTAL,
    fetchedAt: '2026-10-13T01:00:00.000Z',
  };
  return {
    name: 'data-gov-in',
    configured: () => true,
    discoverCommodities: jest.fn(async () => {
      const error = failure();
      if (error) throw error;
      return commodities();
    }),
    latestPrices: jest.fn(async () => [price]),
    searchMarkets: jest.fn(async () => [price]),
  };
}
