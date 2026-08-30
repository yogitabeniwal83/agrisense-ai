import { ArrowUpRight, CloudSun, Droplets, Map, Sprout, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useProfile } from '../features/auth/use-profile';
import { useAuthStore } from '../store/auth-store';

export function DashboardPage() {
  const organization = useAuthStore((state) => state.organization);
  const { data: profile } = useProfile();
  const stats = [
    { label: 'Farm area', value: '—', note: 'Add farms in Prompt 003', icon: Map },
    { label: 'Active fields', value: '—', note: 'Ready for field setup', icon: Sprout },
    {
      label: 'Team access',
      value: String(organization?._count?.memberships ?? profile?.memberships.length ?? 1),
      note: 'Organization members',
      icon: Users,
    },
  ];
  return (
    <div>
      <div className="rounded-3xl bg-gradient-to-br from-emerald-900 to-emerald-700 p-8 text-white shadow-xl shadow-emerald-900/10 sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-[.2em] text-lime-300">
          Farm command center
        </p>
        <h1 className="mt-4 text-3xl font-semibold sm:text-4xl">Welcome to {organization?.name}</h1>
        <p className="mt-3 max-w-2xl text-emerald-100">
          Your secure organization workspace is ready. Invite your team now, then add farms and
          fields in the next project phase.
        </p>
        <Link
          to="/team"
          className="mt-7 inline-flex items-center gap-2 rounded-xl bg-lime-300 px-5 py-3 font-semibold text-emerald-950"
        >
          Manage team <ArrowUpRight size={18} />
        </Link>
      </div>
      <div className="mt-7 grid gap-5 md:grid-cols-3">
        {stats.map(({ label, value, note, icon: Icon }) => (
          <article key={label} className="rounded-2xl border border-slate-200 bg-white p-6">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <Icon />
            </span>
            <p className="mt-6 text-sm text-slate-500">{label}</p>
            <p className="mt-1 text-3xl font-semibold">{value}</p>
            <p className="mt-2 text-xs text-slate-400">{note}</p>
          </article>
        ))}
      </div>
      <div className="mt-7 grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-3">
            <CloudSun className="text-amber-500" />
            <h2 className="font-semibold">Weather intelligence</h2>
          </div>
          <div className="mt-8 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
            Weather insights arrive with farm location data.
          </div>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-3">
            <Droplets className="text-sky-600" />
            <h2 className="font-semibold">Irrigation watch</h2>
          </div>
          <div className="mt-8 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
            Irrigation recommendations are planned for a later phase.
          </div>
        </article>
      </div>
    </div>
  );
}
