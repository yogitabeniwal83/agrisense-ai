import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { usePermission } from '../auth/use-profile';
import { useArchiveField, useFields } from '../fields/hooks';
import {
  AreaDisplay,
  ConfirmDialog,
  EmptyState,
  friendlyError,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../agriculture/components';
import { useArchiveFarm, useFarm } from './hooks';
import { useCropCycles } from '../crops/hooks';
import { WeatherSummaryCard } from '../weather/WeatherSummaryCard';
import { AccountingSummaryCard } from '../accounting/AccountingSummaryCard';

export function FarmDetailPage() {
  const { farmId = '' } = useParams();
  const navigate = useNavigate();
  const { data: farm, isLoading, isError } = useFarm(farmId);
  const { data: fields } = useFields({}, farmId);
  const { data: currentCrops } = useCropCycles({ farmId, status: 'ACTIVE', limit: 20 });
  const [archiveFarmOpen, setArchiveFarmOpen] = useState(false);
  const [archiveFieldId, setArchiveFieldId] = useState<string>();
  const archiveFarm = useArchiveFarm();
  const archiveField = useArchiveField();
  const canUpdateFarm = usePermission('farm.update'),
    canDeleteFarm = usePermission('farm.delete'),
    canCreateField = usePermission('field.create'),
    canUpdateField = usePermission('field.update'),
    canDeleteField = usePermission('field.delete');
  if (isLoading) return <LoadingState label="Loading farm details…" />;
  if (isError || !farm) return <Navigate to="/farms" replace />;
  const percent = Math.min(
    100,
    farm.totalArea === '0' ? 0 : (Number(farm.allocatedArea) / Number(farm.totalArea)) * 100,
  );
  return (
    <div>
      <PageHeader
        title={farm.name}
        description={[farm.village, farm.district, farm.state, farm.country]
          .filter(Boolean)
          .join(', ')}
        action={
          <div className="flex flex-wrap gap-2">
            {canUpdateFarm && (
              <Link
                to={`/farms/${farm.id}/edit`}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
              >
                <Edit3 size={17} /> Edit
              </Link>
            )}
            {canDeleteFarm && (
              <button
                onClick={() => setArchiveFarmOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 font-semibold text-rose-700"
              >
                <Trash2 size={17} /> Archive
              </button>
            )}
          </div>
        }
      />
      <section className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Area allocation</h2>
            <StatusBadge status={farm.status} />
          </div>
          <div className="mt-6 h-3 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${percent}%` }} />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
            <Metric label="Total">
              <AreaDisplay value={farm.totalArea} unit={farm.areaUnit} />
            </Metric>
            <Metric label="Allocated">
              <AreaDisplay value={farm.allocatedArea} unit={farm.areaUnit} />
            </Metric>
            <Metric label="Available">
              <AreaDisplay value={farm.remainingArea} unit={farm.areaUnit} />
            </Metric>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Overview</h2>
          <dl className="mt-5 space-y-3 text-sm">
            <Row label="Type" value={farm.farmType} />
            <Row label="Soil" value={farm.soilType ?? 'Not specified'} />
            <Row label="Irrigation" value={farm.irrigationSources.join(', ') || 'Not specified'} />
            <Row label="Fields" value={String(farm.fieldCount)} />
          </dl>
        </div>
      </section>
      <div className="mt-6">
        <WeatherSummaryCard farmId={farm.id} title="Farm weather" />
      </div>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Current crops</h2>
            <p className="mt-1 text-sm text-slate-500">Active growing cycles across this farm.</p>
          </div>
          <Link to="/crops" className="text-sm font-semibold text-emerald-700">
            View all crops
          </Link>
        </div>
        {currentCrops?.items.length ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {currentCrops.items.map((cycle) => (
              <Link
                key={cycle.id}
                to={`/crops/${cycle.id}`}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="font-semibold">{cycle.name}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      {cycle.crop.name} · {cycle.field.name}
                    </p>
                  </div>
                  <StatusBadge status={cycle.status} />
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">No crops are currently active on this farm.</p>
        )}
      </section>
      <div className="mt-6">
        <AccountingSummaryCard farmId={farm.id} title="Farm accounting" />
      </div>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Fields</h2>
            <p className="mt-1 text-sm text-slate-500">Plots inside this farm.</p>
          </div>
          {canCreateField && farm.status === 'ACTIVE' && (
            <Link
              to={`/farms/${farm.id}/fields/new`}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white"
            >
              <Plus size={17} /> Add Field
            </Link>
          )}
        </div>
        {fields?.items.length ? (
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {fields.items.map((field) => (
              <article key={field.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex justify-between">
                  <div>
                    <Link to={`/fields/${field.id}`} className="font-semibold text-emerald-800">
                      {field.name}
                    </Link>
                    <p className="mt-1 text-sm text-slate-500">
                      <AreaDisplay value={field.area} unit={field.areaUnit} /> ·{' '}
                      {field.soilType ?? 'Soil unknown'}
                    </p>
                  </div>
                  <StatusBadge status={field.status} />
                </div>
                <div className="mt-4 flex gap-2">
                  {canUpdateField && (
                    <Link to={`/fields/${field.id}/edit`} className="text-sm font-semibold">
                      Edit
                    </Link>
                  )}
                  {canDeleteField && (
                    <button
                      className="text-sm font-semibold text-rose-700"
                      onClick={() => setArchiveFieldId(field.id)}
                    >
                      Archive
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-5">
            <EmptyState
              title="No fields have been created"
              description="Add a field to divide your farm into manageable plots."
            />
          </div>
        )}
      </section>
      {(archiveFarm.error || archiveField.error) && (
        <p role="alert" className="mt-4 text-sm text-rose-700">
          {friendlyError(archiveFarm.error ?? archiveField.error)}
        </p>
      )}
      <ConfirmDialog
        open={archiveFarmOpen}
        title="Archive this farm?"
        description="This farm will be archived and hidden from active lists. Archive active fields first."
        busy={archiveFarm.isPending}
        onCancel={() => setArchiveFarmOpen(false)}
        onConfirm={() => archiveFarm.mutate(farm.id, { onSuccess: () => void navigate('/farms') })}
      />
      <ConfirmDialog
        open={Boolean(archiveFieldId)}
        title="Archive this field?"
        description="The field will be kept for history but removed from active allocation."
        busy={archiveField.isPending}
        onCancel={() => setArchiveFieldId(undefined)}
        onConfirm={() =>
          archiveFieldId &&
          archiveField.mutate(
            { id: archiveFieldId, farmId: farm.id },
            { onSuccess: () => setArchiveFieldId(undefined) },
          )
        }
      />
    </div>
  );
}
function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-slate-400">{label}</p>
      <p className="mt-1 font-semibold">{children}</p>
    </div>
  );
}
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
