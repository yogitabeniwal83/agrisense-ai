import { AlertTriangle, CloudRain, CloudSun, Droplets, Thermometer, Wind } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError } from '../../components/common/FormField';
import { EmptyState, LoadingState, PageHeader } from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useFarms } from '../farms/hooks';
import { useFields } from '../fields/hooks';
import {
  useAcknowledgeWeatherAlert,
  useCurrentWeather,
  useDailyWeather,
  useHourlyWeather,
  useWeatherAlerts,
  useWeatherInsights,
  weatherErrorCode,
} from './hooks';

export function WeatherPage() {
  const farms = useFarms({ status: 'ACTIVE', limit: 100 });
  const [farmId, setFarmId] = useState('');
  const [fieldId, setFieldId] = useState('');
  useEffect(() => {
    if (!farmId && farms.data?.items[0]) setFarmId(farms.data.items[0].id);
  }, [farmId, farms.data]);
  const fields = useFields({ status: 'ACTIVE', limit: 100 }, farmId || undefined);
  const current = useCurrentWeather(farmId, fieldId || undefined);
  const hourly = useHourlyWeather(farmId, fieldId || undefined, 24);
  const daily = useDailyWeather(farmId, fieldId || undefined, 7);
  const insights = useWeatherInsights(farmId, fieldId || undefined);
  const alerts = useWeatherAlerts(farmId || undefined, fieldId || undefined);
  const acknowledge = useAcknowledgeWeatherAlert();
  const canAcknowledge = usePermission('weather_alert.acknowledge');
  const errorCode = weatherErrorCode(current.error);
  const chart = useMemo(
    () =>
      hourly.data?.data.map((item) => ({
        time: new Date(item.forecastAt).toLocaleTimeString([], { hour: '2-digit' }),
        temperature: item.temperatureC,
        rain: item.precipitationProbabilityPercent ?? 0,
      })) ?? [],
    [hourly.data],
  );

  if (farms.isLoading) return <LoadingState label="Loading weather locations…" />;
  if (!farms.data?.items.length)
    return (
      <EmptyState
        title="No active farms"
        description="Add an active farm with coordinates before using weather intelligence."
      />
    );

  return (
    <div>
      <PageHeader
        title="Weather intelligence"
        description="Current conditions, forecasts, alerts, and deterministic crop-aware context."
      />
      <section className="mb-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <Select
          label="Farm"
          value={farmId}
          onChange={(value) => {
            setFarmId(value);
            setFieldId('');
          }}
          options={farms.data.items.map((farm) => ({ value: farm.id, label: farm.name }))}
        />
        <Select
          label="Field (optional)"
          value={fieldId}
          onChange={setFieldId}
          options={[
            { value: '', label: 'Use farm location' },
            ...(fields.data?.items.map((field) => ({ value: field.id, label: field.name })) ?? []),
          ]}
        />
      </section>

      {current.isLoading && <LoadingState label="Loading current weather…" />}
      {errorCode === 'WEATHER_LOCATION_UNAVAILABLE' && (
        <EmptyState
          title="Coordinates required"
          description="Add complete latitude and longitude coordinates to the selected field or farm. Coordinates are never guessed."
        />
      )}
      {current.isError && errorCode !== 'WEATHER_LOCATION_UNAVAILABLE' && (
        <EmptyState
          title="Weather provider unavailable"
          description="No usable cached weather is available. Please try again later."
        />
      )}
      {current.data && (
        <>
          {current.data.stale && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Showing stale cached data from {new Date(current.data.fetchedAt).toLocaleString()}{' '}
              while the provider is unavailable.
            </div>
          )}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              icon={Thermometer}
              label="Temperature"
              value={`${round(current.data.data.temperatureC)}°C`}
            />
            <Metric
              icon={Droplets}
              label="Humidity"
              value={unit(current.data.data.humidityPercent, '%')}
            />
            <Metric
              icon={Wind}
              label="Wind"
              value={unit(current.data.data.windSpeedKph, ' km/h')}
            />
            <Metric icon={CloudRain} label="Rain" value={unit(current.data.data.rainMm, ' mm')} />
          </section>
          <section className="mt-5 rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">{current.data.data.conditionLabel}</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {current.data.location.fieldName ?? current.data.location.farmName} · coordinates
                  from {current.data.location.resolvedFrom.toLowerCase()}
                </p>
              </div>
              <CloudSun className="text-sky-600" size={34} />
            </div>
          </section>
        </>
      )}

      {chart.length > 0 && (
        <section className="mt-6 grid gap-5 xl:grid-cols-2">
          <Chart
            title="Hourly temperature"
            data={chart}
            dataKey="temperature"
            unit="°C"
            color="#047857"
          />
          <Chart title="Rain probability" data={chart} dataKey="rain" unit="%" color="#0284c7" />
        </section>
      )}

      {daily.data?.data.length ? (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Daily forecast</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {daily.data.data.map((day) => (
              <article key={day.forecastDate} className="rounded-xl bg-slate-50 p-4 text-sm">
                <p className="font-semibold">
                  {new Date(`${day.forecastDate}T00:00:00`).toLocaleDateString([], {
                    weekday: 'short',
                  })}
                </p>
                <p className="mt-2 text-slate-500">{day.conditionLabel}</p>
                <p className="mt-3 font-semibold">
                  {round(day.temperatureMaxC)}° / {round(day.temperatureMinC)}°
                </p>
                <p className="mt-1 text-xs text-sky-700">
                  Rain {unit(day.precipitationProbabilityPercent, '%')}
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <AlertTriangle className="text-amber-600" /> Weather alerts
          </h2>
          {acknowledge.error && (
            <div className="mt-4">
              <ApiError error={acknowledge.error} />
            </div>
          )}
          <div className="mt-4 space-y-3">
            {alerts.data?.map((alert) => (
              <article
                key={alert.id}
                className="rounded-xl border border-amber-200 bg-amber-50 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{alert.title}</p>
                    <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                      {alert.source === 'PROVIDER' ? 'Provider Alert' : 'AgriSense Alert'}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">{alert.message}</p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold">
                    {alert.severity}
                  </span>
                </div>
                {canAcknowledge && !alert.acknowledged && (
                  <button
                    onClick={() => acknowledge.mutate(alert.id)}
                    disabled={acknowledge.isPending}
                    className="mt-3 text-sm font-semibold text-amber-800"
                  >
                    {acknowledge.isPending && acknowledge.variables === alert.id
                      ? 'Acknowledging…'
                      : 'Acknowledge'}
                  </button>
                )}
                {alert.acknowledged && (
                  <p className="mt-3 text-sm font-semibold text-emerald-700">✓ Acknowledged</p>
                )}
              </article>
            ))}
            {!alerts.data?.length && (
              <p className="text-sm text-slate-500">No active weather alerts.</p>
            )}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Weather insights</h2>
          <p className="mt-1 text-xs text-slate-400">
            Deterministic weather context—not agronomic treatment advice.
          </p>
          <div className="mt-4 space-y-3">
            {insights.data?.data.map((insight) => (
              <article key={insight.type} className="rounded-xl border border-slate-200 p-4">
                <p className="font-semibold">{insight.title}</p>
                <p className="mt-1 text-sm text-slate-600">{insight.message}</p>
                {insight.cropContexts.length > 0 && (
                  <p className="mt-2 text-xs text-emerald-700">
                    Relevant to{' '}
                    {insight.cropContexts
                      .map(
                        (item) =>
                          `${item.cropName}${item.currentStage ? ` (${item.currentStage})` : ''}`,
                      )
                      .join(', ')}
                  </p>
                )}
              </article>
            ))}
            {!insights.data?.data.length && (
              <p className="text-sm text-slate-500">No threshold-based insights are active.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="text-sm font-medium text-slate-700">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"
      >
        {options.map((option) => (
          <option key={option.value || 'all'} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Thermometer;
  label: string;
  value: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <Icon className="text-sky-600" />
      <p className="mt-4 text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </article>
  );
}
function Chart({
  title,
  data,
  dataKey,
  unit: suffix,
  color,
}: {
  title: string;
  data: Array<{ time: string; temperature: number; rain: number }>;
  dataKey: 'temperature' | 'rain';
  unit: string;
  color: string;
}) {
  return (
    <section className="h-80 rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <ResponsiveContainer width="100%" height="85%">
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="time" />
          <YAxis unit={suffix} />
          <Tooltip />
          <Line type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </section>
  );
}
function round(value: number) {
  return Math.round(value * 10) / 10;
}
function unit(value: number | null, suffix: string) {
  return value === null ? '—' : `${round(value)}${suffix}`;
}
