import type {
  ApiResponse,
  CurrentWeather,
  DailyWeather,
  FarmWeatherSummary,
  HourlyWeather,
  WeatherAlert,
  WeatherEnvelope,
  WeatherInsight,
  WeatherSnapshot,
} from '@agrisense/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../services/api-client';

export const weatherKeys = {
  all: ['weather'] as const,
  current: (farmId: string, fieldId?: string) => ['weather', 'current', farmId, fieldId] as const,
  hourly: (farmId: string, fieldId?: string) => ['weather', 'hourly', farmId, fieldId] as const,
  daily: (farmId: string, fieldId?: string) => ['weather', 'daily', farmId, fieldId] as const,
  summary: (farmId: string) => ['weather', 'summary', farmId] as const,
  insights: (farmId: string, fieldId?: string) => ['weather', 'insights', farmId, fieldId] as const,
  alertLists: ['weather', 'alerts'] as const,
  alerts: (farmId?: string, fieldId?: string) => ['weather', 'alerts', farmId, fieldId] as const,
  history: (farmId: string) => ['weather', 'history', farmId] as const,
};

function target(farmId: string, fieldId: string | undefined, suffix: string) {
  return fieldId ? `/weather/fields/${fieldId}/${suffix}` : `/weather/farms/${farmId}/${suffix}`;
}

export function useCurrentWeather(farmId?: string, fieldId?: string) {
  return useQuery({
    queryKey: weatherKeys.current(farmId ?? '', fieldId),
    enabled: Boolean(farmId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<WeatherEnvelope<CurrentWeather>>>(
          target(farmId!, fieldId, 'current'),
        )
      ).data.data,
  });
}

export function useHourlyWeather(farmId?: string, fieldId?: string, hours = 24) {
  return useQuery({
    queryKey: [...weatherKeys.hourly(farmId ?? '', fieldId), hours],
    enabled: Boolean(farmId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<WeatherEnvelope<HourlyWeather[]>>>(
          target(farmId!, fieldId, 'hourly'),
          { params: { hours } },
        )
      ).data.data,
  });
}

export function useDailyWeather(farmId?: string, fieldId?: string, days = 7) {
  return useQuery({
    queryKey: [...weatherKeys.daily(farmId ?? '', fieldId), days],
    enabled: Boolean(farmId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<WeatherEnvelope<DailyWeather[]>>>(
          target(farmId!, fieldId, 'daily'),
          { params: { days } },
        )
      ).data.data,
  });
}

export function useWeatherInsights(farmId?: string, fieldId?: string) {
  return useQuery({
    queryKey: weatherKeys.insights(farmId ?? '', fieldId),
    enabled: Boolean(farmId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<WeatherEnvelope<WeatherInsight[]>>>(
          target(farmId!, fieldId, 'insights'),
        )
      ).data.data,
  });
}

export function useWeatherAlerts(farmId?: string, fieldId?: string) {
  return useQuery({
    queryKey: weatherKeys.alerts(farmId, fieldId),
    enabled: Boolean(farmId),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<WeatherAlert[]>>(target(farmId!, fieldId, 'alerts'))).data
        .data,
  });
}

export function useFarmWeatherSummary(farmId?: string) {
  return useQuery({
    queryKey: weatherKeys.summary(farmId ?? ''),
    enabled: Boolean(farmId),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<FarmWeatherSummary>>(`/weather/farms/${farmId}/summary`))
        .data.data,
  });
}

export function useWeatherHistory(farmId?: string) {
  return useQuery({
    queryKey: weatherKeys.history(farmId ?? ''),
    enabled: Boolean(farmId),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<WeatherSnapshot[]>>(`/weather/farms/${farmId}/history`, {
          params: { limit: 50 },
        })
      ).data.data,
  });
}

export function useAcknowledgeWeatherAlert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (alertId: string) =>
      (
        await apiClient.post<ApiResponse<WeatherAlert>>(
          `/weather/alerts/${alertId}/acknowledge`,
          {},
        )
      ).data.data,
    onSuccess: (updated) => {
      queryClient.setQueriesData<WeatherAlert[]>({ queryKey: weatherKeys.alertLists }, (alerts) =>
        alerts?.map((alert) => (alert.id === updated.id ? { ...alert, ...updated } : alert)),
      );
      void queryClient.invalidateQueries({ queryKey: weatherKeys.alertLists });
      void queryClient.invalidateQueries({ queryKey: weatherKeys.summary(updated.farmId) });
    },
  });
}

export function weatherErrorCode(error: unknown) {
  return typeof error === 'object' && error && 'response' in error
    ? (error as { response?: { data?: { code?: string } } }).response?.data?.code
    : undefined;
}
