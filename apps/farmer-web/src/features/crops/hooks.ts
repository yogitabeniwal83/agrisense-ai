import type {
  ApiResponse,
  Crop,
  CropActivity,
  CropCycle,
  CropCycleStage,
  CropStageDefinition,
  CropVariety,
  PaginatedResponse,
} from '@agrisense/types';
import type {
  ChangeCropStageInput,
  CreateCropActivityInput,
  CreateCropCycleInput,
  CropCycleFilters,
  FailCropCycleInput,
  HarvestCropCycleInput,
} from '@agrisense/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { queryClient } from '../../lib/query-client';
import { apiClient } from '../../services/api-client';
import { farmKeys } from '../farms/hooks';
import { fieldKeys } from '../fields/hooks';

export const cropKeys = {
  masters: ['crop-master'] as const,
  varieties: (cropId: string) => ['crop-master', cropId, 'varieties'] as const,
  definitions: (cropId: string) => ['crop-master', cropId, 'stages'] as const,
  cycles: ['crop-cycles'] as const,
  list: (filters: Partial<CropCycleFilters>) => ['crop-cycles', filters] as const,
  detail: (id: string) => ['crop-cycle', id] as const,
  stages: (id: string) => ['crop-cycle', id, 'stages'] as const,
  activities: (id: string) => ['crop-cycle', id, 'activities'] as const,
};

export function useCropMaster(search = '') {
  return useQuery({
    queryKey: [...cropKeys.masters, search],
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<PaginatedResponse<Crop>>>('/crops', {
          params: { limit: 100, search: search || undefined },
        })
      ).data.data,
  });
}

export function useCropVarieties(cropId?: string) {
  return useQuery({
    queryKey: cropKeys.varieties(cropId ?? ''),
    enabled: Boolean(cropId),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<CropVariety[]>>(`/crops/${cropId}/varieties`)).data.data,
  });
}

export function useCropStageDefinitions(cropId?: string) {
  return useQuery({
    queryKey: cropKeys.definitions(cropId ?? ''),
    enabled: Boolean(cropId),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<CropStageDefinition[]>>(`/crops/${cropId}/stages`)).data
        .data,
  });
}

export function useCropCycles(filters: Partial<CropCycleFilters> = {}) {
  return useQuery({
    queryKey: cropKeys.list(filters),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<PaginatedResponse<CropCycle>>>('/crop-cycles', {
          params: filters,
        })
      ).data.data,
  });
}

export function useCropCycle(id?: string) {
  return useQuery({
    queryKey: cropKeys.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<CropCycle>>(`/crop-cycles/${id}`)).data.data,
  });
}

