import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type RegisterInput } from '@agrisense/validation';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, FormField } from '../components/common/FormField';
import { authService } from '../services/auth-service';
import { useAuthStore } from '../store/auth-store';

export function RegisterPage() {
  const [apiError, setApiError] = useState<unknown>();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });
  const submit = handleSubmit(async (input) => {
    try {
      setApiError(undefined);
      useAuthStore.getState().setSession(await authService.register(input));
      void navigate('/dashboard', { replace: true });
    } catch (error) {
      setApiError(error);
    }
  });
  return (
    <div>
      <p className="text-sm font-semibold uppercase tracking-[.2em] text-emerald-700">
        Start growing
      </p>
      <h1 className="mt-3 text-4xl font-semibold text-slate-950">Create your workspace</h1>
      <p className="mt-3 text-slate-600">Your farmer organization is created automatically.</p>
      <form className="mt-7 space-y-4" onSubmit={submit}>
        <ApiError error={apiError} />
        <div className="grid grid-cols-2 gap-4">
          <FormField
            label="First name"
            error={errors.firstName?.message}
            {...register('firstName')}
          />
          <FormField label="Last name" error={errors.lastName?.message} {...register('lastName')} />
        </div>
        <FormField
          label="Email address"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <FormField
          label="Farm or organization"
          error={errors.organizationName?.message}
          {...register('organizationName')}
        />
        <FormField
          label="Password"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <p className="text-xs leading-5 text-slate-500">
          Use 10+ characters with uppercase, lowercase, and a number.
        </p>
        <button
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3.5 font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
        >
          {isSubmitting ? 'Creating workspace…' : 'Create account'}
          <ArrowRight size={18} />
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link className="font-semibold text-emerald-700" to="/login">
          Sign in
        </Link>
      </p>
    </div>
  );
}
