import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  MarketAlertStatus,
  MarketPriceUnit,
  MarketWatchDirection,
  MarketWatchStatus,
  Prisma,
} from '@prisma/client';
import { MarketPricesService } from '../src/modules/market-prices/market-prices.service';
import { CreateMarketWatchDto } from '../src/modules/market-prices/dto/market-price.dto';

describe('MarketPricesService watches and alerts', () => {
  const context = {
    userId: 'user-a',
    memberId: 'member-a',
    organizationId: 'org-a',
    roles: [],
    permissions: [],
  };
  const prisma = {
    marketAlert: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    marketWatch: { findMany: jest.fn(), update: jest.fn() },
    marketPriceObservation: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new MarketPricesService(
    prisma as never,
    new ConfigService({ market: {} }),
    {} as never,
    {} as never,
    { record: jest.fn() } as never,
    { name: 'test', configured: () => false } as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('scopes alert reads to the current organization', async () => {
    prisma.marketAlert.findMany.mockResolvedValue([]);
    await service.alerts(context, { status: MarketAlertStatus.ACTIVE, limit: 100 });
    expect(prisma.marketAlert.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'org-a', status: MarketAlertStatus.ACTIVE },
      }),
    );
  });

  it('creates one alert when a target becomes true and does not repeat while latched', async () => {
    prisma.marketPriceObservation.findMany.mockResolvedValue([
      {
        id: 'observation-a',
        cropId: 'crop-a',
        marketId: 'market-a',
        modalPrice: new Prisma.Decimal(5500),
        currency: 'INR',
        unit: MarketPriceUnit.QUINTAL,
        priceDate: new Date('2026-10-10'),
        market: { state: 'Rajasthan', district: 'Jaipur' },
      },
    ]);
    const watch = {
      id: 'watch-a',
      organizationId: 'org-a',
      cropId: 'crop-a',
      targetPrice: new Prisma.Decimal(5400),
      currency: 'INR',
      unit: MarketPriceUnit.QUINTAL,
      direction: MarketWatchDirection.ABOVE,
      status: MarketWatchStatus.ACTIVE,
      conditionActive: false,
    };
    prisma.marketWatch.findMany
      .mockResolvedValueOnce([watch])
      .mockResolvedValueOnce([{ ...watch, conditionActive: true }]);
    prisma.marketAlert.upsert.mockReturnValue({});
    prisma.marketWatch.update.mockReturnValue({});
    prisma.$transaction.mockResolvedValue([]);

    await service.evaluateWatches(['observation-a']);
    await service.evaluateWatches(['observation-a']);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.marketAlert.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          organizationId: 'org-a',
          marketWatchId: 'watch-a',
          observationId: 'observation-a',
        }),
      }),
    );
  });

  it('creates alerts only when the Sanawad Onion target condition transitions to active', async () => {
    const priceSequence: Array<[string, number]> = [
      ['observation-1900-a', 1900],
      ['observation-2200-a', 2200],
      ['observation-2300', 2300],
      ['observation-1900-b', 1900],
      ['observation-2200-b', 2200],
    ];
    const observations = new Map(
      priceSequence.map(([id, price]) => [
        id,
        {
          id,
          cropId: 'crop-onion',
          marketId: 'market-sanawad',
          modalPrice: new Prisma.Decimal(price),
          currency: 'INR',
          unit: MarketPriceUnit.QUINTAL,
          priceDate: new Date('2026-10-12'),
          market: {
            name: 'Sanawad(F&V) APMC',
            state: 'Madhya Pradesh',
            district: 'Khargone',
          },
        },
      ]),
    );
    let conditionActive = false;
    const createdFingerprints = new Set<string>();
    const watch = {
      id: 'watch-onion-sanawad',
      organizationId: 'org-a',
      cropId: 'crop-onion',
      marketId: 'market-sanawad',
      targetPrice: new Prisma.Decimal(2000),
      currency: 'INR',
      unit: MarketPriceUnit.QUINTAL,
      direction: MarketWatchDirection.ABOVE,
      status: MarketWatchStatus.ACTIVE,
    };
    prisma.marketPriceObservation.findMany.mockImplementation(({ where }) =>
      Promise.resolve(
        (where.id.in as string[])
          .map((id) => observations.get(id))
          .filter((item) => item !== undefined),
      ),
    );
    prisma.marketWatch.findMany.mockImplementation(() =>
      Promise.resolve([{ ...watch, conditionActive }]),
    );
    prisma.marketWatch.update.mockImplementation(({ data }) => {
      conditionActive = data.conditionActive;
      return Promise.resolve({ ...watch, conditionActive });
    });
    prisma.marketAlert.upsert.mockImplementation(({ where }) => {
      createdFingerprints.add(where.fingerprint);
      return Promise.resolve({ id: `alert-${createdFingerprints.size}` });
    });
    prisma.$transaction.mockImplementation((operations) => Promise.all(operations));

    await service.evaluateWatches(['observation-1900-a']);
    expect(conditionActive).toBe(false);
    expect(createdFingerprints.size).toBe(0);

    await service.evaluateWatches(['observation-2200-a']);
    expect(conditionActive).toBe(true);
    expect(createdFingerprints.size).toBe(1);

    await service.evaluateWatches(['observation-2300']);
    expect(conditionActive).toBe(true);
    expect(createdFingerprints.size).toBe(1);

    await service.evaluateWatches(['observation-1900-b']);
    expect(conditionActive).toBe(false);
    expect(createdFingerprints.size).toBe(1);

    await service.evaluateWatches(['observation-2200-b']);
    expect(conditionActive).toBe(true);
    expect(createdFingerprints.size).toBe(2);
    expect(prisma.marketAlert.upsert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        create: expect.objectContaining({
          organizationId: 'org-a',
          marketWatchId: 'watch-onion-sanawad',
          cropId: 'crop-onion',
          marketId: 'market-sanawad',
          observationId: 'observation-2200-a',
          triggerPrice: new Prisma.Decimal(2200),
          thresholdPrice: new Prisma.Decimal(2000),
        }),
      }),
    );
  });

  it.each(['2000', '5000', '2200', '2200.50'])(
    'accepts the normal monetary target price %s',
    async (targetPrice) => {
      const dto = plainToInstance(CreateMarketWatchDto, {
        cropId: 'a93bda51-9153-4f7e-acb6-e65588e94e64',
        marketId: 'ac047f70-b003-42d9-97df-b1ba616507eb',
        targetPrice,
        direction: MarketWatchDirection.ABOVE,
      });

      await expect(validate(dto)).resolves.toHaveLength(0);
    },
  );

  it.each(['0', '0.00', '-1', 'NaN', '2200.001'])(
    'rejects the invalid monetary target price %s',
    async (targetPrice) => {
      const dto = plainToInstance(CreateMarketWatchDto, {
        cropId: 'a93bda51-9153-4f7e-acb6-e65588e94e64',
        marketId: 'ac047f70-b003-42d9-97df-b1ba616507eb',
        targetPrice,
        direction: MarketWatchDirection.ABOVE,
      });

      const errors = await validate(dto);
      expect(errors.some((error) => error.property === 'targetPrice')).toBe(true);
    },
  );
});
