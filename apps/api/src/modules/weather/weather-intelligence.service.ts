import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NormalizedWeatherBundle, WeatherInsight } from './domain/weather.types';

export interface CropWeatherContext {
  cropCycleId: string;
  cropName: string;
  fieldName: string;
  currentStage: string | null;
}

export interface WeatherRuleMatch {
  type:
    | 'HEAVY_RAIN'
    | 'HIGH_RAIN_PROBABILITY'
    | 'HIGH_TEMPERATURE'
    | 'LOW_TEMPERATURE'
    | 'HIGH_WIND'
    | 'HIGH_HUMIDITY'
    | 'FROST_RISK';
  severity: 'WATCH' | 'WARNING' | 'CRITICAL';
  title: string;
  message: string;
  startsAt: string;
  endsAt: string;
}

@Injectable()
export class WeatherIntelligenceService {
  constructor(private readonly config: ConfigService) {}

  insights(bundle: NormalizedWeatherBundle, cropContexts: CropWeatherContext[]) {
    const thresholds = this.thresholds();
    const next24 = bundle.hourly.slice(0, 24);
    const maxRainProbability = max(next24.map((item) => item.precipitationProbabilityPercent));
    const rain24 = sum(next24.map((item) => item.rainMm ?? item.precipitationMm));
    const maxTemperature = max(next24.map((item) => item.temperatureC));
    const minTemperature = min(next24.map((item) => item.temperatureC));
    const maxHumidity = max(next24.map((item) => item.humidityPercent));
    const maxWind = max(next24.map((item) => item.windGustKph ?? item.windSpeedKph));
    const validUntil = next24.at(-1)?.forecastAt ?? null;
    const insights: WeatherInsight[] = [];
    const add = (insight: Omit<WeatherInsight, 'cropContexts'>) =>
      insights.push({ ...insight, cropContexts });

    if (maxRainProbability >= thresholds.rainProbabilityPercent)
      add({
        type: 'RAIN_EXPECTED',
        severity: 'WATCH',
        title: 'Rain expected',
        message: `Rain probability reaches ${round(maxRainProbability)}% in the next 24 hours.`,
        validUntil,
      });
    if (rain24 >= thresholds.heavyRainMm)
      add({
        type: 'HEAVY_RAIN_EXPECTED',
        severity: rain24 >= thresholds.heavyRainMm * 2 ? 'WARNING' : 'WATCH',
        title: 'Heavy rain expected',
        message: `The forecast indicates approximately ${round(rain24)} mm of rain in the next 24 hours.`,
        validUntil,
      });
    if (maxTemperature >= thresholds.highTemperatureC)
      add({
        type: 'HIGH_TEMPERATURE',
        severity: 'WARNING',
        title: 'High temperature',
        message: `Temperatures may reach ${round(maxTemperature)}°C in the next 24 hours.`,
        validUntil,
      });
    if (minTemperature <= thresholds.lowTemperatureC)
      add({
        type: 'LOW_TEMPERATURE',
        severity: 'WATCH',
        title: 'Low temperature',
        message: `Temperatures may fall to ${round(minTemperature)}°C in the next 24 hours.`,
        validUntil,
      });
    if (maxHumidity >= thresholds.highHumidityPercent)
      add({
        type: 'HIGH_HUMIDITY',
        severity: 'WATCH',
        title: 'High humidity',
        message: `Relative humidity may reach ${round(maxHumidity)}% in the next 24 hours.`,
        validUntil,
      });
    if (maxWind >= thresholds.strongWindKph)
      add({
        type: 'STRONG_WIND',
        severity: 'WARNING',
        title: 'Strong wind',
        message: `Wind gusts may reach ${round(maxWind)} km/h in the next 24 hours.`,
        validUntil,
      });
    const forecastMinimum = min(bundle.daily.map((item) => item.temperatureMinC));
    if (forecastMinimum <= thresholds.frostRiskC)
      add({
        type: 'FROST_RISK',
        severity: 'WARNING',
        title: 'Frost risk',
        message: `A forecast minimum near ${round(forecastMinimum)}°C indicates possible frost conditions.`,
        validUntil: bundle.daily.at(-1)?.forecastDate ?? null,
      });
    const dryDays = bundle.daily
      .slice(0, thresholds.dryPeriodDays)
      .filter((item) => (item.precipitationMm ?? 0) < 0.5).length;
    if (dryDays >= thresholds.dryPeriodDays)
      add({
        type: 'DRY_PERIOD',
        severity: 'INFO',
        title: 'Dry period expected',
        message: `${dryDays} consecutive forecast days currently show little or no precipitation.`,
        validUntil:
          bundle.daily[Math.min(dryDays - 1, bundle.daily.length - 1)]?.forecastDate ?? null,
      });
    if (
      cropContexts.length &&
      (maxRainProbability >= thresholds.rainProbabilityPercent ||
        maxWind >= thresholds.strongWindKph)
    )
      add({
        type: 'FIELD_OPERATION_CAUTION',
        severity: 'WATCH',
        title: 'Field operation caution',
        message:
          'Forecast rain or wind may affect planned field work. Review local conditions before carrying out operations.',
        validUntil,
      });
    return insights;
  }

