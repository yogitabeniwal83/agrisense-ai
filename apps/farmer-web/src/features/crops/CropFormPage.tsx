import { zodResolver } from '@hookform/resolvers/zod';
import { createCropCycleSchema, type CreateCropCycleInput } from '@agrisense/validation';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';
import { type FieldPath, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, FormField } from '../../components/common/FormField';
import { useFarms } from '../farms/hooks';
import { useFields } from '../fields/hooks';
import { useCreateCropCycle, useCropMaster, useCropVarieties } from './hooks';

const steps = ['Farm', 'Field', 'Crop', 'Variety', 'Season', 'Area', 'Dates', 'Review'];
const stepFields: Array<Array<FieldPath<CreateCropCycleInput>>> = [
  ['farmId'],
  ['fieldId'],
  ['cropId'],
  ['cropVarietyId'],
  ['name', 'season', 'seasonYear'],
  ['cultivationArea', 'areaUnit'],
  ['sowingDate', 'expectedHarvestDate', 'expectedYield', 'expectedYieldUnit', 'notes'],
  [],
];

export function CropFormPage() {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const create = useCreateCropCycle();
  const form = useForm<CreateCropCycleInput>({
    resolver: zodResolver(createCropCycleSchema),
    defaultValues: {
      farmId: '',
      fieldId: '',
      cropId: '',
      cropVarietyId: '',
      name: '',
      season: 'RABI',
      seasonYear: '',
      sowingDate: '',
      expectedHarvestDate: '',
      cultivationArea: '',
      areaUnit: 'ACRE',
      expectedYield: '',
      expectedYieldUnit: 'QUINTAL',
      notes: '',
    },
  });
  const farmId = form.watch('farmId');
  const cropId = form.watch('cropId');
  const values = form.watch();
  const farms = useFarms({ limit: 100, status: 'ACTIVE' });
  const fields = useFields({ limit: 100, status: 'ACTIVE' }, farmId || undefined);
  const crops = useCropMaster();
  const varieties = useCropVarieties(cropId || undefined);

  const next = async () => {
    const valid = await form.trigger(stepFields[step]);
    if (valid) setStep((current) => Math.min(current + 1, steps.length - 1));
  };
  const submit = form.handleSubmit((input) => {
    const normalized = {
      ...input,
      expectedYieldUnit: input.expectedYield ? input.expectedYieldUnit : '',
    };
    create.mutate(normalized, { onSuccess: (cycle) => void navigate(`/crops/${cycle.id}`) });
  });

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        to="/crops"
        className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700"
      >
        <ArrowLeft size={16} /> Back to crops
      </Link>
      <h1 className="mt-5 text-3xl font-semibold">Plan a crop cycle</h1>
      <p className="mt-2 text-slate-500">
        Allocate field area and capture the growing season before work begins.
      </p>
      <ol className="mt-7 grid grid-cols-4 gap-2 sm:grid-cols-8" aria-label="Crop planning steps">
        {steps.map((label, index) => (
          <li key={label} className="text-center">
            <span
              className={`mx-auto grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${index <= step ? 'bg-emerald-800 text-white' : 'bg-slate-200 text-slate-500'}`}
            >
              {index < step ? <Check size={15} /> : index + 1}
            </span>
            <span className="mt-1 hidden text-[11px] text-slate-500 sm:block">{label}</span>
          </li>
        ))}
      </ol>
      <form
        onSubmit={submit}
        className="mt-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8"
      >
        <ApiError error={create.error} />
        <h2 className="mb-5 text-xl font-semibold">{steps[step]}</h2>
        {step === 0 && (
          <SelectField
            label="Farm"
            error={form.formState.errors.farmId?.message}
            {...form.register('farmId', { onChange: () => form.setValue('fieldId', '') })}
          >
            <option value="">Select a farm</option>
            {farms.data?.items.map((farm) => (
              <option key={farm.id} value={farm.id}>
                {farm.name}
              </option>
            ))}
          </SelectField>
        )}
        {step === 1 && (
          <SelectField
            label="Field"
            error={form.formState.errors.fieldId?.message}
            {...form.register('fieldId')}
          >
            <option value="">Select a field</option>
            {fields.data?.items.map((field) => (
              <option key={field.id} value={field.id}>
                {field.name} · {field.area} {field.areaUnit}
              </option>
            ))}
          </SelectField>
        )}
        {step === 2 && (
          <SelectField
            label="Crop"
            error={form.formState.errors.cropId?.message}
            {...form.register('cropId', { onChange: () => form.setValue('cropVarietyId', '') })}
          >
            <option value="">Select a crop</option>
            {crops.data?.items.map((crop) => (
              <option key={crop.id} value={crop.id}>
                {crop.name}
              </option>
            ))}
          </SelectField>
        )}
        {step === 3 && (
          <SelectField
            label="Variety (optional)"
            error={form.formState.errors.cropVarietyId?.message}
            {...form.register('cropVarietyId')}
          >
            <option value="">No specific variety</option>
            {varieties.data?.map((variety) => (
              <option key={variety.id} value={variety.id}>
                {variety.name}
              </option>
            ))}
          </SelectField>
        )}
        {step === 4 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Cycle name"
              placeholder="Wheat 2026-27"
              error={form.formState.errors.name?.message}
              {...form.register('name')}
            />
            <FormField
              label="Season year"
              placeholder="2026-27"
              error={form.formState.errors.seasonYear?.message}
              {...form.register('seasonYear')}
            />
            <SelectField
              label="Season"
              error={form.formState.errors.season?.message}
              {...form.register('season')}
            >
              {['RABI', 'KHARIF', 'ZAID', 'PERENNIAL', 'OTHER'].map((season) => (
                <option key={season}>{season}</option>
              ))}
            </SelectField>
          </div>
        )}
        {step === 5 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Cultivation area"
              inputMode="decimal"
              error={form.formState.errors.cultivationArea?.message}
              {...form.register('cultivationArea')}
            />
            <SelectField
              label="Area unit"
              error={form.formState.errors.areaUnit?.message}
              {...form.register('areaUnit')}
            >
              <option value="ACRE">Acres</option>
              <option value="HECTARE">Hectares</option>
            </SelectField>
          </div>
        )}
        {step === 6 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Sowing date"
              type="date"
              error={form.formState.errors.sowingDate?.message}
              {...form.register('sowingDate')}
            />
            <FormField
              label="Expected harvest date"
              type="date"
              error={form.formState.errors.expectedHarvestDate?.message}
              {...form.register('expectedHarvestDate')}
            />
            <FormField
              label="Expected yield (optional)"
              inputMode="decimal"
              error={form.formState.errors.expectedYield?.message}
              {...form.register('expectedYield')}
            />
            <FormField
              label="Yield unit"
              error={form.formState.errors.expectedYieldUnit?.message}
              {...form.register('expectedYieldUnit')}
            />
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
              Notes
              <textarea
                className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-emerald-600"
                {...form.register('notes')}
              />
            </label>
          </div>
        )}
        {step === 7 && (
          <dl className="grid gap-4 sm:grid-cols-2">
            <Review
              label="Farm"
              value={farms.data?.items.find((item) => item.id === values.farmId)?.name}
            />
            <Review
              label="Field"
              value={fields.data?.items.find((item) => item.id === values.fieldId)?.name}
            />
            <Review
              label="Crop"
              value={crops.data?.items.find((item) => item.id === values.cropId)?.name}
            />
            <Review
              label="Variety"
              value={
                varieties.data?.find((item) => item.id === values.cropVarietyId)?.name ??
                'Not specified'
              }
            />
            <Review label="Season" value={`${values.season} ${values.seasonYear}`} />
            <Review label="Area" value={`${values.cultivationArea} ${values.areaUnit}`} />
            <Review label="Sowing" value={values.sowingDate} />
            <Review
              label="Expected harvest"
              value={values.expectedHarvestDate || 'Not specified'}
            />
            <Review
              label="Expected yield"
              value={
                values.expectedYield
                  ? `${values.expectedYield} ${values.expectedYieldUnit}`
                  : 'Not specified'
              }
            />
          </dl>
        )}
        <div className="mt-8 flex justify-between border-t border-slate-100 pt-5">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((current) => Math.max(0, current - 1))}
            className="rounded-xl border border-slate-300 px-5 py-3 font-semibold disabled:opacity-40"
          >
            Back
          </button>
          {step < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => void next()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
            >
              Continue <ArrowRight size={17} />
            </button>
          ) : (
            <button
              disabled={create.isPending}
              className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white disabled:opacity-60"
            >
              {create.isPending ? 'Creating…' : 'Create crop cycle'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function SelectField({
  label,
  error,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      <span>{label}</span>
      <select
        {...props}
        className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-emerald-600"
      >
        {children}
      </select>
      {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}
function Review({ label, value }: { label: string; value?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <dt className="text-xs uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-1 font-semibold">{value || '—'}</dd>
    </div>
  );
}
