import { Camera, ChevronRight, ShieldCheck, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../components/common/FormField';
import { EmptyState, LoadingState, PageHeader, SelectField } from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useCropCycles } from '../crops/hooks';
import { useFarms } from '../farms/hooks';
import { useFields } from '../fields/hooks';
import { DiseaseResult } from './DiseaseResult';
import { useCreateDiseaseDetection, useDiseaseDetections } from './hooks';

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function DiseaseScannerPage() {
  const [searchParams] = useSearchParams();
  const [farmId, setFarmId] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [cropCycleId, setCropCycleId] = useState(searchParams.get('cropCycleId') ?? '');
  const [file, setFile] = useState<File>();
  const [fileError, setFileError] = useState('');
  const [preview, setPreview] = useState<string>();
  const canCreate = usePermission('disease_detection.create');
  const canRead = usePermission('disease_detection.read');
  const farms = useFarms({ limit: 100, status: 'ACTIVE' });
  const fields = useFields({ limit: 100, status: 'ACTIVE' }, farmId || undefined);
  const cycles = useCropCycles({
    limit: 100,
    status: 'ACTIVE',
    farmId: farmId || undefined,
    fieldId: fieldId || undefined,
  });
  const create = useCreateDiseaseDetection();
  const history = useDiseaseDetections({ limit: 8 });

  useEffect(() => {
    if (!file) {
      setPreview(undefined);
      return;
    }
    const next = URL.createObjectURL(file);
    setPreview(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const selectedCycle = useMemo(
    () => cycles.data?.items.find((cycle) => cycle.id === cropCycleId),
    [cycles.data?.items, cropCycleId],
  );

  function resetScanFeedback() {
    setFileError('');
    create.reset();
  }

  function chooseFile(next?: File) {
    resetScanFeedback();
    setFile(undefined);
    if (!next) return;
    if (!allowedTypes.has(next.type)) {
      setFileError('Use a JPEG, PNG, or WebP image.');
      return;
    }
    if (next.size > 8 * 1024 * 1024) {
      setFileError('Image must be smaller than 8 MB.');
      return;
    }
    setFile(next);
  }

  function analyze() {
    if (!cropCycleId) return setFileError('Select an active crop cycle.');
    if (!file) return setFileError('Select a clear leaf image.');
    create.mutate({ cropCycleId, image: file });
  }

  return (
    <div>
      <PageHeader
        title="Crop disease scanner"
        description="Screen a crop leaf image and keep the result with its field and crop cycle."
        action={
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            <ShieldCheck size={15} /> Private farm image
          </span>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.05fr_.95fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">New scan</h2>
          <p className="mt-2 text-sm text-slate-500">
            Use one leaf, good natural light, a sharp focus, and a simple background.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Farm (optional filter)"
              value={farmId}
              onChange={(event) => {
                resetScanFeedback();
                setFarmId(event.target.value);
                setFieldId('');
                setCropCycleId('');
              }}
            >
              <option value="">All farms</option>
              {farms.data?.items.map((farm) => (
                <option key={farm.id} value={farm.id}>
                  {farm.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Field (optional filter)"
              value={fieldId}
              onChange={(event) => {
                resetScanFeedback();
                setFieldId(event.target.value);
                setCropCycleId('');
              }}
            >
              <option value="">All fields</option>
              {fields.data?.items.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="mt-4">
            <SelectField
              label="Active crop cycle"
              value={cropCycleId}
              onChange={(event) => {
                resetScanFeedback();
                setCropCycleId(event.target.value);
              }}
            >
              <option value="">Select crop cycle</option>
              {cycles.data?.items.map((cycle) => (
                <option key={cycle.id} value={cycle.id}>
                  {cycle.crop.name} · {cycle.name} · {cycle.field.name}
                </option>
              ))}
            </SelectField>
          </div>

          <label className="mt-5 block cursor-pointer rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/40 p-6 text-center">
            {preview ? (
              <img
                src={preview}
                alt="Leaf preview"
                className="mx-auto max-h-72 rounded-xl object-contain"
              />
            ) : (
              <>
                <Camera className="mx-auto text-emerald-700" size={36} />
                <p className="mt-3 font-semibold">Take or choose a leaf photo</p>
                <p className="mt-1 text-sm text-slate-500">JPEG, PNG or WebP · up to 8 MB</p>
              </>
            )}
            <input
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(event) => chooseFile(event.target.files?.[0])}
            />
          </label>
          {fileError && (
            <p role="alert" className="mt-3 text-sm text-rose-700">
              {fileError}
            </p>
          )}
          <ApiError error={create.error} />
          {selectedCycle && !['TOMATO', 'POTATO'].includes(selectedCycle.crop.code) && (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              The current development model supports Tomato and Potato only.{' '}
              {selectedCycle.crop.name} cannot be analyzed yet.
            </p>
          )}
          <button
            type="button"
            disabled={!canCreate || create.isPending}
            onClick={analyze}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload size={18} /> {create.isPending ? 'Analyzing…' : 'Analyze image'}
          </button>
          {!canCreate && (
            <p className="mt-3 text-sm text-slate-500">
              You do not have permission to create scans.
            </p>
          )}
        </section>

        {create.data ? (
          <DiseaseResult scan={create.data} />
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-semibold">How results are used</h2>
            <ol className="mt-4 space-y-4 text-sm text-slate-600">
              <li>
                <strong>1.</strong> The API validates the active crop cycle and image.
              </li>
              <li>
                <strong>2.</strong> The private image is sent only to the internal AI service.
              </li>
              <li>
                <strong>3.</strong> Low-confidence results remain uncertain and do not become
                diagnoses.
              </li>
              <li>
                <strong>4.</strong> Reviewed guidance is shown only when a supported disease is
                confidently detected.
              </li>
            </ol>
          </section>
        )}
      </div>

      {canRead && (
        <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Recent scans</h2>
            <span className="text-xs text-slate-400">Organization history</span>
          </div>
          {history.isLoading ? (
            <div className="mt-4">
              <LoadingState label="Loading scan history…" />
            </div>
          ) : history.data?.items.length ? (
            <div className="mt-4 divide-y divide-slate-100">
              {history.data.items.map((scan) => (
                <Link
                  key={scan.id}
                  to={`/disease-scanner/${scan.id}`}
                  className="flex items-center justify-between gap-4 py-4"
                >
                  <div>
                    <p className="font-semibold">{scan.diseaseName ?? scan.crop.name}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      {scan.field.name} · {new Date(scan.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                    {scan.status}
                    <ChevronRight size={15} />
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="mt-5">
              <EmptyState
                title="No scans yet"
                description="Your completed and failed scans will appear here."
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
