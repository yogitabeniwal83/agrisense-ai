import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    vi.clearAllMocks();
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
          source: 'AGRISENSE_RULE',
          provider: 'test',
          title: 'High wind',
          message: 'Strong wind threshold reached.',
          severity: 'WARNING',
          status: 'ACTIVE',
          acknowledged: false,
        },
      ],
    });
    mocks.acknowledge.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      variables: undefined,
      error: null,
    });
  });

  it('renders cached conditions, forecast, alerts, and deterministic insights', async () => {
    render(<WeatherPage />);

    await waitFor(() => expect(mocks.current).toHaveBeenLastCalledWith('farm-a', undefined));
    expect(screen.getByText('Showing stale cached data', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Mainly clear')).toBeInTheDocument();
    expect(screen.getByText('Daily forecast')).toBeInTheDocument();
    expect(screen.getByText('High wind')).toBeInTheDocument();
    expect(screen.getByText('AgriSense Alert')).toBeInTheDocument();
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

  it('keeps an active alert visible and submits the correct acknowledgement', () => {
    const mutate = vi.fn();
    mocks.acknowledge.mockReturnValue({
      mutate,
      isPending: false,
      variables: undefined,
      error: null,
    });

    render(<WeatherPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));

    expect(mutate).toHaveBeenCalledWith('alert-a');
    expect(screen.getByText('High wind')).toBeInTheDocument();
  });

  it('shows acknowledged alerts without another acknowledgement action', () => {
    mocks.alerts.mockReturnValue({
      data: [
        {
          id: 'alert-a',
          source: 'AGRISENSE_RULE',
          provider: 'test',
          title: 'High wind',
          message: 'Strong wind threshold reached.',
          severity: 'WARNING',
          status: 'ACTIVE',
          acknowledged: true,
          acknowledgedAt: '2026-10-04T10:00:00.000Z',
        },
      ],
    });

    render(<WeatherPage />);

    expect(screen.getByText('High wind')).toBeInTheDocument();
    expect(screen.getByText('✓ Acknowledged')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).not.toBeInTheDocument();
  });

  it('renders provider and AgriSense alerts with the correct source labels', () => {
    mocks.alerts.mockReturnValue({
      data: [
        {
          id: 'alert-rule',
          source: 'AGRISENSE_RULE',
          provider: 'open-meteo',
          title: 'High rain probability alert',
          message: 'Rain probability reaches the configured threshold.',
          severity: 'WATCH',
          status: 'ACTIVE',
          acknowledged: false,
        },
        {
          id: 'alert-provider',
          source: 'PROVIDER',
          provider: 'authoritative-provider',
          title: 'Severe thunderstorm warning',
          message: 'An external provider issued a warning.',
          severity: 'WARNING',
          status: 'ACTIVE',
          acknowledged: false,
        },
      ],
    });

    render(<WeatherPage />);

    expect(screen.getByText('High rain probability alert')).toBeInTheDocument();
    expect(screen.getByText('Severe thunderstorm warning')).toBeInTheDocument();
    expect(screen.getByText('AgriSense Alert')).toBeInTheDocument();
    expect(screen.getByText('Provider Alert')).toBeInTheDocument();
  });

  it('keeps the alert and shows feedback when acknowledgement fails', () => {
    mocks.acknowledge.mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
      variables: undefined,
      error: {
        response: { data: { message: 'Could not acknowledge this weather alert' } },
      },
    });

    render(<WeatherPage />);

    expect(screen.getByText('High wind')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not acknowledge this weather alert');
  });

  it('updates every location-aware weather query when the farm or field changes', async () => {
    mocks.farms.mockReturnValue({
      isLoading: false,
      data: {
        items: [
          { id: 'farm-a', name: 'Green Farm' },
          { id: 'farm-b', name: 'River Farm' },
        ],
      },
    });
    mocks.fields.mockImplementation((_filters: unknown, farmId?: string) => ({
      data: {
        items:
          farmId === 'farm-b'
            ? [{ id: 'field-b', name: 'East Field' }]
            : [{ id: 'field-a', name: 'North Field' }],
      },
    }));

    render(<WeatherPage />);

    await waitFor(() => expect(mocks.current).toHaveBeenLastCalledWith('farm-a', undefined));
    fireEvent.change(screen.getByLabelText('Farm'), { target: { value: 'farm-b' } });

    await waitFor(() => expect(mocks.current).toHaveBeenLastCalledWith('farm-b', undefined));
    expect(mocks.hourly).toHaveBeenLastCalledWith('farm-b', undefined, 24);
    expect(mocks.daily).toHaveBeenLastCalledWith('farm-b', undefined, 7);
    expect(mocks.insights).toHaveBeenLastCalledWith('farm-b', undefined);
    expect(mocks.alerts).toHaveBeenLastCalledWith('farm-b', undefined);

    fireEvent.change(screen.getByLabelText('Field (optional)'), {
      target: { value: 'field-b' },
    });

    await waitFor(() => expect(mocks.current).toHaveBeenLastCalledWith('farm-b', 'field-b'));
    expect(mocks.hourly).toHaveBeenLastCalledWith('farm-b', 'field-b', 24);
    expect(mocks.daily).toHaveBeenLastCalledWith('farm-b', 'field-b', 7);
    expect(mocks.insights).toHaveBeenLastCalledWith('farm-b', 'field-b');
    expect(mocks.alerts).toHaveBeenLastCalledWith('farm-b', 'field-b');
  });
});
