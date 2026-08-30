import { zodResolver } from '@hookform/resolvers/zod';
import type { ApiResponse, Organization } from '@agrisense/types';
import { organizationSchema, type OrganizationInput } from '@agrisense/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { FormField } from '../components/common/FormField';
import { usePermission } from '../features/auth/use-profile';
import { queryClient } from '../lib/query-client';
import { apiClient } from '../services/api-client';
import { useAuthStore } from '../store/auth-store';
import { Page } from './ProfilePage';

export function OrganizationPage() {
  const canUpdate = usePermission('organization.update');
  const { data, isLoading } = useQuery({
    queryKey: ['organization'],
    queryFn: async () =>
      (await apiClient.get<ApiResponse<Organization>>('/organizations/current')).data.data,
  });
  const {
    register,
    reset,
    handleSubmit,
    formState: { errors },
  } = useForm<OrganizationInput>({ resolver: zodResolver(organizationSchema) });
  useEffect(() => {
    if (data) reset({ name: data.name });
  }, [data, reset]);
  const update = useMutation({
    mutationFn: async (input: OrganizationInput) =>
      (await apiClient.patch<ApiResponse<Organization>>('/organizations/current', input)).data.data,
    onSuccess: (organization) => {
      const state = useAuthStore.getState();
      if (state.accessToken && state.user)
        state.setSession({ accessToken: state.accessToken, user: state.user, organization });
      void queryClient.invalidateQueries({ queryKey: ['organization'] });
    },
  });
  if (isLoading) return <p>Loading organization…</p>;
  return (
    <Page title="Organization" subtitle="Your tenant workspace and farmer business identity.">
      <div className="mb-7 grid gap-4 rounded-2xl bg-emerald-50 p-5 sm:grid-cols-3">
        <Detail label="Organization type" value={data?.type.replace('_', ' ') ?? ''} />
        <Detail label="Status" value={data?.status ?? 'ACTIVE'} />
        <Detail label="Active members" value={String(data?._count?.memberships ?? 1)} />
      </div>
      <form className="max-w-xl space-y-5" onSubmit={handleSubmit((input) => update.mutate(input))}>
        <FormField
          label="Organization name"
          disabled={!canUpdate}
          error={errors.name?.message}
          {...register('name')}
        />
        {canUpdate ? (
          <button
            disabled={update.isPending}
            className="rounded-xl bg-emerald-800 px-5 py-3 font-semibold text-white"
          >
            {update.isPending ? 'Saving…' : 'Save organization'}
          </button>
        ) : (
          <p className="text-sm text-slate-500">
            Only organization owners and administrators can change these details.
          </p>
        )}
      </form>
    </Page>
  );
}
function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">{label}</p>
      <p className="mt-2 font-semibold text-emerald-950">{value}</p>
    </div>
  );
}
