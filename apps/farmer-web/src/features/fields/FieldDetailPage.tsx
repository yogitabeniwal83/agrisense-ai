import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import {
  AreaDisplay,
  ConfirmDialog,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useArchiveField, useField } from './hooks';
import { useCropCycles } from '../crops/hooks';
import { WeatherSummaryCard } from '../weather/WeatherSummaryCard';
import { AccountingSummaryCard } from '../accounting/AccountingSummaryCard';

export function FieldDetailPage() {
  const { fieldId = '' } = useParams();
  const { data: field, isLoading, isError } = useField(fieldId);
  const { data: crops } = useCropCycles({ fieldId, limit: 100 });
  const [confirm, setConfirm] = useState(false);
  const archive = useArchiveField();
  const navigate = useNavigate();
  const canUpdate = usePermission('field.update'),
    canDelete = usePermission('field.delete'),
    canCreateCrop = usePermission('crop_cycle.create');
  if (isLoading) return <LoadingState label="Loading field…" />;
  if (isError || !field) return <Navigate to="/fields" replace />;
  return (
    <div>
      <PageHeader
        title={field.name}
        description={`Field in ${field.farm.name}`}
        action={
          <div className="flex gap-2">
            {canUpdate && (
              <Link
                to={`/fields/${field.id}/edit`}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold"
              >
                <Edit3 size={17} /> Edit
              </Link>
            )}
            {canDelete && (
              <button
                onClick={() => setConfirm(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 font-semibold text-rose-700"
              >
                <Trash2 size={17} /> Archive
              </button>
            )}
          </div>
        }
      />
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex justify-between">
            <h2 className="text-lg font-semibold">Field details</h2>
            <StatusBadge status={field.status} />
          </div>
          <dl className="mt-6 space-y-4">
            <Row
              label="Farm"
              value={
                <Link className="text-emerald-700" to={`/farms/${field.farm.id}`}>
                  {field.farm.name}
                </Link>
              }
            />
            <Row label="Area" value={<AreaDisplay value={field.area} unit={field.areaUnit} />} />
            <Row label="Soil type" value={field.soilType ?? 'Not specified'} />
            <Row
              label="Coordinates"
              value={
                field.latitude && field.longitude
                  ? `${field.latitude}, ${field.longitude}`
                  : 'Not provided'
              }
            />
          </dl>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Current crops</h2>
            {canCreateCrop && (
              <Link
                to="/crops/new"
                className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700"
              >
                <Plus size={15} /> Add crop
              </Link>
            )}
          </div>
          <div className="mt-4 space-y-3">
            {crops?.items
              .filter((cycle) => ['ACTIVE', 'PLANNED'].includes(cycle.status))
              .map((cycle) => (
                <Link
                  key={cycle.id}
                  to={`/crops/${cycle.id}`}
                  className="flex items-center justify-between rounded-xl border border-slate-200 p-3"
                >
                  <div>
                    <p className="font-semibold">{cycle.name}</p>
                    <p className="text-sm text-slate-500">{cycle.crop.name}</p>
                  </div>
                  <StatusBadge status={cycle.status} />
                </Link>
              ))}
            {!crops?.items.some((cycle) => ['ACTIVE', 'PLANNED'].includes(cycle.status)) && (
              <p className="text-sm text-slate-500">No current crop allocation.</p>
            )}
          </div>
        </div>
      </section>
      <div className="mt-6">
        <WeatherSummaryCard farmId={field.farmId} fieldId={field.id} title="Field weather" />
      </div>
      <div className="mt-6">
        <AccountingSummaryCard fieldId={field.id} title="Field accounting" />
      </div>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold">Crop history</h2>
        <div className="mt-4 divide-y divide-slate-100">
          {crops?.items
            .filter((cycle) => ['HARVESTED', 'FAILED', 'CANCELLED'].includes(cycle.status))
            .map((cycle) => (
              <Link
                key={cycle.id}
                to={`/crops/${cycle.id}`}
                className="flex items-center justify-between py-3"
              >
                <div>
                  <p className="font-semibold">{cycle.name}</p>
                  <p className="text-sm text-slate-500">
                    {cycle.season} {cycle.seasonYear}
                  </p>
                </div>
                <StatusBadge status={cycle.status} />
              </Link>
            ))}
          {!crops?.items.some((cycle) =>
            ['HARVESTED', 'FAILED', 'CANCELLED'].includes(cycle.status),
          ) && <p className="text-sm text-slate-500">No completed crop cycles yet.</p>}
        </div>
      </section>
      <ConfirmDialog
        open={confirm}
        title="Archive this field?"
        description="The field will remain in history but no longer count toward active allocation."
        busy={archive.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() =>
          archive.mutate(
            { id: field.id, farmId: field.farmId },
            { onSuccess: () => void navigate(`/farms/${field.farmId}`) },
          )
        }
      />
    </div>
  );
}
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 pb-3">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-right text-sm font-semibold">{value}</dd>
    </div>
  );
}
