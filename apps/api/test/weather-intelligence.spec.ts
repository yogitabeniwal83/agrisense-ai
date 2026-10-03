import { ConfigService } from '@nestjs/config';
import { WeatherIntelligenceService } from '../src/modules/weather/weather-intelligence.service';
import type { NormalizedWeatherBundle } from '../src/modules/weather/domain/weather.types';

describe('WeatherIntelligenceService', () => {
  const service = new WeatherIntelligenceService(
    new ConfigService({
      weather: {
        thresholds: {
          heavyRainMm: 25,
          rainProbabilityPercent: 70,
          highTemperatureC: 38,
          lowTemperatureC: 8,
          highHumidityPercent: 85,
          strongWindKph: 40,
          frostRiskC: 2,
          dryPeriodDays: 5,
        },
      },
    }),
  );

  it('emits deterministic threshold insights with crop-stage context', () => {
    const bundle = weatherBundle();
    const insights = service.insights(bundle, [
      { cropCycleId: 'cycle', cropName: 'Mustard', fieldName: 'North', currentStage: 'Flowering' },
    ]);

    expect(insights.map((item) => item.type)).toEqual(
      expect.arrayContaining([
        'RAIN_EXPECTED',
        'HEAVY_RAIN_EXPECTED',
        'STRONG_WIND',
        'FIELD_OPERATION_CAUTION',
      ]),
    );
    expect(
      insights.find((item) => item.type === 'FIELD_OPERATION_CAUTION')?.cropContexts[0],
    ).toEqual(expect.objectContaining({ cropName: 'Mustard', currentStage: 'Flowering' }));
  });

  it('does not generate agronomic treatment or irrigation-volume advice', () => {
    const serialized = JSON.stringify(service.insights(weatherBundle(), [])).toLowerCase();
    expect(serialized).not.toContain('litre');
    expect(serialized).not.toContain('fertilizer');
    expect(serialized).not.toContain('pesticide');
  });
});

function weatherBundle(): NormalizedWeatherBundle {
  return {
    provider: 'test',
    fetchedAt: '2026-10-03T00:00:00.000Z',
    current: {
      observedAt: '2026-10-03T00:00:00.000Z',
      temperatureC: 32,
      feelsLikeC: 34,
      humidityPercent: 90,
      windSpeedKph: 20,
      windGustKph: 45,
      precipitationMm: 2,
      rainMm: 2,
      pressureHpa: 1000,
      visibilityKm: 8,
      conditionCode: '61',
      conditionLabel: 'Rain',
    },
    hourly: Array.from({ length: 24 }, (_, index) => ({
      forecastAt: new Date(Date.UTC(2026, 9, 3, index)).toISOString(),
      temperatureC: 32,
      humidityPercent: 90,
      precipitationProbabilityPercent: 80,
      precipitationMm: 2,
      rainMm: 2,
      pressureHpa: 1000,
      visibilityKm: 8,
      windSpeedKph: 20,
      windGustKph: 45,
      conditionCode: '61',
      conditionLabel: 'Rain',
    })),
    daily: Array.from({ length: 7 }, (_, index) => ({
      forecastDate: `2026-10-${String(index + 3).padStart(2, '0')}`,
      temperatureMaxC: 34,
      temperatureMinC: 20,
      precipitationMm: 5,
      rainMm: 5,
      precipitationProbabilityPercent: 80,
      windSpeedMaxKph: 25,
      windGustMaxKph: 45,
      conditionCode: '61',
      conditionLabel: 'Rain',
    })),
    providerAlerts: [],
  };
}
