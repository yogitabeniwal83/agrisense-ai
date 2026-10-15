import { Bell, CheckCircle2, Plus } from 'lucide-react';
import { marketTargetPriceSchema } from '@agrisense/validation';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../components/common/FormField';
import { EmptyState, LoadingState, PageHeader } from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useCropMaster } from '../crops/hooks';
import {
  useAcknowledgeMarketAlert,
  useCreateMarketWatch,
  useMarketAlerts,
  useMarketWatches,
  useRelevantMarkets,
} from './hooks';

export function MarketWatchlistPage() {
  const watches = useMarketWatches();
  const alerts = useMarketAlerts();
  const crops = useCropMaster();
  const create = useCreateMarketWatch();
  const acknowledge = useAcknowledgeMarketAlert();
  const canManage = usePermission('market_alert.manage');
  const [showForm, setShowForm] = useState(false);
  const [cropId, setCropId] = useState('');
  const [marketId, setMarketId] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [targetPriceError, setTargetPriceError] = useState('');
  const [direction, setDirection] = useState<'ABOVE' | 'BELOW'>('ABOVE');
  const markets = useRelevantMarkets({ cropId });

  if (watches.isLoading || alerts.isLoading) return <LoadingState label="Loading watchlist…" />;
  return (
    <div>
      <PageHeader
        title="Market watchlist"
        description="Track deterministic target-price conditions from compatible official observations."
        action={
          <div className="flex gap-2">
            <Link
              to="/market-prices"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
            >
              Market prices
            </Link>
            {canManage && (
              <button
                onClick={() => setShowForm((value) => !value)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white"
              >
                <Plus size={18} /> Add watch
              </button>
            )}
          </div>
        }
      />
      {showForm && (
        <form
          className="mb-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 md:grid-cols-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!cropId || !marketId || !targetPrice) return;
            const validatedTarget = marketTargetPriceSchema.safeParse(targetPrice);
            if (!validatedTarget.success) {
              setTargetPriceError(
                validatedTarget.error.issues[0]?.message ?? 'Enter a valid target price',
              );
              return;
            }
            create.mutate(
              { cropId, marketId, targetPrice: validatedTarget.data, direction },
              {
                onSuccess: () => {
                  setShowForm(false);
                  setTargetPrice('');
                  setTargetPriceError('');
                },
              },
            );
          }}
        >
          <label className="text-sm font-medium">
            Crop
            <select
              value={cropId}
              onChange={(event) => {
                setCropId(event.target.value);
                setMarketId('');
              }}
              required
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            >
              <option value="">Select crop</option>
              {crops.data?.items.map((crop) => (
                <option key={crop.id} value={crop.id}>
                  {crop.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Market
            <select
              value={marketId}
              onChange={(event) => setMarketId(event.target.value)}
              required
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            >
              <option value="">Select market</option>
              {markets.data?.map((market) => (
                <option key={market.id} value={market.id}>
                  {market.name} · {market.state}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Target INR / quintal
            <input
              value={targetPrice}
              onChange={(event) => {
                setTargetPrice(event.target.value);
                setTargetPriceError('');
              }}
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              aria-invalid={Boolean(targetPriceError)}
              required
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            />
            {targetPriceError && (
              <span className="mt-1 block text-xs font-normal text-red-700">
                {targetPriceError}
              </span>
            )}
          </label>
          <label className="text-sm font-medium">
            Notify when
            <select
              value={direction}
              onChange={(event) => setDirection(event.target.value as 'ABOVE' | 'BELOW')}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            >
              <option value="ABOVE">At or above target</option>
              <option value="BELOW">At or below target</option>
            </select>
          </label>
          <div className="md:col-span-4">
            <ApiError error={create.error} />
            <button
              disabled={create.isPending}
              className="rounded-xl bg-emerald-800 px-5 py-2.5 font-semibold text-white"
            >
              {create.isPending ? 'Saving…' : 'Create watch'}
            </button>
          </div>
        </form>
      )}
      <section className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Price watches</h2>
          <div className="mt-4 space-y-3">
            {watches.data?.length ? (
              watches.data.map((watch) => (
                <article key={watch.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{watch.crop.name}</p>
                      <p className="mt-1 text-sm text-slate-500">
                        {watch.market?.name ??
                          [watch.district, watch.state].filter(Boolean).join(', ')}{' '}
                        · {watch.direction === 'ABOVE' ? 'at or above' : 'at or below'} INR{' '}
                        {Number(watch.targetPrice).toLocaleString()} / quintal
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                      {watch.status}
                    </span>
                  </div>
                </article>
              ))
            ) : (
              <EmptyState
                title="No price watches"
                description="Create a watch for a crop and an official market."
              />
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Bell size={20} /> Market alerts
          </h2>
          <ApiError error={acknowledge.error} />
          <div className="mt-4 space-y-3">
            {alerts.data?.length ? (
              alerts.data.map((alert) => (
                <article
                  key={alert.id}
                  className="rounded-xl border border-amber-200 bg-amber-50 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{alert.title}</p>
                      <p className="mt-1 text-sm text-slate-600">{alert.message}</p>
                    </div>
                    {alert.status === 'ACKNOWLEDGED' && (
                      <CheckCircle2 className="text-emerald-600" size={20} />
                    )}
                  </div>
                  {canManage && alert.status === 'ACTIVE' && (
                    <button
                      onClick={() => acknowledge.mutate(alert.id)}
                      className="mt-3 text-sm font-semibold text-amber-800"
                    >
                      Acknowledge
                    </button>
                  )}
                </article>
              ))
            ) : (
              <p className="text-sm text-slate-500">No active market alerts.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
