import type {
  MarketProviderQuery,
  ProviderCommodity,
  ProviderMarketPrice,
} from '../domain/market.types';

export const MARKET_PRICE_PROVIDER = Symbol('MARKET_PRICE_PROVIDER');

export interface MarketPriceProvider {
  readonly name: string;
  configured(): boolean;
  discoverCommodities(candidates: readonly string[]): Promise<ProviderCommodity[]>;
  latestPrices(query: MarketProviderQuery): Promise<ProviderMarketPrice[]>;
  searchMarkets(query: MarketProviderQuery): Promise<ProviderMarketPrice[]>;
}

export class MarketProviderError extends Error {
  constructor(
    message: string,
    readonly code: 'NOT_CONFIGURED' | 'UNAVAILABLE' | 'INVALID_RESPONSE' = 'UNAVAILABLE',
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'MarketProviderError';
  }
}
