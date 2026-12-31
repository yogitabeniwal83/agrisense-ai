import { ArrowRight, CheckCircle2, Map, MapPinned, Ruler, Sprout } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AreaDisplay, EmptyState, LoadingState } from '../features/agriculture/components';
import { useFarmerDashboard } from '../features/dashboard/hooks';
import { usePermission } from '../features/auth/use-profile';
import { WeatherSummaryCard } from '../features/weather/WeatherSummaryCard';
import { MarketSnapshotCard } from '../features/market-prices/MarketSnapshotCard';
import { RecentDiseaseScansCard } from '../features/disease-detection/RecentDiseaseScansCard';

export function DashboardPage() {
  const { data, isLoading, isError } = useFarmerDashboard();
  const canCreate = usePermission('farm.create');
  const canReadMarket = usePermission('market_intelligence.read');
  if (isLoading) return <LoadingState label="Loading your farm dashboard…" />;
  if (isError || !data)
    return (
      <EmptyState
        title="Dashboard unavailable"
        description="We could not load your farm summary. Please refresh and try again."
      />
    );
  const stats = [
    {
      label: 'Total farms',
      value: String(data.farms.total),
      note: `${data.farms.active} active`,
      icon: Map,
    },
    {
      label: 'Farm area',
      value: <AreaDisplay value={data.farms.totalAreaAcres} unit="ACRE" />,
      note: 'Active farms',
      icon: Ruler,
    },
    {
      label: 'Total fields',
      value: String(data.fields.total),
      note: `${data.fields.active} active`,
      icon: Sprout,
    },
    {
      label: 'Active crops',
      value: String(data.crops.active),
      note: `${data.crops.planned} planned`,
      icon: Sprout,
    },
    {
      label: 'Cultivated area',
      value: <AreaDisplay value={data.crops.cultivatedAreaAcres} unit="ACRE" />,
      note: `${data.crops.harvested} harvested`,
      icon: MapPinned,
    },
  ];
  return (
    <div>
      <div className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-700 p-7 text-white shadow-xl shadow-emerald-900/10 sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-[.2em] text-lime-300">
          Farm command center
        </p>
        <h1 className="mt-4 text-3xl font-semibold sm:text-4xl">
          Welcome back, {data.farmer.firstName}
        </h1>
        <p className="mt-3 text-emerald-100">
          A live view of {data.organization.name}'s farms and fields.
        </p>
        {canCreate && (
          <Link
            to="/farms/new"
            className="mt-7 inline-flex items-center gap-2 rounded-xl bg-lime-300 px-5 py-3 font-semibold text-emerald-950"
          >
            Add a farm <ArrowRight size={18} />
          </Link>
        )}
      </div>
      {data.recentFarms[0] && (
        <div className="mt-7">
          <WeatherSummaryCard
            farmId={data.recentFarms[0].id}
            title={`Weather · ${data.recentFarms[0].name}`}
          />
        </div>
      )}
      {canReadMarket && data.recentCrops[0] && (
        <div className="mt-7">
          <MarketSnapshotCard cropCycleId={data.recentCrops[0].id} />
        </div>
      )}
      <div className="mt-7">
        <RecentDiseaseScansCard />
      </div>
      {data.recentCrops.length > 0 && (
        <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Recent crop cycles</h2>
            <Link to="/crops" className="text-sm font-semibold text-emerald-700">
              View crops
            </Link>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.recentCrops.map((cycle) => (
              <Link
                key={cycle.id}
                to={`/crops/${cycle.id}`}
                className="rounded-xl border border-slate-200 p-4"
              >
                <p className="font-semibold">{cycle.name}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {cycle.crop.name} · {cycle.field.name}
                </p>
                <p className="mt-2 text-xs font-semibold text-emerald-700">{cycle.status}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, note, icon: Icon }) => (
          <article key={label} className="rounded-2xl border border-slate-200 bg-white p-6">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <Icon />
            </span>
            <p className="mt-5 text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold">{value}</p>
            <p className="mt-2 text-xs text-slate-400">{note}</p>
          </article>
        ))}
      </div>
      <div className="mt-7 grid gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Recent farms</h2>
            <Link to="/farms" className="text-sm font-semibold text-emerald-700">
              View all
            </Link>
          </div>
          {data.recentFarms.length ? (
            <div className="mt-4 divide-y divide-slate-100">
              {data.recentFarms.map((farm) => (
                <Link
                  key={farm.id}
                  to={`/farms/${farm.id}`}
                  className="flex items-center justify-between gap-4 py-4"
                >
                  <div>
                    <p className="font-semibold">{farm.name}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      {[farm.district, farm.state].filter(Boolean).join(', ')}
                    </p>
                  </div>
                  <AreaDisplay
                    value={farm.totalArea}
                    unit={farm.areaUnit}
                    className="text-sm font-medium"
                  />
                </Link>
              ))}
            </div>
          ) : (
            <div className="mt-5">
              <EmptyState
                title="You haven't added a farm yet"
                description="Add your first farm to start managing fields and crops."
                action={
                  canCreate ? (
                    <Link
                      to="/farms/new"
                      className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
                    >
                      Add Farm
                    </Link>
                  ) : undefined
                }
              />
            </div>
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <CheckCircle2
            className={data.farmer.profileCompleted ? 'text-emerald-600' : 'text-amber-500'}
          />
          <h2 className="mt-4 text-lg font-semibold">Profile completion</h2>
          <p className="mt-2 text-sm text-slate-500">
            {data.farmer.profileCompleted
              ? 'Your farmer profile is complete.'
              : 'Add your phone, state, district and language to complete your profile.'}
          </p>
          <Link to="/profile" className="mt-5 inline-block text-sm font-semibold text-emerald-700">
            Review profile →
          </Link>
        </section>
      </div>
    </div>
  );
}
