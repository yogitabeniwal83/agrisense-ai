import { OpenMeteoProvider } from '../src/modules/weather/providers/open-meteo.provider';
import { WeatherProviderError } from '../src/modules/weather/providers/weather-provider.interface';

describe('OpenMeteoProvider normalization', () => {
  it('normalizes provider units and weather codes', () => {
    const bundle = OpenMeteoProvider.normalize({
      current: {
        time: '2026-10-03T06:00',
        temperature_2m: 31.4,
        apparent_temperature: 34,
        relative_humidity_2m: 72,
        precipitation: 1.5,
        rain: 1.5,
        weather_code: 61,
        surface_pressure: 1005,
        wind_speed_10m: 14,
        wind_gusts_10m: 22,
        visibility: 8000,
      },
      hourly: {
        time: ['2026-10-03T07:00'],
        temperature_2m: [32],
        relative_humidity_2m: [70],
        precipitation_probability: [80],
        precipitation: [2],
        rain: [2],
        weather_code: [63],
        surface_pressure: [1004],
        visibility: [6000],
        wind_speed_10m: [15],
        wind_gusts_10m: [24],
      },
      daily: {
        time: ['2026-10-03'],
        weather_code: [63],
        temperature_2m_max: [34],
        temperature_2m_min: [23],
        precipitation_sum: [12],
        rain_sum: [11],
        precipitation_probability_max: [88],
        wind_speed_10m_max: [18],
        wind_gusts_10m_max: [28],
      },
    });

    expect(bundle.current.visibilityKm).toBe(8);
    expect(bundle.current.conditionLabel).toBe('Rain');
    expect(bundle.hourly[0]).toEqual(
      expect.objectContaining({ precipitationProbabilityPercent: 80 }),
    );
    expect(bundle.daily[0]).toEqual(expect.objectContaining({ rainMm: 11 }));
    expect(bundle.providerAlerts).toEqual([]);
  });

  it('rejects incomplete provider payloads', () => {
    expect(() => OpenMeteoProvider.normalize({ current: {}, hourly: {}, daily: {} })).toThrow(
      WeatherProviderError,
    );
  });
});
