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
      <div className="grid min-h-screen place-items-center bg-emerald-950 text-white">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-emerald-300 border-t-transparent" />
          <p>Preparing your farm workspace…</p>
        </div>
      </div>
    );
  return children;
}
