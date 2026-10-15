import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CropCycleStatus,
  FinancialTransactionType,
  MarketAlertStatus,
  MarketAlertType,
  MarketPriceUnit,
  MarketStatus,
  MarketWatchDirection,
  MarketWatchStatus,
  Prisma,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { ApiException } from '../../common/exceptions/api.exception';
import type { AuthContext } from '../../common/interfaces/auth-context.interface';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MarketCacheService } from './cache/market-cache.service';
import type {
  CreateMarketWatchDto,
  CropSummaryQueryDto,
  MarketAlertQueryDto,
  MarketListQueryDto,
  MarketPriceQueryDto,
  MarketWatchQueryDto,
  RelevantMarketsQueryDto,
  UpdateMarketWatchDto,
} from './dto/market-price.dto';
import { MarketIntelligenceService } from './market-intelligence.service';
import {
  MARKET_PRICE_PROVIDER,
  MarketProviderError,
  type MarketPriceProvider,
} from './providers/market-price-provider.interface';
import type { ProviderMarketPrice } from './domain/market.types';

const observationInclude = {
  market: true,
  crop: { select: { id: true, code: true, name: true } },
} satisfies Prisma.MarketPriceObservationInclude;

type ObservationWithRelations = Prisma.MarketPriceObservationGetPayload<{
  include: typeof observationInclude;
}>;
type PresentedObservation = ReturnType<typeof presentObservation<ObservationWithRelations>>;
type MarketPriceResponse = ReturnType<typeof envelope<PresentedObservation>>;
type ObservationQuery = Omit<MarketPriceQueryDto, 'district'> & {
  district?: string;
  latestOnly?: boolean;
};

@Injectable()
export class MarketPricesService {
  private readonly logger = new Logger(MarketPricesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly cache: MarketCacheService,
    private readonly intelligence: MarketIntelligenceService,
    private readonly audit: AuditService,
    @Inject(MARKET_PRICE_PROVIDER) private readonly provider: MarketPriceProvider,
  ) {}

