import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import {
  AreaDisplay,
  ConfirmDialog,
  EmptyState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useFarms } from '../farms/hooks';
import { useArchiveField, useFields } from './hooks';

export function FieldsPage() {
  const [search, setSearch] = useState('');
  const [farmId, setFarmId] = useState('');
  const [status, setStatus] = useState('');
  const [soilType, setSoilType] = useState('');
  const [archiveItem, setArchiveItem] = useState<{ id: string; farmId: string }>();
  const { data, isLoading } = useFields({
    search: search || undefined,
    farmId: farmId || undefined,
    status: (status || undefined) as never,
    soilType: (soilType || undefined) as never,
  });
  const farms = useFarms({ limit: 100 });
  const archive = useArchiveField();
  const canUpdate = usePermission('field.update'),
    canDelete = usePermission('field.delete');
  if (isLoading) return <LoadingState label="Loading fields…" />;
  return (
    <div>
      <PageHeader
        title="Fields"
        description="View plots across all of your organization's farms."
      />
      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <label className="relative">
          <Search className="absolute left-3 top-3.5 text-slate-400" size={18} />
          <input
            aria-label="Search fields"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search fields"
            className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4"
          />
        </label>
        <select
          aria-label="Filter by farm"
          value={farmId}
          onChange={(event) => setFarmId(event.target.value)}
          className="rounded-xl border border-slate-200 px-3"
        >
          <option value="">All farms</option>
          {farms.data?.items.map((farm) => (
            <option key={farm.id} value={farm.id}>
              {farm.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Field status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-xl border border-slate-200 px-3"
        >
          <option value="">Current fields</option>
          <option>ACTIVE</option>
          <option>INACTIVE</option>
          <option>ARCHIVED</option>
        </select>
        <select
          aria-label="Soil type"
          value={soilType}
          onChange={(event) => setSoilType(event.target.value)}
          className="rounded-xl border border-slate-200 px-3"
        >
          <option value="">All soils</option>
          {[
            'ALLUVIAL',
            'BLACK',
            'RED',
            'LATERITE',
            'SANDY',
            'CLAY',
            'LOAM',
            'SILT',
            'OTHER',
            'UNKNOWN',
          ].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </div>
      {!data?.items.length ? (
        <EmptyState
          title="No fields found"
          description="Create fields from a farm detail page to divide it into manageable plots."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((field) => (
            <article key={field.id} className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{field.name}</h2>
                  <Link
                    to={`/farms/${field.farm.id}`}
                    className="mt-1 block text-sm text-emerald-700"
                  >
                    {field.farm.name}
                  </Link>
                </div>
                <StatusBadge status={field.status} />
              </div>
              <div className="mt-5 flex items-center justify-between text-sm">
                <AreaDisplay value={field.area} unit={field.areaUnit} className="font-semibold" />
                <span className="text-slate-500">{field.soilType ?? 'Soil unknown'}</span>
              </div>
              <div className="mt-6 flex gap-2">
                <Link
                  to={`/fields/${field.id}`}
                  className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"
                >
                  View
                </Link>
                {canUpdate && (
                  <Link
                    to={`/fields/${field.id}/edit`}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    Edit
                  </Link>
                )}
                {canDelete && field.status !== 'ARCHIVED' && (
                  <button
                    onClick={() => setArchiveItem({ id: field.id, farmId: field.farmId })}
                    className="rounded-lg px-3 py-2 text-sm font-semibold text-rose-700"
                  >
                    Archive
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(archiveItem)}
        title="Archive this field?"
        description="This field will be retained for history and removed from active area allocation."
        busy={archive.isPending}
        onCancel={() => setArchiveItem(undefined)}
        onConfirm={() =>
          archiveItem && archive.mutate(archiveItem, { onSuccess: () => setArchiveItem(undefined) })
        }
      />
    </div>
  );
}