export function useCropCycleStages(id?: string) {
  return useQuery({
    queryKey: cropKeys.stages(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () =>
      (await apiClient.get<ApiResponse<CropCycleStage[]>>(`/crop-cycles/${id}/stages`)).data.data,
  });
}

export function useCropActivities(id?: string) {
  return useQuery({
    queryKey: cropKeys.activities(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () =>
      (
        await apiClient.get<ApiResponse<PaginatedResponse<CropActivity>>>(
          `/crop-cycles/${id}/activities`,
          { params: { limit: 100 } },
        )
      ).data.data,
  });
}

export function useCreateCropCycle() {
  return useMutation({
    mutationFn: async (input: CreateCropCycleInput) => {
      const fieldId = input.fieldId;
      const body = Object.fromEntries(
        Object.entries(input).filter(([key]) => key !== 'fieldId' && key !== 'farmId'),
      );
      return (
        await apiClient.post<ApiResponse<CropCycle>>(`/fields/${fieldId}/crop-cycles`, clean(body))
      ).data.data;
    },
    onSuccess: (cycle) => invalidateCycle(cycle),
  });
}

export function useCropCycleAction(id: string) {
  const start = useMutation({
    mutationFn: async () =>
      (await apiClient.post<ApiResponse<CropCycle>>(`/crop-cycles/${id}/start`, {})).data.data,
    onSuccess: (cycle) => invalidateCycle(cycle),
  });
  const cancel = useMutation({
    mutationFn: async () =>
      (await apiClient.post<ApiResponse<CropCycle>>(`/crop-cycles/${id}/cancel`, {})).data.data,
    onSuccess: (cycle) => invalidateCycle(cycle),
  });
  return {
    start,
    cancel,
    harvest: useMutation({
      mutationFn: async (input: HarvestCropCycleInput) =>
        (await apiClient.post<ApiResponse<CropCycle>>(`/crop-cycles/${id}/harvest`, clean(input)))
          .data.data,
      onSuccess: (cycle) => invalidateCycle(cycle),
    }),
    fail: useMutation({
      mutationFn: async (input: FailCropCycleInput) =>
        (await apiClient.post<ApiResponse<CropCycle>>(`/crop-cycles/${id}/fail`, input)).data.data,
      onSuccess: (cycle) => invalidateCycle(cycle),
    }),
    archive: useMutation({
      mutationFn: async () => apiClient.delete(`/crop-cycles/${id}`),
      onSuccess: () => invalidateAll(),
    }),
  };
}

export function useAdvanceCropStage(id: string) {
  return useMutation({
    mutationFn: async (input: ChangeCropStageInput) =>
      (await apiClient.post<ApiResponse<CropCycleStage>>(`/crop-cycles/${id}/stages`, clean(input)))
        .data.data,
    onSuccess: (history) => {
      const cachedHistory = queryClient.getQueryData<CropCycleStage[]>(cropKeys.stages(id));
      const alreadyRecorded = cachedHistory?.some((stage) => stage.id === history.id) ?? false;
      queryClient.setQueryData<CropCycleStage[]>(cropKeys.stages(id), (stages = []) =>
        alreadyRecorded
          ? stages
          : [
              ...stages.map((stage) =>
                stage.endedAt ? stage : { ...stage, endedAt: history.startedAt },
              ),
              history,
            ],
      );
      queryClient.setQueryData<CropCycle>(cropKeys.detail(id), (cycle) =>
        cycle
          ? {
              ...cycle,
              currentStageDefinitionId: history.stageDefinitionId,
              currentStageDefinition: history.stageDefinition,
              _count: cycle._count
                ? {
                    ...cycle._count,
                    stageHistory: alreadyRecorded
                      ? cycle._count.stageHistory
                      : cycle._count.stageHistory + 1,
                  }
                : cycle._count,
            }
          : cycle,
      );
      void queryClient.invalidateQueries({ queryKey: cropKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: cropKeys.stages(id) });
      invalidateAll();
    },
  });
}

export function useCreateCropActivity(id: string) {
  return useMutation({
    mutationFn: async (input: CreateCropActivityInput) =>
      (
        await apiClient.post<ApiResponse<CropActivity>>(
          `/crop-cycles/${id}/activities`,
          clean(input),
        )
      ).data.data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: cropKeys.activities(id) });
      void queryClient.invalidateQueries({ queryKey: cropKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

function invalidateCycle(cycle: CropCycle) {
  queryClient.setQueryData(cropKeys.detail(cycle.id), cycle);
  void queryClient.invalidateQueries({ queryKey: cropKeys.cycles });
  void queryClient.invalidateQueries({ queryKey: cropKeys.detail(cycle.id) });
  void queryClient.invalidateQueries({ queryKey: cropKeys.stages(cycle.id) });
  void queryClient.invalidateQueries({ queryKey: fieldKeys.detail(cycle.fieldId) });
  void queryClient.invalidateQueries({ queryKey: farmKeys.detail(cycle.farmId) });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

function invalidateAll() {
  void queryClient.invalidateQueries({ queryKey: cropKeys.cycles });
  void queryClient.invalidateQueries({ queryKey: fieldKeys.all });
  void queryClient.invalidateQueries({ queryKey: farmKeys.all });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

function clean<T extends object>(input: T): T {
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value === '' ? undefined : value]),
  ) as T;
}