  async markets(query: MarketListQueryDto) {
    const where: Prisma.AgriculturalMarketWhereInput = {
      status: query.status,
      state: query.state ? { equals: query.state, mode: 'insensitive' } : undefined,
      district: query.district ? { equals: query.district, mode: 'insensitive' } : undefined,
      OR: query.search
        ? [
            { name: { contains: query.search, mode: 'insensitive' } },
            { district: { contains: query.search, mode: 'insensitive' } },
            { state: { contains: query.search, mode: 'insensitive' } },
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.agriculturalMarket.findMany({
        where,
        orderBy: [{ state: 'asc' }, { district: 'asc' }, { name: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.agriculturalMarket.count({ where }),
    ]);
    return { items: items.map(presentMarket), page: query.page, limit: query.limit, total };
  }

  async relevantMarkets(context: AuthContext, query: RelevantMarketsQueryDto) {
    const location = await this.resolveLocation(context, query.farmId, query.fieldId);
    const state = query.state ?? location?.state;
    const district = query.district ?? location?.district;
    const markets = await this.prisma.agriculturalMarket.findMany({
      where: {
        status: MarketStatus.ACTIVE,
        state: state ? { equals: state, mode: 'insensitive' } : undefined,
        observations: query.cropId ? { some: { cropId: query.cropId } } : undefined,
      },
      take: 250,
    });
    return markets
      .map((market) => {
        const distanceKm =
          location?.latitude != null &&
          location.longitude != null &&
          market.latitude != null &&
          market.longitude != null
            ? haversine(
                location.latitude,
                location.longitude,
                Number(market.latitude),
                Number(market.longitude),
              )
            : null;
        const relevance =
          district && market.district?.toLowerCase() === district.toLowerCase()
            ? 'DISTRICT'
            : state && market.state.toLowerCase() === state.toLowerCase()
              ? 'STATE'
              : 'OTHER';
        return { ...presentMarket(market), distanceKm, relevance };
      })
      .sort((a, b) =>
        a.distanceKm != null && b.distanceKm != null
          ? a.distanceKm - b.distanceKm
          : rank(a.relevance) - rank(b.relevance),
      )
      .slice(0, query.limit);
  }

  latest(context: AuthContext, query: MarketPriceQueryDto, cropId?: string, marketId?: string) {
    return this.prices(context, query, { cropId, marketId, latestOnly: true });
  }

  history(context: AuthContext, query: MarketPriceQueryDto) {
    if (!query.cropId && !query.marketId) {
      throw new ApiException(
        'History requires a crop or market filter',
        'MARKET_HISTORY_FILTER_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.prices(context, query, { cropId: query.cropId, marketId: query.marketId });
  }

  async compare(context: AuthContext, query: MarketPriceQueryDto) {
    const response = await this.prices(context, query, {
      cropId: query.cropId,
      marketId: query.marketId,
      latestOnly: true,
    });
    const comparable = response.items.filter((item) => item.modalPrice != null);
    if (!comparable.length) return { ...response, highest: null, lowest: null, difference: null };
    const signatures = new Set(
      comparable.map((item) => `${item.currency}|${item.unit}|${item.grade ?? ''}`),
    );
    if (signatures.size > 1) {
      throw new ApiException(
        'Comparison requires matching currency, unit and grade',
        'MARKET_COMPARISON_INCOMPATIBLE',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const sorted = [...comparable].sort((a, b) => Number(a.modalPrice) - Number(b.modalPrice));
    const lowest = sorted[0]!;
    const highest = sorted.at(-1)!;
    return {
      ...response,
      highest,
      lowest,
      difference: new Prisma.Decimal(highest.modalPrice!).minus(lowest.modalPrice!).toFixed(2),
    };
  }

  async cropSummary(context: AuthContext, cropId: string, query: CropSummaryQueryDto) {
    await this.requireCrop(cropId);
    const from = new Date(Date.now() - query.days * 86_400_000);
    const observations = await this.prisma.marketPriceObservation.findMany({
      where: {
        cropId,
        modalPrice: { not: null },
        priceDate: { gte: from },
        market: {
          state: query.state ? { equals: query.state, mode: 'insensitive' } : undefined,
          district: query.district ? { equals: query.district, mode: 'insensitive' } : undefined,
        },
      },
      include: observationInclude,
      orderBy: { priceDate: 'asc' },
      take: 500,
    });
    if (!observations.length) return emptySummary(cropId, query.days);
    const compatible = comparableSeries(observations);
    const values = compatible.map((item) => item.modalPrice!);
    const average = values
      .reduce((sum, value) => sum.add(value), new Prisma.Decimal(0))
      .div(values.length);
    const latest = compatible.at(-1)!;
    const highest = compatible.reduce((best, item) =>
      item.modalPrice!.gt(best.modalPrice!) ? item : best,
    );
    const lowest = compatible.reduce((best, item) =>
      item.modalPrice!.lt(best.modalPrice!) ? item : best,
    );
    const trend = this.intelligence.trend(values);
    return {
      cropId,
      days: query.days,
      currency: latest.currency,
      unit: latest.unit,
      grade: latest.grade,
      marketCount: new Set(compatible.map((item) => item.marketId)).size,
      observationCount: compatible.length,
      priceDateFrom: compatible[0]!.priceDate.toISOString().slice(0, 10),
      priceDateTo: latest.priceDate.toISOString().slice(0, 10),
      latest: presentObservation(latest),
      highest: presentObservation(highest),
      lowest: presentObservation(lowest),
      averageModalPrice: decimal(average),
      trend,
      insights: this.intelligence.insights({
        trend,
        latest: latest.modalPrice,
        average,
        highest: highest.modalPrice,
        fetchedAt: latest.fetchedAt,
      }),
    };
  }

  async cropCycleIntelligence(context: AuthContext, cropCycleId: string) {
    const cycle = await this.prisma.cropCycle.findFirst({
      where: { id: cropCycleId, organizationId: context.organizationId, deletedAt: null },
      include: {
        crop: { select: { id: true, code: true, name: true } },
        farm: { select: { id: true, name: true, state: true, district: true } },
        field: { select: { id: true, name: true } },
      },
    });
    if (!cycle) {
      throw new ApiException('Crop cycle not found', 'CROP_CYCLE_NOT_FOUND', HttpStatus.NOT_FOUND);
    }
    const latest = await this.prisma.marketPriceObservation.findFirst({
      where: {
        cropId: cycle.cropId,
        modalPrice: { not: null },
        market: {
          state: { equals: cycle.farm.state, mode: 'insensitive' },
          district: cycle.farm.district
            ? { equals: cycle.farm.district, mode: 'insensitive' }
            : undefined,
        },
      },
      include: observationInclude,
      orderBy: [{ priceDate: 'desc' }, { fetchedAt: 'desc' }],
    });
    const cost = await this.prisma.financialTransaction.aggregate({
      where: {
        organizationId: context.organizationId,
        cropCycleId,
        type: FinancialTransactionType.EXPENSE,
        deletedAt: null,
        currency: latest?.currency ?? 'INR',
      },
      _sum: { amount: true },
    });
    const recordedCost = cost._sum.amount ?? new Prisma.Decimal(0);
    const yieldValue =
      cycle.status === CropCycleStatus.HARVESTED ? cycle.actualYield : cycle.expectedYield;
    const yieldUnit =
      cycle.status === CropCycleStatus.HARVESTED ? cycle.actualYieldUnit : cycle.expectedYieldUnit;
    const yieldBasis =
      yieldValue == null || !yieldUnit
        ? null
        : cycle.status === CropCycleStatus.HARVESTED
          ? 'ACTUAL'
          : 'EXPECTED';
    const illustration =
      latest?.modalPrice != null && yieldValue != null && yieldUnit
        ? this.intelligence.illustrative(
            yieldValue,
            yieldUnit,
            latest.modalPrice,
            latest.unit,
            recordedCost,
          )
        : null;
    const history = latest
      ? await this.prisma.marketPriceObservation.findMany({
          where: {
            cropId: cycle.cropId,
            marketId: latest.marketId,
            currency: latest.currency,
            unit: latest.unit,
            grade: latest.grade,
            modalPrice: { not: null },
            priceDate: { gte: new Date(Date.now() - 30 * 86_400_000) },
          },
          orderBy: { priceDate: 'asc' },
        })
      : [];
    const trend = this.intelligence.trend(history.map((item) => item.modalPrice!));
    return {
      cropCycle: {
        id: cycle.id,
        name: cycle.name,
        status: cycle.status,
        crop: cycle.crop,
        farm: cycle.farm,
        field: cycle.field,
      },
      yield: yieldBasis
        ? { basis: yieldBasis, value: decimal(yieldValue!), unit: yieldUnit }
        : null,
      latestPrice: latest ? presentObservation(latest) : null,
      trend,
      recordedCost: { amount: money(recordedCost), currency: latest?.currency ?? 'INR' },
      illustration,
      insights: this.intelligence.insights({
        trend,
        latest: latest?.modalPrice,
        fetchedAt: latest?.fetchedAt,
        margin: illustration?.illustrativeMargin,
      }),
      limitations: [
        'Market values and margins are illustrative estimates, not guaranteed revenue or profit.',
        'Actual sale value may differ due to quality, grade, quantity, timing, transport, fees, commission, losses and buyer terms.',
        'Recorded CROP_SALE income remains separate from this market estimate.',
      ],
    };
  }

  watches(context: AuthContext, query: MarketWatchQueryDto) {
    return this.prisma.marketWatch
      .findMany({
        where: {
          organizationId: context.organizationId,
          deletedAt: null,
          status: query.status,
        },
        include: { crop: true, market: true, _count: { select: { alerts: true } } },
        orderBy: { createdAt: 'desc' },
      })
      .then((items) => items.map(presentWatch));
  }

  async createWatch(context: AuthContext, dto: CreateMarketWatchDto) {
    await this.requireCrop(dto.cropId);
    if (dto.marketId) await this.requireMarket(dto.marketId);
    if (!dto.marketId && !dto.state && !dto.district) {
      throw new ApiException(
        'A market, state or district is required',
        'MARKET_WATCH_SCOPE_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!dto.targetPrice) {
      throw new ApiException(
        'Target price is required',
        'MARKET_WATCH_TARGET_REQUIRED',
        HttpStatus.BAD_REQUEST,
      );
    }
    const watch = await this.prisma.marketWatch.create({
      data: {
        organizationId: context.organizationId,
        cropId: dto.cropId,
        marketId: dto.marketId,
        state: dto.state,
        district: dto.district,
        targetPrice: new Prisma.Decimal(dto.targetPrice),
        currency: (dto.currency ?? 'INR').toUpperCase(),
        unit: dto.unit ?? MarketPriceUnit.QUINTAL,
        direction: dto.direction,
        createdByUserId: context.userId,
      },
      include: { crop: true, market: true, _count: { select: { alerts: true } } },
    });
    await this.audit.record({
      action: 'MARKET_WATCH_CREATED',
      entityType: 'MarketWatch',
      entityId: watch.id,
      organizationId: context.organizationId,
      actorUserId: context.userId,
    });
    return presentWatch(watch);
  }

  async updateWatch(context: AuthContext, id: string, dto: UpdateMarketWatchDto) {
    await this.requireWatch(context.organizationId, id);
    if (dto.cropId) await this.requireCrop(dto.cropId);
    if (dto.marketId) await this.requireMarket(dto.marketId);
    const watch = await this.prisma.marketWatch.update({
      where: { id },
      data: {
        cropId: dto.cropId,
        marketId: dto.marketId,
        state: dto.state,
        district: dto.district,
        targetPrice: dto.targetPrice ? new Prisma.Decimal(dto.targetPrice) : undefined,
        currency: dto.currency?.toUpperCase(),
        unit: dto.unit,
        direction: dto.direction,
        status: dto.status,
        conditionActive: dto.status && dto.status !== MarketWatchStatus.ACTIVE ? false : undefined,
      },
      include: { crop: true, market: true, _count: { select: { alerts: true } } },
    });
    await this.audit.record({
      action: 'MARKET_WATCH_UPDATED',
      entityType: 'MarketWatch',
      entityId: id,
      organizationId: context.organizationId,
      actorUserId: context.userId,
    });
    return presentWatch(watch);
  }

  async archiveWatch(context: AuthContext, id: string) {
    await this.requireWatch(context.organizationId, id);
    await this.prisma.marketWatch.update({
      where: { id },
      data: { status: MarketWatchStatus.ARCHIVED, deletedAt: new Date(), conditionActive: false },
    });
    await this.audit.record({
      action: 'MARKET_WATCH_ARCHIVED',
      entityType: 'MarketWatch',
      entityId: id,
      organizationId: context.organizationId,
      actorUserId: context.userId,
    });
  }

  alerts(context: AuthContext, query: MarketAlertQueryDto) {
    return this.prisma.marketAlert
      .findMany({
        where: { organizationId: context.organizationId, status: query.status },
        include: { crop: true, market: true, watch: true },
        orderBy: { createdAt: 'desc' },
        take: query.limit,
      })
      .then((items) => items.map(presentAlert));
  }

  async acknowledgeAlert(context: AuthContext, id: string) {
    const alert = await this.prisma.marketAlert.findFirst({
      where: { id, organizationId: context.organizationId },
    });
    if (!alert)
      throw new ApiException(
        'Market alert not found',
        'MARKET_ALERT_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    if (alert.status === MarketAlertStatus.ACKNOWLEDGED) return presentAlert(alert);
    const updated = await this.prisma.marketAlert.update({
      where: { id },
      data: {
        status: MarketAlertStatus.ACKNOWLEDGED,
        acknowledgedAt: new Date(),
        acknowledgedByUserId: context.userId,
      },
    });
    await this.audit.record({
      action: 'MARKET_ALERT_ACKNOWLEDGED',
      entityType: 'MarketAlert',
      entityId: id,
      organizationId: context.organizationId,
      actorUserId: context.userId,
    });
    return presentAlert(updated);
  }

  async refreshCrop(
    cropId: string,
    region: { state?: string; district?: string; market?: string } = {},
  ) {
    const mapping = await this.prisma.marketCommodityMapping.findFirst({
      where: { cropId, provider: this.provider.name, isActive: true },
    });
    if (!mapping) {
      throw new ApiException(
        'No active provider commodity mapping exists for this crop',
        'MARKET_COMMODITY_MAPPING_NOT_FOUND',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    let records: ProviderMarketPrice[];
    try {
      records = await this.provider.latestPrices({
        commodityId: mapping.providerCommodityId,
        commodityName: mapping.providerCommodityName,
        state: region.state,
        district: region.district,
        market: region.market,
        limit: this.config.get<number>('market.syncBatchSize') ?? 25,
      });
    } catch (error) {
      this.providerUnavailable(error);
    }
    const relevant = records.filter(
      (record) => record.providerCommodityId === mapping.providerCommodityId,
    );
    const observations = [];
    let failed = 0;
    for (const record of relevant) {
      try {
        observations.push(await this.ingest(mapping.id, cropId, record));
      } catch (error) {
        failed += 1;
        this.logger.warn(
          `Skipped market record provider=${this.provider.name} crop=${cropId} commodity=${safeLogValue(record.providerCommodityId)} market=${safeLogValue(record.market.providerMarketId).slice(0, 12)} error=${safeError(error)}`,
        );
      }
    }
    const unmatched = records.length - relevant.length;
    if (unmatched > 0) {
      const receivedCommodities = [
        ...new Set(records.map((record) => safeLogValue(record.providerCommodityId))),
      ]
        .slice(0, 5)
        .join(',');
      this.logger.warn(
        `Market sync ignored unmatched records provider=${this.provider.name} crop=${cropId} expectedCommodity=${safeLogValue(mapping.providerCommodityId)} receivedCommodities=${receivedCommodities || 'none'} count=${unmatched}`,
      );
    }
    this.logger.log(
      `Market sync provider=${this.provider.name} crop=${cropId} received=${records.length} matched=${relevant.length} ingested=${observations.length} failed=${failed}`,
    );
    await this.evaluateWatches(observations.map((item) => item.id));
    return observations;
  }

  async evaluateWatches(observationIds: string[]) {
    if (!observationIds.length) return;
    const observations = await this.prisma.marketPriceObservation.findMany({
      where: { id: { in: observationIds }, modalPrice: { not: null } },
      include: { market: true },
    });
    for (const observation of observations) {
      const watches = await this.prisma.marketWatch.findMany({
        where: {
          cropId: observation.cropId ?? undefined,
          status: MarketWatchStatus.ACTIVE,
          deletedAt: null,
          currency: observation.currency,
          unit: observation.unit,
          OR: [
            { marketId: observation.marketId },
            {
              marketId: null,
              state: { equals: observation.market.state, mode: 'insensitive' },
              district: observation.market.district
                ? { equals: observation.market.district, mode: 'insensitive' }
                : undefined,
            },
          ],
        },
      });
      for (const watch of watches) {
        if (!watch.targetPrice || !observation.modalPrice) continue;
        const matched =
          watch.direction === MarketWatchDirection.ABOVE
            ? observation.modalPrice.gte(watch.targetPrice)
            : observation.modalPrice.lte(watch.targetPrice);
        if (!matched) {
          if (watch.conditionActive)
            await this.prisma.marketWatch.update({
              where: { id: watch.id },
              data: { conditionActive: false },
            });
          continue;
        }
        if (watch.conditionActive) continue;
        const fingerprint = hash(
          [watch.id, observation.id, MarketAlertType.TARGET_PRICE_REACHED].join('|'),
        );
        await this.prisma.$transaction([
          this.prisma.marketAlert.upsert({
            where: { fingerprint },
            update: {},
            create: {
              fingerprint,
              organizationId: watch.organizationId,
              marketWatchId: watch.id,
              cropId: watch.cropId,
              marketId: observation.marketId,
              observationId: observation.id,
              type: MarketAlertType.TARGET_PRICE_REACHED,
              title: 'Target market price reached',
              message: `The latest available modal price of ${money(observation.modalPrice)} ${observation.currency}/${observation.unit.toLowerCase()} has crossed your ${watch.direction.toLowerCase()} target.`,
              triggerPrice: observation.modalPrice,
              thresholdPrice: watch.targetPrice,
              currency: observation.currency,
              unit: observation.unit,
              priceDate: observation.priceDate,
              expiresAt: new Date(Date.now() + 7 * 86_400_000),
            },
          }),
          this.prisma.marketWatch.update({
            where: { id: watch.id },
            data: { conditionActive: true, lastTriggeredAt: new Date() },
          }),
        ]);
      }
    }
  }

  private async prices(
    context: AuthContext,
    query: MarketPriceQueryDto,
    fixed: { cropId?: string; marketId?: string; latestOnly?: boolean },
  ) {
    const cropId = fixed.cropId ?? query.cropId;
    const marketId = fixed.marketId ?? query.marketId;
    if (cropId) await this.requireCrop(cropId);
    if (marketId) await this.requireMarket(marketId);
    const location = await this.resolveLocation(context, query.farmId, query.fieldId);
    const normalized = {
      ...query,
      cropId,
      marketId,
      state: query.state ?? location?.state,
      district: query.district ?? location?.district ?? undefined,
      latestOnly: fixed.latestOnly,
    };
    const kind = fixed.latestOnly ? 'latest' : 'history';
    const key = this.cache.key(kind, normalized);
    const cached = await this.cache.get<MarketPriceResponse>(key);
    if (cached && !cached.stale)
      return {
        ...cached.value,
        metadata: { ...cached.value.metadata, cached: true, stale: false },
      };

    let items = await this.queryObservations(normalized);
    if (cropId && this.provider.configured()) {
      try {
        await this.refreshCrop(cropId, {
          state: normalized.state,
          district: normalized.district,
        });
        items = await this.queryObservations(normalized);
      } catch (error) {
        if (cached)
          return {
            ...cached.value,
            metadata: { ...cached.value.metadata, cached: true, stale: true },
          };
        if (!items.length) throw error;
      }
    }
    if (!items.length) {
      if (cached)
        return {
          ...cached.value,
          metadata: { ...cached.value.metadata, cached: true, stale: true },
        };
      if (cropId && !this.provider.configured())
        this.providerUnavailable(
          new MarketProviderError('Provider is not configured', 'NOT_CONFIGURED'),
        );
      throw new ApiException(
        'No compatible market price data is available',
        'MARKET_DATA_UNAVAILABLE',
        HttpStatus.NOT_FOUND,
      );
    }
    const value = envelope(items.map(presentObservation), this.provider.name);
    await this.cache.set(kind, key, value, value.metadata.fetchedAt);
    return value;
  }

  private queryObservations(query: ObservationQuery) {
    const where: Prisma.MarketPriceObservationWhereInput = {
      cropId: query.cropId,
      marketId: query.marketId,
      grade: query.grade ? { equals: query.grade, mode: 'insensitive' } : undefined,
      unit: query.unit,
      currency: query.currency?.toUpperCase(),
      priceDate:
        query.from || query.to
          ? {
              gte: query.from ? new Date(query.from) : undefined,
              lte: query.to ? new Date(query.to) : undefined,
            }
          : undefined,
      market: {
        state: query.state ? { equals: query.state, mode: 'insensitive' } : undefined,
        district: query.district ? { equals: query.district, mode: 'insensitive' } : undefined,
      },
    };
    return this.prisma.marketPriceObservation.findMany({
      where,
      include: observationInclude,
      orderBy: [{ priceDate: 'desc' }, { fetchedAt: 'desc' }],
      distinct: query.latestOnly
        ? ['marketId', 'providerCommodityId', 'grade', 'unit', 'currency']
        : undefined,
      take: query.limit,
    });
  }

  private async ingest(mappingId: string, cropId: string, record: ProviderMarketPrice) {
    const market = await this.prisma.agriculturalMarket.upsert({
      where: {
        provider_providerMarketId: {
          provider: this.provider.name,
          providerMarketId: record.market.providerMarketId,
        },
      },
      update: {
        code: record.market.code,
        name: record.market.name,
        type: record.market.type,
        state: record.market.state,
        district: record.market.district,
        town: record.market.town,
        latitude: record.market.latitude,
        longitude: record.market.longitude,
        status: MarketStatus.ACTIVE,
        providerUpdatedAt: record.providerUpdatedAt
          ? new Date(record.providerUpdatedAt)
          : undefined,
        lastFetchedAt: new Date(record.fetchedAt),
      },
      create: {
        provider: this.provider.name,
        providerMarketId: record.market.providerMarketId,
        code: record.market.code,
        name: record.market.name,
        type: record.market.type,
        state: record.market.state,
        district: record.market.district,
        town: record.market.town,
        latitude: record.market.latitude,
        longitude: record.market.longitude,
        providerUpdatedAt: record.providerUpdatedAt
          ? new Date(record.providerUpdatedAt)
          : undefined,
        lastFetchedAt: new Date(record.fetchedAt),
      },
    });
    const dedupeKey = hash(
      [
        this.provider.name,
        market.id,
        record.providerCommodityId,
        record.variety ?? '',
        record.grade ?? '',
        record.priceDate.slice(0, 10),
        record.currency,
        record.unit,
      ].join('|'),
    );
    return this.prisma.marketPriceObservation.upsert({
      where: { dedupeKey },
      update: {
        minPrice: record.minPrice,
        maxPrice: record.maxPrice,
        modalPrice: record.modalPrice,
        arrivals: record.arrivals,
        arrivalsUnit: record.arrivalsUnit,
        providerUpdatedAt: record.providerUpdatedAt
          ? new Date(record.providerUpdatedAt)
          : undefined,
        fetchedAt: new Date(record.fetchedAt),
        rawPayload:
          record.rawPayload === undefined
            ? undefined
            : (record.rawPayload as Prisma.InputJsonValue),
      },
      create: {
        dedupeKey,
        marketId: market.id,
        cropId,
        commodityMappingId: mappingId,
        provider: this.provider.name,
        providerRecordId: record.providerRecordId,
        providerCommodityId: record.providerCommodityId,
        providerCommodityName: record.providerCommodityName,
        providerVariety: record.variety,
        grade: record.grade,
        priceDate: new Date(record.priceDate),
        minPrice: record.minPrice,
        maxPrice: record.maxPrice,
        modalPrice: record.modalPrice,
        currency: record.currency.toUpperCase(),
        unit: record.unit,
        arrivals: record.arrivals,
        arrivalsUnit: record.arrivalsUnit,
        providerUpdatedAt: record.providerUpdatedAt
          ? new Date(record.providerUpdatedAt)
          : undefined,
        fetchedAt: new Date(record.fetchedAt),
        rawPayload:
          record.rawPayload === undefined
            ? undefined
            : (record.rawPayload as Prisma.InputJsonValue),
      },
    });
  }

  private async resolveLocation(context: AuthContext, farmId?: string, fieldId?: string) {
    if (fieldId) {
      const field = await this.prisma.field.findFirst({
        where: { id: fieldId, organizationId: context.organizationId, deletedAt: null },
        include: { farm: true },
      });
      if (!field)
        throw new ApiException('Field not found', 'FIELD_NOT_FOUND', HttpStatus.NOT_FOUND);
      if (farmId && farmId !== field.farmId)
        throw new ApiException(
          'Field does not belong to the selected farm',
          'MARKET_LOCATION_INVALID',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      return {
        state: field.farm.state,
        district: field.farm.district,
        latitude:
          field.latitude == null ? numberOrNull(field.farm.latitude) : Number(field.latitude),
        longitude:
          field.longitude == null ? numberOrNull(field.farm.longitude) : Number(field.longitude),
      };
    }
    if (!farmId) return null;
    const farm = await this.prisma.farm.findFirst({
      where: { id: farmId, organizationId: context.organizationId, deletedAt: null },
    });
    if (!farm) throw new ApiException('Farm not found', 'FARM_NOT_FOUND', HttpStatus.NOT_FOUND);
    return {
      state: farm.state,
      district: farm.district,
      latitude: numberOrNull(farm.latitude),
      longitude: numberOrNull(farm.longitude),
    };
  }

  private async requireCrop(id: string) {
    const crop = await this.prisma.crop.findFirst({ where: { id, deletedAt: null } });
    if (!crop) throw new ApiException('Crop not found', 'CROP_NOT_FOUND', HttpStatus.NOT_FOUND);
    return crop;
  }
  private async requireMarket(id: string) {
    const market = await this.prisma.agriculturalMarket.findFirst({
      where: { id, status: MarketStatus.ACTIVE },
    });
    if (!market)
      throw new ApiException('Market not found', 'MARKET_NOT_FOUND', HttpStatus.NOT_FOUND);
    return market;
  }
  private async requireWatch(organizationId: string, id: string) {
    const watch = await this.prisma.marketWatch.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!watch)
      throw new ApiException(
        'Market watch not found',
        'MARKET_WATCH_NOT_FOUND',
        HttpStatus.NOT_FOUND,
      );
    return watch;
  }
  private providerUnavailable(error: unknown): never {
    const notConfigured = error instanceof MarketProviderError && error.code === 'NOT_CONFIGURED';
    this.logger.warn(safeError(error));
    throw new ApiException(
      notConfigured
        ? 'Market price provider is not configured'
        : 'Market price provider is temporarily unavailable',
      notConfigured ? 'MARKET_PROVIDER_NOT_CONFIGURED' : 'MARKET_PROVIDER_UNAVAILABLE',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}

function presentMarket<
  T extends { latitude: Prisma.Decimal | null; longitude: Prisma.Decimal | null },
>(market: T) {
  return {
    ...market,
    latitude: market.latitude?.toString() ?? null,
    longitude: market.longitude?.toString() ?? null,
  };
}
function presentObservation<
  T extends {
    minPrice: Prisma.Decimal | null;
    maxPrice: Prisma.Decimal | null;
    modalPrice: Prisma.Decimal | null;
    arrivals: Prisma.Decimal | null;
    [key: string]: unknown;
  },
>(item: T) {
  return {
    ...item,
    minPrice: item.minPrice ? decimal(item.minPrice) : null,
    maxPrice: item.maxPrice ? decimal(item.maxPrice) : null,
    modalPrice: item.modalPrice ? decimal(item.modalPrice) : null,
    arrivals: item.arrivals ? decimal(item.arrivals) : null,
  };
}
function presentWatch<T extends { targetPrice: Prisma.Decimal | null; [key: string]: unknown }>(
  watch: T,
) {
  return { ...watch, targetPrice: watch.targetPrice ? decimal(watch.targetPrice) : null };
}
function presentAlert<
  T extends {
    triggerPrice: Prisma.Decimal | null;
    thresholdPrice: Prisma.Decimal | null;
    [key: string]: unknown;
  },
>(alert: T) {
  return {
    ...alert,
    triggerPrice: alert.triggerPrice ? decimal(alert.triggerPrice) : null,
    thresholdPrice: alert.thresholdPrice ? decimal(alert.thresholdPrice) : null,
  };
}
function envelope<T>(items: T[], provider: string) {
  const fetchedAt = new Date().toISOString();
  return {
    items,
    metadata: { provider, fetchedAt, cached: false, stale: false, label: 'Latest Available Price' },
  };
}
function comparableSeries<
  T extends { currency: string; unit: MarketPriceUnit; grade: string | null },
>(items: T[]) {
  const latest = items.at(-1)!;
  return items.filter(
    (item) =>
      item.currency === latest.currency && item.unit === latest.unit && item.grade === latest.grade,
  );
}
function emptySummary(cropId: string, days: number) {
  return {
    cropId,
    days,
    currency: null,
    unit: null,
    grade: null,
    marketCount: 0,
    observationCount: 0,
    priceDateFrom: null,
    priceDateTo: null,
    latest: null,
    highest: null,
    lowest: null,
    averageModalPrice: null,
    trend: 'INSUFFICIENT_DATA' as const,
    insights: [],
  };
}
function rank(value: string) {
  return value === 'DISTRICT' ? 0 : value === 'STATE' ? 1 : 2;
}
function numberOrNull(value: Prisma.Decimal | null) {
  return value == null ? null : Number(value);
}
function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6_371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}
function decimal(value: Prisma.Decimal.Value) {
  return new Prisma.Decimal(value).toDecimalPlaces(4).toFixed(4);
}
function money(value: Prisma.Decimal.Value) {
  return new Prisma.Decimal(value).toDecimalPlaces(2).toFixed(2);
}
function hash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unknown market ingestion error';
  return message.replace(/\s+/g, ' ').slice(0, 500);
}
function safeLogValue(value: string) {
  return value.replace(/[^a-zA-Z0-9_.-]+/g, '_').slice(0, 80) || 'unknown';
}
