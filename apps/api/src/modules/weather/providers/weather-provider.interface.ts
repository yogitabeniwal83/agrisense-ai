import type { NormalizedWeatherBundle } from '../domain/weather.types';

export const WEATHER_PROVIDER = Symbol('WEATHER_PROVIDER');

export interface WeatherProvider {
  readonly name: string;
  getWeather(latitude: number, longitude: number): Promise<NormalizedWeatherBundle>;
}

export class WeatherProviderError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'WeatherProviderError';
  }
}
