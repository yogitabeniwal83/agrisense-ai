import type { AuthSession } from '@agrisense/types';
import { create } from 'zustand';

interface AuthState {
  accessToken: string | null;
  user: AuthSession['user'] | null;
  organization: AuthSession['organization'] | null;
  initialized: boolean;
  setSession: (session: AuthSession) => void;
  clearSession: () => void;
  setInitialized: (initialized: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  organization: null,
  initialized: false,
  setSession: ({ accessToken, user, organization }) =>
    set({ accessToken, user, organization, initialized: true }),
  clearSession: () => set({ accessToken: null, user: null, organization: null, initialized: true }),
  setInitialized: (initialized) => set({ initialized }),
}));
