/**
 * احراز هویت — حسابدار (Admin) · مدیر (modir1/modir2) · عضو (N00x).
 * - رمز اولیهٔ مدیر/عضو: ۱۲۳۴ → با اولین ورود، تغییر رمز اجباری (۴ تا ۸ رقم).
 * - رمزها هش‌شده ذخیره می‌شوند؛ رمز خام نگه داشته نمی‌شود.
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useApp } from './store';
import { hashPassword, isValidPassword } from '@/shared/utils/password';
import { isSessionIdle } from '@/shared/utils/session';
import type { UserRole } from './types';

export type { UserRole };

export const ROLE_LABELS: Record<UserRole, string> = {
  accountant: 'حسابدار',
  manager: 'مدیر',
  member: 'عضو',
};

export interface AuthUser {
  username: string;
  role: UserRole;
  memberId: string | null;
  /** اولین ورود: تا تغییر رمز، ورود به برنامه ممکن نیست */
  mustChangePassword: boolean;
}

export type LoginResult = { ok: true } | { ok: false; error: string };

export interface AuthApi {
  user: AuthUser | null;
  hydrated: boolean;
  login: (username: string, password: string) => LoginResult;
  logout: () => void;
  /** تغییر رمز کاربر جاری — رمز باید ۴ تا ۸ رقم باشد */
  changePassword: (newPassword: string) => LoginResult;
}

const AUTH_KEY = 'sandogh-shab:session:v2';

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, setAccountPassword } = useApp();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(AUTH_KEY);
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw) as Partial<AuthUser> | null;
          if (parsed && typeof parsed.username === 'string' && typeof parsed.role === 'string') {
            setUser({
              username: parsed.username,
              role: (parsed.role === 'accountant' || parsed.role === 'manager' ? parsed.role : 'member') as UserRole,
              memberId: typeof parsed.memberId === 'string' ? parsed.memberId : null,
              mustChangePassword: parsed.mustChangePassword === true,
            });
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

  // خروج خودکار: بعد از ۲ ساعت بی‌فعالیتی، نشست بسته و دوباره نام کاربری/رمز خواسته می‌شود.
  useEffect(() => {
    if (!user) return;
    let last = Date.now();
    const bump = () => {
      last = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    if (typeof window !== 'undefined') {
      for (const e of events) window.addEventListener(e, bump, { passive: true });
    }
    const timer = setInterval(() => {
      if (isSessionIdle(last, Date.now())) {
        setUser(null);
        AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
      }
    }, 60_000);
    return () => {
      clearInterval(timer);
      if (typeof window !== 'undefined') {
        for (const e of events) window.removeEventListener(e, bump);
      }
    };
  }, [user]);

  const api = useMemo<AuthApi>(
    () => ({
      user,
      hydrated,

      login: (username, password) => {
        const u = username.trim();
        if (!u || !password) {
          return { ok: false, error: 'نام کاربری و رمز عبور را وارد کنید.' };
        }
        const account = data.accounts.find((a) => a.username.toLowerCase() === u.toLowerCase());
        if (!account || account.passwordHash !== hashPassword(password)) {
          return { ok: false, error: 'نام کاربری یا رمز عبور اشتباه است.' };
        }
        const next: AuthUser = {
          username: account.username,
          role: account.role,
          memberId: account.memberId,
          mustChangePassword: account.mustChangePassword,
        };
        setUser(next);
        AsyncStorage.setItem(AUTH_KEY, JSON.stringify(next)).catch(() => {});
        return { ok: true };
      },

      logout: () => {
        setUser(null);
        AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
      },

      changePassword: (newPassword) => {
        if (!user) return { ok: false, error: 'وارد نشده‌اید.' };
        if (!isValidPassword(newPassword)) {
          return { ok: false, error: 'رمز باید فقط عدد و ۴ تا ۸ رقم باشد.' };
        }
        setAccountPassword(user.username, hashPassword(newPassword), false);
        const next: AuthUser = { ...user, mustChangePassword: false };
        setUser(next);
        AsyncStorage.setItem(AUTH_KEY, JSON.stringify(next)).catch(() => {});
        return { ok: true };
      },
    }),
    [user, data.accounts, setAccountPassword, hydrated],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const api = useContext(AuthContext);
  if (!api) throw new Error('useAuth must be used within AuthProvider');
  return api;
}
