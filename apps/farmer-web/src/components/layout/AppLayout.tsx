import {
  Building2,
  LayoutDashboard,
  LogOut,
  Menu,
  Sprout,
  UserRound,
  Users,
  X,
  Map,
  MapPinned,
  CloudSun,
  IndianRupee,
  Store,
  ScanSearch,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { queryClient } from '../../lib/query-client';
import { authService } from '../../services/auth-service';
import { useAuthStore } from '../../store/auth-store';
import { useAppStore } from '../../store/app-store';

const navigation = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/farms', label: 'Farms', icon: Map },
  { to: '/fields', label: 'Fields', icon: MapPinned },
  { to: '/crops', label: 'Crops', icon: Sprout },
  { to: '/weather', label: 'Weather', icon: CloudSun },
  { to: '/market-prices', label: 'Market Prices', icon: Store },
  { to: '/disease-scanner', label: 'Disease Scanner', icon: ScanSearch },
  { to: '/accounting', label: 'Accounting', icon: IndianRupee },
  { to: '/organization', label: 'Organization', icon: Building2 },
  { to: '/team', label: 'Team', icon: Users },
  { to: '/profile', label: 'My profile', icon: UserRound },
];

export function AppLayout() {
  const user = useAuthStore((state) => state.user);
  const organization = useAuthStore((state) => state.organization);
  const open = useAppStore((state) => state.navigationOpen);
  const setOpen = useAppStore((state) => state.setNavigationOpen);
  const navigate = useNavigate();
  const logout = async () => {
    try {
      await authService.logout();
    } finally {
      useAuthStore.getState().clearSession();
      queryClient.clear();
      void navigate('/login', { replace: true });
    }
  };
  return (
    <div className="min-h-screen bg-[#f6f8f3] text-slate-900">
      {open && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-emerald-950 text-white transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex h-20 items-center justify-between border-b border-white/10 px-6">
          <div className="flex items-center gap-3 font-bold">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime-300 text-emerald-950">
              <Sprout size={22} />
            </span>
            AgriSense AI
          </div>
          <button aria-label="Close" className="lg:hidden" onClick={() => setOpen(false)}>
            <X />
          </button>
        </div>
        <div className="mx-5 mt-6 rounded-2xl bg-white/10 p-4">
          <p className="text-xs uppercase tracking-widest text-emerald-300">Farmer workspace</p>
          <p className="mt-2 truncate font-semibold">{organization?.name}</p>
        </div>
        <nav className="flex-1 space-y-1 px-4 py-7">
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${isActive ? 'bg-lime-300 text-emerald-950' : 'text-emerald-100 hover:bg-white/10 hover:text-white'}`
              }
            >
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <button
          onClick={() => void logout()}
          className="m-4 flex items-center gap-3 rounded-xl border border-white/10 px-4 py-3 text-left text-sm text-emerald-100 hover:bg-white/10"
        >
          <LogOut size={18} />
          Sign out
        </button>
      </aside>
      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur sm:px-8">
          <button className="lg:hidden" onClick={() => setOpen(true)}>
            <Menu />
          </button>
          <div className="hidden sm:block">
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
              AgriSense farmer portal
            </p>
            <p className="mt-1 text-sm text-slate-500">Good to see you, {user?.firstName}</p>
          </div>
          <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-800">
            {user?.firstName?.[0]}
            {user?.lastName?.[0]}
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-5 sm:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
