import { zodResolver } from '@hookform/resolvers/zod';
import { createFarmSchema, type CreateFarmInput } from '@agrisense/validation';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiError, FormField } from '../../components/common/FormField';
import { usePermission } from '../auth/use-profile';
import { LoadingState, PageHeader, SelectField, TextAreaField } from '../agriculture/components';
import { useCreateFarm, useFarm, useUpdateFarm } from './hooks';

const defaults: CreateFarmInput = {
  name: '',
  code: '',
  description: '',
  farmType: 'OWNED',
  totalArea: '',
  areaUnit: 'ACRE',
  addressLine1: '',
  addressLine2: '',
  village: '',
  city: '',
  district: '',
  state: '',
  postalCode: '',
  country: 'India',
  latitude: '',
  longitude: '',
  irrigationSources: [],
  soilType: undefined,
};

export function FarmFormPage() {
  const { farmId } = useParams();
  const editing = Boolean(farmId);
  const navigate = useNavigate();
  const canCreate = usePermission('farm.create'),
    canUpdate = usePermission('farm.update');
  const farm = useFarm(farmId);
  const create = useCreateFarm();
  const update = useUpdateFarm(farmId ?? '');
  const mutation = editing ? update : create;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateFarmInput>({
    resolver: zodResolver(createFarmSchema),
    defaultValues: defaults,
  });
  useEffect(() => {
    if (farm.data)
      reset({
        name: farm.data.name,
        code: farm.data.code ?? '',
        description: farm.data.description ?? '',
        farmType: farm.data.farmType,
        totalArea: farm.data.totalArea,
        areaUnit: farm.data.areaUnit,
        addressLine1: farm.data.addressLine1 ?? '',
        addressLine2: farm.data.addressLine2 ?? '',
        village: farm.data.village ?? '',
        city: farm.data.city ?? '',
        district: farm.data.district ?? '',
        state: farm.data.state,
        postalCode: farm.data.postalCode ?? '',
        country: farm.data.country,
        latitude: farm.data.latitude ?? '',
        longitude: farm.data.longitude ?? '',
        irrigationSources: farm.data.irrigationSources,
        soilType: farm.data.soilType ?? undefined,
      });
  }, [farm.data, reset]);
  if ((editing && !canUpdate) || (!editing && !canCreate)) return <Navigate to="/farms" replace />;
  if (editing && farm.isLoading) return <LoadingState label="Loading farm…" />;
  return (
    <div>
      <PageHeader
        title={editing ? 'Edit farm' : 'Add a farm'}
        description={
          editing
            ? 'Update farm details and capacity.'
            : 'Create the home for your fields and future crop records.'
        }
      />
      <form
        className="space-y-6"
        onSubmit={handleSubmit((input) =>
          mutation.mutate(input, { onSuccess: (saved) => void navigate(`/farms/${saved.id}`) }),
        )}
      >
        <FormSection title="Basic information">
          <FormField label="Farm name" {...register('name')} error={errors.name?.message} />
          <FormField
            label="Farm code"
            placeholder="Optional, e.g. GREEN-01"
            {...register('code')}
            error={errors.code?.message}
          />
          <SelectField label="Farm type" {...register('farmType')}>
            <option>OWNED</option>
            <option>LEASED</option>
            <option>MANAGED</option>
            <option>OTHER</option>
          </SelectField>
          <div className="sm:col-span-2">
            <TextAreaField
              label="Description"
              {...register('description')}
              error={errors.description?.message}
            />
          </div>
        </FormSection>
        <FormSection title="Area">
          <FormField
            label="Total area"
            inputMode="decimal"
            {...register('totalArea')}
            error={errors.totalArea?.message}
          />
          <SelectField label="Area unit" {...register('areaUnit')}>
            <option value="ACRE">Acres</option>
            <option value="HECTARE">Hectares</option>
          </SelectField>
        </FormSection>
        <FormSection title="Location">
          <FormField label="Address line 1" {...register('addressLine1')} />
          <FormField label="Address line 2" {...register('addressLine2')} />
          <FormField label="Village" {...register('village')} />
          <FormField label="City" {...register('city')} />
          <FormField label="District" {...register('district')} />
          <FormField label="State" {...register('state')} error={errors.state?.message} />
          <FormField label="Postal code" {...register('postalCode')} />
          <FormField label="Country" {...register('country')} error={errors.country?.message} />
        </FormSection>
        <FormSection title="Coordinates">
          <FormField
            label="Latitude"
            inputMode="decimal"
            {...register('latitude')}
            error={errors.latitude?.message}
          />
          <FormField
            label="Longitude"
            inputMode="decimal"
            {...register('longitude')}
            error={errors.longitude?.message}
          />
        </FormSection>
        <FormSection title="Farm characteristics">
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
          <SelectField
            label="Irrigation sources"
            multiple
            className="min-h-36"
            {...register('irrigationSources')}
          >
            {[
              'CANAL',
              'TUBE_WELL',
              'BOREWELL',
              'WELL',
              'RIVER',
              'POND',
              'RAIN_FED',
              'DRIP',
              'SPRINKLER',
              'OTHER',
            ].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </SelectField>
        </FormSection>
        <ApiError error={mutation.error} />
        <div className="flex gap-3">
          <button
            disabled={mutation.isPending}
            className="rounded-xl bg-emerald-800 px-6 py-3 font-semibold text-white disabled:opacity-50"
          >
            {mutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create farm'}
          </button>
          <Link
            to={farmId ? `/farms/${farmId}` : '/farms'}
            className="rounded-xl border border-slate-300 px-6 py-3 font-semibold"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
      <h2 className="mb-5 text-lg font-semibold">{title}</h2>
      <div className="grid gap-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}
