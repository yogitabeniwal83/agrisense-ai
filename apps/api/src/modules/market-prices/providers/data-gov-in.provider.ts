import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketPriceUnit, MarketType } from '@prisma/client';
import { createHash } from 'node:crypto';
import {
  normalizeCommodityName,
  type MarketProviderQuery,
  type ProviderCommodity,
  type ProviderMarketPrice,
} from '../domain/market.types';
import { MarketProviderError, type MarketPriceProvider } from './market-price-provider.interface';

type DataGovPayload = { records?: unknown; error?: string; message?: string };

@Injectable()
export class DataGovInMarketProvider implements MarketPriceProvider {
  readonly name = 'data-gov-in';

  constructor(private readonly config: ConfigService) {}

  configured() {
    return Boolean(
      this.config.get<string>('market.apiKey') && this.config.get<string>('market.resourceId'),
    );
  }

  searchMarkets(query: MarketProviderQuery) {
    return this.latestPrices(query);
  }

  async discoverCommodities(candidates: readonly string[]): Promise<ProviderCommodity[]> {
    const names = [
      ...new Map(
        candidates
          .map((candidate) => candidate.trim())
          .filter(Boolean)
          .map((candidate) => [normalizeCommodityName(candidate), candidate]),
      ).values(),
    ];
    const discovered = new Map<string, ProviderCommodity>();
    for (const candidate of names) {
      const expected = normalizeCommodityName(candidate);
      const records = await this.latestPrices({ commodityName: candidate, limit: 10 });
      records.forEach((record) => {
        if (normalizeCommodityName(record.providerCommodityName) !== expected) return;
        const commodity = {
          providerCommodityId: record.providerCommodityId,
          providerCommodityName: record.providerCommodityName,
        };
        discovered.set(
          `${commodity.providerCommodityId}\u0000${commodity.providerCommodityName}`,
          commodity,
        );
      });
    }
    return [...discovered.values()];
  }

  async latestPrices(query: MarketProviderQuery): Promise<ProviderMarketPrice[]> {
    const apiKey = this.config.get<string>('market.apiKey');
    const resourceId = this.config.get<string>('market.resourceId');
    if (!apiKey || !resourceId) {
      throw new MarketProviderError(
        'The data.gov.in market provider requires an API key and resource ID',
        'NOT_CONFIGURED',
      );
    }
    const base = this.config.get<string>('market.baseUrl') ?? 'https://api.data.gov.in/resource';
    const timeout = this.config.get<number>('market.requestTimeoutMs') ?? 8_000;
    const params = new URLSearchParams({
      'api-key': apiKey,
      format: 'json',
      offset: String(Math.max(0, query.offset ?? 0)),
      limit: String(Math.min(1_000, Math.max(1, query.limit ?? 100))),
    });
    const filters: Record<string, string | undefined> = {
      commodity: query.commodityName?.trim() || query.commodityId?.trim(),
      state: query.state,
      district: query.district,
      market: query.market,
    };
    Object.entries(filters).forEach(([key, value]) => {
      if (value?.trim()) params.set(`filters[${key}]`, value.trim());
    });
    try {
      const response = await fetch(`${base.replace(/\/$/, '')}/${resourceId}?${params}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'AgriSense-AI/0.1' },
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) {
        throw new MarketProviderError(
          `data.gov.in returned HTTP ${response.status}`,
          'UNAVAILABLE',
        );
      }
      const payload = (await response.json()) as DataGovPayload;
      if (!Array.isArray(payload.records)) {
        throw new MarketProviderError(
          payload.error || payload.message || 'data.gov.in returned no records array',
          'INVALID_RESPONSE',
        );
      }
      const fetchedAt = new Date().toISOString();
      return payload.records.flatMap((record) => {
        try {
          return [DataGovInMarketProvider.normalize(record, fetchedAt)];
        } catch {
          return [];
        }
      });
    } catch (error) {
      if (error instanceof MarketProviderError) throw error;
      throw new MarketProviderError(
        'The data.gov.in market provider could not be reached',
        'UNAVAILABLE',
      );
    }
  }

  static normalize(input: unknown, fetchedAt = new Date().toISOString()): ProviderMarketPrice {
    if (!input || typeof input !== 'object') invalid('record');
    const record = input as Record<string, unknown>;
    const state = required(record.state, 'state');
    const district = optional(record.district);
    const marketName = required(record.market, 'market');
    const commodityName = required(record.commodity, 'commodity');
    const commodityId = optional(record.commodity_code) ?? normalizedIdentity(commodityName);
    const minPrice = price(record.min_price, 'min_price');
    const maxPrice = price(record.max_price, 'max_price');
    const modalPrice = price(record.modal_price, 'modal_price');
    if (minPrice === null && maxPrice === null && modalPrice === null) invalid('price');
    if (minPrice !== null && maxPrice !== null && Number(minPrice) > Number(maxPrice))
      invalid('price range');

    const priceDate = parseDate(required(record.arrival_date ?? record.price_date, 'arrival_date'));
    const providerMarketId = createHash('sha256')
      .update([state, district ?? '', marketName].map(normalizedIdentity).join('|'))
      .digest('hex');
    return {
      providerRecordId: optional(record.id ?? record._id),
      market: {
        providerMarketId,
        name: marketName,
        type: MarketType.MANDI,
        state,
        district,
        town: optional(record.taluk ?? record.town),
      },
      providerCommodityId: commodityId,
      providerCommodityName: commodityName,
      variety: optional(record.variety),
      grade: optional(record.grade),
      priceDate,
      minPrice,
      maxPrice,
      modalPrice,
      currency: 'INR',
      unit: MarketPriceUnit.QUINTAL,
      arrivals: price(record.arrivals, 'arrivals', true),
      arrivalsUnit: optional(record.arrivals_unit),
      providerUpdatedAt: optionalDate(record.updated_date ?? record.updated_at),
      fetchedAt,
      rawPayload: record,
    };
  }
}

function required(value: unknown, field: string) {
  const result = optional(value);
  if (!result) invalid(field);
  return result;
}

function optional(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function price(value: unknown, field: string, optionalValue = false) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).replaceAll(',', '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(text) || Number(text) < 0) {
    if (optionalValue) return null;
    invalid(field);
  }
  return text;
}

function parseDate(value: string) {
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  const iso = dmy
    ? `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`
    : value.slice(0, 10);
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) invalid('arrival_date');
  return date.toISOString();
}

function optionalDate(value: unknown) {
  const text = optional(value);
  if (!text) return undefined;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function normalizedIdentity(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, '-');
}

function invalid(field: string): never {
  throw new MarketProviderError(`Invalid market provider field: ${field}`, 'INVALID_RESPONSE');
}
