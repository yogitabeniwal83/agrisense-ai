import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CurrentWeather,
  DailyWeather,
  HourlyWeather,
  NormalizedWeatherBundle,
} from '../domain/weather.types';
import { WeatherProviderError, type WeatherProvider } from './weather-provider.interface';

type OpenMeteoPayload = {
  current?: Record<string, unknown>;
  hourly?: Record<string, unknown[]>;
  daily?: Record<string, unknown[]>;
  error?: boolean;
  reason?: string;
};

@Injectable()
export class OpenMeteoProvider implements WeatherProvider {
  readonly name = 'open-meteo';

  constructor(private readonly config: ConfigService) {}

  async getWeather(latitude: number, longitude: number): Promise<NormalizedWeatherBundle> {
    const baseUrl = this.config.get<string>('weather.baseUrl') ?? 'https://api.open-meteo.com/v1';
    const timeout = this.config.get<number>('weather.requestTimeoutMs') ?? 8_000;
    const query = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      timezone: 'UTC',
      forecast_days: '14',
      current:
        'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,surface_pressure,wind_speed_10m,wind_gusts_10m,visibility',
      hourly:
        'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,rain,weather_code,surface_pressure,visibility,wind_speed_10m,wind_gusts_10m',
      daily:
        'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max',
    });
    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/forecast?${query}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'AgriSense-AI/0.1' },
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok)
        throw new WeatherProviderError(`Open-Meteo returned HTTP ${response.status}`);
      const payload = (await response.json()) as OpenMeteoPayload;
      if (payload.error)
        throw new WeatherProviderError(payload.reason ?? 'Open-Meteo request failed');
      return OpenMeteoProvider.normalize(payload);
    } catch (error) {
      if (error instanceof WeatherProviderError) throw error;
      throw new WeatherProviderError('Open-Meteo could not be reached', error);
    }
  }

  static normalize(payload: OpenMeteoPayload): NormalizedWeatherBundle {
    const current = payload.current ?? {};
    const hourly = payload.hourly ?? {};
    const daily = payload.daily ?? {};
    const observedAt = requiredString(current.time, 'current.time');
    const currentCode = optionalNumber(current.weather_code);
    const normalizedCurrent: CurrentWeather = {
      observedAt: utc(observedAt),
      temperatureC: requiredNumber(current.temperature_2m, 'current.temperature_2m'),
      feelsLikeC: optionalNumber(current.apparent_temperature),
      humidityPercent: optionalNumber(current.relative_humidity_2m),
      windSpeedKph: optionalNumber(current.wind_speed_10m),
      windGustKph: optionalNumber(current.wind_gusts_10m),
      precipitationMm: optionalNumber(current.precipitation),
      rainMm: optionalNumber(current.rain),
      pressureHpa: optionalNumber(current.surface_pressure),
      visibilityKm: metersToKm(current.visibility),
      conditionCode: currentCode === null ? null : String(currentCode),
      conditionLabel: weatherCodeLabel(currentCode),
    };

    const hourlyTimes = stringArray(hourly.time);
    const normalizedHourly: HourlyWeather[] = hourlyTimes.map((time, index) => {
      const code = arrayNumber(hourly.weather_code, index);
      return {
        forecastAt: utc(time),
        temperatureC: requiredArrayNumber(hourly.temperature_2m, index, 'hourly.temperature_2m'),
        humidityPercent: arrayNumber(hourly.relative_humidity_2m, index),
        precipitationProbabilityPercent: arrayNumber(hourly.precipitation_probability, index),
        precipitationMm: arrayNumber(hourly.precipitation, index),
        rainMm: arrayNumber(hourly.rain, index),
        pressureHpa: arrayNumber(hourly.surface_pressure, index),
        visibilityKm: metersToKm(hourly.visibility?.[index]),
        windSpeedKph: arrayNumber(hourly.wind_speed_10m, index),
        windGustKph: arrayNumber(hourly.wind_gusts_10m, index),
        conditionCode: code === null ? null : String(code),
        conditionLabel: weatherCodeLabel(code),
      };
    });

    const dailyTimes = stringArray(daily.time);
    const normalizedDaily: DailyWeather[] = dailyTimes.map((time, index) => {
      const code = arrayNumber(daily.weather_code, index);
      return {
        forecastDate: time,
        temperatureMaxC: requiredArrayNumber(
          daily.temperature_2m_max,
          index,
          'daily.temperature_2m_max',
        ),
        temperatureMinC: requiredArrayNumber(
          daily.temperature_2m_min,
          index,
          'daily.temperature_2m_min',
        ),
        precipitationMm: arrayNumber(daily.precipitation_sum, index),
        rainMm: arrayNumber(daily.rain_sum, index),
        precipitationProbabilityPercent: arrayNumber(daily.precipitation_probability_max, index),
        windSpeedMaxKph: arrayNumber(daily.wind_speed_10m_max, index),
        windGustMaxKph: arrayNumber(daily.wind_gusts_10m_max, index),
        conditionCode: code === null ? null : String(code),
        conditionLabel: weatherCodeLabel(code),
      };
    });

    return {
      provider: 'open-meteo',
      fetchedAt: new Date().toISOString(),
      current: normalizedCurrent,
      hourly: normalizedHourly,
      daily: normalizedDaily,
      providerAlerts: [],
      rawPayload: payload,
    };
  }
}

function requiredString(value: unknown, field: string) {
  if (typeof value !== 'string' || !value) throw new WeatherProviderError(`${field} is missing`);
  return value;
}

function requiredNumber(value: unknown, field: string) {
  const parsed = optionalNumber(value);
  if (parsed === null) throw new WeatherProviderError(`${field} is missing`);
  return parsed;
}

function optionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function arrayNumber(value: unknown[] | undefined, index: number) {
  return optionalNumber(value?.[index]);
}

function requiredArrayNumber(value: unknown[] | undefined, index: number, field: string) {
  return requiredNumber(value?.[index], `${field}[${index}]`);
}

function metersToKm(value: unknown) {
  const meters = optionalNumber(value);
  return meters === null ? null : Math.round((meters / 1000) * 100) / 100;
}

function utc(value: string) {
  return new Date(value.endsWith('Z') ? value : `${value}Z`).toISOString();
}

export function weatherCodeLabel(code: number | null) {
  if (code === null) return 'Unknown';
  if (code === 0) return 'Clear sky';
  if ([1, 2, 3].includes(code)) return 'Partly cloudy';
  if ([45, 48].includes(code)) return 'Fog';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
  if ([95, 96, 99].includes(code)) return 'Thunderstorm';
  return 'Variable weather';
}
