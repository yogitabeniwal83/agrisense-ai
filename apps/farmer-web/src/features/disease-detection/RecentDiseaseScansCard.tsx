import { ScanSearch } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePermission } from '../auth/use-profile';
import { useDiseaseDetections } from './hooks';

export function RecentDiseaseScansCard() {
  const canRead = usePermission('disease_detection.read');
  const scans = useDiseaseDetections({ limit: 3 }, canRead);
  if (!canRead || scans.isError) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <ScanSearch className="text-emerald-700" /> Crop health scans
        </h2>
        <Link to="/disease-scanner" className="text-sm font-semibold text-emerald-700">
          Open scanner
        </Link>
      </div>
      {scans.isLoading ? (
        <p className="mt-4 text-sm text-slate-500">Loading scans…</p>
      ) : scans.data?.items.length ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {scans.data.items.map((scan) => (
            <Link
              key={scan.id}
              to={`/disease-scanner/${scan.id}`}
              className="rounded-xl border border-slate-200 p-4"
            >
              <p className="font-semibold">{scan.diseaseName ?? scan.crop.name}</p>
              <p className="mt-1 text-xs text-slate-500">
                {scan.field.name} · {scan.status}
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500">No crop health scans recorded yet.</p>
      )}
    </section>
  );
}
