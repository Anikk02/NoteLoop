import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000';
const TOKEN_KEY = 'scholarchat_access_token';
export type AppLanguage = 'en' | 'hi' | 'bn';
export interface User { id: string; email: string; full_name: string; course_of_study: string; country: 'US' | 'IN'; occupation: string; preferred_language?: AppLanguage }
interface AuthState { user: User | null; loading: boolean; signIn(email: string, password: string): Promise<void>; signUp(email: string, password: string, profile?: Partial<User>): Promise<void>; updateUser(user: User): void; signOut(): Promise<void> }
const Context = createContext<AuthState | null>(null);

async function authenticate(path: string, email: string, password: string, profile?: Partial<User>) {
  const response = await fetch(`${API_URL}/api/auth/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, ...profile }) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.detail || 'Authentication failed');
  await SecureStore.setItemAsync(TOKEN_KEY, body.access_token);
  return body.user as User;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void (async () => {
      const token = await SecureStore.getItemAsync(TOKEN_KEY);
      if (!token) { setLoading(false); return; }
      try {
        const response = await fetch(`${API_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
        if (response.ok) setUser(await response.json()); else await SecureStore.deleteItemAsync(TOKEN_KEY);
      } catch { await SecureStore.deleteItemAsync(TOKEN_KEY); }
      finally { setLoading(false); }
    })();
  }, []);
  const value = useMemo<AuthState>(() => ({
    user, loading,
    signIn: async (email, password) => setUser(await authenticate('signin', email, password)),
    signUp: async (email, password, profile) => setUser(await authenticate('signup', email, password, profile)),
    updateUser: setUser,
    signOut: async () => { await SecureStore.deleteItemAsync(TOKEN_KEY); setUser(null); },
  }), [user, loading]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

export { API_URL, TOKEN_KEY };
