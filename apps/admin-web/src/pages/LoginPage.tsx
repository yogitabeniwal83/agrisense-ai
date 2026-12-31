import { loginSchema, type LoginInput } from '@agrisense/validation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router-dom';
import { authService } from '../services/auth-service';
import { useAuthStore } from '../store/auth-store';

export function LoginPage() {
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const submit = handleSubmit(async (input) => {
    try {
      setError('');
      useAuthStore.getState().setSession(await authService.login(input));
      await navigate(
        (location.state as { from?: string } | null)?.from ?? '/ai-governance/disease-review',
      );
    } catch {
      setError('Sign-in failed. Check your credentials and reviewer access.');
    }
  });
  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 p-6">
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-5 rounded-2xl bg-white p-8 shadow-2xl"
      >
        <p className="text-sm font-semibold uppercase tracking-widest text-emerald-700">
          Internal access
        </p>
        <h1 className="text-3xl font-semibold text-slate-950">Agronomic Review Portal</h1>
        <p className="text-sm text-slate-600">
          Use your authorized AgriSense account. Reviewer qualification is verified separately.
        </p>
        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        )}
        <label className="block text-sm font-medium">
          Email
          <input
            {...register('email')}
            type="email"
            className="mt-2 w-full rounded-lg border px-3 py-2"
          />
          {errors.email && <span className="text-xs text-rose-700">{errors.email.message}</span>}
        </label>
        <label className="block text-sm font-medium">
          Password
          <input
            {...register('password')}
            type="password"
            className="mt-2 w-full rounded-lg border px-3 py-2"
          />
          {errors.password && (
            <span className="text-xs text-rose-700">{errors.password.message}</span>
          )}
        </label>
        <button
          disabled={isSubmitting}
          className="w-full rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white disabled:opacity-60"
        >
          {isSubmitting ? 'Signing in…' : 'Sign in securely'}
        </button>
      </form>
    </main>
  );
}
