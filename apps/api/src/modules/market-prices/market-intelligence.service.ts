import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketPriceUnit, Prisma } from '@prisma/client';
import type { MarketTrend } from './domain/market.types';

export interface MarketInsight {
  type:
    | 'PRICE_UP'
    | 'PRICE_DOWN'
    | 'PRICE_STABLE'
    | 'HIGHER_PRICE_NEARBY'
    | 'PRICE_ABOVE_RECENT_AVERAGE'
    | 'PRICE_BELOW_RECENT_AVERAGE'
    | 'MARKET_DATA_DELAYED'
    | 'POTENTIAL_POSITIVE_MARGIN'
    | 'POTENTIAL_NEGATIVE_MARGIN';
  title: string;
  message: string;
}

@Injectable()
export class MarketIntelligenceService {
  constructor(private readonly config: ConfigService) {}

  trend(values: Prisma.Decimal.Value[]): MarketTrend {
    if (values.length < 2) return 'INSUFFICIENT_DATA';
    const first = new Prisma.Decimal(values[0]!);
    const last = new Prisma.Decimal(values.at(-1)!);
    if (first.eq(0)) return last.eq(0) ? 'STABLE' : 'UP';
    const percent = last.minus(first).div(first).mul(100);
    const stable = this.config.get<number>('market.thresholds.stablePercent') ?? 1;
    if (percent.abs().lte(stable)) return 'STABLE';
    return percent.gt(0) ? 'UP' : 'DOWN';
  }

  yieldInQuintals(value: Prisma.Decimal.Value, unit: string) {
    const amount = new Prisma.Decimal(value);
    switch (unit.trim().toUpperCase()) {
      case 'KG':
        return amount.div(100);
      case 'QUINTAL':
        return amount;
      case 'TONNE':
      case 'TON':
        return amount.mul(10);
      default:
        return null;
    }
  }

  pricePerQuintal(value: Prisma.Decimal.Value, unit: MarketPriceUnit) {
    const amount = new Prisma.Decimal(value);
    if (unit === MarketPriceUnit.QUINTAL) return amount;
    if (unit === MarketPriceUnit.KG) return amount.mul(100);
    return amount.div(10);
  }

  illustrative(
    yieldValue: Prisma.Decimal.Value,
    yieldUnit: string,
    modalPrice: Prisma.Decimal.Value,
    priceUnit: MarketPriceUnit,
    recordedCost: Prisma.Decimal.Value,
  ) {
    const quintals = this.yieldInQuintals(yieldValue, yieldUnit);
    if (!quintals) return null;
    const normalizedPrice = this.pricePerQuintal(modalPrice, priceUnit);
    const value = quintals.mul(normalizedPrice);
    const cost = new Prisma.Decimal(recordedCost);
    return {
      normalizedYieldQuintals: decimal(quintals),
      modalPricePerQuintal: decimal(normalizedPrice),
      illustrativeMarketValue: money(value),
      recordedCropCost: money(cost),
      illustrativeMargin: money(value.minus(cost)),
    };
  }

  insights(input: {
    trend: MarketTrend;
    latest?: Prisma.Decimal.Value | null;
    average?: Prisma.Decimal.Value | null;
    highest?: Prisma.Decimal.Value | null;
    fetchedAt?: Date | string | null;
    margin?: Prisma.Decimal.Value | null;
  }): MarketInsight[] {
    const insights: MarketInsight[] = [];
    if (input.trend !== 'INSUFFICIENT_DATA') {
      insights.push({
        type:
          input.trend === 'UP'
            ? 'PRICE_UP'
            : input.trend === 'DOWN'
              ? 'PRICE_DOWN'
              : 'PRICE_STABLE',
        title:
          input.trend === 'UP'
            ? 'Price trend up'
            : input.trend === 'DOWN'
              ? 'Price trend down'
              : 'Price trend stable',
        message:
          'This describes comparable historical modal prices; it is not a future price prediction.',
      });
    }
    if (input.latest != null && input.average != null && !new Prisma.Decimal(input.average).eq(0)) {
      const difference = new Prisma.Decimal(input.latest)
        .minus(input.average)
        .div(input.average)
        .mul(100);
      const threshold = this.config.get<number>('market.thresholds.recentAveragePercent') ?? 5;
      if (difference.abs().gte(threshold)) {
        const above = difference.gt(0);
        insights.push({
          type: above ? 'PRICE_ABOVE_RECENT_AVERAGE' : 'PRICE_BELOW_RECENT_AVERAGE',
          title: above ? 'Above recent average' : 'Below recent average',
          message: `The latest comparable modal price is ${difference.abs().toDecimalPlaces(1).toString()}% ${above ? 'above' : 'below'} the recent average.`,
        });
      }
    }
    if (input.latest != null && input.highest != null) {
      const latest = new Prisma.Decimal(input.latest);
      const highest = new Prisma.Decimal(input.highest);
      const threshold = this.config.get<number>('market.thresholds.nearbyHigherPercent') ?? 3;
      if (latest.gt(0) && highest.minus(latest).div(latest).mul(100).gte(threshold)) {
        insights.push({
          type: 'HIGHER_PRICE_NEARBY',
          title: 'Higher comparable price nearby',
          message: `Another relevant market reports a modal price ${money(highest.minus(latest))} higher per quintal. Transport, fees, quality and buyer terms are not included.`,
        });
      }
    }
    if (input.fetchedAt) {
      const delayedHours = this.config.get<number>('market.thresholds.delayedHours') ?? 48;
      if (Date.now() - new Date(input.fetchedAt).getTime() > delayedHours * 3_600_000) {
        insights.push({
          type: 'MARKET_DATA_DELAYED',
          title: 'Market data delayed',
          message:
            'The latest available market observation is older than the configured freshness threshold.',
        });
      }
    }
    if (input.margin != null) {
      const positive = new Prisma.Decimal(input.margin).gte(0);
      insights.push({
        type: positive ? 'POTENTIAL_POSITIVE_MARGIN' : 'POTENTIAL_NEGATIVE_MARGIN',
        title: positive ? 'Potential positive margin' : 'Potential negative margin',
        message:
          'This illustrative margin uses recorded crop cost and a comparable market price; it is not guaranteed revenue or profit.',
      });
    }
    return insights;
  }
}

function decimal(value: Prisma.Decimal) {
  return value.toDecimalPlaces(4).toFixed(4);
}
function money(value: Prisma.Decimal) {
  return value.toDecimalPlaces(2).toFixed(2);
}
