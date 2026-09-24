import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Edit3, Trash2 } from 'lucide-react';
import {
  AreaDisplay,
  ConfirmDialog,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useArchiveField, useField } from './hooks';

export function FieldDetailPage() {
  const { fieldId = '' } = useParams();
  const { data: field, isLoading, isError } = useField(fieldId);
  const [confirm, setConfirm] = useState(false);
  const archive = useArchiveField();
  const navigate = useNavigate();
  const canUpdate = usePermission('field.update'),
    canDelete = usePermission('field.delete');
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
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6">
          <h2 className="text-lg font-semibold">Crop lifecycle</h2>
          <p className="mt-3 text-sm text-slate-500">
            Crop records will be available in Prompt 004. No placeholder crop data is shown.
          </p>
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
