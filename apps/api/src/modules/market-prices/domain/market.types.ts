import type { MarketPriceUnit, MarketType } from '@prisma/client';

export interface ProviderMarketPrice {
  providerRecordId?: string;
  market: {
    providerMarketId: string;
    code?: string;
    name: string;
    type: MarketType;
    state: string;
    district?: string;
    town?: string;
    latitude?: number;
    longitude?: number;
  };
  providerCommodityId: string;
  providerCommodityName: string;
  variety?: string;
  grade?: string;
  priceDate: string;
  minPrice: string | null;
  maxPrice: string | null;
  modalPrice: string | null;
  currency: string;
  unit: MarketPriceUnit;
  arrivals?: string | null;
  arrivalsUnit?: string | null;
  providerUpdatedAt?: string;
  fetchedAt: string;
  rawPayload?: unknown;
}

export interface MarketProviderQuery {
  commodityId?: string;
  commodityName?: string;
  state?: string;
  district?: string;
  market?: string;
  offset?: number;
  limit?: number;
}

export interface ProviderCommodity {
  providerCommodityId: string;
  providerCommodityName: string;
}

export function normalizeCommodityName(value: string) {
  return value.normalize('NFKC').trim().toLocaleLowerCase('en-IN').replace(/\s+/g, ' ');
}

export type MarketTrend = 'UP' | 'DOWN' | 'STABLE' | 'INSUFFICIENT_DATA';
