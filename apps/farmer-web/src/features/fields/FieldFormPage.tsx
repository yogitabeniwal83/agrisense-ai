import { zodResolver } from '@hookform/resolvers/zod';
import { createFieldSchema, type CreateFieldInput } from '@agrisense/validation';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiError, FormField } from '../../components/common/FormField';
import {
  AreaDisplay,
  LoadingState,
  PageHeader,
  SelectField,
  TextAreaField,
} from '../agriculture/components';
import { usePermission } from '../auth/use-profile';
import { useFarm } from '../farms/hooks';
import { useCreateField, useField, useUpdateField } from './hooks';

const defaults: CreateFieldInput = {
  name: '',
  code: '',
  description: '',
  area: '',
  areaUnit: 'ACRE',
  soilType: undefined,
  latitude: '',
  longitude: '',
};

export function FieldFormPage() {
  const params = useParams();
  const fieldId = params.fieldId;
  const editing = Boolean(fieldId);
  const field = useField(fieldId);
  const farmId = params.farmId ?? field.data?.farmId ?? '';
  const farm = useFarm(farmId);
  const create = useCreateField(farmId);
  const update = useUpdateField(fieldId ?? '', farmId);
  const mutation = editing ? update : create;
  const navigate = useNavigate();
  const canCreate = usePermission('field.create'),
    canUpdate = usePermission('field.update');
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<CreateFieldInput>({
    resolver: zodResolver(createFieldSchema),
    defaultValues: defaults,
  });
  useEffect(() => {
    if (field.data)
      reset({
        name: field.data.name,
        code: field.data.code ?? '',
        description: field.data.description ?? '',
        area: field.data.area,
        areaUnit: field.data.areaUnit,
        soilType: field.data.soilType ?? undefined,
        latitude: field.data.latitude ?? '',
        longitude: field.data.longitude ?? '',
      });
  }, [field.data, reset]);
  if ((editing && !canUpdate) || (!editing && !canCreate)) return <Navigate to="/fields" replace />;
  if ((editing && field.isLoading) || (farmId && farm.isLoading))
    return <LoadingState label="Loading field form…" />;
  const enteredArea = watch('area');
  const enteredUnit = watch('areaUnit');
  const exceeds =
    !editing &&
    farm.data &&
    enteredArea &&
    enteredUnit === farm.data.areaUnit &&
    Number(enteredArea) > Number(farm.data.remainingArea);
  return (
    <div>
      <PageHeader
        title={editing ? 'Edit field' : 'Add field'}
        description={
          editing
            ? `Update ${field.data?.name ?? 'field'} details.`
            : `Create a manageable plot inside ${farm.data?.name ?? 'this farm'}.`
        }
      />
      {farm.data && (
        <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
          <span className="font-semibold">Farm: {farm.data.name}</span>
          <span className="ml-5 text-emerald-800">
            Available: <AreaDisplay value={farm.data.remainingArea} unit={farm.data.areaUnit} />
          </span>
        </div>
      )}
      <form
        className="space-y-6"
        onSubmit={handleSubmit((input) =>
          mutation.mutate(input, { onSuccess: (saved) => void navigate(`/fields/${saved.id}`) }),
        )}
      >
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField label="Field name" {...register('name')} error={errors.name?.message} />
            <FormField
              label="Field code"
              placeholder="Optional"
              {...register('code')}
              error={errors.code?.message}
            />
            <FormField
              label="Area"
              inputMode="decimal"
              {...register('area')}
              error={errors.area?.message}
            />
            <SelectField label="Area unit" {...register('areaUnit')}>
              <option value="ACRE">Acres</option>
              <option value="HECTARE">Hectares</option>
            </SelectField>
            <SelectField label="Soil type" {...register('soilType')}>
              <option value="">Not specified</option>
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
            </SelectField>
            <div className="sm:col-span-2">
              <TextAreaField label="Description" {...register('description')} />
            </div>
            <FormField
              label="Latitude"
              {...register('latitude')}
              error={errors.latitude?.message}
            />
            <FormField
              label="Longitude"
              {...register('longitude')}
              error={errors.longitude?.message}
            />
          </div>
        </section>
        {exceeds && (
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          >
            Entered area exceeds the available farm area.
          </p>
        )}
        <ApiError error={mutation.error} />
        <div className="flex gap-3">
          <button
            disabled={mutation.isPending || Boolean(exceeds)}
            className="rounded-xl bg-emerald-800 px-6 py-3 font-semibold text-white disabled:opacity-50"
          >
            {mutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create field'}
          </button>
          <Link
            to={fieldId ? `/fields/${fieldId}` : `/farms/${farmId}`}
            className="rounded-xl border border-slate-300 px-6 py-3 font-semibold"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
