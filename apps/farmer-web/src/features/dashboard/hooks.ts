import type { ApiResponse, FarmerDashboard } from '@agrisense/types';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../services/api-client';

export function useFarmerDashboard() {
  return useQuery({
    queryKey: ['dashboard', 'farmer-summary'],
    queryFn: async () =>
      (await apiClient.get<ApiResponse<FarmerDashboard>>('/dashboard/farmer-summary')).data.data,
  });
}
