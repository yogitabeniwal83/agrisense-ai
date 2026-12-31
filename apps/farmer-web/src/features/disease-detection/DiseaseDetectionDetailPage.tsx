import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ApiError } from '../../components/common/FormField';
import { LoadingState, PageHeader } from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { DiseaseResult } from './DiseaseResult';
import { SecureDiseaseImage } from './SecureDiseaseImage';
import { useArchiveDiseaseDetection, useDiseaseDetection } from './hooks';

export function DiseaseDetectionDetailPage() {
  const { detectionId = '' } = useParams();
  const navigate = useNavigate();
  const scan = useDiseaseDetection(detectionId);
  const archive = useArchiveDiseaseDetection();
  const canDelete = usePermission('disease_detection.delete');
  if (scan.isLoading) return <LoadingState label="Loading disease scan…" />;
  if (scan.isError || !scan.data) return <Navigate to="/disease-scanner" replace />;
  return (
    <div>
      <PageHeader
        title={scan.data.diseaseName ?? `${scan.data.crop.name} scan`}
        description={`${scan.data.field.name} · ${new Date(scan.data.createdAt).toLocaleString()}`}
        action={
          canDelete ? (
            <button
              className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 font-semibold text-rose-700"
              onClick={() =>
                archive.mutate(scan.data.id, { onSuccess: () => void navigate('/disease-scanner') })
              }
            >
              Archive scan
            </button>
          ) : undefined
        }
      />
      <ApiError error={archive.error} />
      <div className="grid gap-6 xl:grid-cols-[.8fr_1.2fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <SecureDiseaseImage id={scan.data.id} alt={`Leaf scan for ${scan.data.crop.name}`} />
          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
            <Detail label="Crop">{scan.data.crop.name}</Detail>
            <Detail label="Status">{scan.data.status}</Detail>
            <Detail label="Farm">{scan.data.farm.name}</Detail>
            <Detail label="Field">{scan.data.field.name}</Detail>
          </dl>
          <Link
            to={`/crops/${scan.data.cropCycle.id}`}
            className="mt-5 inline-block text-sm font-semibold text-emerald-700"
          >
            Open crop cycle →
          </Link>
        </section>
        <DiseaseResult scan={scan.data} />
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-slate-400">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  );
}
