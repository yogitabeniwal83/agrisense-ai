export type WeatherLocationSource = 'FARM' | 'FIELD';

export interface WeatherLocation {
  organizationId: string;
  farmId: string;
  farmName: string;
  fieldId?: string;
  fieldName?: string;
  latitude: number;
  longitude: number;
  resolvedFrom: WeatherLocationSource;
}

export interface CurrentWeather {
  observedAt: string;
  temperatureC: number;
  feelsLikeC: number | null;
  humidityPercent: number | null;
  windSpeedKph: number | null;
  windGustKph: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  pressureHpa: number | null;
  visibilityKm: number | null;
  conditionCode: string | null;
  conditionLabel: string;
}

export interface HourlyWeather {
  forecastAt: string;
  temperatureC: number;
  humidityPercent: number | null;
  precipitationProbabilityPercent: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  pressureHpa: number | null;
  visibilityKm: number | null;
  windSpeedKph: number | null;
  windGustKph: number | null;
  conditionCode: string | null;
  conditionLabel: string;
}

export interface DailyWeather {
  forecastDate: string;
  temperatureMaxC: number;
  temperatureMinC: number;
  precipitationMm: number | null;
  rainMm: number | null;
  precipitationProbabilityPercent: number | null;
  windSpeedMaxKph: number | null;
  windGustMaxKph: number | null;
  conditionCode: string | null;
  conditionLabel: string;
}

export interface ProviderWeatherAlert {
  externalId?: string;
  type: string;
  severity: 'INFO' | 'WATCH' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  startsAt: string;
  endsAt?: string;
}

export interface NormalizedWeatherBundle {
  provider: string;
  fetchedAt: string;
  current: CurrentWeather;
  hourly: HourlyWeather[];
  daily: DailyWeather[];
  providerAlerts: ProviderWeatherAlert[];
  rawPayload?: unknown;
}

export interface WeatherResponse<T> {
  data: T;
  provider: string;
  fetchedAt: string;
  stale: boolean;
  location: Omit<WeatherLocation, 'organizationId'>;
}

export type WeatherInsightType =
  | 'RAIN_EXPECTED'
  | 'HEAVY_RAIN_EXPECTED'
  | 'HIGH_TEMPERATURE'
  | 'LOW_TEMPERATURE'
  | 'HIGH_HUMIDITY'
  | 'STRONG_WIND'
  | 'FROST_RISK'
  | 'DRY_PERIOD'
  | 'FIELD_OPERATION_CAUTION';

export interface WeatherInsight {
  type: WeatherInsightType;
  severity: 'INFO' | 'WATCH' | 'WARNING';
  title: string;
  message: string;
  validUntil: string | null;
  cropContexts: Array<{
    cropCycleId: string;
    cropName: string;
    fieldName: string;
    currentStage: string | null;
  }>;
}
