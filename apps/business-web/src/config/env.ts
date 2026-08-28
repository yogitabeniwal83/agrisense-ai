const defaultApiUrl = 'http://localhost:4000/api/v1';

export const env = {
  appName: import.meta.env.VITE_APP_NAME ?? 'AgriSense AI',
  portal: import.meta.env.VITE_PORTAL ?? 'business',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? defaultApiUrl,
} as const;
