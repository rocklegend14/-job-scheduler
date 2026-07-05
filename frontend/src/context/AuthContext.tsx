import { createContext, useContext, useMemo, useState, ReactNode } from 'react';
import { api, clearToken, hasToken, setToken } from '../api/client';

interface AuthUser {
  id: string;
  email: string;
  role: string;
}

interface AuthContextValue {
  isAuthenticated: boolean;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  register: (organizationName: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authed, setAuthed] = useState(hasToken());
  const [user, setUser] = useState<AuthUser | null>(null);

  const login = async (email: string, password: string) => {
    const result = await api.post<{ token: string; user: AuthUser }>('/auth/login', { email, password });
    setToken(result.token);
    setUser(result.user);
    setAuthed(true);
  };

  const register = async (organizationName: string, email: string, password: string) => {
    const result = await api.post<{ token: string; user: AuthUser }>('/auth/register', {
      organizationName,
      email,
      password,
    });
    setToken(result.token);
    setUser(result.user);
    setAuthed(true);
  };

  const logout = () => {
    clearToken();
    setAuthed(false);
    setUser(null);
  };

  const value = useMemo(() => ({ isAuthenticated: authed, user, login, register, logout }), [authed, user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
