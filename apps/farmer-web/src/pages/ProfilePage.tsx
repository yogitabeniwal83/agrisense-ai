import { zodResolver } from '@hookform/resolvers/zod';
import type { ApiResponse, Profile } from '@agrisense/types';
import { profileSchema, type ProfileInput } from '@agrisense/validation';
import { useMutation } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { FormField } from '../components/common/FormField';
import { useProfile } from '../features/auth/use-profile';
import { queryClient } from '../lib/query-client';
import { apiClient } from '../services/api-client';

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
    </Page>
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
