import { Link } from 'react-router-dom';
import { useCropCycleMarketIntelligence } from './hooks';

export function MarketSnapshotCard({ cropCycleId }: { cropCycleId: string }) {
  const market = useCropCycleMarketIntelligence(cropCycleId);
  if (!market.data?.latestPrice) return null;
  const price = market.data.latestPrice;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">
            Market snapshot
          </p>
          <h2 className="mt-2 text-lg font-semibold">
            {market.data.cropCycle.crop.name} · {price.market.name}
          </h2>
        </div>
        <Link to="/market-prices" className="text-sm font-semibold text-emerald-700">
          Explore prices →
        </Link>
      </div>
      <p className="mt-4 text-2xl font-semibold">
        {price.currency} {Number(price.modalPrice).toLocaleString()}{' '}
        <span className="text-sm font-normal text-slate-500">/ {price.unit.toLowerCase()}</span>
      </p>
      <p className="mt-1 text-xs text-slate-400">
        Latest Available Price · {new Date(price.priceDate).toLocaleDateString()}
      </p>
    </section>
  );
}
