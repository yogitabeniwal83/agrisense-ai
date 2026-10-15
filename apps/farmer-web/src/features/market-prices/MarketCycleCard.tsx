import { TrendingDown, TrendingUp } from 'lucide-react';
import { useCropCycleMarketIntelligence } from './hooks';

export function MarketCycleCard({ cropCycleId }: { cropCycleId: string }) {
  const intelligence = useCropCycleMarketIntelligence(cropCycleId);
  if (intelligence.isLoading)
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        Loading market context…
      </section>
    );
  const latestPrice = intelligence.data?.latestPrice;
  if (intelligence.isError || !intelligence.data || !latestPrice)
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold">Market intelligence</h2>
        <p className="mt-2 text-sm text-slate-500">
          No mapped, compatible official market price is available for this crop and farm region.
        </p>
      </section>
    );
  const data = intelligence.data;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Market intelligence</h2>
          <p className="mt-1 text-sm text-slate-500">
            Latest Available Price · {latestPrice.market.name}
          </p>
        </div>
        {data.trend === 'UP' ? (
          <TrendingUp className="text-emerald-600" />
        ) : data.trend === 'DOWN' ? (
          <TrendingDown className="text-rose-600" />
        ) : null}
      </div>
      <dl className="mt-5 grid gap-4 sm:grid-cols-3">
        <Metric
          label="Modal price"
          value={`${latestPrice.currency} ${Number(latestPrice.modalPrice).toLocaleString()} / ${latestPrice.unit.toLowerCase()}`}
        />
        <Metric
          label="Illustrative market value"
          value={
            data.illustration
              ? `${latestPrice.currency} ${Number(data.illustration.illustrativeMarketValue).toLocaleString()}`
              : 'Unavailable'
          }
        />
        <Metric
          label="Illustrative margin"
          value={
            data.illustration
              ? `${latestPrice.currency} ${Number(data.illustration.illustrativeMargin).toLocaleString()}`
              : 'Unavailable'
          }
        />
      </dl>
      <p className="mt-5 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
        {data.limitations[0]}
      </p>
    </section>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-1 font-semibold">{value}</dd>
    </div>
  );
}
