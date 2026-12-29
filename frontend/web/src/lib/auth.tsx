import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const TOKEN_KEY = 'scholarchat_access_token';
export type AppLanguage = 'en' | 'hi' | 'bn';
interface User { id: string; email: string; full_name: string; course_of_study: string; country: 'US' | 'IN'; occupation: string; preferred_language?: AppLanguage }
interface AuthContextValue { user: User | null; loading: boolean; signIn(email: string, password: string): Promise<void>; signUp(email: string, password: string, profile?: Partial<User>): Promise<void>; updateUser(user: User): void; signOut(): void }
const AuthContext = createContext<AuthContextValue | null>(null);

async function authenticate(path: 'signin' | 'signup', email: string, password: string, profile?: Partial<User>) {
  const response = await fetch(`${API_URL}/api/auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, ...profile }) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.detail || 'Authentication failed');
  localStorage.setItem(TOKEN_KEY, body.access_token);
  return body.user as User;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) { setLoading(false); return; }
    void fetch(`${API_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } }).then(async (response) => {
      if (response.ok) setUser(await response.json()); else localStorage.removeItem(TOKEN_KEY);
    }).catch(() => localStorage.removeItem(TOKEN_KEY)).finally(() => setLoading(false));
  }, []);
  const value = useMemo<AuthContextValue>(() => ({
    user, loading,
    signIn: async (email, password) => setUser(await authenticate('signin', email, password)),
    signUp: async (email, password, profile) => setUser(await authenticate('signup', email, password, profile)),
    updateUser: (nextUser) => setUser(nextUser),
    signOut: () => { localStorage.removeItem(TOKEN_KEY); setUser(null); },
  }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
