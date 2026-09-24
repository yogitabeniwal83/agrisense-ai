import { zodResolver } from '@hookform/resolvers/zod';
import type { ApiResponse, Profile } from '@agrisense/types';
import {
  farmerProfileSchema,
  profileSchema,
  type FarmerProfileInput,
  type ProfileInput,
} from '@agrisense/validation';
import { useMutation } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { FormField } from '../components/common/FormField';
import { useProfile } from '../features/auth/use-profile';
import { queryClient } from '../lib/query-client';
import { apiClient } from '../services/api-client';
import { useFarmerProfile, useUpdateFarmerProfile } from '../features/farmer/hooks';
import { SelectField } from '../features/agriculture/components';

export function ProfilePage() {
  const { data, isLoading } = useProfile();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProfileInput>({ resolver: zodResolver(profileSchema) });
  useEffect(() => {
    if (data)
      reset({ firstName: data.firstName, lastName: data.lastName, phone: data.phone ?? '' });
  }, [data, reset]);
  const update = useMutation({
    mutationFn: async (input: ProfileInput) =>
      (
        await apiClient.patch<ApiResponse<Profile>>('/users/me', {
          ...input,
          phone: input.phone || undefined,
        })
      ).data.data,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['profile'] }),
  });
  if (isLoading) return <p>Loading profile…</p>;
  return (
    <Page title="My profile" subtitle="Keep your personal and contact information current.">
      <form
        className="max-w-2xl space-y-5"
        onSubmit={handleSubmit((input) => update.mutate(input))}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField
            label="First name"
            error={errors.firstName?.message}
            {...register('firstName')}
          />
          <FormField label="Last name" error={errors.lastName?.message} {...register('lastName')} />
        </div>
        <FormField label="Email address" value={data?.email ?? ''} disabled />
        <FormField
          label="Phone number"
          placeholder="Optional"
          error={errors.phone?.message}
          {...register('phone')}
        />
        <button
          className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
          disabled={update.isPending}
        >
          {update.isPending ? 'Saving…' : 'Save profile'}
        </button>
        {update.isSuccess && (
          <span className="ml-4 text-sm text-emerald-700">Saved successfully</span>
        )}
      </form>
      <FarmerDetailsForm />
    </Page>
  );
}

function FarmerDetailsForm() {
  const { data } = useFarmerProfile();
  const update = useUpdateFarmerProfile();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FarmerProfileInput>({
    resolver: zodResolver(farmerProfileSchema),
    defaultValues: { preferredLanguage: 'ENGLISH', district: '', state: '', country: 'India' },
  });
  useEffect(() => {
    if (!data) return;
    const profile = data.profile;
    reset({
      preferredLanguage: profile?.preferredLanguage ?? 'ENGLISH',
      dateOfBirth: profile?.dateOfBirth?.slice(0, 10) ?? '',
      experienceYears: profile?.experienceYears ?? undefined,
      primaryOccupation: profile?.primaryOccupation ?? '',
      educationLevel: profile?.educationLevel ?? '',
      addressLine1: profile?.addressLine1 ?? '',
      addressLine2: profile?.addressLine2 ?? '',
      village: profile?.village ?? '',
      city: profile?.city ?? '',
      district: profile?.district ?? '',
      state: profile?.state ?? '',
      postalCode: profile?.postalCode ?? '',
      country: profile?.country ?? 'India',
    });
  }, [data, reset]);
  return (
    <form
      className="mt-10 border-t border-slate-200 pt-8"
      onSubmit={handleSubmit((input) => update.mutate(input))}
    >
      <div className="mb-5">
        <h2 className="text-xl font-semibold">Farmer details</h2>
        <p className="mt-1 text-sm text-slate-500">
          Agricultural background and location used across your workspace.
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField label="Preferred language" {...register('preferredLanguage')}>
          <option value="ENGLISH">English</option>
          <option value="HINDI">Hindi</option>
        </SelectField>
        <FormField label="Date of birth" type="date" {...register('dateOfBirth')} />
        <FormField
          label="Experience (years)"
          type="number"
          min="0"
          max="100"
          {...register('experienceYears', {
            setValueAs: (value) => (value === '' ? undefined : Number(value)),
          })}
          error={errors.experienceYears?.message}
        />
        <FormField label="Primary occupation" {...register('primaryOccupation')} />
        <FormField label="Education level" {...register('educationLevel')} />
        <FormField label="Address line 1" {...register('addressLine1')} />
        <FormField label="Address line 2" {...register('addressLine2')} />
        <FormField label="Village" {...register('village')} />
        <FormField label="City" {...register('city')} />
        <FormField label="District" {...register('district')} error={errors.district?.message} />
        <FormField label="State" {...register('state')} error={errors.state?.message} />
        <FormField label="Postal code" {...register('postalCode')} />
        <FormField label="Country" {...register('country')} />
      </div>
      <button
        className="mt-6 rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
        disabled={update.isPending}
      >
        {update.isPending ? 'Saving…' : 'Save farmer details'}
      </button>
      {update.isSuccess && (
        <span className="ml-4 text-sm text-emerald-700">Farmer details saved</span>
      )}
    </form>
  );
}

export function Page({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-7">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-slate-500">{subtitle}</p>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {children}
      </section>
    </div>
  );
}
