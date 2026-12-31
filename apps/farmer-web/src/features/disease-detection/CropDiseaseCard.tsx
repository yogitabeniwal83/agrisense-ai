import { Camera, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePermission } from '../auth/use-profile';
import { useDiseaseDetections } from './hooks';

export function CropDiseaseCard({ cropCycleId, active }: { cropCycleId: string; active: boolean }) {
  const canRead = usePermission('disease_detection.read');
  const canCreate = usePermission('disease_detection.create');
  const scans = useDiseaseDetections({ cropCycleId, limit: 3 }, canRead);
  if (!canRead) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Crop health scans</h2>
          <p className="mt-1 text-sm text-slate-500">
            Image screening history for this crop cycle.
          </p>
        </div>
        {active && canCreate && (
          <Link
            to={`/disease-scanner?cropCycleId=${cropCycleId}`}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Camera size={17} /> Scan a leaf
          </Link>
        )}
      </div>
      {scans.data?.items.length ? (
        <div className="mt-4 divide-y divide-slate-100">
          {scans.data.items.map((scan) => (
            <Link
              key={scan.id}
              to={`/disease-scanner/${scan.id}`}
              className="flex items-center justify-between py-3 text-sm"
            >
              <span>{scan.diseaseName ?? scan.status}</span>
              <ChevronRight size={16} />
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">No disease scans have been recorded.</p>
      )}
    </section>
  );
}
