/**
 * احراز هویت — ورود «عضو» یا «مدیر» با نام کاربری و رمز.
 *
 * فعلاً فقط یک حساب موقت وجود دارد (mhn / 1234) تا ورود اعضا
 * در مراحل بعدی ساخته شود.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type UserRole = 'member' | 'manager';

export const ROLE_LABELS: Record<UserRole, string> = {
  member: 'عضو',
  manager: 'مدیر',
};

export interface AuthUser {
  username: string;
  role: UserRole;
}

/** حساب موقت — بعداً با حساب واقعی اعضا و مدیران جایگزین می‌شود */
const TEMP_ACCOUNT = { username: 'mhn', password: '1234' };

const AUTH_KEY = 'sandogh-shab:auth:v1';

export type LoginResult = { ok: true } | { ok: false; error: string };

export interface AuthApi {
  user: AuthUser | null;
  hydrated: boolean;
  login: (username: string, password: string, role: UserRole) => LoginResult;
  logout: () => void;
}

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(AUTH_KEY);
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw) as Partial<AuthUser> | null;
          if (parsed && typeof parsed.username === 'string' && (parsed.role === 'member' || parsed.role === 'manager')) {
            setUser({ username: parsed.username, role: parsed.role });
          }
        }
      } catch {
        // اگر خواندن نشست شکست بخورد، کاربر وارد نشده می‌ماند.
      }
      if (!cancelled) setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const api = useMemo<AuthApi>(
    () => ({
      user,
      hydrated,

      login: (username, password, role) => {
        const u = username.trim();
        if (!u || !password) {
          return { ok: false, error: 'نام کاربری و رمز عبور را وارد کنید.' };
        }
        if (u !== TEMP_ACCOUNT.username || password !== TEMP_ACCOUNT.password) {
          return { ok: false, error: 'نام کاربری یا رمز عبور اشتباه است.' };
        }
        const next: AuthUser = { username: u, role };
        setUser(next);
        AsyncStorage.setItem(AUTH_KEY, JSON.stringify(next)).catch(() => {});
        return { ok: true };
      },

      logout: () => {
        setUser(null);
        AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
      },
    }),
    [user, hydrated],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const api = useContext(AuthContext);
  if (!api) throw new Error('useAuth must be used inside AuthProvider');
  return api;
}
