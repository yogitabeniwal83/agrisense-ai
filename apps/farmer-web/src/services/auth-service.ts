import type { ApiResponse, AuthSession } from '@agrisense/types';
import type { LoginInput, RegisterInput } from '@agrisense/validation';
import { apiClient } from './api-client';

export const authService = {
  async login(input: LoginInput) {
    return (await apiClient.post<ApiResponse<AuthSession>>('/auth/login', input)).data.data;
  },
  async register(input: RegisterInput) {
    return (await apiClient.post<ApiResponse<AuthSession>>('/auth/register', input)).data.data;
  },
  async refresh() {
    return (await apiClient.post<ApiResponse<AuthSession>>('/auth/refresh', {})).data.data;
  },
  async logout() {
    await apiClient.post('/auth/logout');
  },
};
