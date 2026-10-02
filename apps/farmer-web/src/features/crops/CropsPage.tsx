import type { CropCycleStatus } from '@agrisense/types';
import { CalendarDays, Plus, Sprout } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaDisplay,
  EmptyState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useCropCycles } from './hooks';

const filters: Array<{ label: string; value?: CropCycleStatus }> = [
  { label: 'All' },
  { label: 'Active', value: 'ACTIVE' },
  { label: 'Planned', value: 'PLANNED' },
  { label: 'Failed', value: 'FAILED' },
  { label: 'Recently harvested', value: 'HARVESTED' },
];

export function CropsPage() {
  const [status, setStatus] = useState<CropCycleStatus>();
  const { data, isLoading, isError } = useCropCycles({ status, limit: 50 });
  const canCreate = usePermission('crop_cycle.create');
  return (
    <div>
      <PageHeader
        title="Crops"
        description="Plan growing seasons, follow lifecycle stages and keep field activity history."
        action={
          canCreate ? (
            <Link
              to="/crops/new"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
            >
              <Plus size={18} /> Add crop
            </Link>
          ) : undefined
        }
      />
      <div className="mb-6 flex flex-wrap gap-2" aria-label="Crop status filters">
        {filters.map((filter) => (
          <button
            key={filter.label}
            onClick={() => setStatus(filter.value)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${status === filter.value ? 'bg-emerald-800 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}
          >
            {filter.label}
          </button>
        ))}
      </div>
      {isLoading && <LoadingState label="Loading crop cycles…" />}
      {isError && (
        <EmptyState title="Crops unavailable" description="Crop cycles could not be loaded." />
      )}
      {!isLoading && !isError && !data?.items.length && (
        <EmptyState
          title="No crop cycles found"
          description="Plan a crop on one of your fields to begin tracking its lifecycle."
          action={
            canCreate ? (
              <Link
                to="/crops/new"
                className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
              >
                Plan a crop
              </Link>
            ) : undefined
          }
        />
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.items.map((cycle) => (
          <Link
            key={cycle.id}
            to={`/crops/${cycle.id}`}
            className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:shadow-lg"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                <Sprout size={21} />
              </span>
              <StatusBadge status={cycle.status} />
            </div>
            <h2 className="mt-4 text-lg font-semibold">{cycle.name}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {cycle.crop.name}
              {cycle.cropVariety ? ` · ${cycle.cropVariety.name}` : ''}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-slate-400">Field</p>
                <p className="mt-1 font-medium">{cycle.field.name}</p>
              </div>
              <div>
                <p className="text-slate-400">Area</p>
                <AreaDisplay
                  value={cycle.cultivationArea}
                  unit={cycle.areaUnit}
                  className="mt-1 font-medium"
                />
              </div>
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
              <CalendarDays size={14} /> {cycle.season} {cycle.seasonYear}
              {cycle.currentStageDefinition ? ` · ${cycle.currentStageDefinition.name}` : ''}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}
