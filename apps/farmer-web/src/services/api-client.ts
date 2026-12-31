import axios from 'axios';
import { env } from '../config/env';
import type { ApiResponse, AuthSession } from '@agrisense/types';
import { useAuthStore } from '../store/auth-store';

export const apiClient = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: 10_000,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (config.data instanceof FormData) delete config.headers['Content-Type'];
  return config;
});

let refreshPromise: Promise<string> | null = null;
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config as typeof error.config & { _retry?: boolean };
    const isAuthEndpoint =
      typeof original?.url === 'string' &&
      /\/auth\/(login|register|refresh|accept-invitation)/.test(original.url);
    if (error.response?.status !== 401 || !original || original._retry || isAuthEndpoint)
      return Promise.reject(error);
    original._retry = true;
    refreshPromise ??= axios
      .post<ApiResponse<AuthSession>>(
        `${env.apiBaseUrl}/auth/refresh`,
        {},
        { withCredentials: true },
      )
      .then(({ data }) => {
        useAuthStore.getState().setSession(data.data);
        return data.data.accessToken;
      })
      .catch((refreshError) => {
        useAuthStore.getState().clearSession();
        throw refreshError;
      })
      .finally(() => {
        refreshPromise = null;
      });
    original.headers.Authorization = `Bearer ${await refreshPromise}`;
    return apiClient(original);
  },
);
