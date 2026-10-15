import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CropStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import { normalizeCommodityName, type ProviderCommodity } from './domain/market.types';
import { verifiedCommodityAliases } from './domain/verified-commodity-aliases';
import {
  MARKET_PRICE_PROVIDER,
  type MarketPriceProvider,
} from './providers/market-price-provider.interface';

type CropReference = { id: string; code: string; name: string };
type MappingSummary = {
  cropId: string;
  cropCode: string;
  cropName: string;
  providerCommodityId: string;
  providerCommodityName: string;
  matchType: 'EXACT' | 'VERIFIED_ALIAS' | 'EXISTING';
};
type UnmappedSummary = Pick<MappingSummary, 'cropId' | 'cropCode' | 'cropName'> & {
  reason:
    | 'NO_EXACT_PROVIDER_MATCH'
    | 'AMBIGUOUS_EXACT_PROVIDER_MATCH'
    | 'PROVIDER_COMMODITY_ALREADY_MAPPED'
    | 'EXISTING_MAPPING_INACTIVE'
    | 'PROVIDER_NOT_CONFIGURED'
    | 'PROVIDER_UNAVAILABLE';
};

export type CommodityMappingSyncResult = {
  provider: string;
  activeCropCount: number;
  discoveredCommodityCount: number;
  created: MappingSummary[];
  preserved: MappingSummary[];
  unmapped: UnmappedSummary[];
};

