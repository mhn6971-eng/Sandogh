/**
 * احراز هویت — حسابدار (Admin) · مدیر (modir1/modir2) · عضو (N00x).
 * - رمز اولیهٔ مدیر/عضو: ۱۲۳۴ → با اولین ورود، تغییر رمز اجباری (۴ تا ۸ رقم).
 * - رمزها هش‌شده ذخیره می‌شوند؛ رمز خام نگه داشته نمی‌شود.
 * - قفل خودکار: ۵ دقیقه خروج از برنامه یا ۲ ساعت بی‌فعالیتی → قفل؛
 *   بازشدن با اثر انگشت (bio.ts) یا ورود با رمز عبور.
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { setStoreReadOnly, useApp } from './store';
import { bioVerify } from '@/shared/utils/bio';
import { hashPassword, isValidPassword } from '@/shared/utils/password';
import { isBackgroundLocked, isSessionIdle } from '@/shared/utils/session';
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
  /** برنامه قفل است (بی‌فعالیتی/خروج از برنامه) — بازشدن با اثر انگشت یا رمز */
  locked: boolean;
  login: (username: string, password: string) => LoginResult;
  logout: () => void;
  /** تغییر رمز کاربر جاری — رمز باید ۴ تا ۸ رقم باشد */
  changePassword: (newPassword: string) => LoginResult;
  /** قفل دستی برنامه (مثلاً از تنظیمات) */
  lock: () => void;
  /** باز کردن قفل با اثر انگشت */
  bioUnlock: () => Promise<LoginResult>;
}

const AUTH_KEY = 'sandogh-shab:session:v2';
const HIDDEN_AT_KEY = 'sandogh-shab:hiddenAt';

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, setAccountPassword } = useApp();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [locked, setLocked] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // مدیر فقط‌خواندنی است: نوشتن‌های داده برای او در store مسدود می‌شود
  useEffect(() => {
    setStoreReadOnly(user?.role === 'manager');
  }, [user?.role]);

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
            // اگر برنامه بیش از ۵ دقیقه بسته بوده، بازگشت با قفل (اثر انگشت/رمز) همراه است.
            try {
              const hiddenAt = Number(localStorage.getItem(HIDDEN_AT_KEY) ?? '0');
              if (hiddenAt > 0 && isBackgroundLocked(hiddenAt, Date.now())) setLocked(true);
              localStorage.removeItem(HIDDEN_AT_KEY);
            } catch {
              // localStorage در دسترس نیست
            }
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

  // قفل خودکار: خروج از برنامه (پس‌زمینه) بیش از ۵ دقیقه → قفل.
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        try {
          localStorage.setItem(HIDDEN_AT_KEY, String(Date.now()));
        } catch {
          // localStorage در دسترس نیست
        }
      } else {
        try {
          const hiddenAt = Number(localStorage.getItem(HIDDEN_AT_KEY) ?? '0');
          if (hiddenAt > 0 && isBackgroundLocked(hiddenAt, Date.now())) setLocked(true);
          localStorage.removeItem(HIDDEN_AT_KEY);
        } catch {
          // localStorage در دسترس نیست
        }
      }
    };
    const onPageHide = () => {
      try {
        localStorage.setItem(HIDDEN_AT_KEY, String(Date.now()));
      } catch {
        // localStorage در دسترس نیست
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [user]);

  // پایش خودکار قفل ۵ دقیقه: اگر رویداد بازگشت از برنامه (visibilitychange) از دست برود،
  // باز هم بعد از ۵ دقیقهٔ پس‌زمینه قفل اعمال می‌شود.
  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const timer = setInterval(() => {
      try {
        const hiddenAt = Number(localStorage.getItem(HIDDEN_AT_KEY) ?? '0');
        if (hiddenAt > 0 && document.visibilityState === 'visible' && isBackgroundLocked(hiddenAt, Date.now())) {
          setLocked(true);
          localStorage.removeItem(HIDDEN_AT_KEY);
        }
      } catch {
        // localStorage در دسترس نیست
      }
    }, 10_000);
    return () => clearInterval(timer);
  }, [user]);

  // قفل خودکار: بعد از ۲ ساعت بی‌فعالیتی داخل برنامه → قفل (ورود مجدد با اثر انگشت/رمز).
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
        setLocked(true);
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
      locked,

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
        setLocked(false);
        AsyncStorage.setItem(AUTH_KEY, JSON.stringify(next)).catch(() => {});
        return { ok: true };
      },

      logout: () => {
        setUser(null);
        setLocked(false);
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

      lock: () => {
        if (!user) return;
        setLocked(true);
      },

      bioUnlock: async () => {
        const result = await bioVerify();
        if (!result.ok) return { ok: false, error: result.error };
        const account = data.accounts.find((a) => a.username.toLowerCase() === result.username.toLowerCase());
        if (!account) return { ok: false, error: 'حساب کاربری یافت نشد؛ با رمز عبور وارد شوید.' };
        const next: AuthUser = {
          username: account.username,
          role: account.role,
          memberId: account.memberId,
          mustChangePassword: account.mustChangePassword,
        };
        setUser(next);
        setLocked(false);
        AsyncStorage.setItem(AUTH_KEY, JSON.stringify(next)).catch(() => {});
        return { ok: true };
      },
    }),
    [user, locked, data.accounts, setAccountPassword, hydrated],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const api = useContext(AuthContext);
  if (!api) throw new Error('useAuth must be used within AuthProvider');
  return api;
}
