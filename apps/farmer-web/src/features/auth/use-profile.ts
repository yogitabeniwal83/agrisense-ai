import type { ApiResponse, Profile } from '@agrisense/types';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../services/api-client';

export function useProfile() {
  return useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await apiClient.get<ApiResponse<Profile>>('/users/me')).data.data,
  });
}

export function usePermission(permission: string) {
  const { data } = useProfile();
  return data?.authorization.permissions.includes(permission) ?? false;
}
