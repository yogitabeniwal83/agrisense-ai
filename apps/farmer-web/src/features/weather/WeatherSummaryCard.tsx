import { CloudSun, Droplets, Wind } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCurrentWeather, weatherErrorCode } from './hooks';

export function WeatherSummaryCard({
  farmId,
  fieldId,
  title = 'Weather',
}: {
  farmId?: string;
  fieldId?: string;
  title?: string;
}) {
  const weather = useCurrentWeather(farmId, fieldId);
  if (!farmId) return null;
  const code = weatherErrorCode(weather.error);
  return (
    <section className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-sky-700">{title}</p>
          {weather.data && (
            <p className="mt-1 text-sm text-slate-500">
              {weather.data.location.fieldName ?? weather.data.location.farmName}
              {weather.data.location.resolvedFrom === 'FARM' && fieldId
                ? ' · farm coordinates'
                : ''}
            </p>
          )}
        </div>
        <CloudSun className="text-sky-600" />
      </div>
      {weather.isLoading && <p className="mt-5 text-sm text-slate-500">Loading weather…</p>}
      {code === 'WEATHER_LOCATION_UNAVAILABLE' && (
        <p className="mt-5 text-sm text-amber-800">
          Add farm or field coordinates to enable weather.
        </p>
      )}
      {weather.isError && code !== 'WEATHER_LOCATION_UNAVAILABLE' && (
        <p className="mt-5 text-sm text-rose-700">Weather is temporarily unavailable.</p>
      )}
      {weather.data && (
        <>
          {weather.data.stale && (
            <p className="mt-4 rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">
              Showing cached weather while the provider is unavailable.
            </p>
          )}
          <div className="mt-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-3xl font-semibold">{round(weather.data.data.temperatureC)}°C</p>
              <p className="mt-1 text-sm text-slate-600">{weather.data.data.conditionLabel}</p>
            </div>
            <div className="space-y-2 text-xs text-slate-600">
              <p className="flex items-center gap-2">
                <Droplets size={14} /> {value(weather.data.data.humidityPercent, '%')}
              </p>
              <p className="flex items-center gap-2">
                <Wind size={14} /> {value(weather.data.data.windSpeedKph, ' km/h')}
              </p>
            </div>
          </div>
          <Link to="/weather" className="mt-5 inline-block text-sm font-semibold text-sky-700">
            Open weather intelligence →
          </Link>
        </>
      )}
    </section>
  );
}

function round(value: number) {
  return Math.round(value * 10) / 10;
}
function value(value: number | null, suffix: string) {
  return value === null ? '—' : `${round(value)}${suffix}`;
}
