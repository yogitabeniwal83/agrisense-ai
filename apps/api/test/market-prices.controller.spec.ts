import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { MarketPricesController } from '../src/modules/market-prices/market-prices.controller';
import { MarketPricesService } from '../src/modules/market-prices/market-prices.service';

describe('MarketPricesController UUID route validation', () => {
  const validId = 'b5151291-9e66-4707-9018-abd933fbd5bb';
  const markets = {
    latest: jest.fn(),
    cropSummary: jest.fn(),
    cropCycleIntelligence: jest.fn(),
    updateWatch: jest.fn(),
    archiveWatch: jest.fn(),
    acknowledgeAlert: jest.fn(),
  };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [MarketPricesController],
      providers: [{ provide: MarketPricesService, useValue: markets }],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  beforeEach(() => jest.clearAllMocks());

  afterAll(async () => app.close());

  it.each([
    ['GET', '/api/v1/market-prices/crops/not-a-uuid/latest', 'latest'],
    ['GET', '/api/v1/market-prices/markets/not-a-uuid/latest', 'latest'],
    ['GET', '/api/v1/market-prices/crops/not-a-uuid/summary', 'cropSummary'],
    ['GET', '/api/v1/market-prices/crop-cycles/not-a-uuid/intelligence', 'cropCycleIntelligence'],
    ['PATCH', '/api/v1/market-prices/watches/not-a-uuid', 'updateWatch'],
    ['DELETE', '/api/v1/market-prices/watches/not-a-uuid', 'archiveWatch'],
    ['POST', '/api/v1/market-prices/alerts/not-a-uuid/acknowledge', 'acknowledgeAlert'],
  ] as const)(
    'rejects malformed UUIDs for %s %s before calling %s',
    async (method, path, serviceMethod) => {
      const response =
        method === 'GET'
          ? await request(app.getHttpServer()).get(path)
          : method === 'PATCH'
            ? await request(app.getHttpServer()).patch(path).send({})
            : method === 'DELETE'
              ? await request(app.getHttpServer()).delete(path)
              : await request(app.getHttpServer()).post(path).send({});

      expect(response.status).toBe(400);
      expect(markets[serviceMethod]).not.toHaveBeenCalled();
    },
  );

  it('passes a valid crop cycle UUID to the existing service behavior', async () => {
    markets.cropCycleIntelligence.mockResolvedValue({ cropCycle: { id: validId } });

    const response = await request(app.getHttpServer()).get(
      `/api/v1/market-prices/crop-cycles/${validId}/intelligence`,
    );

    expect(response.status).toBe(200);
    expect(markets.cropCycleIntelligence).toHaveBeenCalledTimes(1);
    expect(markets.cropCycleIntelligence).toHaveBeenCalledWith(undefined, validId);
    expect(response.body).toEqual({ success: true, data: { cropCycle: { id: validId } } });
  });
});
