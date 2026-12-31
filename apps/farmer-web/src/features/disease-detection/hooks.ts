import type {
  ApiResponse,
  DiseaseDetection,
  DiseaseDetectionStatus,
  PaginatedResponse,
} from '@agrisense/types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { queryClient } from '../../lib/query-client';
import { apiClient } from '../../services/api-client';

export interface DiseaseDetectionFilters {
  farmId?: string;
  fieldId?: string;
  cropCycleId?: string;
  status?: DiseaseDetectionStatus;
  page?: number;
  limit?: number;
}

export const diseaseDetectionKeys = {
  all: ['disease-detections'] as const,
  list: (filters: DiseaseDetectionFilters) => ['disease-detections', filters] as const,
  detail: (id: string) => ['disease-detection', id] as const,
  image: (id: string) => ['disease-detection', id, 'image'] as const,
};

export function useDiseaseDetections(filters: DiseaseDetectionFilters = {}, enabled = true) {
  return useQuery({
    queryKey: diseaseDetectionKeys.list(filters),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<PaginatedResponse<DiseaseDetection>>>(
          '/disease-detections',
          { params: filters },
        )
      ).data.data,
    enabled,
  });
}

export function useDiseaseDetection(id?: string) {
  return useQuery({
    queryKey: diseaseDetectionKeys.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<DiseaseDetection>>(`/disease-detections/${id}`)).data.data,
  });
}

export function useDiseaseImage(id?: string) {
  return useQuery({
    queryKey: diseaseDetectionKeys.image(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () =>
      (await apiClient.get<Blob>(`/disease-detections/${id}/image`, { responseType: 'blob' })).data,
    staleTime: 5 * 60_000,
  });
}

export function useCreateDiseaseDetection() {
  return useMutation({
    mutationFn: async ({ cropCycleId, image }: { cropCycleId: string; image: File }) => {
      const body = new FormData();
      body.append('cropCycleId', cropCycleId);
      body.append('image', image);
      return (await apiClient.post<ApiResponse<DiseaseDetection>>('/disease-detections', body)).data
        .data;
    },
    onSuccess: (scan) => {
      queryClient.setQueryData(diseaseDetectionKeys.detail(scan.id), scan);
      void queryClient.invalidateQueries({ queryKey: diseaseDetectionKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useArchiveDiseaseDetection() {
  return useMutation({
    mutationFn: async (id: string) => apiClient.delete(`/disease-detections/${id}`),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: diseaseDetectionKeys.detail(id) });
      queryClient.removeQueries({ queryKey: diseaseDetectionKeys.image(id) });
      void queryClient.invalidateQueries({ queryKey: diseaseDetectionKeys.all });
    },
  });
}