  alertMatches(bundle: NormalizedWeatherBundle): WeatherRuleMatch[] {
    const insights = this.insights(bundle, []);
    const startsAt = bundle.fetchedAt;
    return insights.flatMap((insight) => {
      const type = mapInsightToAlert(insight.type);
      if (!type) return [];
      return [
        {
          type,
          severity: insight.severity === 'INFO' ? 'WATCH' : insight.severity,
          title: insight.title,
          message: insight.message,
          startsAt,
          endsAt: insight.validUntil ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
      ];
    });
  }

  private thresholds() {
    return {
      heavyRainMm: this.config.get<number>('weather.thresholds.heavyRainMm') ?? 25,
      rainProbabilityPercent:
        this.config.get<number>('weather.thresholds.rainProbabilityPercent') ?? 70,
      highTemperatureC: this.config.get<number>('weather.thresholds.highTemperatureC') ?? 38,
      lowTemperatureC: this.config.get<number>('weather.thresholds.lowTemperatureC') ?? 8,
      highHumidityPercent: this.config.get<number>('weather.thresholds.highHumidityPercent') ?? 85,
      strongWindKph: this.config.get<number>('weather.thresholds.strongWindKph') ?? 40,
      frostRiskC: this.config.get<number>('weather.thresholds.frostRiskC') ?? 2,
      dryPeriodDays: this.config.get<number>('weather.thresholds.dryPeriodDays') ?? 5,
    };
  }
}

function mapInsightToAlert(type: WeatherInsight['type']): WeatherRuleMatch['type'] | null {
  const mapping: Partial<Record<WeatherInsight['type'], WeatherRuleMatch['type']>> = {
    HEAVY_RAIN_EXPECTED: 'HEAVY_RAIN',
    RAIN_EXPECTED: 'HIGH_RAIN_PROBABILITY',
    HIGH_TEMPERATURE: 'HIGH_TEMPERATURE',
    LOW_TEMPERATURE: 'LOW_TEMPERATURE',
    HIGH_HUMIDITY: 'HIGH_HUMIDITY',
    STRONG_WIND: 'HIGH_WIND',
    FROST_RISK: 'FROST_RISK',
  };
  return mapping[type] ?? null;
}

function values(items: Array<number | null>) {
  return items.filter((item): item is number => item !== null && Number.isFinite(item));
}
function max(items: Array<number | null>) {
  const filtered = values(items);
  return filtered.length ? Math.max(...filtered) : Number.NEGATIVE_INFINITY;
}
function min(items: Array<number | null>) {
  const filtered = values(items);
  return filtered.length ? Math.min(...filtered) : Number.POSITIVE_INFINITY;
}
function sum(items: Array<number | null>) {
  return values(items).reduce((total, item) => total + item, 0);
}
function round(value: number) {
  return Math.round(value * 10) / 10;
}
