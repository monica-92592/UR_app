import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { login as apiLogin } from '../api/client';

type User = { id: string; email: string; displayName: string; role: string };

type AuthState = {
  token: string | null;
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('ur_token'));
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('ur_user');
    return raw ? (JSON.parse(raw) as User) : null;
  });

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiLogin(email, password);
    localStorage.setItem('ur_token', res.token);
    localStorage.setItem('ur_user', JSON.stringify(res.user));
    setToken(res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('ur_token');
    localStorage.removeItem('ur_user');
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ token, user, login, logout }), [token, user, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
