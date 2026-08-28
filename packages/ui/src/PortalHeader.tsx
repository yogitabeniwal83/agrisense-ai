import type { ReactNode } from 'react';
import { AppLogo } from './AppLogo';

interface PortalHeaderProps {
  portalName: string;
  actions?: ReactNode;
}

export function PortalHeader({ portalName, actions }: PortalHeaderProps) {
  return (
    <header className="flex items-center justify-between border-b border-emerald-100 bg-white/90 px-6 py-4">
      <AppLogo />
      <div className="flex items-center gap-4">
        <span className="text-sm text-slate-600">{portalName}</span>
        {actions}
      </div>
    </header>
  );
}
