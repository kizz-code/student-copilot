'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { UserDTO } from '@copilot/shared';
import { api, ApiError, onUnauthorized } from '@/lib/api';

interface AuthState {
  user: UserDTO | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  const toLogin = useCallback(
    (reason?: string) => {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      router.replace(`/login?next=${next}${reason ? `&reason=${reason}` : ''}`);
    },
    [router],
  );

  const refresh = useCallback(async () => {
    try {
      const { user } = await api<{ user: UserDTO }>('/auth/me');
      setUser(user);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setUser(null);
        toLogin(e.status === 401 ? 'expired' : 'inactive');
      } else {
        setError(e instanceof ApiError ? e.message : 'Could not load your account.');
      }
    } finally {
      setLoading(false);
    }
  }, [toLogin]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Any API call that returns 401 (expired or revoked session) sends the user to sign in.
  useEffect(() => onUnauthorized(() => toLogin('expired')), [toLogin]);

  // New students finish onboarding first.
  useEffect(() => {
    if (user && !user.onboardingCompleted && user.role === 'STUDENT' && !pathname.startsWith('/onboarding')) {
      router.replace('/onboarding');
    }
  }, [user, pathname, router]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setUser(null);
    router.replace('/login');
  }, [router]);

  return <AuthContext.Provider value={{ user, loading, error, refresh, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
