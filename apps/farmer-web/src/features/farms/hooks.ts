import type { ApiResponse, Farm, FarmSummary, PaginatedResponse } from '@agrisense/types';
import type { CreateFarmInput, FarmFilters, UpdateFarmInput } from '@agrisense/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { queryClient } from '../../lib/query-client';
import { apiClient } from '../../services/api-client';

export const farmKeys = {
  all: ['farms'] as const,
  list: (filters: Partial<FarmFilters>) => ['farms', filters] as const,
  detail: (id: string) => ['farm', id] as const,
};

export function useFarms(filters: Partial<FarmFilters> = {}) {
  return useQuery({
    queryKey: farmKeys.list(filters),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<PaginatedResponse<Farm>>>('/farms', { params: filters }))
        .data.data,
  });
}
export function useFarm(id?: string) {
  return useQuery({
    queryKey: farmKeys.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<ApiResponse<FarmSummary>>(`/farms/${id}`)).data.data,
  });
}
export function useCreateFarm() {
  return useMutation({
    mutationFn: async (input: CreateFarmInput) =>
      (await apiClient.post<ApiResponse<Farm>>('/farms', clean(input))).data.data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: farmKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
export function useUpdateFarm(id: string) {
  return useMutation({
    mutationFn: async (input: UpdateFarmInput) =>
      (await apiClient.patch<ApiResponse<Farm>>(`/farms/${id}`, clean(input))).data.data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: farmKeys.all });
      void queryClient.invalidateQueries({ queryKey: farmKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
export function useArchiveFarm() {
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/farms/${id}`),
    onSuccess: (_, id) => {
      void queryClient.invalidateQueries({ queryKey: farmKeys.all });
      void queryClient.removeQueries({ queryKey: farmKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

function clean<T extends object>(input: T): T {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value === '' ? undefined : value]),
  ) as T;
}
