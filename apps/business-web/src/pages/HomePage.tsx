import { Link } from 'react-router-dom';

export function HomePage() {
  return (
    <section className="rounded-2xl border border-emerald-100 bg-white p-10 shadow-sm">
      <p className="mb-3 text-sm font-semibold uppercase tracking-widest text-emerald-700">
        Agriculture Business Portal
      </p>
      <h1 className="text-5xl font-bold tracking-tight text-emerald-950">AgriSense AI</h1>
      <p className="mt-4 text-2xl text-slate-700">Agriculture Business Portal</p>
      <p className="mt-10 rounded-lg bg-emerald-50 p-4 text-emerald-900">
        Frontend initialized successfully.
      </p>
      <Link className="mt-6 inline-block text-emerald-700 underline" to="/health">
        View frontend health
      </Link>
    </section>
  );
}
