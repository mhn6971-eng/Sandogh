/**
 * احراز هویت — حسابدار (Admin) · مدیر (modir1/modir2) · عضو (N00x).
 * - رمز اولیهٔ مدیر/عضو: ۱۲۳۴ → با اولین ورود، تغییر رمز اجباری (۴ تا ۸ رقم).
 * - رمزها هش‌شده ذخیره می‌شوند؛ رمز خام نگه داشته نمی‌شود.
 * - بدون «مرا به خاطر بسپار»: ۲ ساعت از ورود → خروج از حساب؛ ۵ دقیقه خروج از برنامه → قفل با رمز.
 * - با «مرا به خاطر بسپار»: هیچ خروج یا قفل خودکاری نیست؛ فقط دکمهٔ «خروج از حساب».
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { setStoreReadOnly, useApp } from './store';
import { hashPassword, isValidPassword } from '@/shared/utils/password';
import { isBackgroundLocked, isSessionExpired } from '@/shared/utils/session';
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
  /** «مرا به خاطر بسپار» روشن است — بدون خروج یا قفل خودکار */
  remember: boolean;
  /** لحظهٔ ورود (میلی‌ثانیه) — مبنای مهلت ۲ ساعته */
  loggedInAt: number;
}

export type LoginResult = { ok: true } | { ok: false; error: string };

export interface AuthApi {
  user: AuthUser | null;
  hydrated: boolean;
  /** برنامه قفل است (خروج از برنامه بیش از ۵ دقیقه) — باز شدن با رمز عبور */
  locked: boolean;
  login: (username: string, password: string, remember?: boolean) => LoginResult;
  logout: () => void;
  /** تغییر رمز کاربر جاری — رمز باید ۴ تا ۸ رقم باشد */
  changePassword: (newPassword: string) => LoginResult;
  /** قفل دستی برنامه (مثلاً از تنظیمات) */
  lock: () => void;
}

const AUTH_KEY = 'sandogh-shab:session:v2';
const HIDDEN_AT_KEY = 'sandogh-shab:hiddenAt';

const AuthContext = createContext<AuthApi | null>(null);

function saveSession(user: AuthUser) {
  AsyncStorage.setItem(AUTH_KEY, JSON.stringify(user)).catch(() => {});
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, setAccountPassword } = useApp();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [locked, setLocked] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // مدیر فقط‌خواندنی است: نوشتن‌های داده برای او در store مسدود می‌شود
  useEffect(() => {
    setStoreReadOnly(user?.role === 'manager');
  }, [user?.role]);

  // بازیابی نشست ذخیره‌شده (بعد از بستن و باز کردن برنامه)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(AUTH_KEY);
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw) as Partial<AuthUser> | null;
          if (parsed && typeof parsed.username === 'string' && typeof parsed.role === 'string') {
            const remember = parsed.remember === true;
            // نشست‌های قدیمی (بدون زمان ورود) از همین لحظه شمرده می‌شوند
            const loggedInAt = typeof parsed.loggedInAt === 'number' ? parsed.loggedInAt : Date.now();
            const restored: AuthUser = {
              username: parsed.username,
              role: (parsed.role === 'accountant' || parsed.role === 'manager' ? parsed.role : 'member') as UserRole,
              memberId: typeof parsed.memberId === 'string' ? parsed.memberId : null,
              mustChangePassword: parsed.mustChangePassword === true,
              remember,
              loggedInAt,
            };
            if (!remember && isSessionExpired(loggedInAt, Date.now())) {
              // ۲ ساعت از ورود گذشته و «مرا به خاطر بسپار» روشن نبوده → خروج کامل
              AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
            } else {
              setUser(restored);
              saveSession(restored);
              // اگر برنامه بیش از ۵ دقیقه بسته بوده، بازگشت با قفل (رمز) همراه است (فقط بدون «مرا به خاطر بسپار»).
              try {
                const hiddenAt = Number(localStorage.getItem(HIDDEN_AT_KEY) ?? '0');
                if (!remember && hiddenAt > 0 && isBackgroundLocked(hiddenAt, Date.now())) setLocked(true);
                localStorage.removeItem(HIDDEN_AT_KEY);
              } catch {
                // localStorage در دسترس نیست
              }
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

  // خروج خودکار ۲ ساعت بعد از ورود (فقط بدون «مرا به خاطر بسپار»)
  useEffect(() => {
    if (!user || user.remember || typeof window === 'undefined') return;
    const check = () => {
      if (isSessionExpired(user.loggedInAt, Date.now())) {
        setUser(null);
        setLocked(false);
        AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
      }
    };
    check();
    const timer = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [user]);

  // قفل خودکار: خروج از برنامه (پس‌زمینه) بیش از ۵ دقیقه → قفل (فقط بدون «مرا به خاطر بسپار»).
  useEffect(() => {
    if (!user || user.remember || typeof window === 'undefined') return;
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
    // پایش دوره‌ای: اگر رویداد بازگشت از دست برود، باز هم بعد از ۵ دقیقهٔ پس‌زمینه قفل می‌شود.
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
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      clearInterval(timer);
    };
  }, [user]);

  const api = useMemo<AuthApi>(
    () => ({
      user,
      hydrated,
      locked,

      login: (username, password, remember = false) => {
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
          remember,
          loggedInAt: Date.now(),
        };
        setUser(next);
        setLocked(false);
        saveSession(next);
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
        saveSession(next);
        return { ok: true };
      },

      lock: () => {
        if (!user) return;
        setLocked(true);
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
