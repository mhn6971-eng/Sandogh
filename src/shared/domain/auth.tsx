/**
 * احراز هویت — حسابدار (Admin) · مدیر (modir1/modir2) · عضو (N00x).
 * - رمز اولیهٔ مدیر/عضو: ۱۲۳۴ → با اولین ورود، تغییر رمز اجباری (۴ تا ۸ رقم).
 * - رمزها هش‌شده ذخیره می‌شوند؛ رمز خام نگه داشته نمی‌شود.
 * - بدون «مرا به خاطر بسپار»: ۲ ساعت بی‌فعالیتی → خروج از حساب؛ ۵ دقیقه خروج از برنامه → قفل با رمز.
 * - با «مرا به خاطر بسپار»: هیچ خروج یا قفل خودکاری نیست؛ فقط دکمهٔ «خروج از حساب».
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { setStoreReadOnly, setStoreStandby, setSyncAccessProvider, useApp } from './store';
import { FEATURES } from '@/shared/config/features';
import { cloudGetV2 } from '@/shared/utils/cloud';
import {
  changeOwnPassword,
  clearSbSession,
  loadSbSession,
  passwordSignIn,
  refreshSession,
  saveSbSession,
  type SbSession,
} from '@/shared/utils/supabase-auth';
import { STANDBY_ERRORS, standbyLogin } from '@/shared/utils/standby';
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
  /** ورود با سرور یدک (سرور اصلی قطع بود): فقط مشاهده؛ مقدار = زمان آخرین نسخه */
  standbyAt?: number;
  /** آخرین فعالیت (میلی‌ثانیه) — مبنای مهلت ۲ ساعت بی‌فعالیتی */
  lastActiveAt: number;
}

export type LoginResult = { ok: true; role?: UserRole } | { ok: false; error: string };

export interface AuthApi {
  user: AuthUser | null;
  hydrated: boolean;
  /** برنامه قفل است (خروج از برنامه بیش از ۵ دقیقه) — باز شدن با رمز عبور */
  locked: boolean;
  login: (username: string, password: string, remember?: boolean) => LoginResult | Promise<LoginResult>;
  logout: () => void;
  /** تغییر رمز کاربر جاری — رمز باید ۴ تا ۸ رقم باشد */
  changePassword: (newPassword: string) => LoginResult | Promise<LoginResult>;
  /** قفل دستی برنامه (مثلاً از تنظیمات) */
  lock: () => void;
}

const AUTH_KEY = 'sandogh-shab:session:v2';
const HIDDEN_AT_KEY = 'sandogh-shab:hiddenAt';

const AuthContext = createContext<AuthApi | null>(null);

function saveSession(user: AuthUser) {
  AsyncStorage.setItem(AUTH_KEY, JSON.stringify(user)).catch(() => {});
}

