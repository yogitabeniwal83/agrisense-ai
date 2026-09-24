import type { ApiResponse, Field, PaginatedResponse } from '@agrisense/types';
import type { CreateFieldInput, FieldFilters, UpdateFieldInput } from '@agrisense/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { farmKeys } from '../farms/hooks';
import { queryClient } from '../../lib/query-client';
import { apiClient } from '../../services/api-client';

export const fieldKeys = {
  all: ['fields'] as const,
  list: (filters: Partial<FieldFilters>, farmId?: string) =>
    ['fields', farmId ?? 'all', filters] as const,
  detail: (id: string) => ['field', id] as const,
};

export function useFields(filters: Partial<FieldFilters> = {}, farmId?: string) {
  const endpoint = farmId ? `/farms/${farmId}/fields` : '/fields';
  return useQuery({
    queryKey: fieldKeys.list(filters, farmId),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<PaginatedResponse<Field>>>(endpoint, { params: filters }))
        .data.data,
  });
}

export function useField(id?: string) {
  return useQuery({
    queryKey: fieldKeys.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => (await apiClient.get<ApiResponse<Field>>(`/fields/${id}`)).data.data,
  });
}
export function useCreateField(farmId: string) {
  return useMutation({
    mutationFn: async (input: CreateFieldInput) =>
      (await apiClient.post<ApiResponse<Field>>(`/farms/${farmId}/fields`, clean(input))).data.data,
    onSuccess: () => invalidate(farmId),
  });
}
export function useUpdateField(id: string, farmId?: string) {
  return useMutation({
    mutationFn: async (input: UpdateFieldInput) =>
      (await apiClient.patch<ApiResponse<Field>>(`/fields/${id}`, clean(input))).data.data,
    onSuccess: (field) => {
      void queryClient.invalidateQueries({ queryKey: fieldKeys.all });
      void queryClient.invalidateQueries({ queryKey: fieldKeys.detail(id) });
      invalidate(farmId ?? field.farmId);
    },
  });
}
export function useArchiveField() {
  return useMutation({
    mutationFn: async ({ id }: { id: string; farmId: string }) => apiClient.delete(`/fields/${id}`),
    onSuccess: (_, { id, farmId }) => {
      void queryClient.removeQueries({ queryKey: fieldKeys.detail(id) });
      invalidate(farmId);
    },
  });
}
function invalidate(farmId: string) {
  void queryClient.invalidateQueries({ queryKey: fieldKeys.all });
  void queryClient.invalidateQueries({ queryKey: farmKeys.detail(farmId) });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}
function clean<T extends object>(input: T): T {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value === '' ? undefined : value]),
  ) as T;
}
