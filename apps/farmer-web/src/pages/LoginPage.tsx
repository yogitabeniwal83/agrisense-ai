import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@agrisense/validation';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError, FormField } from '../components/common/FormField';
import { authService } from '../services/auth-service';
import { useAuthStore } from '../store/auth-store';

export function LoginPage() {
  const [apiError, setApiError] = useState<unknown>();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const submit = handleSubmit(async (input) => {
    try {
      setApiError(undefined);
      useAuthStore.getState().setSession(await authService.login(input));
      void navigate((location.state as { from?: string } | null)?.from ?? '/dashboard', {
        replace: true,
      });
    } catch (error) {
      setApiError(error);
    }
  });
  return (
    <div>
      <p className="text-sm font-semibold uppercase tracking-[.2em] text-emerald-700">
        Welcome back
      </p>
      <h1 className="mt-3 text-4xl font-semibold text-slate-950">Sign in to your farm</h1>
      <p className="mt-3 text-slate-600">Manage your organization and team securely.</p>
      <form className="mt-8 space-y-5" onSubmit={submit}>
        <ApiError error={apiError} />
        <FormField
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={errors.email?.message}
          {...register('email')}
        />
        <FormField
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Your password"
          error={errors.password?.message}
          {...register('password')}
        />
        <button
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-3.5 font-semibold text-white transition hover:bg-emerald-900 disabled:opacity-60"
        >
          {isSubmitting ? 'Signing in…' : 'Sign in'}
          <ArrowRight size={18} />
        </button>
      </form>
      <p className="mt-7 text-center text-sm text-slate-600">
        New to AgriSense?{' '}
        <Link className="font-semibold text-emerald-700 hover:underline" to="/register">
          Create your farmer account
        </Link>
      </p>
    </div>
  );
}