@Injectable()
export class MarketCommodityMappingService {
  private readonly logger = new Logger(MarketCommodityMappingService.name);
  private running?: Promise<CommodityMappingSyncResult>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(MARKET_PRICE_PROVIDER) private readonly provider: MarketPriceProvider,
  ) {}

  async synchronize(): Promise<CommodityMappingSyncResult> {
    if (this.running) return this.running;
    this.running = this.run();
    try {
      return await this.running;
    } finally {
      this.running = undefined;
    }
  }

  private async run(): Promise<CommodityMappingSyncResult> {
    const [crops, existingMappings] = await Promise.all([
      this.prisma.crop.findMany({
        where: { status: CropStatus.ACTIVE, deletedAt: null },
        select: { id: true, code: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.marketCommodityMapping.findMany({
        where: { provider: this.provider.name },
      }),
    ]);
    const activeByCrop = new Map(
      existingMappings
        .filter((mapping) => mapping.isActive)
        .map((mapping) => [mapping.cropId, mapping]),
    );
    const preserved = crops.flatMap((crop) => {
      const mapping = activeByCrop.get(crop.id);
      return mapping ? [summary(crop, mapping)] : [];
    });
    const candidates = crops.filter((crop) => !activeByCrop.has(crop.id));
    const result: CommodityMappingSyncResult = {
      provider: this.provider.name,
      activeCropCount: crops.length,
      discoveredCommodityCount: 0,
      created: [],
      preserved,
      unmapped: [],
    };
    if (!candidates.length) return this.report(result);
    if (!this.provider.configured()) {
      result.unmapped.push(...candidates.map((crop) => unmapped(crop, 'PROVIDER_NOT_CONFIGURED')));
      return this.report(result);
    }

    let commodities: ProviderCommodity[];
    try {
      commodities = await this.provider.discoverCommodities(
        candidates.flatMap((crop) => [
          crop.name,
          ...verifiedCommodityAliases(this.provider.name, crop.code),
        ]),
      );
    } catch (error) {
      this.logger.warn(
        `Commodity mapping discovery failed provider=${safe(this.provider.name)} error=${safeError(error)}`,
      );
      result.unmapped.push(...candidates.map((crop) => unmapped(crop, 'PROVIDER_UNAVAILABLE')));
      return this.report(result);
    }
    result.discoveredCommodityCount = commodities.length;
    const byName = groupByNormalizedName(commodities);
    const existingByCommodityId = new Map(
      existingMappings.map((mapping) => [mapping.providerCommodityId, mapping]),
    );

    for (const crop of candidates) {
      const match = findMatch(this.provider.name, crop, byName);
      if (match.kind === 'NONE') {
        result.unmapped.push(unmapped(crop, 'NO_EXACT_PROVIDER_MATCH'));
        continue;
      }
      if (match.kind === 'AMBIGUOUS') {
        result.unmapped.push(unmapped(crop, 'AMBIGUOUS_EXACT_PROVIDER_MATCH'));
        continue;
      }
      const { commodity, matchType } = match;
      const existing = existingByCommodityId.get(commodity.providerCommodityId);
      if (existing) {
        result.unmapped.push(
          unmapped(
            crop,
            existing.cropId === crop.id
              ? 'EXISTING_MAPPING_INACTIVE'
              : 'PROVIDER_COMMODITY_ALREADY_MAPPED',
          ),
        );
        continue;
      }
      const mapping = await this.prisma.marketCommodityMapping.upsert({
        where: {
          provider_providerCommodityId: {
            provider: this.provider.name,
            providerCommodityId: commodity.providerCommodityId,
          },
        },
        update: {},
        create: {
          cropId: crop.id,
          provider: this.provider.name,
          providerCommodityId: commodity.providerCommodityId,
          providerCommodityName: commodity.providerCommodityName,
          isActive: true,
        },
      });
      existingByCommodityId.set(mapping.providerCommodityId, mapping);
      if (mapping.cropId !== crop.id) {
        result.unmapped.push(unmapped(crop, 'PROVIDER_COMMODITY_ALREADY_MAPPED'));
        continue;
      }
      if (!mapping.isActive) {
        result.unmapped.push(unmapped(crop, 'EXISTING_MAPPING_INACTIVE'));
        continue;
      }
      result.created.push(summary(crop, mapping, matchType));
    }
    return this.report(result);
  }

  private report(result: CommodityMappingSyncResult) {
    result.created.forEach((item) =>
      this.logger.log(
        `Commodity mapping created provider=${safe(result.provider)} crop=${safe(item.cropName)} commodity=${safe(item.providerCommodityName)} match=${item.matchType}`,
      ),
    );
    result.unmapped.forEach((item) =>
      this.logger.warn(
        `Commodity mapping unavailable provider=${safe(result.provider)} crop=${safe(item.cropName)} reason=${item.reason}`,
      ),
    );
    this.logger.log(
      `Commodity mapping sync provider=${safe(result.provider)} activeCrops=${result.activeCropCount} discovered=${result.discoveredCommodityCount} preserved=${result.preserved.length} created=${result.created.length} unmapped=${result.unmapped.length}`,
    );
    return result;
  }
}

function groupByNormalizedName(commodities: ProviderCommodity[]) {
  const groups = new Map<string, ProviderCommodity[]>();
  commodities.forEach((commodity) => {
    const key = normalizeCommodityName(commodity.providerCommodityName);
    const group = groups.get(key) ?? [];
    if (
      !group.some(
        (item) =>
          item.providerCommodityId === commodity.providerCommodityId &&
          item.providerCommodityName === commodity.providerCommodityName,
      )
    ) {
      group.push(commodity);
    }
    groups.set(key, group);
  });
  return groups;
}

function findMatch(
  provider: string,
  crop: CropReference,
  groups: Map<string, ProviderCommodity[]>,
):
  | { kind: 'NONE' }
  | { kind: 'AMBIGUOUS' }
  | {
      kind: 'MATCH';
      commodity: ProviderCommodity;
      matchType: 'EXACT' | 'VERIFIED_ALIAS';
    } {
  const exact = groups.get(normalizeCommodityName(crop.name)) ?? [];
  if (exact.length === 1) return { kind: 'MATCH', commodity: exact[0]!, matchType: 'EXACT' };
  if (exact.length > 1) return { kind: 'AMBIGUOUS' };

  const aliases = verifiedCommodityAliases(provider, crop.code);
  const aliasMatches = uniqueCommodities(
    aliases.flatMap((alias) => groups.get(normalizeCommodityName(alias)) ?? []),
  );
  if (aliasMatches.length === 1) {
    return { kind: 'MATCH', commodity: aliasMatches[0]!, matchType: 'VERIFIED_ALIAS' };
  }
  return aliasMatches.length > 1 ? { kind: 'AMBIGUOUS' } : { kind: 'NONE' };
}

function uniqueCommodities(commodities: ProviderCommodity[]) {
  return [
    ...new Map(
      commodities.map((commodity) => [
        `${commodity.providerCommodityId}\u0000${commodity.providerCommodityName}`,
        commodity,
      ]),
    ).values(),
  ];
}

function summary(
  crop: CropReference,
  mapping: { providerCommodityId: string; providerCommodityName: string },
  matchType: MappingSummary['matchType'] = 'EXISTING',
): MappingSummary {
  return {
    cropId: crop.id,
    cropCode: crop.code,
    cropName: crop.name,
    providerCommodityId: mapping.providerCommodityId,
    providerCommodityName: mapping.providerCommodityName,
    matchType,
  };
}

function unmapped(crop: CropReference, reason: UnmappedSummary['reason']): UnmappedSummary {
  return { cropId: crop.id, cropCode: crop.code, cropName: crop.name, reason };
}

function safe(value: string) {
  return value.replace(/[^a-zA-Z0-9_.-]+/g, '_').slice(0, 100) || 'unknown';
}

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unknown provider error';
  return message
    .replace(/([?&](?:api-?key|key|token|password|secret)=)[^&\s]+/gi, '$1[redacted]')
    .replace(/((?:api[-_ ]?key|password|token|secret)\s*[=:]\s*)\S+/gi, '$1[redacted]')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}
