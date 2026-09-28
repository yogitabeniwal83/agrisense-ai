import { zodResolver } from '@hookform/resolvers/zod';
import type { ApiResponse, Invitation, OrganizationMember } from '@agrisense/types';
import { invitationSchema, type InvitationInput } from '@agrisense/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MailPlus, Users } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ApiError, FormField } from '../components/common/FormField';
import { usePermission } from '../features/auth/use-profile';
import { queryClient } from '../lib/query-client';
import { apiClient } from '../services/api-client';
import { Page } from './ProfilePage';

interface MemberPage {
  items: OrganizationMember[];
  pagination: { total: number };
}

type CreatedInvitation = Invitation & { invitationToken: string; emailSent: boolean };

export function TeamPage() {
  const canInvite = usePermission('member.invite');
  const { data, isLoading } = useQuery({
    queryKey: ['members'],
    queryFn: async () =>
      (await apiClient.get<ApiResponse<MemberPage>>('/organizations/current/members')).data.data,
  });
  const { data: invitations } = useQuery({
    queryKey: ['invitations'],
    enabled: canInvite,
    queryFn: async () =>
      (await apiClient.get<ApiResponse<Invitation[]>>('/organizations/current/invitations')).data
        .data,
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<InvitationInput>({
    resolver: zodResolver(invitationSchema),
    defaultValues: { roleCode: 'FARM_STAFF' },
  });
  const invite = useMutation({
    mutationFn: async (input: InvitationInput) =>
      (
        await apiClient.post<ApiResponse<CreatedInvitation>>(
          '/organizations/current/invitations',
          input,
        )
      ).data.data,
    onSuccess: () => {
      reset();
      void queryClient.invalidateQueries({ queryKey: ['invitations'] });
    },
  });
  return (
    <Page
      title="Team access"
      subtitle="Invite people and control their responsibility in this organization."
    >
      {canInvite && (
        <form
          className="mb-8 grid items-end gap-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-5 md:grid-cols-[1fr_220px_auto]"
          onSubmit={handleSubmit((input) => invite.mutate(input))}
        >
          <div>
            <FormField
              label="Team member email"
              type="email"
              placeholder="member@example.com"
              error={errors.email?.message}
              {...register('email')}
            />
          </div>
          <label className="text-sm font-medium text-slate-700">
            Role
            <select
              className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3"
              {...register('roleCode')}
            >
              <option value="FARM_STAFF">Farm staff</option>
              <option value="FARM_MANAGER">Farm manager</option>
              <option value="ORGANIZATION_ADMIN">Organization admin</option>
            </select>
          </label>
          <button className="flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3.5 font-semibold text-white">
            <MailPlus size={18} />
            Invite
          </button>
          <div className="md:col-span-3">
            <ApiError error={invite.error} />
            {invite.isSuccess && (
              <p className="text-sm text-emerald-700">
                {invite.data.emailSent
                  ? 'Invitation created and email sent.'
                  : 'Invitation created, but email delivery failed. Check SMTP configuration and try inviting again.'}
              </p>
            )}
          </div>
        </form>
      )}
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <div className="flex items-center justify-between border-b bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <Users size={18} />
            Members
          </div>
          <span className="text-sm text-slate-500">{data?.pagination.total ?? 0} total</span>
        </div>
        {isLoading ? (
          <p className="p-6">Loading members…</p>
        ) : (
          data?.items.map((member) => (
            <div
              key={member.id}
              className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 last:border-0"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 font-semibold text-emerald-800">
                  {member.user.firstName[0]}
                  {member.user.lastName[0]}
                </span>
                <div>
                  <p className="font-medium">
                    {member.user.firstName} {member.user.lastName}
                  </p>
                  <p className="text-sm text-slate-500">{member.user.email}</p>
                </div>
              </div>
              <div className="flex gap-2">
                {member.roles.map(({ role }) => (
                  <span
                    key={role.code}
                    className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600"
                  >
                    {role.name}
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
      {canInvite && invitations && invitations.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 font-semibold">Pending invitations</h2>
          <div className="space-y-2">
            {invitations
              .filter((item) => item.status === 'PENDING')
              .map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm"
                >
                  <span>{item.email}</span>
                  <span className="text-slate-500">{item.role.name}</span>
                </div>
              ))}
          </div>
        </div>
      )}
    </Page>
  );
}
