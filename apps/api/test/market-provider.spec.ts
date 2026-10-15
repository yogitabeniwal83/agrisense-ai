import { MarketPriceUnit } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { DataGovInMarketProvider } from '../src/modules/market-prices/providers/data-gov-in.provider';
import { MarketProviderError } from '../src/modules/market-prices/providers/market-price-provider.interface';

describe('DataGovInMarketProvider normalization', () => {
  afterEach(() => jest.restoreAllMocks());

  it('normalizes an official mandi record without inventing location data', () => {
    const result = DataGovInMarketProvider.normalize({
      state: 'Rajasthan',
      district: 'Jaipur',
      market: 'Jaipur (Grain)',
      commodity: 'Mustard',
      variety: 'Pusa Bold',
      grade: 'FAQ',
      arrival_date: '10/10/2026',
      min_price: '5,200',
      max_price: '5,500',
      modal_price: '5,350',
    });

    expect(result).toEqual(
      expect.objectContaining({
        providerCommodityName: 'Mustard',
        priceDate: '2026-10-10T00:00:00.000Z',
        minPrice: '5200',
        maxPrice: '5500',
        modalPrice: '5350',
        currency: 'INR',
        unit: MarketPriceUnit.QUINTAL,
      }),
    );
    expect(result.market).toEqual(
      expect.objectContaining({ name: 'Jaipur (Grain)', state: 'Rajasthan', district: 'Jaipur' }),
    );
    expect(result.market.latitude).toBeUndefined();
    expect(result.market.longitude).toBeUndefined();
  });

  it('rejects invalid or contradictory price data', () => {
    expect(() =>
      DataGovInMarketProvider.normalize({
        state: 'Rajasthan',
        market: 'Jaipur',
        commodity: 'Mustard',
        arrival_date: '10/10/2026',
        min_price: '6000',
        max_price: '5000',
      }),
    ).toThrow(MarketProviderError);
  });

  it('uses the provider commodity ID when the mapping name is blank', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          records: [
            {
              state: 'Maharashtra',
              district: 'Nashik',
              market: 'APMC Satana',
              commodity: 'Onion',
              variety: 'Local',
              arrival_date: '12/10/2026',
              min_price: '4,500',
              max_price: '5,200',
              modal_price: '4,900',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const provider = new DataGovInMarketProvider(
      new ConfigService({
        market: {
          apiKey: 'test-api-key',
          resourceId: 'test-resource',
          baseUrl: 'https://example.test/resource',
          requestTimeoutMs: 1_000,
        },
      }),
    );

    const records = await provider.latestPrices({
      commodityId: 'onion',
      commodityName: '',
      limit: 6,
    });

    const requestedUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(new URL(requestedUrl).searchParams.get('filters[commodity]')).toBe('onion');
    expect(records).toHaveLength(1);
    expect(records[0]).toEqual(
      expect.objectContaining({
        providerCommodityId: 'onion',
        providerCommodityName: 'Onion',
      }),
    );
  });

  it('discovers only commodity values that exactly match normalized candidates', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        response([
          {
            state: 'Maharashtra',
            market: 'A',
            commodity: ' Onion ',
            arrival_date: '13/10/2026',
            modal_price: '10',
          },
        ]),
      )
      .mockResolvedValueOnce(
        response([
          {
            state: 'Rajasthan',
            market: 'B',
            commodity: 'Mustard Oil',
            arrival_date: '13/10/2026',
            modal_price: '20',
          },
        ]),
      );
    const provider = configuredProvider();

    await expect(provider.discoverCommodities(['onion', 'Mustard'])).resolves.toEqual([
      { providerCommodityId: 'onion', providerCommodityName: 'Onion' },
    ]);
  });

  it('does not expose the configured API key when the provider request fails', async () => {
    const apiKey = 'test-secret-api-key';
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error(`request failed api-key=${apiKey}`));
    const provider = configuredProvider(apiKey);

    let caught: unknown;
    try {
      await provider.discoverCommodities(['Onion']);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(MarketProviderError);
    expect(String(caught)).not.toContain(apiKey);
    expect((caught as MarketProviderError).cause).toBeUndefined();
  });
});

function configuredProvider(apiKey = 'test-api-key') {
  return new DataGovInMarketProvider(
    new ConfigService({
      market: {
        apiKey,
        resourceId: 'test-resource',
        baseUrl: 'https://example.test/resource',
        requestTimeoutMs: 1_000,
      },
    }),
  );
}

function response(records: unknown[]) {
  return new Response(JSON.stringify({ records }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
