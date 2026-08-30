import { Leaf, ShieldCheck, Sprout } from 'lucide-react';
import { Outlet } from 'react-router-dom';

export function AuthLayout() {
  return (
    <main className="grid min-h-screen bg-[#f7faf5] lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden overflow-hidden bg-emerald-950 p-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-lime-400/15 blur-3xl" />
        <div className="relative flex items-center gap-3 text-xl font-bold">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-lime-300 text-emerald-950">
            <Sprout />
          </span>
          AgriSense AI
        </div>
        <div className="relative max-w-xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[.25em] text-lime-300">
            Farmer intelligence platform
          </p>
          <h1 className="text-5xl font-semibold leading-tight">
            Better farm decisions begin with a clear view.
          </h1>
          <p className="mt-6 text-lg leading-8 text-emerald-100">
            Bring your team, farm operations, and future AI insights into one dependable workspace.
          </p>
        </div>
        <div className="relative grid grid-cols-2 gap-4 text-sm text-emerald-100">
          <div className="flex gap-3 rounded-2xl bg-white/5 p-4">
            <ShieldCheck className="text-lime-300" />
            Secure by design
          </div>
          <div className="flex gap-3 rounded-2xl bg-white/5 p-4">
            <Leaf className="text-lime-300" />
            Built for growers
          </div>
        </div>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 text-xl font-bold text-emerald-950 lg:hidden">
            <Sprout />
            AgriSense AI
          </div>
          <Outlet />
        </div>
      </section>
    </main>
  );
}
