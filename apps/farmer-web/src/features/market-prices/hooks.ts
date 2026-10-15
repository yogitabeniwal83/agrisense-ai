import type {
  AgriculturalMarket,
  ApiResponse,
  CropCycleMarketIntelligence,
  CropMarketSummary,
  MarketAlert,
  MarketPriceEnvelope,
  MarketWatch,
  MarketWatchDirection,
} from '@agrisense/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../services/api-client';

export type MarketFilters = {
  cropId?: string;
  marketId?: string;
  farmId?: string;
  fieldId?: string;
  state?: string;
  district?: string;
  from?: string;
  to?: string;
  days?: 7 | 30 | 90;
};

export const marketKeys = {
  all: ['market-prices'] as const,
  latest: (filters: MarketFilters) => ['market-prices', 'latest', filters] as const,
  history: (filters: MarketFilters) => ['market-prices', 'history', filters] as const,
  summary: (cropId: string, filters: MarketFilters) =>
    ['market-prices', 'summary', cropId, filters] as const,
  cycle: (cropCycleId: string) => ['market-prices', 'crop-cycle', cropCycleId] as const,
  markets: (filters: MarketFilters) => ['market-prices', 'markets', filters] as const,
  watches: ['market-prices', 'watches'] as const,
  alerts: ['market-prices', 'alerts'] as const,
};

export function useLatestMarketPrices(filters: MarketFilters) {
  return useQuery({
    queryKey: marketKeys.latest(filters),
    enabled: Boolean(filters.cropId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<MarketPriceEnvelope>>('/market-prices/latest', {
          params: compact(filters),
        })
      ).data.data,
  });
}

export function useMarketPriceHistory(filters: MarketFilters) {
  return useQuery({
    queryKey: marketKeys.history(filters),
    enabled: Boolean(filters.cropId || filters.marketId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<MarketPriceEnvelope>>('/market-prices/history', {
          params: compact(filters),
        })
      ).data.data,
  });
}

export function useCropMarketSummary(cropId?: string, filters: MarketFilters = {}) {
  return useQuery({
    queryKey: marketKeys.summary(cropId ?? '', filters),
    enabled: Boolean(cropId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<CropMarketSummary>>(
          `/market-prices/crops/${cropId}/summary`,
          { params: compact(filters) },
        )
      ).data.data,
  });
}

export function useCropCycleMarketIntelligence(cropCycleId?: string) {
  return useQuery({
    queryKey: marketKeys.cycle(cropCycleId ?? ''),
    enabled: Boolean(cropCycleId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<CropCycleMarketIntelligence>>(
          `/market-prices/crop-cycles/${cropCycleId}/intelligence`,
        )
      ).data.data,
    retry: false,
  });
}

export function useRelevantMarkets(filters: MarketFilters) {
  return useQuery({
    queryKey: marketKeys.markets(filters),
    enabled: Boolean(filters.cropId || filters.farmId || filters.state),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<AgriculturalMarket[]>>('/market-prices/relevant-markets', {
          params: compact(filters),
        })
      ).data.data,
  });
}

export function useMarketWatches() {
  return useQuery({
    queryKey: marketKeys.watches,
    queryFn: async () =>
      (await apiClient.get<ApiResponse<MarketWatch[]>>('/market-prices/watches')).data.data,
  });
}

export function useMarketAlerts() {
  return useQuery({
    queryKey: marketKeys.alerts,
    queryFn: async () =>
      (await apiClient.get<ApiResponse<MarketAlert[]>>('/market-prices/alerts')).data.data,
  });
}

export function useCreateMarketWatch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      cropId: string;
      marketId?: string;
      state?: string;
      district?: string;
      targetPrice: string;
      direction: MarketWatchDirection;
    }) =>
      (
        await apiClient.post<ApiResponse<MarketWatch>>('/market-prices/watches', {
          ...input,
          currency: 'INR',
          unit: 'QUINTAL',
        })
      ).data.data,
    onSuccess: () => client.invalidateQueries({ queryKey: marketKeys.watches }),
  });
}

export function useAcknowledgeMarketAlert() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (
        await apiClient.post<ApiResponse<MarketAlert>>(
          `/market-prices/alerts/${id}/acknowledge`,
          {},
        )
      ).data.data,
    onSuccess: () => client.invalidateQueries({ queryKey: marketKeys.alerts }),
  });
}

function compact(filters: MarketFilters) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== '' && value != null),
  );
}
