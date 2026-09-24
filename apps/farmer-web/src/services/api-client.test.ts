import { apiClient } from './api-client';

describe('authenticated API client', () => {
  it('uses the same-site localhost API and sends credentials', () => {
    expect(apiClient.defaults.baseURL).toBe('http://localhost:4100/api/v1');
    expect(apiClient.defaults.withCredentials).toBe(true);
  });
});
