import type { WeatherAlert } from '@agrisense/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../services/api-client';
import {
  useAcknowledgeWeatherAlert,
  useCurrentWeather,
  useWeatherAlerts,
  weatherKeys,
} from './hooks';

vi.mock('../../services/api-client', () => ({
  apiClient: { get: vi.fn(), post: vi.fn() },
}));

describe('weather location queries', () => {
  let client: QueryClient;
  let wrapper: ({ children }: { children: ReactNode }) => ReactNode;

  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    wrapper = ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    vi.mocked(apiClient.get).mockImplementation(async (url) => {
      const locationId = String(url).includes('/fields/')
        ? String(url).split('/fields/')[1]?.split('/')[0]
        : String(url).split('/farms/')[1]?.split('/')[0];
      return {
        data: {
          data: {
            data: {
              observedAt: '2026-10-04T10:00:00.000Z',
              temperatureC: locationId === 'farm-b' ? 24 : 30,
            },
            location: {
              farmId: locationId?.startsWith('farm') ? locationId : 'farm-b',
              fieldId: locationId?.startsWith('field') ? locationId : undefined,
            },
            provider: 'test',
            fetchedAt: '2026-10-04T10:00:00.000Z',
            stale: false,
          },
        },
      };
    });
  });

  it('refetches current weather for a new location and reuses only that location cache', async () => {
    type Props = { farmId: string; fieldId?: string };
    const { result, rerender } = renderHook(
      ({ farmId, fieldId }: Props) => useCurrentWeather(farmId, fieldId),
      {
        wrapper,
        initialProps: { farmId: 'farm-a', fieldId: undefined } as Props,
      },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.get).toHaveBeenLastCalledWith('/weather/farms/farm-a/current');

    rerender({ farmId: 'farm-b', fieldId: undefined });
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/weather/farms/farm-b/current'),
    );

    rerender({ farmId: 'farm-b', fieldId: 'field-b' });
    await waitFor(() =>
      expect(apiClient.get).toHaveBeenLastCalledWith('/weather/fields/field-b/current'),
    );

    rerender({ farmId: 'farm-a', fieldId: undefined });
    await waitFor(() => expect(result.current.data?.location.farmId).toBe('farm-a'));
    expect(
      vi
        .mocked(apiClient.get)
        .mock.calls.filter(([url]) => url === '/weather/farms/farm-a/current'),
    ).toHaveLength(1);
  });

  it('uses a field-specific alert key and endpoint when a field is selected', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { data: [] } });
    const { result } = renderHook(() => useWeatherAlerts('farm-b', 'field-b'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(weatherKeys.alerts('farm-b', 'field-b')).toEqual([
      'weather',
      'alerts',
      'farm-b',
      'field-b',
    ]);
    expect(apiClient.get).toHaveBeenCalledWith('/weather/fields/field-b/alerts');
  });

  it('keeps the acknowledged alert in the correct location cache', async () => {
    const fieldAKey = weatherKeys.alerts('farm-a', 'field-a');
    const fieldBKey = weatherKeys.alerts('farm-b', 'field-b');
    const fieldAAlert = weatherAlert('alert-a', 'farm-a', 'field-a');
    const fieldBAlert = weatherAlert('alert-b', 'farm-b', 'field-b');
    client.setQueryData(fieldAKey, [fieldAAlert]);
    client.setQueryData(fieldBKey, [fieldBAlert]);
    vi.mocked(apiClient.post).mockResolvedValue({
      data: {
        data: {
          ...fieldAAlert,
          acknowledged: true,
          acknowledgedAt: '2026-10-04T10:00:00.000Z',
        },
      },
    });
    const { result } = renderHook(() => useAcknowledgeWeatherAlert(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync('alert-a');
    });

    expect(apiClient.post).toHaveBeenCalledWith('/weather/alerts/alert-a/acknowledge', {});
    expect(client.getQueryData<WeatherAlert[]>(fieldAKey)).toEqual([
      expect.objectContaining({ id: 'alert-a', status: 'ACTIVE', acknowledged: true }),
    ]);
    expect(client.getQueryData<WeatherAlert[]>(fieldBKey)).toEqual([
      expect.objectContaining({ id: 'alert-b', status: 'ACTIVE' }),
    ]);
  });

  it('does not remove or acknowledge an alert when the API request fails', async () => {
    const key = weatherKeys.alerts('farm-a', 'field-a');
    const active = weatherAlert('alert-a', 'farm-a', 'field-a');
    client.setQueryData(key, [active]);
    vi.mocked(apiClient.post).mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useAcknowledgeWeatherAlert(), { wrapper });

    await expect(
      act(async () => {
        await result.current.mutateAsync('alert-a');
      }),
    ).rejects.toThrow('offline');

    expect(client.getQueryData<WeatherAlert[]>(key)).toEqual([active]);
  });
});

function weatherAlert(id: string, farmId: string, fieldId: string): WeatherAlert {
  return {
    id,
    organizationId: 'org-a',
    farmId,
    fieldId,
    source: 'AGRISENSE_RULE',
    provider: 'test',
    type: 'HIGH_WIND',
    severity: 'WARNING',
    status: 'ACTIVE',
    title: 'High wind',
    message: 'Strong wind threshold reached.',
    startsAt: '2026-10-04T09:00:00.000Z',
    endsAt: '2026-10-04T12:00:00.000Z',
    acknowledged: false,
    acknowledgedAt: null,
  };
}
