import { useEffect, type PropsWithChildren } from 'react';
import { authService } from '../../services/auth-service';
import { useAuthStore } from '../../store/auth-store';

export function AuthBootstrap({ children }: PropsWithChildren) {
  const initialized = useAuthStore((state) => state.initialized);
  useEffect(() => {
    if (useAuthStore.getState().initialized) return;
    void authService
      .refresh()
      .then(useAuthStore.getState().setSession)
      .catch(useAuthStore.getState().clearSession);
  }, []);
  if (!initialized)
    return (
      <div className="grid min-h-screen place-items-center bg-slate-950 text-white">
        Loading secure review workspace…
      </div>
    );
  return children;
}
