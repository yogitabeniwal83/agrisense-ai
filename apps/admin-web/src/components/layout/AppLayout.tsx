import { PortalHeader } from '@agrisense/ui';
import { Outlet } from 'react-router-dom';
import { NavLink, useNavigate } from 'react-router-dom';
import { authService } from '../../services/auth-service';
import { useAuthStore } from '../../store/auth-store';
import { usePermission } from '../../features/auth/use-profile';

export function AppLayout() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const canManage = usePermission('ai_review.assignment.manage');
  const canAdjudicate = usePermission('ai_review.adjudicate');
  const links: Array<[string, string]> = [
    ['/ai-governance/disease-review', 'Overview'],
    ['/ai-governance/disease-review/queue', 'Review queue'],
    ...(canManage
      ? ([['/ai-governance/disease-review/assignments', 'Assignments']] as Array<[string, string]>)
      : []),
    ...(canAdjudicate
      ? ([['/ai-governance/disease-review/adjudications', 'Adjudications']] as Array<
          [string, string]
        >)
      : []),
    ['/ai-governance/disease-review/progress', 'Progress'],
  ];
  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-lime-50">
      <PortalHeader portalName="Platform Administration" />
      <div className="border-b border-emerald-100 bg-white/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-6 py-3">
          <span className="mr-3 text-xs font-bold uppercase tracking-widest text-slate-500">
            AI Governance · Disease Review
          </span>
          {links.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end={to.endsWith('review')}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-emerald-800 text-white' : 'text-slate-600 hover:bg-emerald-50'}`
              }
            >
              {label}
            </NavLink>
          ))}
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-slate-500">{user?.email}</span>
            <button
              className="rounded-lg border px-3 py-2"
              onClick={() =>
                void authService.logout().finally(() => {
                  useAuthStore.getState().clearSession();
                  void navigate('/login');
                })
              }
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-7xl px-6 py-10">
        <Outlet />
      </main>
    </div>
  );
}
