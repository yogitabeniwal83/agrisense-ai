import type { ApiResponse, FarmerProfileResponse } from '@agrisense/types';
import type { FarmerProfileInput } from '@agrisense/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { queryClient } from '../../lib/query-client';
import { apiClient } from '../../services/api-client';

export function useFarmerProfile() {
  return useQuery({
    queryKey: ['farmer-profile'],
    queryFn: async () =>
      (await apiClient.get<ApiResponse<FarmerProfileResponse>>('/farmers/me')).data.data,
  });
}
export function useUpdateFarmerProfile() {
  return useMutation({
    mutationFn: async (input: FarmerProfileInput) =>
      (await apiClient.patch<ApiResponse<FarmerProfileResponse>>('/farmers/me', input)).data.data,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['farmer-profile'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
