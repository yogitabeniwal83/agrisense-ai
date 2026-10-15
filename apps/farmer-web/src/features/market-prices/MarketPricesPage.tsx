import { BarChart3, Bell, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, LoadingState, PageHeader } from '../agriculture/components';
import { useCropMaster } from '../crops/hooks';
import { useFarms } from '../farms/hooks';
import { useFields } from '../fields/hooks';
import { useCropMarketSummary, useLatestMarketPrices, useMarketPriceHistory } from './hooks';

export function MarketPricesPage() {
  const crops = useCropMaster();
  const farms = useFarms({ status: 'ACTIVE', limit: 100 });
  const [cropId, setCropId] = useState('');
  const [farmId, setFarmId] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [days, setDays] = useState<7 | 30 | 90>(30);
  useEffect(() => {
    if (!cropId && crops.data?.items[0]) setCropId(crops.data.items[0].id);
  }, [cropId, crops.data]);
  const fields = useFields({ status: 'ACTIVE', limit: 100 }, farmId || undefined);
  const filters = useMemo(
    () => ({ cropId, farmId: farmId || undefined, fieldId: fieldId || undefined }),
    [cropId, farmId, fieldId],
  );
  const latest = useLatestMarketPrices(filters);
  const history = useMarketPriceHistory({
    ...filters,
    from: new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10),
  });
  const summary = useCropMarketSummary(cropId, { days });
  const chart =
    history.data?.items
      .slice()
      .reverse()
      .filter((item) => item.modalPrice != null)
      .map((item) => ({
        date: new Date(item.priceDate).toLocaleDateString([], { month: 'short', day: 'numeric' }),
        price: Number(item.modalPrice),
      })) ?? [];

  if (crops.isLoading) return <LoadingState label="Loading market intelligence…" />;
  if (!crops.data?.items.length)
    return (
      <EmptyState title="No crops configured" description="Configure crop master data first." />
    );

  return (
    <div>
      <PageHeader
        title="Market prices"
        description="Official latest-available mandi prices and deterministic farm context. No price prediction or trading advice."
        action={
          <Link
            to="/market-prices/watchlist"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white"
          >
            <Bell size={18} /> Watchlist
          </Link>
        }
      />
      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-4">
        <Select
          label="Crop"
          value={cropId}
          onChange={setCropId}
          options={crops.data.items.map((crop) => ({ value: crop.id, label: crop.name }))}
        />
        <Select
          label="Farm (optional)"
          value={farmId}
          onChange={(value) => {
            setFarmId(value);
            setFieldId('');
          }}
          options={[
            { value: '', label: 'All relevant markets' },
            ...(farms.data?.items.map((farm) => ({ value: farm.id, label: farm.name })) ?? []),
          ]}
        />
        <Select
          label="Field (optional)"
          value={fieldId}
          onChange={setFieldId}
          options={[
            { value: '', label: 'Use farm region' },
            ...(fields.data?.items.map((field) => ({ value: field.id, label: field.name })) ?? []),
          ]}
        />
        <Select
          label="Period"
          value={String(days)}
          onChange={(value) => setDays(Number(value) as 7 | 30 | 90)}
          options={[7, 30, 90].map((value) => ({ value: String(value), label: `${value} days` }))}
        />
      </section>

      {(latest.isLoading || summary.isLoading) && (
        <LoadingState label="Loading latest available prices…" />
      )}
      {(latest.isError || summary.isError) && (
        <div className="mt-6">
          <EmptyState
            title="Market data unavailable"
            description="No mapped official market data is currently available for this crop and region. Check provider configuration and commodity mappings."
          />
        </div>
      )}
      {latest.data && (
        <p
          className={`mt-5 rounded-xl px-4 py-3 text-sm ${latest.data.metadata.stale ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}
        >
          {latest.data.metadata.label} · {latest.data.metadata.provider} · fetched{' '}
          {new Date(latest.data.metadata.fetchedAt).toLocaleString()}
          {latest.data.metadata.stale
            ? ' · stale cached response'
            : latest.data.metadata.cached
              ? ' · cached'
              : ''}
        </p>
      )}
      {summary.data?.latest && (
        <section className="mt-6 grid gap-4 md:grid-cols-4">
          <Metric
            label="Latest modal price"
            value={money(summary.data.latest.modalPrice, summary.data.currency, summary.data.unit)}
          />
          <Metric
            label="Recent average"
            value={money(summary.data.averageModalPrice, summary.data.currency, summary.data.unit)}
          />
          <Metric
            label="Highest comparable"
            value={money(
              summary.data.highest?.modalPrice,
              summary.data.currency,
              summary.data.unit,
            )}
          />
          <Metric
            label="Trend"
            value={summary.data.trend}
            icon={
              summary.data.trend === 'UP'
                ? TrendingUp
                : summary.data.trend === 'DOWN'
                  ? TrendingDown
                  : BarChart3
            }
          />
        </section>
      )}
      {chart.length > 1 && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Comparable modal-price history</h2>
          <p className="mt-1 text-sm text-slate-500">
            Only matching currency, unit, and grade are charted.
          </p>
          <div className="mt-5 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="price" stroke="#047857" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
      {latest.data?.items.length ? (
        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 p-6">
            <h2 className="text-lg font-semibold">Market comparison</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-4">Market</th>
                  <th className="p-4">Date</th>
                  <th className="p-4">Min</th>
                  <th className="p-4">Max</th>
                  <th className="p-4">Modal</th>
                  <th className="p-4">Grade</th>
                </tr>
              </thead>
              <tbody>
                {latest.data.items.map((item) => (
                  <tr key={item.id} className="border-t border-slate-100">
                    <td className="p-4 font-medium">
                      {item.market.name}
                      <span className="block text-xs text-slate-400">
                        {[item.market.district, item.market.state].filter(Boolean).join(', ')}
                      </span>
                    </td>
                    <td className="p-4">{new Date(item.priceDate).toLocaleDateString()}</td>
                    <td className="p-4">{money(item.minPrice, item.currency, item.unit)}</td>
                    <td className="p-4">{money(item.maxPrice, item.currency, item.unit)}</td>
                    <td className="p-4 font-semibold text-emerald-700">
                      {money(item.modalPrice, item.currency, item.unit)}
                    </td>
                    <td className="p-4">{item.grade ?? 'Not reported'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {summary.data?.insights.length ? (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Market intelligence</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {summary.data.insights.map((insight) => (
              <article
                key={`${insight.type}-${insight.title}`}
                className="rounded-xl bg-slate-50 p-4"
              >
                <p className="font-semibold">{insight.title}</p>
                <p className="mt-1 text-sm text-slate-600">{insight.message}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}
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
        className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon?: typeof BarChart3;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      {Icon && <Icon className="text-emerald-700" size={20} />}
      <p className="mt-2 text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </article>
  );
}
function money(value: string | null | undefined, currency: string | null, unit: string | null) {
  if (value == null) return 'Not reported';
  return `${currency ?? 'INR'} ${Number(value).toLocaleString()}${unit ? ` / ${unit.toLowerCase()}` : ''}`;
}