/** ذخیرهٔ زمان فعالیت: حداکثر هر ۶۰ ثانیه یک‌بار (تا با هر لمس، حافظه نوشته نشود) */
const ACTIVITY_SAVE_MS = 60_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, setAccountPassword, syncData, prepareForUser, applyStandbySnapshot } = useApp();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [locked, setLocked] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const userRef = useRef<AuthUser | null>(null);
  const lastSavedRef = useRef(0);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // ——— ورود Supabase (فقط وقتی FEATURES.SUPABASE_AUTH روشن است) ———
  const cloudUrlRef = useRef<string>(data.settings.cloudUrl);
  useEffect(() => {
    cloudUrlRef.current = data.settings.cloudUrl;
  }, [data.settings.cloudUrl]);
  const sbSessionRef = useRef<SbSession | null>(null);

  const forgetSession = () => {
    sbSessionRef.current = null;
    void clearSbSession();
  };

  /** access token معتبر (در صورت نزدیک بودن به انقضا، با refresh token تازه می‌شود) */
  const accessToken = async (): Promise<string | null> => {
    const url = cloudUrlRef.current;
    if (!url) return null;
    const current = sbSessionRef.current ?? (await loadSbSession());
    if (!current) return null;
    if (current.expiresAt - Date.now() > 120_000) {
      sbSessionRef.current = current;
      return current.accessToken;
    }
    const refreshed = await refreshSession(url, current.refreshToken);
    if (!refreshed.ok) return null;
    sbSessionRef.current = refreshed.value;
    await saveSbSession(refreshed.value);
    return refreshed.value.accessToken;
  };

  useEffect(() => {
    if (!FEATURES.SUPABASE_AUTH) return;
    setSyncAccessProvider(accessToken);
    return () => setSyncAccessProvider(null);
  }, []);

  /** سرور اصلی جواب نداد ← ورود با سرور یدک، فقط برای مشاهده */
  const loginWithStandby = async (u: string, password: string, remember: boolean): Promise<LoginResult> => {
    const got = await standbyLogin(u, password);
    if (!got.ok) return { ok: false, error: STANDBY_ERRORS[got.error] };
    const { role, data: snapshot, revision, checkedAt } = got.value;
    const members = (snapshot as { members?: { id?: unknown }[] } | null)?.members;
    const memberId = role === 'member' && typeof members?.[0]?.id === 'string' ? (members[0].id as string) : null;
    if ((role !== 'accountant' && role !== 'manager' && role !== 'member') || (role === 'member' && !memberId)) {
      return { ok: false, error: STANDBY_ERRORS.server };
    }
    const next: AuthUser = {
      username: u.toUpperCase(),
      role,
      memberId,
      mustChangePassword: false,
      remember,
      standbyAt: checkedAt || Date.now(),
      lastActiveAt: Date.now(),
    };
    forgetSession();
    await prepareForUser(next.username).catch(() => {});
    if (!(await applyStandbySnapshot(snapshot, revision))) return { ok: false, error: STANDBY_ERRORS.server };
    setUser(next);
    setLocked(false);
    saveSession(next);
    lastSavedRef.current = Date.now();
    return { ok: true, role: next.role };
  };

  const loginWithSupabase = async (username: string, password: string, remember: boolean): Promise<LoginResult> => {
    const u = username.trim();
    const url = cloudUrlRef.current;
    if (!u || !password) return { ok: false, error: 'نام کاربری و رمز عبور را وارد کنید.' };
    if (!url) return { ok: false, error: 'آدرس سرور تنظیم نشده است.' };

    const signedIn = await passwordSignIn(url, u, password);
    if (!signedIn.ok) {
      if (signedIn.error === 'network' || signedIn.error === 'server') return loginWithStandby(u, password, remember);
      return {
        ok: false,
        error: signedIn.error === 'limited'
          ? 'تلاش برای ورود زیاد بوده است؛ چند دقیقه بعد دوباره امتحان کنید.'
          : 'نام کاربری یا رمز عبور اشتباه است.',
      };
    }
    sbSessionRef.current = signedIn.value;
    await saveSbSession(signedIn.value);

    const got = await cloudGetV2(url, signedIn.value.accessToken);
    if (!got.ok) {
      forgetSession();
      if (got.error === 'network' || got.error === 'server' || /^5\d\d$/.test(got.error)) return loginWithStandby(u, password, remember);
      return { ok: false, error: 'ورود انجام نشد؛ دوباره تلاش کنید.' };
    }
    const role = got.snapshot.role;
    if (role !== 'accountant' && role !== 'manager' && role !== 'member') {
      forgetSession();
      return { ok: false, error: 'این حساب دسترسی ورود ندارد.' };
    }
    const members = (got.snapshot.data as { members?: { id?: unknown }[] } | null)?.members;
    const memberId = role === 'member' && typeof members?.[0]?.id === 'string' ? (members[0].id as string) : null;
    if (role === 'member' && !memberId) {
      forgetSession();
      return { ok: false, error: 'اطلاعات عضویت این حساب پیدا نشد.' };
    }

    const next: AuthUser = {
      username: u.toUpperCase(),
      role: role as UserRole,
      memberId,
      mustChangePassword: got.snapshot.mustChangePassword,
      remember,
      lastActiveAt: Date.now(),
    };
    await prepareForUser(next.username).catch(() => {});
    setUser(next);
    setLocked(false);
    saveSession(next);
    lastSavedRef.current = Date.now();
    // اطلاعات این کاربر را از سرور بیاور (برای عضو فقط داده‌های خودش)
    await syncData().catch(() => {});
    return { ok: true, role: next.role };
  };

  const changePasswordWithSupabase = async (newPassword: string): Promise<LoginResult> => {
    if (!user) return { ok: false, error: 'وارد نشده‌اید.' };
    if (user.standbyAt) return { ok: false, error: 'سرور اصلی موقتاً قطع است؛ تغییر رمز بعد از وصل شدن آن ممکن است.' };
    if (!/^\d{6,8}$/.test(newPassword)) return { ok: false, error: 'رمز باید فقط عدد و ۶ تا ۸ رقم باشد.' };
    const url = cloudUrlRef.current;
    const token = await accessToken();
    if (!url || !token) return { ok: false, error: 'نشست منقضی شده؛ دوباره وارد شوید.' };
    const changed = await changeOwnPassword(url, token, newPassword);
    if (!changed.ok) return { ok: false, error: changed.error };
    const next: AuthUser = { ...user, mustChangePassword: false };
    setUser(next);
    saveSession(next);
    return { ok: true };
  };

  // مدیر فقط‌خواندنی است: نوشتن‌های داده برای او در store مسدود می‌شود
  useEffect(() => {
    setStoreReadOnly(user?.role === 'manager');
    setStoreStandby(!!user?.standbyAt);
  }, [user?.role, user?.standbyAt]);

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
            const storedActive = typeof parsed.lastActiveAt === 'number' ? parsed.lastActiveAt : 0;
            const restored: AuthUser = {
              username: parsed.username,
              role: (parsed.role === 'accountant' || parsed.role === 'manager' ? parsed.role : 'member') as UserRole,
              memberId: typeof parsed.memberId === 'string' ? parsed.memberId : null,
              mustChangePassword: parsed.mustChangePassword === true,
              remember,
              ...(typeof parsed.standbyAt === 'number' ? { standbyAt: parsed.standbyAt } : {}),
              // باز کردن برنامه خودش فعالیت است
              lastActiveAt: Date.now(),
            };
            if (!remember && storedActive > 0 && isSessionExpired(storedActive, Date.now())) {
              // ۲ ساعت بی‌فعالیتی گذشته و «مرا به خاطر بسپار» روشن نبوده → خروج کامل
              AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
        forgetSession();
            } else {
              setUser(restored);
              saveSession(restored);
              lastSavedRef.current = Date.now();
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

  // ۲ ساعت بی‌فعالیتی (فقط بدون «مرا به خاطر بسپار»): هر لمس/کلید/اسکرول، زمان فعالیت را تازه می‌کند
  useEffect(() => {
    if (!user || user.remember || typeof window === 'undefined') return;
    const bump = () => {
      const current = userRef.current;
      if (!current) return;
      const now = Date.now();
      current.lastActiveAt = now;
      if (now - lastSavedRef.current >= ACTIVITY_SAVE_MS) {
        lastSavedRef.current = now;
        saveSession(current);
      }
    };
    const check = () => {
      const current = userRef.current;
      if (current && !current.remember && isSessionExpired(current.lastActiveAt, Date.now())) {
        setUser(null);
        setLocked(false);
        AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
        forgetSession();
      }
    };
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const;
    for (const e of events) window.addEventListener(e, bump, { passive: true });
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 30_000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      for (const e of events) window.removeEventListener(e, bump);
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
        if (FEATURES.SUPABASE_AUTH) return loginWithSupabase(username, password, remember);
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
          lastActiveAt: Date.now(),
        };
        setUser(next);
        setLocked(false);
        saveSession(next);
        lastSavedRef.current = Date.now();
        return { ok: true };
      },

      logout: () => {
        setUser(null);
        setLocked(false);
        AsyncStorage.removeItem(AUTH_KEY).catch(() => {});
        forgetSession();
      },

      changePassword: (newPassword) => {
        if (FEATURES.SUPABASE_AUTH) return changePasswordWithSupabase(newPassword);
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
    [user, locked, data.accounts, setAccountPassword, hydrated, loginWithSupabase, changePasswordWithSupabase],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const api = useContext(AuthContext);
  if (!api) throw new Error('useAuth must be used within AuthProvider');
  return api;
}
