import { zodResolver } from '@hookform/resolvers/zod';
import { acceptInvitationSchema, type AcceptInvitationInput } from '@agrisense/validation';
import { ArrowRight, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, FormField } from '../components/common/FormField';
import { queryClient } from '../lib/query-client';
import { authService } from '../services/auth-service';
import { useAuthStore } from '../store/auth-store';

export function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const [apiError, setApiError] = useState<unknown>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AcceptInvitationInput>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: {
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
    },
  });

  const submit = handleSubmit(async (input) => {
    if (!token) return;
    try {
      setApiError(undefined);
      const session = await authService.acceptInvitation({ token, ...input });
      queryClient.clear();
      useAuthStore.getState().setSession(session);
      void navigate('/dashboard', { replace: true });
    } catch (error) {
      setApiError(error);
    }
  });

  if (!token) {
    return (
      <div>
        <p className="text-sm font-semibold uppercase tracking-[.2em] text-rose-700">
          Invalid invitation
        </p>
        <h1 className="mt-3 text-4xl font-semibold text-slate-950">
          Invitation link is incomplete
        </h1>
        <p className="mt-4 text-slate-600">
          Ask the organization administrator to send you a new invitation email.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-800">
        <UserPlus />
      </div>
      <p className="text-sm font-semibold uppercase tracking-[.2em] text-emerald-700">
        Team invitation
      </p>
      <h1 className="mt-3 text-4xl font-semibold text-slate-950">Join your farm team</h1>
      <p className="mt-3 text-slate-600">
        {user
          ? `Confirm your password to accept this invitation as ${user.email ?? user.firstName}. Your active organization will switch after acceptance.`
          : 'Create your profile or confirm an existing account password to accept this invitation.'}
      </p>
      <form className="mt-7 space-y-4" onSubmit={submit}>
        <ApiError error={apiError} />
        {user ? (
          <>
            <input type="hidden" {...register('firstName')} />
            <input type="hidden" {...register('lastName')} />
          </>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <FormField
              label="First name"
              autoComplete="given-name"
              error={errors.firstName?.message}
              {...register('firstName')}
            />
            <FormField
              label="Last name"
              autoComplete="family-name"
              error={errors.lastName?.message}
              {...register('lastName')}
            />
          </div>
        )}
        <FormField
          label={user ? 'Current password' : 'Password'}
          type="password"
          autoComplete={user ? 'current-password' : 'new-password'}
          error={errors.password?.message}
          {...register('password')}
        />
        <p className="text-xs leading-5 text-slate-500">
          Existing users must enter their current password. New users should choose 10+ characters
          with uppercase, lowercase, and a number.
        </p>
        <button
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3.5 font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
        >
          {isSubmitting ? 'Accepting invitation…' : 'Accept invitation'}
          <ArrowRight size={18} />
        </button>
      </form>
    </div>
  );
}
