import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WeatherPage } from './WeatherPage';

const mocks = vi.hoisted(() => ({
  farms: vi.fn(),
  fields: vi.fn(),
  permission: vi.fn(),
  current: vi.fn(),
  hourly: vi.fn(),
  daily: vi.fn(),
  insights: vi.fn(),
  alerts: vi.fn(),
  acknowledge: vi.fn(),
  errorCode: vi.fn(),
}));

vi.mock('../farms/hooks', () => ({ useFarms: mocks.farms }));
vi.mock('../fields/hooks', () => ({ useFields: mocks.fields }));
vi.mock('../auth/use-profile', () => ({ usePermission: mocks.permission }));
vi.mock('./hooks', () => ({
  useCurrentWeather: mocks.current,
  useHourlyWeather: mocks.hourly,
  useDailyWeather: mocks.daily,
  useWeatherInsights: mocks.insights,
  useWeatherAlerts: mocks.alerts,
  useAcknowledgeWeatherAlert: mocks.acknowledge,
  weatherErrorCode: mocks.errorCode,
}));

describe('WeatherPage', () => {
  beforeEach(() => {
    mocks.farms.mockReturnValue({
      isLoading: false,
      data: { items: [{ id: 'farm-a', name: 'Green Farm' }] },
    });
    mocks.fields.mockReturnValue({ data: { items: [] } });
    mocks.permission.mockReturnValue(true);
    mocks.errorCode.mockReturnValue(undefined);
    mocks.current.mockReturnValue({
      isLoading: false,
      isError: false,
      error: null,
      data: {
        data: {
          observedAt: '2026-10-03T10:00:00.000Z',
          temperatureC: 30,
          feelsLikeC: 32,
          humidityPercent: 70,
          windSpeedKph: 11,
          windGustKph: 18,
          precipitationMm: 0,
          rainMm: 1.2,
          pressureHpa: 1004,
          visibilityKm: 9,
          conditionCode: '1',
          conditionLabel: 'Mainly clear',
        },
        location: {
          organizationId: 'org-a',
          farmId: 'farm-a',
          farmName: 'Green Farm',
          latitude: 28.6,
          longitude: 77.2,
          resolvedFrom: 'FARM',
        },
        provider: 'test',
        fetchedAt: '2026-10-03T10:00:00.000Z',
        stale: true,
      },
    });
    mocks.hourly.mockReturnValue({
      data: {
        data: [
          {
            forecastAt: '2026-10-03T11:00:00.000Z',
            temperatureC: 31,
            precipitationProbabilityPercent: 40,
          },
        ],
      },
    });
    mocks.daily.mockReturnValue({
      data: {
        data: [
          {
            forecastDate: '2026-10-04',
            temperatureMinC: 23,
            temperatureMaxC: 33,
            precipitationProbabilityPercent: 45,
            conditionLabel: 'Partly cloudy',
          },
        ],
      },
    });
    mocks.insights.mockReturnValue({
      data: {
        data: [
          {
            type: 'RAIN_EXPECTED',
            level: 'INFO',
            title: 'Rain expected',
            message: 'Rain is possible in the next 24 hours.',
            cropContexts: [],
          },
        ],
      },
    });
    mocks.alerts.mockReturnValue({
      data: [
        {
          id: 'alert-a',
          title: 'High wind',
          message: 'Strong wind threshold reached.',
          severity: 'WARNING',
          status: 'ACTIVE',
        },
      ],
    });
    mocks.acknowledge.mockReturnValue({ mutate: vi.fn() });
  });

  it('renders cached conditions, forecast, alerts, and deterministic insights', async () => {
    render(<WeatherPage />);

    await waitFor(() => expect(mocks.current).toHaveBeenLastCalledWith('farm-a', undefined));
    expect(screen.getByText('Showing stale cached data', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Mainly clear')).toBeInTheDocument();
    expect(screen.getByText('Daily forecast')).toBeInTheDocument();
    expect(screen.getByText('High wind')).toBeInTheDocument();
    expect(screen.getByText('Rain expected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeInTheDocument();
  });

  it('shows the explicit missing-coordinate state without guessing a location', () => {
    mocks.current.mockReturnValue({ isLoading: false, isError: true, error: new Error('missing') });
    mocks.errorCode.mockReturnValue('WEATHER_LOCATION_UNAVAILABLE');

    render(<WeatherPage />);

    expect(screen.getByText('Coordinates required')).toBeInTheDocument();
    expect(
      screen.getByText('Coordinates are never guessed.', { exact: false }),
    ).toBeInTheDocument();
  });
});
