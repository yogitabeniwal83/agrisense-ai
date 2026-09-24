import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { usePermission } from '../auth/use-profile';
import {
  AreaDisplay,
  ConfirmDialog,
  EmptyState,
  friendlyError,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../agriculture/components';
import { useArchiveFarm, useFarms } from './hooks';

export function FarmsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [farmType, setFarmType] = useState('');
  const [archiveId, setArchiveId] = useState<string>();
  const { data, isLoading } = useFarms({
    search: search || undefined,
    status: (status || undefined) as never,
    farmType: (farmType || undefined) as never,
  });
  const archive = useArchiveFarm();
  const canCreate = usePermission('farm.create'),
    canUpdate = usePermission('farm.update'),
    canDelete = usePermission('farm.delete');
  if (isLoading) return <LoadingState label="Loading farms…" />;
  return (
    <div>
      <PageHeader
        title="Farms"
        description="Manage every farm in your organization."
        action={
          canCreate ? (
            <Link
              to="/farms/new"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
            >
              <Plus size={18} /> Add Farm
            </Link>
          ) : undefined
        }
      />
      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-[1fr_180px_180px]">
        <label className="relative">
          <Search className="absolute left-3 top-3.5 text-slate-400" size={18} />
          <input
            aria-label="Search farms"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or location"
            className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4"
          />
        </label>
        <select
          aria-label="Farm status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-xl border border-slate-200 px-3"
        >
          <option value="">Current farms</option>
          <option>ACTIVE</option>
          <option>INACTIVE</option>
          <option>ARCHIVED</option>
        </select>
        <select
          aria-label="Farm type"
          value={farmType}
          onChange={(event) => setFarmType(event.target.value)}
          className="rounded-xl border border-slate-200 px-3"
        >
          <option value="">All farm types</option>
          <option>OWNED</option>
          <option>LEASED</option>
          <option>MANAGED</option>
          <option>OTHER</option>
        </select>
      </div>
      {!data?.items.length ? (
        <EmptyState
          title="No farms added yet"
          description="Add your first farm to start managing your agricultural operations."
          action={
            canCreate ? (
              <Link
                to="/farms/new"
                className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
              >
                Add your first farm
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((farm) => (
            <article key={farm.id} className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{farm.name}</h2>
                  <p className="mt-1 text-sm text-slate-500">{farm.code || 'No code'}</p>
                </div>
                <StatusBadge status={farm.status} />
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-slate-400">Location</dt>
                  <dd className="mt-1 font-medium">
                    {[farm.district, farm.state].filter(Boolean).join(', ')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Area</dt>
                  <dd className="mt-1 font-medium">
                    <AreaDisplay value={farm.totalArea} unit={farm.areaUnit} />
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Type</dt>
                  <dd className="mt-1 font-medium">{farm.farmType}</dd>
                </div>
                <div>
                  <dt className="text-slate-400">Fields</dt>
                  <dd className="mt-1 font-medium">{farm._count?.fields ?? 0}</dd>
                </div>
              </dl>
              <div className="mt-6 flex flex-wrap gap-2">
                <Link
                  to={`/farms/${farm.id}`}
                  className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"
                >
                  View
                </Link>
                {canUpdate && (
                  <Link
                    to={`/farms/${farm.id}/edit`}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    Edit
                  </Link>
                )}
                {canDelete && farm.status !== 'ARCHIVED' && (
                  <button
                    onClick={() => setArchiveId(farm.id)}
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
      {archive.error && (
        <p role="alert" className="mt-4 text-sm text-rose-700">
          {friendlyError(archive.error)}
        </p>
      )}
      <ConfirmDialog
        open={Boolean(archiveId)}
        title="Archive this farm?"
        description="This farm will be archived and hidden from active farm lists. Active fields must be archived first."
        busy={archive.isPending}
        onCancel={() => setArchiveId(undefined)}
        onConfirm={() =>
          archiveId && archive.mutate(archiveId, { onSuccess: () => setArchiveId(undefined) })
        }
      />
    </div>
  );
}
